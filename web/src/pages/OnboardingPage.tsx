import { FormEvent, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, type FounderInput } from '../api/client';
import { GptConnectModal } from '../components/GptConnectModal';
import { PixelCard } from '../components/PixelCard';
import { PixelOffice } from '../components/PixelOffice';
import {
  IDEA_TEMPLATES,
  randomPlaceholder,
  randomPromptForTemplate,
  randomStarterMessage,
} from '../constants/idea-templates';

type Step = 1 | 2 | 3;

export function OnboardingPage() {
  const navigate = useNavigate();
  const [step, setStep] = useState<Step>(1);
  const [message, setMessage] = useState('');
  const [templateId, setTemplateId] = useState<string | undefined>();
  const [name, setName] = useState('');
  const [founderInput, setFounderInput] = useState<FounderInput | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [gptOpen, setGptOpen] = useState(false);
  const [gptOk, setGptOk] = useState<boolean | null>(null);
  const [placeholder] = useState(() => randomPlaceholder());

  useEffect(() => {
    api.getLlmSettings().then((s) => setGptOk(s.connected)).catch(() => setGptOk(false));
  }, []);

  /** Fresh random starter each visit to step 1. */
  useEffect(() => {
    if (step === 1) {
      setMessage(randomStarterMessage());
      setTemplateId(undefined);
    }
  }, [step]);

  function applyIntakeResult(res: { suggestedName: string; founderInput: FounderInput }) {
    setFounderInput(res.founderInput);
    setName(res.suggestedName);
    setStep(2);
  }

  /** Fast path — always works (no OpenAI call). */
  async function onContinue(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await api.intakeQuick(message, templateId);
      applyIntakeResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not continue');
    } finally {
      setBusy(false);
    }
  }

  /** Optional GPT polish — calls Worker directly (Pages proxy cannot stream long AI yet). */
  async function onAskCeoGpt() {
    if (!gptOk) {
      setGptOpen(true);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await api.intakeChat(message, templateId);
      applyIntakeResult(res);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'CEO could not reach AI. Use Continue, or check GPT in Settings.',
      );
    } finally {
      setBusy(false);
    }
  }

  async function onLaunch() {
    if (!founderInput || !name) return;
    setBusy(true);
    setError(null);
    try {
      const { project } = await api.createProject({ name, founderInput });
      navigate(`/projects/${project.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create company');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <GptConnectModal
        open={gptOpen}
        onClose={() => setGptOpen(false)}
        onConnected={() => setGptOk(true)}
      />

      <div className="wizard-steps" aria-label="Progress">
        {[1, 2, 3].map((n) => (
          <span key={n} className={`wizard-step ${step >= n ? 'wizard-step--done' : ''}`}>
            {n === 1 ? 'Idea' : n === 2 ? 'Review' : 'Launch'}
          </span>
        ))}
      </div>

      <div className="office-hero-wrap" style={{ marginBottom: '1rem' }}>
        <PixelOffice activeAgentId={busy ? 'ceo' : null} />
        {busy && <p className="office-hero-wrap__status loading-dots">Working on your idea</p>}
      </div>

      {step === 1 && (
        <PixelCard title="Tell us your idea">
          <p className="wizard-hint">Write in plain English — like texting a co-founder.</p>

          <div className="template-grid">
            {IDEA_TEMPLATES.map((t) => (
              <button
                key={t.id}
                type="button"
                className={`template-card ${templateId === t.id ? 'template-card--active' : ''}`}
                onClick={() => {
                  setTemplateId(t.id);
                  setMessage(randomPromptForTemplate(t.id));
                }}
              >
                <span className="template-card__emoji">{t.emoji}</span>
                <span className="template-card__title">{t.title}</span>
              </button>
            ))}
          </div>

          <form onSubmit={onContinue} className="grid" style={{ marginTop: '1rem' }}>
            <div className="btn-row" style={{ marginBottom: 0 }}>
              <button
                type="button"
                className="btn btn--ghost"
                disabled={busy}
                onClick={() => {
                  setTemplateId(undefined);
                  setMessage(randomStarterMessage());
                }}
              >
                ↻ New suggestion
              </button>
            </div>
            <label>
              Your message
              <textarea
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                rows={5}
                placeholder={placeholder}
                required
                minLength={10}
                disabled={busy}
              />
            </label>
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <div className="btn-row">
              <button type="submit" className="btn btn--primary" disabled={busy || message.length < 10}>
                {busy ? 'One moment…' : 'Continue →'}
              </button>
              {gptOk && (
                <button
                  type="button"
                  className="btn btn--secondary"
                  disabled={busy || message.length < 10}
                  onClick={onAskCeoGpt}
                >
                  Ask CEO (GPT)
                </button>
              )}
            </div>
            {gptOk === false && (
              <p className="wizard-hint">
                <button type="button" className="btn btn--ghost" onClick={() => setGptOpen(true)}>
                  Connect GPT
                </button>{' '}
                for a smarter CEO rewrite (optional).
              </p>
            )}
          </form>
        </PixelCard>
      )}

      {step === 2 && founderInput && (
        <PixelCard title="Does this look right?">
          <p>
            <strong>Company name:</strong>{' '}
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              style={{ width: '100%', maxWidth: 400 }}
            />
          </p>
          <dl className="review-dl">
            <dt>Product</dt>
            <dd>{founderInput.productIdea}</dd>
            <dt>Customers</dt>
            <dd>{founderInput.targetCustomer}</dd>
            <dt>Goals</dt>
            <dd>{founderInput.productGoals}</dd>
          </dl>
          {error && <p className="error">{error}</p>}
          <div className="btn-row">
            <button type="button" className="btn btn--primary" onClick={() => setStep(3)} disabled={busy}>
              Looks good →
            </button>
            <button type="button" className="btn btn--secondary" onClick={() => setStep(1)}>
              Edit idea
            </button>
          </div>
        </PixelCard>
      )}

      {step === 3 && (
        <PixelCard title="Launch your virtual company">
          <p>Your pixel team will draft a roadmap, tasks, launch plan, and shipping checklist.</p>
          {error && <p className="error">{error}</p>}
          <button type="button" className="btn btn--primary" onClick={onLaunch} disabled={busy}>
            {busy ? 'Opening office…' : 'Open my company →'}
          </button>
        </PixelCard>
      )}

      <p style={{ marginTop: '1rem' }}>
        <Link to="/" className="btn btn--ghost">
          Back to office
        </Link>
      </p>
    </>
  );
}
