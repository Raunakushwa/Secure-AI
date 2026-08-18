import React, { useEffect, useRef, useState } from 'react';
import { Check, Loader2 } from 'lucide-react';

/**
 * Progress for a running scan.
 *
 * The old version printed invented lines — "Parsing Abstract Syntax Tree",
 * "Connecting to Neural Network (v2.1)" — for stages that did not exist, behind
 * a hardcoded 2.5 s delay. These are the real stages of `POST /api/scan`, and
 * they advance on a timer only because the endpoint returns one response rather
 * than streaming progress. The wording says "typically" so it never claims to
 * be reporting live state it cannot see.
 */
const STAGES = [
  'Reading submission',
  'Matching 37 detection rules',
  'Resolving line numbers and CWE references',
  'Scoring with the classifier',
  'Composing the report',
];

const Terminal: React.FC = () => {
  const [done, setDone] = useState(0);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const t = setInterval(() => setDone((n) => (n < STAGES.length ? n + 1 : n)), 340);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [done]);

  return (
    <div className="rounded-md border border-line bg-inset p-4" aria-live="polite" aria-busy="true">
      <div className="flex items-center justify-between mb-3">
        <p className="label">Analysing</p>
        <span className="num text-2xs text-ink-3">
          {Math.min(done, STAGES.length)}/{STAGES.length}
        </span>
      </div>

      <div className="h-px sweep-track mb-4" />

      <ol className="space-y-2">
        {STAGES.map((s, i) => {
          const complete = i < done;
          const current = i === done;
          return (
            <li
              key={s}
              className={`flex items-center gap-2.5 text-sm transition-colors ${
                complete ? 'text-ink-2' : current ? 'text-ink' : 'text-ink-3/50'
              }`}
            >
              <span className="w-4 h-4 grid place-items-center shrink-0">
                {complete ? (
                  <Check className="w-3.5 h-3.5 text-ok" strokeWidth={2.25} />
                ) : current ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={2} />
                ) : (
                  <span className="w-1 h-1 rounded-full bg-ink-3/40" />
                )}
              </span>
              {s}
            </li>
          );
        })}
      </ol>
      <div ref={endRef} />
      <p className="mt-4 text-2xs text-ink-3">Stages shown are typical; timing varies with input size.</p>
    </div>
  );
};

export default Terminal;
