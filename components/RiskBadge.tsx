import React from 'react';

type Band = 'crit' | 'high' | 'med' | 'low';

/** Bands match the thresholds the report text uses, so the two never disagree. */
export const band = (score: number): { key: Band; label: string } =>
  score > 70 ? { key: 'crit', label: 'Critical' }
  : score > 40 ? { key: 'high', label: 'High' }
  : score > 15 ? { key: 'med', label: 'Moderate' }
  : { key: 'low', label: 'Low' };

const TEXT: Record<Band, string> = {
  crit: 'text-crit', high: 'text-high', med: 'text-med', low: 'text-low',
};
const STROKE: Record<Band, string> = {
  crit: 'stroke-crit', high: 'stroke-high', med: 'stroke-med', low: 'stroke-low',
};

/**
 * The score, as a dial.
 *
 * An arc rather than a coloured pill: the number needs to read at a glance from
 * across a room during a demo, and a filled ring shows magnitude as well as
 * category. The band name sits under the digits so the meaning survives without
 * colour.
 */
export const RiskDial: React.FC<{
  score: number;
  size?: number;
  caption?: string;
  /** No model behind the number: draw an empty dial rather than a confident figure. */
  unscored?: boolean;
}> = ({ score, size = 132, caption, unscored = false }) => {
  const b = band(score);
  const r = (size - 14) / 2;
  const c = 2 * Math.PI * r;
  const pct = unscored ? 0 : Math.max(0, Math.min(100, score)) / 100;

  return (
    <div className="inline-flex flex-col items-center gap-1.5">
      <div className="relative" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={7} className="stroke-line" />
          <circle
            cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={7} strokeLinecap="round"
            className={`${STROKE[b.key]} transition-[stroke-dashoffset] duration-700 ease-out`}
            strokeDasharray={c}
            strokeDashoffset={c * (1 - pct)}
          />
        </svg>
        <div className="absolute inset-0 grid place-items-center">
          <div className="text-center leading-none">
            <div className={`num text-3xl font-semibold ${unscored ? 'text-ink-3' : TEXT[b.key]}`}>
              {unscored ? '—' : Math.round(score)}
            </div>
            <div className="label mt-1.5">{unscored ? 'Unscored' : b.label}</div>
          </div>
        </div>
      </div>
      {caption && <p className="text-2xs text-ink-3">{caption}</p>}
    </div>
  );
};

/** Compact form for table rows: a magnitude bar plus the number. */
const RiskBadge: React.FC<{ score: number }> = ({ score }) => {
  const b = band(score);
  return (
    <span className="inline-flex items-center gap-2.5" title={`${b.label} risk — ${score}/100`}>
      <span className="h-1 w-14 rounded-full bg-line overflow-hidden shrink-0">
        <span
          className={`block h-full rounded-full ${
            { crit: 'bg-crit', high: 'bg-high', med: 'bg-med', low: 'bg-low' }[b.key]
          }`}
          style={{ width: `${Math.max(3, Math.min(100, score))}%` }}
        />
      </span>
      <span className={`num text-sm ${TEXT[b.key]}`}>{score}</span>
      <span className="text-2xs text-ink-3 hidden lg:inline">{b.label}</span>
    </span>
  );
};

export default RiskBadge;

/** Severity chip used by findings. Colour plus the word, never colour alone. */
export const SeverityChip: React.FC<{ severity: string }> = ({ severity }) => {
  const map: Record<string, string> = {
    High: 'border-crit/40 text-crit bg-crit/10',
    Medium: 'border-high/40 text-high bg-high/10',
    Low: 'border-med/40 text-med bg-med/10',
  };
  return <span className={`chip ${map[severity] ?? 'chip-neutral'}`}>{severity}</span>;
};
