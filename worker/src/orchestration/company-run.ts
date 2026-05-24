import type { AgentRole, FounderInput } from '@omc/shared';
import { founderInputSchema } from '@omc/shared';
import { runAgentStep, buildAgentContext } from '../agents/runner.js';
import { AGENT_CONTRACTS } from '../agents/contracts.js';
import { COMPANY_PHASES, LEAN_AGENT_LABELS } from '../agents/company-pipeline.js';
import { runDebateStep } from '../agents/debate.js';
import { runSynthesisStep } from '../agents/synthesize.js';
import * as agentRunsDb from '../db/agent-runs.js';
import * as artifactStore from '../services/artifact-store.js';
import * as projectsDb from '../db/projects.js';
import * as tasksDb from '../db/tasks.js';
import type { Env } from '../env.js';
import { createRoutedLlmProvider } from '../providers/llm/routed-provider.js';
import { getWorkspaceOpenAiKey, getWorkspaceOpenAiMeta } from '../services/llm-keys.js';
import { launchCursorDeploy } from '../services/cursor-deploy.js';
import { AppError } from '../lib/errors.js';
import { friendlyOpenAiMessage } from '../lib/openai-errors.js';
import type { ArtifactType } from '@omc/shared';

const ROLE_ARTIFACT_MAP: Partial<Record<AgentRole, ArtifactType[]>> = {
  ceo: ['product_brief'],
  cto: ['technical_architecture'],
  coo: ['phased_roadmap', 'timeline'],
  developer_head: ['mvp_scope', 'prd', 'backlog', 'sprint_plan'],
  devops_head: ['deployment_plan', 'cloudflare_checklist'],
  cmo: ['launch_plan'],
  qa: ['risks_assumptions'],
  finance: ['risks_assumptions'],
  orchestrator: ['execution_plan'],
};

function artifactTitle(type: ArtifactType, projectName: string): string {
  return `${projectName} — ${type.replace(/_/g, ' ')}`;
}

export async function executeCompanyRun(
  env: Env,
  projectId: string,
  runId: string,
  options?: { autoDeploy?: boolean; deployEngine?: 'llm' | 'cursor' },
): Promise<void> {
  const project = await projectsDb.getProject(env.DB, projectId);
  if (!project) throw new AppError('Project not found', 404);

  const founderInput = founderInputSchema.parse(JSON.parse(project.founder_input_json));
  const apiKey = await getWorkspaceOpenAiKey(env, project.workspace_id);
  if (!apiKey) {
    throw new AppError('Connect GPT in Settings before running the team.', 503, 'missing_openai_key');
  }
  const meta = await getWorkspaceOpenAiMeta(env, project.workspace_id);
  const llm = createRoutedLlmProvider(env, apiKey, meta);

  await projectsDb.updateProjectStatus(env.DB, projectId, 'planning');
  await agentRunsDb.updateAgentRun(env.DB, runId, {
    status: 'running',
    started_at: new Date().toISOString(),
    error: null,
  });

  const priorOutputs: Partial<Record<AgentRole, string>> = {};
  const debateLog: string[] = [];

  try {
    for (const phase of COMPANY_PHASES) {
      for (const role of phase.roles) {
        await agentRunsDb.updateAgentRun(env.DB, runId, {
          current_step: role,
        });

        const ctx = buildAgentContext(project.name, founderInput, priorOutputs);
        let step: { role: AgentRole; content: string; model: string; provider: string };

        if (phase.mode === 'debate') {
          step = await runDebateStep(llm, role, ctx);
          debateLog.push(`### ${LEAN_AGENT_LABELS[role]} (debate)\n${step.content}`);
          await agentRunsDb.insertAgentMessage(env.DB, {
            runId,
            role,
            direction: 'assistant',
            content: step.content,
            metadata: { model: step.model, provider: step.provider, phase: phase.id, mode: 'debate' },
          });
          priorOutputs[role] = step.content;
          continue;
        }

        if (phase.mode === 'synthesize') {
          const synth = await runSynthesisStep(llm, ctx);
          step = synth;
          priorOutputs.orchestrator = synth.content;

          await tasksDb.replaceProjectTasks(env.DB, projectId, synth.plan);

          await agentRunsDb.insertAgentMessage(env.DB, {
            runId,
            role: 'orchestrator',
            direction: 'assistant',
            content: synth.content,
            metadata: {
              model: synth.model,
              provider: synth.provider,
              phase: phase.id,
              taskCount: synth.plan.tasks.length,
            },
          });

          await artifactStore.saveArtifact(env, {
            projectId,
            runId,
            type: 'execution_plan',
            title: artifactTitle('execution_plan', project.name),
            contentMarkdown: synth.content,
          });

          if (options?.autoDeploy) {
            await agentRunsDb.updateAgentRun(env.DB, runId, { current_step: 'devops_head' });
            await launchCursorDeploy(env, projectId, { mode: 'mvp', runId });
          }
          continue;
        }

        step = await runAgentStep(llm, role, ctx);
        priorOutputs[role] = step.content;

        await agentRunsDb.insertAgentMessage(env.DB, {
          runId,
          role,
          direction: 'assistant',
          content: step.content,
          metadata: { model: step.model, provider: step.provider, phase: phase.id, mode: 'produce' },
        });

        const types = ROLE_ARTIFACT_MAP[role] ?? [];
        for (const type of types) {
          await artifactStore.saveArtifact(env, {
            projectId,
            runId,
            type,
            title: artifactTitle(type, project.name),
            contentMarkdown: step.content,
          });
        }
      }
    }

    if (debateLog.length > 0) {
      await artifactStore.saveArtifact(env, {
        projectId,
        runId,
        type: 'risks_assumptions',
        title: `${project.name} — War room debate`,
        contentMarkdown: debateLog.join('\n\n---\n\n'),
      });
    }

    await agentRunsDb.updateAgentRun(env.DB, runId, {
      status: 'completed',
      current_step: null,
      completed_at: new Date().toISOString(),
    });
    await projectsDb.updateProjectStatus(env.DB, projectId, 'completed');
  } catch (error) {
    const message = friendlyOpenAiMessage(error);
    await agentRunsDb.updateAgentRun(env.DB, runId, {
      status: 'failed',
      error: message,
      completed_at: new Date().toISOString(),
    });
    await projectsDb.updateProjectStatus(env.DB, projectId, 'failed');
    throw error;
  }
}
