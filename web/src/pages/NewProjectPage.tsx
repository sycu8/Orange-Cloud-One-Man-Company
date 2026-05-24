import { FormEvent, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, type FounderInput } from '../api/client';
import { PixelCard } from '../components/PixelCard';
import { PixelOffice } from '../components/PixelOffice';

const empty: FounderInput = {
  productIdea: '',
  targetCustomer: '',
  marketPositioning: '',
  productGoals: '',
  constraints: '',
  preferredTechStack: 'Cloudflare Workers, D1, R2, Queues',
  budgetTime: '',
};

export function NewProjectPage() {
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [input, setInput] = useState<FounderInput>(empty);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const { project } = await api.createProject({ name, founderInput: input });
      navigate(`/projects/${project.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create project');
    } finally {
      setSubmitting(false);
    }
  }

  function field<K extends keyof FounderInput>(key: K, label: string, hint?: string, rows = 3) {
    return (
      <label key={key}>
        {label}
        {hint && <span className="sr-only"> — {hint}</span>}
        <textarea
          value={input[key] ?? ''}
          onChange={(e) => setInput({ ...input, [key]: e.target.value })}
          rows={rows}
          placeholder={hint}
          required={['productIdea', 'targetCustomer', 'marketPositioning', 'productGoals'].includes(
            key,
          )}
        />
      </label>
    );
  }

  return (
    <>
      <div className="office-hero-wrap" style={{ marginBottom: '1rem' }}>
        <PixelOffice activeAgentId="ceo" ambient />
        <p className="office-hero-wrap__status">CEO desk — tell us your vision</p>
      </div>

      <form onSubmit={onSubmit}>
        <PixelCard title="Founder intake form">
          <div className="grid">
            <label>
              Company / project name
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                minLength={3}
                placeholder="e.g. Acme Learning Coach"
              />
            </label>
            {field('productIdea', 'Product idea', 'What are you building?')}
            {field('targetCustomer', 'Target customer', 'Who is it for?')}
            {field('marketPositioning', 'Market positioning', 'How are you different?')}
            {field('productGoals', 'Product goals', 'What does success look like?')}
            {field('constraints', 'Constraints', 'Limits, compliance, must-haves', 2)}
            {field('preferredTechStack', 'Tech stack', 'e.g. Cloudflare Workers', 2)}
            {field('budgetTime', 'Budget & timeline', 'Optional', 2)}
            {error && <p className="error" role="alert">{error}</p>}
            <div className="btn-row">
              <button type="submit" className="btn btn--primary" disabled={submitting}>
                {submitting ? 'Setting up desks…' : 'Launch company'}
              </button>
              <Link to="/" className="btn btn--secondary">
                Back to office
              </Link>
            </div>
          </div>
        </PixelCard>
      </form>
    </>
  );
}
