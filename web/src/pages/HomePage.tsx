import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, type Project } from '../api/client';
import { formatDeployTime } from '../lib/format-time';
import { GptConnectModal } from '../components/GptConnectModal';
import { PixelCard } from '../components/PixelCard';
import { StatusBadge } from '../components/StatusBadge';

export function HomePage() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [gptConnected, setGptConnected] = useState(true);
  const [gptModal, setGptModal] = useState(false);
  const [deployingAll, setDeployingAll] = useState(false);
  const [deployMessage, setDeployMessage] = useState<string | null>(null);
  const [pollDeploy, setPollDeploy] = useState(false);

  const loadProjects = useCallback(() => {
    return api
      .listProjects()
      .then((r) => setProjects(r.projects))
      .catch((e) => setError(e instanceof Error ? e.message : 'Failed to load'));
  }, []);

  useEffect(() => {
    api.getLlmSettings().then((s) => {
      const ok = s.connected && s.keyValid !== false;
      setGptConnected(ok);
      if (!ok) setGptModal(true);
    });
    loadProjects().finally(() => setLoading(false));
  }, [loadProjects]);

  useEffect(() => {
    if (!pollDeploy) return;
    const id = window.setInterval(() => {
      void loadProjects();
    }, 12_000);
    return () => window.clearInterval(id);
  }, [pollDeploy, loadProjects]);

  const readyCount = projects.filter((p) => p.readyForMvpDeploy).length;

  async function deployAllMvps() {
    setDeployingAll(true);
    setError(null);
    setDeployMessage(null);
    try {
      const res = await api.deployAllMvps();
      const parts = [
        `Queued ${res.queuedCount} MVP build${res.queuedCount === 1 ? '' : 's'} (uses all planning artifacts).`,
      ];
      if (res.skippedCount > 0) {
        parts.push(
          `${res.skippedCount} skipped — run lean planning first on those companies.`,
        );
      }
      setDeployMessage(parts.join(' '));
      setPollDeploy(res.queuedCount > 0);
      await loadProjects();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Deploy all failed');
    } finally {
      setDeployingAll(false);
    }
  }

  return (
    <>
      <GptConnectModal
        open={gptModal}
        onClose={() => setGptModal(false)}
        onConnected={() => setGptConnected(true)}
      />

      {!gptConnected && (
        <div className="banner banner--warn">
          <span>Connect GPT to hire your AI team.</span>
          <button type="button" className="btn btn--primary" onClick={() => setGptModal(true)}>
            Connect now
          </button>
        </div>
      )}

      <PixelCard
        title="Your office floor"
        actions={
          <div className="btn-row" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
            {projects.length > 0 && (
              <button
                type="button"
                className="btn btn--secondary"
                disabled={deployingAll || !gptConnected || readyCount === 0}
                onClick={deployAllMvps}
                title={
                  readyCount === 0
                    ? 'Run lean company planning on each project first'
                    : 'Build & deploy a live MVP for every ready company'
                }
              >
                {deployingAll ? 'Queueing…' : `Deploy all MVPs (${readyCount})`}
              </button>
            )}
            <Link to="/start" className="btn btn--primary">
              + New idea
            </Link>
          </div>
        }
      >
        {loading && (
          <p className="empty-state">
            <span className="loading-dots">Booting office systems</span>
          </p>
        )}
        {error && <p className="error">{error}</p>}
        {deployMessage && !error && (
          <p className="wizard-hint" style={{ marginBottom: '1rem' }}>
            {deployMessage}
            {pollDeploy && ' Refreshing live URLs every 12s…'}
          </p>
        )}
        {!loading && !error && projects.length === 0 && (
          <div className="empty-state">
            <div className="empty-state__icon" aria-hidden>
              🏢
            </div>
            <p>No companies yet. Tell your CEO an idea — we’ll handle the rest.</p>
            <Link to="/start" className="btn btn--primary" style={{ marginTop: '1rem' }}>
              Start in 3 easy steps
            </Link>
          </div>
        )}
        {!loading && !error && projects.length > 0 && (
          <ul className="project-list">
            {projects.map((p) => {
              const count = p.artifactCount ?? 0;
              return (
                <li key={p.id}>
                  <div className="project-list__main">
                    <Link to={`/projects/${p.id}`}>{p.name}</Link>
                    <StatusBadge status={p.status} />
                  </div>
                  <div className="project-list__meta wizard-hint">
                  {count > 0 ? (
                    <span>{count} artifacts · {p.artifactFolder ?? `companies/${p.id}/`}</span>
                  ) : (
                      <span>No artifacts — run planning</span>
                    )}
                    {p.mvpUrl && (
                      <>
                        {' · '}
                        <a href={p.mvpUrl} target="_blank" rel="noreferrer">
                          MVP
                        </a>
                        {p.mvpDeployedAt && (
                          <span className="project-list__deploy-time">
                            {' '}
                            ({formatDeployTime(p.mvpDeployedAt)})
                          </span>
                        )}
                      </>
                    )}
                    {p.productionUrl && (
                      <>
                        {' · '}
                        <a href={p.productionUrl} target="_blank" rel="noreferrer">
                          Production
                        </a>
                        {p.productionDeployedAt && (
                          <span className="project-list__deploy-time">
                            {' '}
                            ({formatDeployTime(p.productionDeployedAt)})
                          </span>
                        )}
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </PixelCard>
    </>
  );
}
