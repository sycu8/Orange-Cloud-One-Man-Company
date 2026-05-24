import { useCallback, useEffect, useState } from 'react';

import { Link, useNavigate, useParams } from 'react-router-dom';

import { api, type AgentRun, type Artifact, type Project } from '../api/client';

import { OfficeHero } from '../components/OfficeHero';

import { PixelCard } from '../components/PixelCard';

import { StatusBadge } from '../components/StatusBadge';

import { TeamFeed } from '../components/TeamFeed';

import { TaskBoard } from '../components/TaskBoard';

import { agentLabel } from '../components/PixelOffice';

import { PlainSummary } from '../components/PlainSummary';

import { friendlyArtifactLabel } from '../constants/artifact-labels';

import { formatDeployTime } from '../lib/format-time';



export function ProjectPage() {

  const { id = '' } = useParams();

  const navigate = useNavigate();

  const [project, setProject] = useState<Project | null>(null);

  const [artifacts, setArtifacts] = useState<Artifact[]>([]);

  const [activeType, setActiveType] = useState<string | null>(null);

  const [run, setRun] = useState<AgentRun | null>(null);

  const [runId, setRunId] = useState<string | null>(null);

  const [error, setError] = useState<string | null>(null);

  const [planning, setPlanning] = useState(false);

  const [deploying, setDeploying] = useState(false);

  const [deployingProd, setDeployingProd] = useState(false);

  const [gptConnected, setGptConnected] = useState<boolean | null>(null);

  const [cursorConnected, setCursorConnected] = useState<boolean | null>(null);

  const [autoDeploy, setAutoDeploy] = useState(true);

  const [cursorAgentUrl, setCursorAgentUrl] = useState<string | null>(null);

  const [cursorDeployStatus, setCursorDeployStatus] = useState<string | null>(null);

  const [feedKey, setFeedKey] = useState(0);

  const [deleteConfirmName, setDeleteConfirmName] = useState('');

  const [deleting, setDeleting] = useState(false);



  const refresh = useCallback(async () => {

    const [{ project: p }, { artifacts: a }] = await Promise.all([

      api.getProject(id),

      api.listArtifacts(id),

    ]);

    setProject(p);

    setArtifacts(a);

    setActiveType((prev) => prev ?? a[0]?.type ?? null);

    setFeedKey((k) => k + 1);

  }, [id]);



  const refreshCursorStatus = useCallback(async () => {

    try {

      const status = await api.getCursorDeployStatus(id);

      setCursorDeployStatus(status.status);

      setCursorAgentUrl(status.cursorAgentUrl);

      setProject((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          mvpUrl: status.mvpUrl ?? prev.mvpUrl,
          mvpDeployedAt: status.mvpDeployedAt ?? prev.mvpDeployedAt,
          productionUrl: status.productionUrl ?? prev.productionUrl,
          productionDeployedAt: status.productionDeployedAt ?? prev.productionDeployedAt,
        };
      });

      if (status.status === 'completed' && (status.mvpUrl || status.productionUrl)) {
        setCursorAgentUrl(null);
      }

    } catch {

      /* ignore */

    }

  }, [id]);



  useEffect(() => {

    refresh().catch((e) => setError(e instanceof Error ? e.message : 'Load failed'));

    api

      .getLlmSettings()

      .then((s) => setGptConnected(s.connected && s.keyValid !== false))

      .catch(() => setGptConnected(false));

    api

      .getCursorSettings()

      .then((s) => setCursorConnected(s.connected && s.keyValid !== false))

      .catch(() => setCursorConnected(false));

    api.getCloudflareSettings().then((s) => {

      if (!s.connected) setAutoDeploy(false);

    }).catch(() => setAutoDeploy(false));

    refreshCursorStatus();

  }, [refresh, refreshCursorStatus]);



  useEffect(() => {

    if (!runId) return;

    const timer = setInterval(async () => {

      try {

        const { run: r } = await api.getRun(id, runId);

        setRun(r);

        if (r.status === 'completed' || r.status === 'failed') {

          clearInterval(timer);

          await refresh();

          await refreshCursorStatus();

        } else {

          setFeedKey((k) => k + 1);

        }

      } catch {

        /* ignore */

      }

    }, 3000);

    return () => clearInterval(timer);

  }, [runId, id, refresh, refreshCursorStatus]);



  useEffect(() => {

    if (cursorDeployStatus !== 'agent_running') return;

    const timer = setInterval(async () => {

      await refreshCursorStatus();

      await refresh();

    }, 5000);

    return () => clearInterval(timer);

  }, [cursorDeployStatus, refresh, refreshCursorStatus]);



  async function startPlan() {

    setPlanning(true);

    setError(null);

    try {

      const res = await api.startPlanning(id, autoDeploy, 'cursor');

      setRunId(res.runId);

      setRun({ id: res.runId, status: 'queued', currentStep: null, error: null });

    } catch (e) {

      setError(e instanceof Error ? e.message : 'Failed to start company run');

    } finally {

      setPlanning(false);

    }

  }



  function handleCursorLaunch(res: {

    cursorAgentUrl?: string;

    status?: string;

  }) {

    if (res.cursorAgentUrl) setCursorAgentUrl(res.cursorAgentUrl);

    setCursorDeployStatus(res.status ?? 'agent_running');

  }



  async function deployMvp() {

    setDeploying(true);

    setError(null);

    try {

      const res = await api.deployMvp(id);

      handleCursorLaunch(res);

      await refresh();

      await refreshCursorStatus();

    } catch (e) {

      setError(e instanceof Error ? e.message : 'Deploy failed');

    } finally {

      setDeploying(false);

    }

  }



  async function deployProduction() {

    setDeployingProd(true);

    setError(null);

    try {

      const res = await api.deployProduction(id);

      handleCursorLaunch(res);

      if (res.deployedAt) {

        setProject((prev) =>

          prev && res.workersDevUrl

            ? { ...prev, productionUrl: res.workersDevUrl, productionDeployedAt: res.deployedAt }

            : prev,

        );

      }

      await refresh();

      await refreshCursorStatus();

    } catch (e) {

      setError(e instanceof Error ? e.message : 'Production deploy failed');

    } finally {

      setDeployingProd(false);

    }

  }



  async function deleteCompany() {

    if (!project || deleteConfirmName.trim() !== project.name.trim()) return;

    setDeleting(true);

    setError(null);

    try {

      await api.deleteProject(id, deleteConfirmName.trim());

      navigate('/', { replace: true });

    } catch (e) {

      setError(e instanceof Error ? e.message : 'Delete failed');

    } finally {

      setDeleting(false);

    }

  }



  const deleteNameMatches =

    project != null && deleteConfirmName.trim() === project.name.trim();



  const active = artifacts.find((a) => a.type === activeType);

  const runStatus = run?.status ?? project?.status;

  const activeAgent = run?.currentStep ?? (project?.status === 'planning' ? 'ceo' : null);

  const deployReady = cursorConnected !== false && artifacts.length > 0;



  if (!project) {

    return (

      <PixelCard title="Loading">

        <p className="empty-state">

          <span className="loading-dots">Team arriving at office</span>

        </p>

      </PixelCard>

    );

  }



  return (

    <>

      <OfficeHero activeAgentId={activeAgent} status={runStatus ?? project.status} />



      {(artifacts.length > 0 || project.status === 'completed') && (

        <PlainSummary projectId={id} />

      )}



      <TeamFeed projectId={id} refreshKey={feedKey} />

      <TaskBoard projectId={id} refreshKey={feedKey} />



      <PixelCard title={project.name} actions={<StatusBadge status={project.status} />}>

        {gptConnected === false && (

          <p className="error" style={{ marginBottom: '1rem' }}>

            GPT not connected. <Link to="/settings">Connect OpenAI</Link> for the full war room.

          </p>

        )}

        {cursorConnected === false && (

          <p className="error" style={{ marginBottom: '1rem' }}>

            Cursor API key not connected.{' '}

            <Link to="/settings">Add your Cursor key</Link> to deploy MVP and production apps.

          </p>

        )}

        <label className="checkbox-row">

          <input

            type="checkbox"

            checked={autoDeploy}

            onChange={(e) => setAutoDeploy(e.target.checked)}

          />

          Auto-deploy MVP with Cursor when planning finishes

        </label>

        <p className="wizard-hint">

          Artifacts saved per company in <code>{project.artifactFolder ?? `companies/${id}/`}</code>{' '}

          (R2). Deploy buttons launch a Cursor Cloud Agent that builds from those docs.

        </p>

        <p className="wizard-hint">

          Requires Cursor API key and Cloudflare token in{' '}

          <Link to="/settings">Settings</Link>. Lean team: debate → lock MVP → ship.

        </p>

        <div className="btn-row">

          <button

            type="button"

            className="btn btn--primary"

            onClick={startPlan}

            disabled={planning || project.status === 'planning' || gptConnected === false}

          >

            {planning ? 'Company at work…' : '▶ Run lean company planning'}

          </button>

          <button

            type="button"

            className="btn btn--secondary"

            onClick={deployMvp}

            disabled={deploying || deployingProd || !deployReady}

            title={

              !deployReady

                ? 'Connect Cursor and run planning first'

                : 'Cursor builds MVP from company artifacts'

            }

          >

            {deploying ? 'Launching Cursor MVP…' : 'Deploy MVP preview'}

          </button>

          <button

            type="button"

            className="btn btn--secondary"

            onClick={deployProduction}

            disabled={deployingProd || deploying || !deployReady}

            title={

              !deployReady

                ? 'Connect Cursor and run planning first'

                : 'Cursor builds production Worker from PRD + architecture'

            }

          >

            {deployingProd ? 'Launching Cursor production…' : 'Deploy production app'}

          </button>

          <a href={api.exportMarkdown(id)} download className="btn btn--secondary">

            Export

          </a>

        </div>

        {cursorDeployStatus === 'agent_running' && cursorAgentUrl && (

          <p className="wizard-hint">

            Cursor agent is building from your artifacts.{' '}

            <a href={cursorAgentUrl} target="_blank" rel="noreferrer">

              Open agent in Cursor

            </a>

            {' '}— the live URL appears below when deploy finishes.

          </p>

        )}

        {cursorDeployStatus === 'completed' && (project.mvpUrl || project.productionUrl) && (
          <p className="wizard-hint" style={{ color: 'var(--px-success)' }}>
            Deploy complete — live app linked below.
          </p>
        )}

        {(project.mvpUrl || project.productionUrl) && (

          <div className="deploy-status">

            {project.mvpUrl && (

              <p className="deploy-status__row">

                <span className="deploy-status__label">MVP preview</span>

                <a href={project.mvpUrl} target="_blank" rel="noreferrer">

                  {project.mvpUrl}

                </a>

                {project.mvpDeployedAt && (

                  <span className="deploy-status__time">

                    Deployed {formatDeployTime(project.mvpDeployedAt)}

                  </span>

                )}

              </p>

            )}

            {project.productionUrl && (

              <p className="deploy-status__row">

                <span className="deploy-status__label">Production app</span>

                <a href={project.productionUrl} target="_blank" rel="noreferrer">

                  {project.productionUrl}

                </a>

                {project.productionDeployedAt && (

                  <span className="deploy-status__time">

                    Deployed {formatDeployTime(project.productionDeployedAt)}

                  </span>

                )}

                {project.productionApiPaths && project.productionApiPaths.length > 0 && (

                  <span className="deploy-status__meta">

                    API: {project.productionApiPaths.slice(0, 3).join(', ')}

                    {project.productionApiPaths.length > 3 ? '…' : ''}

                  </span>

                )}

              </p>

            )}

          </div>

        )}

        {run && (

          <div className="run-progress" role="status">

            <div className="run-progress__label">Mission control</div>

            <div className="run-progress__step">

              Status: <StatusBadge status={run.status} />

              {run.currentStep && (

                <>

                  {' '}

                  — <strong>{agentLabel(run.currentStep)}</strong>

                </>

              )}

            </div>

            {run.error && <p className="error">{run.error}</p>}

          </div>

        )}

        {error && <p className="error" role="alert">{error}</p>}

      </PixelCard>



      <PixelCard title="All documents">

        {artifacts.length === 0 && (

          <div className="empty-state">

            <p>Run lean company planning to fill the war room and execution board.</p>

          </div>

        )}

        {artifacts.length > 0 && (

          <>

            <div className="artifact-tabs" role="tablist">

              {artifacts.map((a) => (

                <button

                  key={a.type}

                  type="button"

                  role="tab"

                  className={activeType === a.type ? 'active' : ''}

                  onClick={() => setActiveType(a.type)}

                >

                  {friendlyArtifactLabel(a.type)}

                </button>

              ))}

            </div>

            {active && (

              <article>

                <h3 className="pixel-card__title" style={{ fontSize: '0.55rem' }}>

                  {active.title}

                </h3>

                <div className="markdown-preview">{active.contentMarkdown}</div>

              </article>

            )}

          </>

        )}

      </PixelCard>



      <PixelCard title="Danger zone" className="danger-zone">

        <p className="danger-zone__warning">

          Permanently delete this company and everything tied to it. This cannot be undone.

        </p>

        <ul className="danger-zone__list">

          <li>Artifact folder in R2 ({project.artifactFolder ?? `companies/${id}/`})</li>

          <li>MVP and production Cloudflare Worker deploys (if any)</li>

          <li>Planning history, tasks, agent runs, and documents</li>

        </ul>

        <label className="danger-zone__label" htmlFor="delete-confirm-name">

          Type <strong>{project.name}</strong> to confirm

        </label>

        <input

          id="delete-confirm-name"

          type="text"

          value={deleteConfirmName}

          onChange={(e) => setDeleteConfirmName(e.target.value)}

          autoComplete="off"

          spellCheck={false}

          placeholder={project.name}

        />

        <div className="btn-row" style={{ marginTop: '1rem' }}>

          <button

            type="button"

            className="btn btn--danger"

            onClick={deleteCompany}

            disabled={!deleteNameMatches || deleting}

          >

            {deleting ? 'Deleting…' : 'Delete company'}

          </button>

        </div>

      </PixelCard>

    </>

  );

}

