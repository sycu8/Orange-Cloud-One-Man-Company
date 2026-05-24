import { Hono } from 'hono';
import { z } from 'zod';
import { founderInputSchema } from '@omc/shared';
import type { Env } from '../env.js';
import { AppError } from '../lib/errors.js';
import { getWorkspaceOpenAiKey, getWorkspaceOpenAiMeta } from '../services/llm-keys.js';
import { createOpenAiProvider } from '../providers/llm/openai.js';

const chatSchema = z.object({
  message: z.string().min(10).max(8000),
  templateId: z.string().optional(),
});

const INTAKE_SYSTEM = `You help non-technical founders describe a product idea.
Extract structured fields from their message. Reply ONLY with valid JSON (no markdown):
{
  "suggestedName": "short company or product name",
  "productIdea": "...",
  "targetCustomer": "...",
  "marketPositioning": "...",
  "productGoals": "...",
  "constraints": "...",
  "preferredTechStack": "...",
  "budgetTime": "..."
}
Use plain language. If unknown, use reasonable defaults.`;

export const intakeRoutes = new Hono<{ Bindings: Env }>();

/** Fast path without LLM — used when AI fails or user skips chat. */
intakeRoutes.post('/quick', async (c) => {
  const body = await c.req.json();
  const parsed = chatSchema.safeParse(body);
  if (!parsed.success) {
    throw new AppError('Tell us a bit more about your idea (at least a few sentences).', 400);
  }

  const text = parsed.data.message.trim();
  const firstSentence = text.split(/[.!?]/)[0]?.trim() || text.slice(0, 80);
  const suggestedName =
    firstSentence.length > 40 ? `${firstSentence.slice(0, 37)}…` : firstSentence;

  const founderInput = founderInputSchema.parse({
    productIdea: text,
    targetCustomer: 'To be refined — describe your ideal customer in the next step',
    marketPositioning: 'Unique value — your team will help sharpen this in planning',
    productGoals: 'Launch a valuable product and get first paying users',
    constraints: '',
    preferredTechStack: 'Flexible — Cloudflare recommended',
    budgetTime: '',
  });

  return c.json({ suggestedName, founderInput, modelUsed: 'none' });
});

intakeRoutes.post('/chat', async (c) => {
  const body = await c.req.json();
  const parsed = chatSchema.safeParse(body);
  if (!parsed.success) {
    throw new AppError('Tell us a bit more about your idea (at least a few sentences).', 400);
  }

  const wsId = await import('../db/projects.js').then((m) => m.ensureDefaultWorkspace(c.env.DB));
  const apiKey = await getWorkspaceOpenAiKey(c.env, wsId);
  if (!apiKey) {
    throw new AppError('Connect GPT in Settings first.', 503, 'missing_openai_key');
  }

  const meta = await getWorkspaceOpenAiMeta(c.env, wsId);
  const openai = createOpenAiProvider(c.env, apiKey, meta);

  let result;
  try {
    result = await openai.complete({
      messages: [
        { role: 'system', content: INTAKE_SYSTEM },
        {
          role: 'user',
          content: parsed.data.templateId
            ? `Template: ${parsed.data.templateId}\n\nFounder says:\n${parsed.data.message}`
            : parsed.data.message,
        },
      ],
      jsonMode: true,
      temperature: 0.2,
      model: 'gpt-3.5-turbo',
      maxTokens: 1200,
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'AI error';
    throw new AppError(`CEO could not process your idea: ${msg}`, 502, 'intake_llm_failed');
  }

  let raw: unknown;
  try {
    const cleaned = result.content.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
    raw = JSON.parse(cleaned);
  } catch {
    throw new AppError('Could not understand your idea. Try again or use “Skip to simple form”.', 502);
  }

  const extracted = z
    .object({
      suggestedName: z.string().min(2),
      productIdea: z.string().min(10),
      targetCustomer: z.string().min(3),
      marketPositioning: z.string().min(3),
      productGoals: z.string().min(3),
      constraints: z.string().optional().default(''),
      preferredTechStack: z.string().optional().default(''),
      budgetTime: z.string().optional().default(''),
    })
    .safeParse(raw);

  if (!extracted.success) {
    throw new AppError('Could not structure your idea. Try “Skip to simple form” below.', 502);
  }

  const ex = extracted.data;
  const founderInput = founderInputSchema.parse({
    productIdea: ex.productIdea,
    targetCustomer: ex.targetCustomer,
    marketPositioning: ex.marketPositioning,
    productGoals: ex.productGoals,
    constraints: ex.constraints,
    preferredTechStack: ex.preferredTechStack || 'Flexible — recommend Cloudflare',
    budgetTime: ex.budgetTime,
  });

  return c.json({
    suggestedName: ex.suggestedName,
    founderInput,
    modelUsed: result.model,
  });
});
