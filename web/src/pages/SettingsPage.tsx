import { FormEvent, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../api/client';
import { PixelCard } from '../components/PixelCard';
import { PixelOffice } from '../components/PixelOffice';

export function SettingsPage() {
  const [status, setStatus] = useState<{
    connected: boolean;
    keyValid?: boolean;
    model: string;
    provider: string;
  } | null>(null);
  const [apiKey, setApiKey] = useState('');
  const [projectId, setProjectId] = useState('');
  const [organizationId, setOrganizationId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showSaveAnyway, setShowSaveAnyway] = useState(false);
  const [cfToken, setCfToken] = useState('');
  const [cfConnected, setCfConnected] = useState(false);
  const [cursorKey, setCursorKey] = useState('');
  const [cursorConnected, setCursorConnected] = useState(false);
  const [cursorSource, setCursorSource] = useState<string | null>(null);
  const [searchParams, setSearchParams] = useSearchParams();

  useEffect(() => {
    if (searchParams.get('gpt') === 'connected') {
      setMessage('Signed in with OpenAI — your team is ready.');
      setSearchParams({}, { replace: true });
      api
        .getLlmSettings()
        .then((s) =>
          setStatus({
            connected: s.connected,
            keyValid: s.keyValid,
            model: s.model,
            provider: s.provider,
          }),
        )
        .catch(() => undefined);
    }
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    api
      .getLlmSettings()
      .then((s) => {
        setStatus({ connected: s.connected, keyValid: s.keyValid, model: s.model, provider: s.provider });
        if (s.projectId) setProjectId(s.projectId);
        if (s.organizationId) setOrganizationId(s.organizationId);
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Failed to load'));
    api.getCloudflareSettings().then((s) => setCfConnected(s.connected)).catch(() => setCfConnected(false));
    api
      .getCursorSettings()
      .then((s) => {
        setCursorConnected(s.connected && s.keyValid !== false);
        setCursorSource(s.source ?? null);
      })
      .catch(() => setCursorConnected(false));
  }, []);

  async function connect(opts: { skipVerify?: boolean }) {
    setBusy(true);
    setError(null);
    setMessage(null);
    setShowSaveAnyway(false);
    try {
      const res = await api.connectLlm({
        apiKey,
        projectId: projectId || undefined,
        organizationId: organizationId || undefined,
        skipVerify: opts.skipVerify,
      });
      setStatus({
        connected: true,
        keyValid: res.keyValid !== false,
        model: res.model,
        provider: 'openai',
      });
      setApiKey('');
      setMessage(
        res.warning ?? 'GPT connected — all agents will use your account.',
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Connection failed';
      setError(msg);
      if (
        msg.toLowerCase().includes('denied') ||
        msg.toLowerCase().includes('billing') ||
        msg.toLowerCase().includes('403')
      ) {
        setShowSaveAnyway(true);
      }
    } finally {
      setBusy(false);
    }
  }

  async function onConnect(e: FormEvent) {
    e.preventDefault();
    await connect({ skipVerify: false });
  }

  async function onTest() {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const res = await api.testLlm();
      setStatus((s) => (s ? { ...s, keyValid: true } : s));
      setMessage(`Connection OK — model ${res.model}`);
      setShowSaveAnyway(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Test failed');
    } finally {
      setBusy(false);
    }
  }

  async function onDisconnect() {
    setBusy(true);
    setError(null);
    try {
      await api.disconnectLlm();
      setStatus((s) => (s ? { ...s, connected: false, keyValid: false } : null));
      setMessage('Disconnected.');
      setShowSaveAnyway(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="office-hero-wrap" style={{ marginBottom: '1rem' }}>
        <PixelOffice activeAgentId={status?.connected ? 'ceo' : null} />
        <p className="office-hero-wrap__status">
          {status?.connected ? 'HQ linked to OpenAI' : 'Connect GPT to power the team'}
        </p>
      </div>

      <PixelCard title="GPT / OpenAI account">
        <p style={{ marginTop: 0, color: 'var(--px-text-muted)' }}>
          Sign in with your ChatGPT / OpenAI account (recommended), or paste an API key manually.
          API calls go through <strong>Cloudflare AI Gateway</strong> (not direct from Workers to
          OpenAI), which often fixes 403 blocks.
        </p>

        <div className="btn-row" style={{ marginBottom: '1rem' }}>
          <button
            type="button"
            className="btn btn--primary"
            disabled={busy}
            onClick={() => api.startOpenAiLogin('/settings')}
          >
            Sign in with OpenAI
          </button>
          {status?.connected && (
            <>
              <button type="button" className="btn btn--secondary" onClick={onTest} disabled={busy}>
                Test
              </button>
              <button type="button" className="btn btn--ghost" onClick={onDisconnect} disabled={busy}>
                Disconnect
              </button>
            </>
          )}
        </div>

        {message && <p style={{ color: 'var(--px-success)' }}>{message}</p>}
        {error && <p className="error">{error}</p>}

        {status && (
          <p>
            Status:{' '}
            <span
              className={`badge ${
                status.connected && status.keyValid !== false
                  ? 'badge--completed'
                  : 'badge--failed'
              }`}
            >
              {status.connected && status.keyValid !== false
                ? 'Connected'
                : status.connected
                  ? 'Needs fix'
                  : 'Not connected'}
            </span>
          </p>
        )}

        <details style={{ color: 'var(--px-text-muted)', marginTop: '1rem' }}>
          <summary style={{ cursor: 'pointer', marginBottom: '0.75rem' }}>
            Or paste an API key manually
          </summary>

        {status?.connected && status.keyValid === false && (
          <p className="error" style={{ marginBottom: '1rem' }}>
            Key is saved but OpenAI still returns 403. Fix billing, add Project ID, or create a new
            key at{' '}
            <a href="https://platform.openai.com/api-keys" target="_blank" rel="noreferrer">
              platform.openai.com
            </a>
            .
          </p>
        )}

        <form onSubmit={onConnect} className="grid" style={{ marginTop: '1rem' }}>
          <label>
            OpenAI API key
            <input
              type="password"
              autoComplete="off"
              placeholder="sk-proj-... or sk-..."
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              required
              minLength={20}
            />
          </label>
          <label>
            Project ID <span style={{ fontWeight: 'normal' }}>(optional, for sk-proj keys)</span>
            <input
              type="text"
              autoComplete="off"
              placeholder="proj_..."
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
            />
          </label>
          <label>
            Organization ID <span style={{ fontWeight: 'normal' }}>(optional)</span>
            <input
              type="text"
              autoComplete="off"
              placeholder="org_..."
              value={organizationId}
              onChange={(e) => setOrganizationId(e.target.value)}
            />
          </label>
          <div className="btn-row">
            <button type="submit" className="btn btn--secondary" disabled={busy}>
              {busy ? 'Connecting…' : 'Save API key'}
            </button>
          </div>
        </form>

        {showSaveAnyway && apiKey.length >= 20 && (
          <div className="btn-row" style={{ marginTop: '0.75rem' }}>
            <button
              type="button"
              className="btn btn--secondary"
              disabled={busy}
              onClick={() => connect({ skipVerify: true })}
            >
              Save key without test
            </button>
            <span style={{ fontSize: '0.95rem', color: 'var(--px-text-muted)' }}>
              Use if billing is OK but verify fails. Then click Test.
            </span>
          </div>
        )}

        </details>

        <details style={{ marginTop: '1.25rem', color: 'var(--px-text-muted)' }}>
          <summary style={{ cursor: 'pointer' }}>Still 403 from OpenAI?</summary>
          <ol style={{ margin: '0.75rem 0 0', paddingLeft: '1.25rem', lineHeight: 1.6 }}>
            <li>
              <a href="https://platform.openai.com/settings/organization/billing" target="_blank" rel="noreferrer">
                Billing
              </a>{' '}
              — payment method + credits required.
            </li>
            <li>
              Project ID must match the project that owns your <strong>sk-proj-</strong> key.
            </li>
            <li>Create a new unrestricted key at{' '}
              <a href="https://platform.openai.com/api-keys" target="_blank" rel="noreferrer">
                API keys
              </a>.
            </li>
          </ol>
        </details>
      </PixelCard>

      <PixelCard title="Cloudflare account (MVP deploy)">
        <p style={{ marginTop: 0, color: 'var(--px-text-muted)' }}>
          Deploys a live MVP Worker to your Cloudflare account when planning completes or when you
          click Deploy MVP.
        </p>
        <p>
          Status:{' '}
          <span className={`badge ${cfConnected ? 'badge--completed' : 'badge--failed'}`}>
            {cfConnected ? 'Connected' : 'Not connected'}
          </span>
        </p>
        <form
          className="grid"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            try {
              await api.connectCloudflare(cfToken);
              setCfConnected(true);
              setCfToken('');
              setMessage('Cloudflare connected — MVP deploy enabled.');
            } catch (err) {
              setError(err instanceof Error ? err.message : 'Failed');
            } finally {
              setBusy(false);
            }
          }}
        >
          <label>
            Cloudflare API token
            <input
              type="password"
              value={cfToken}
              onChange={(e) => setCfToken(e.target.value)}
              placeholder="Paste API token"
              required
            />
          </label>
          <button type="submit" className="btn btn--primary" disabled={busy}>
            Connect Cloudflare
          </button>
        </form>
      </PixelCard>

      <PixelCard title="Cursor account (deploy)">
        <p style={{ marginTop: 0, color: 'var(--px-text-muted)' }}>
          MVP and production deploys launch a Cursor Cloud Agent using your API key. Generate one at{' '}
          <a href="https://cursor.com/dashboard/integrations" target="_blank" rel="noreferrer">
            Cursor Dashboard → Integrations
          </a>
          .
        </p>
        <p>
          Status:{' '}
          <span className={`badge ${cursorConnected ? 'badge--completed' : 'badge--failed'}`}>
            {cursorConnected ? 'Connected' : 'Not connected'}
          </span>
          {cursorSource && cursorConnected && (
            <span style={{ marginLeft: '0.5rem', color: 'var(--px-text-muted)', fontSize: '0.9rem' }}>
              ({cursorSource})
            </span>
          )}
        </p>
        <form
          className="grid"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError(null);
            setMessage(null);
            try {
              await api.connectCursor(cursorKey);
              setCursorConnected(true);
              setCursorKey('');
              setMessage('Cursor connected — deploy buttons will launch Cloud Agents.');
            } catch (err) {
              setError(err instanceof Error ? err.message : 'Failed');
            } finally {
              setBusy(false);
            }
          }}
        >
          <label>
            Cursor API key
            <input
              type="password"
              value={cursorKey}
              onChange={(e) => setCursorKey(e.target.value)}
              placeholder="Paste API key from Cursor Integrations"
              required
              minLength={20}
            />
          </label>
          <div className="btn-row">
            <button type="submit" className="btn btn--primary" disabled={busy}>
              Connect Cursor
            </button>
            {cursorConnected && (
              <button
                type="button"
                className="btn btn--ghost"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    const res = await api.disconnectCursor();
                    setCursorConnected(res.connected);
                    setMessage(res.warning ?? 'Cursor key cleared from workspace.');
                  } catch (err) {
                    setError(err instanceof Error ? err.message : 'Failed');
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Disconnect
              </button>
            )}
          </div>
        </form>
      </PixelCard>

      <Link to="/" className="btn btn--secondary">
        Back to office
      </Link>
    </>
  );
}
