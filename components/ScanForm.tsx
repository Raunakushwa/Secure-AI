import React, { useState } from 'react';
import { Globe, Code2, Clapperboard, AlertCircle, ArrowRight } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { createScan, ApiError } from '../services/api';
import MediaScanForm from './MediaScanForm';
import Terminal from './Terminal';

type Mode = 'url' | 'code' | 'media';

const MODES: { id: Mode; label: string; icon: React.ElementType; hint: string }[] = [
  { id: 'code', label: 'Code', icon: Code2, hint: '37 rules · CWE and OWASP mapped' },
  { id: 'url', label: 'URL', icon: Globe, hint: 'fetches and inspects the response' },
  { id: 'media', label: 'Media', icon: Clapperboard, hint: 'image or video authenticity' },
];

const SAMPLE = `const id = req.query.id;
db.query("SELECT * FROM users WHERE id=" + id);
el.innerHTML = req.query.name;
const API_KEY = "a7Fq2xR9mZ0pL4vT8kD3";`;

const ScanForm: React.FC<{ onScanStart: () => void; onScanComplete: () => void }> = ({
  onScanComplete,
}) => {
  const [mode, setMode] = useState<Mode>('code');
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim()) return;
    setLoading(true);
    setError('');
    try {
      const result = await createScan(
        mode === 'url' ? { inputType: 'url', url: input } : { inputType: 'code', code: input }
      );
      onScanComplete();
      navigate(`/scans/${result._id}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'The scan could not be started.');
      setLoading(false);
    }
  };

  const active = MODES.find((m) => m.id === mode)!;

  return (
    <section className="panel shadow-panel overflow-hidden">
      {/* Mode switch — a segmented control, so the three analyzers read as one
          instrument with three inputs rather than three separate tools. */}
      <div className="flex items-stretch border-b border-line" role="tablist" aria-label="Scan type">
        {MODES.map((m) => {
          const on = m.id === mode;
          return (
            <button
              key={m.id}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => {
                setMode(m.id);
                setError('');
              }}
              className={`relative flex-1 flex items-center justify-center gap-2 px-4 py-3 text-sm
                          transition-colors ${
                            on ? 'text-ink bg-raised' : 'text-ink-3 hover:text-ink-2 hover:bg-raised/40'
                          }`}
            >
              <m.icon className="w-4 h-4" strokeWidth={1.75} />
              {m.label}
              {on && <span className="absolute inset-x-0 -bottom-px h-px bg-ink" />}
            </button>
          );
        })}
      </div>

      {mode === 'media' ? (
        <MediaScanForm onScanComplete={onScanComplete} />
      ) : loading ? (
        <div className="p-5">
          <Terminal />
        </div>
      ) : (
        <form onSubmit={submit} className="p-5">
          <div className="flex items-baseline justify-between gap-4 mb-2.5">
            <label htmlFor="scan-input" className="label">
              {mode === 'url' ? 'Target URL' : 'Source snippet'}
            </label>
            <span className="text-2xs text-ink-3">{active.hint}</span>
          </div>

          {mode === 'url' ? (
            <input
              id="scan-input"
              type="url"
              inputMode="url"
              placeholder="https://example.com"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              className="field font-mono text-sm"
              required
            />
          ) : (
            <div className="relative">
              <textarea
                id="scan-input"
                placeholder="Paste code to analyse…"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                rows={8}
                spellCheck={false}
                className="field font-mono text-xs leading-relaxed resize-y min-h-[9rem]"
                required
              />
              {!input && (
                <button
                  type="button"
                  onClick={() => setInput(SAMPLE)}
                  className="absolute bottom-3 right-3 btn-ghost text-2xs px-2 py-1"
                >
                  Use a sample
                </button>
              )}
            </div>
          )}

          {error && (
            <p role="alert" className="mt-3 flex items-start gap-2 text-sm text-crit">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" strokeWidth={1.75} />
              {error}
            </p>
          )}

          <div className="flex items-center justify-between gap-4 mt-4">
            <p className="text-2xs text-ink-3 max-w-sm leading-relaxed">
              {mode === 'url'
                ? 'Private, loopback and link-local addresses are refused.'
                : 'Analysed in memory. Only findings are stored, never the full file.'}
            </p>
            <button type="submit" disabled={!input.trim()} className="btn-primary group">
              Run analysis
              <ArrowRight
                className="w-4 h-4 transition-transform group-hover:translate-x-0.5"
                strokeWidth={2}
              />
            </button>
          </div>
        </form>
      )}
    </section>
  );
};

export default ScanForm;
