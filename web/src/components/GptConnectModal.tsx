import { FormEvent, useState } from 'react';
import { api } from '../api/client';

interface GptConnectModalProps {
  open: boolean;
  onClose: () => void;
  onConnected: () => void;
}

export function GptConnectModal({ open, onClose, onConnected }: GptConnectModalProps) {
  const [key, setKey] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!open) return null;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.connectLlm({ apiKey: key });
      setKey('');
      onConnected();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="gpt-modal-title">
      <div className="modal pixel-card">
        <header className="pixel-card__header">
          <h2 id="gpt-modal-title" className="pixel-card__title">
            Power your AI team
          </h2>
          <button type="button" className="modal__close" onClick={onClose} aria-label="Close">
            ×
          </button>
        </header>
        <div className="pixel-card__body">
          <p style={{ marginTop: 0 }}>
            Sign in with OpenAI or paste an API key so your AI team can plan.
          </p>
          <button
            type="button"
            className="btn btn--primary"
            style={{ width: '100%', marginBottom: '1rem' }}
            disabled={busy}
            onClick={() => {
              onClose();
              api.startOpenAiLogin('/start');
            }}
          >
            Sign in with OpenAI
          </button>
          <p style={{ textAlign: 'center', margin: '0 0 1rem', color: 'var(--px-text-muted)' }}>
            or paste a key
          </p>
          <form onSubmit={submit} className="grid">
            <label>
              API key
              <input
                type="password"
                placeholder="sk-..."
                value={key}
                onChange={(e) => setKey(e.target.value)}
                required
                autoFocus
              />
            </label>
            {error && <p className="error">{error}</p>}
            <div className="btn-row">
              <button type="submit" className="btn btn--primary" disabled={busy}>
                {busy ? 'Connecting…' : 'Connect'}
              </button>
              <a
                href="https://platform.openai.com/api-keys"
                target="_blank"
                rel="noreferrer"
                className="btn btn--ghost"
              >
                Get a key
              </a>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
