import React from 'react';
import {
  ResponsiveContainer, AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ReferenceLine, Dot,
} from 'recharts';
import {
  ShieldAlert, ShieldCheck, HelpCircle, Cpu, Fingerprint, Film, Image as ImageIcon,
  Users, Clock, Info, AlertTriangle,
} from 'lucide-react';
import { ScanResult, ForensicSignal, FrameScore } from '../types';
import { RiskDial } from './RiskBadge';

/** Frames at or above this fused score are called out individually. */
const FRAME_ALERT = 0.6;

const verdictTone = (verdict: string) => {
  const v = verdict.toLowerCase();
  if (v.includes('likely manipulated')) return { cls: 'text-crit', ring: 'border-crit/40 bg-crit/[0.07]', Icon: ShieldAlert };
  if (v.includes('possibly')) return { cls: 'text-high', ring: 'border-high/40 bg-high/[0.07]', Icon: ShieldAlert };
  if (v.includes('authentic')) return { cls: 'text-ok', ring: 'border-ok/40 bg-ok/[0.07]', Icon: ShieldCheck };
  return { cls: 'text-ink-2', ring: 'border-line bg-raised/60', Icon: HelpCircle };
};

const pct = (n: number | null | undefined) =>
  n === null || n === undefined ? '—' : `${(n * 100).toFixed(1)}%`;

const FrameTooltip: React.FC<any> = ({ active, payload }) => {
  if (!active || !payload?.length) return null;
  const f = payload[0].payload as FrameScore & { t: number };
  return (
    <div className="rounded border border-line-strong bg-panel px-3 py-2 shadow-pop">
      <p className="num text-2xs text-ink-3 mb-1.5">
        frame {f.index} · {f.timestamp.toFixed(2)}s
      </p>
      <p className="text-sm text-ink num">{pct(f.score)}</p>
      <p className="text-2xs text-ink-3 mt-1">
        model {pct(f.modelScore)} · forensic {pct(f.forensicScore)}
      </p>
      <p className="text-2xs text-ink-3">{f.facesFound ? 'face detected' : 'whole frame scored'}</p>
    </div>
  );
};

const SignalRow: React.FC<{ s: ForensicSignal }> = ({ s }) => {
  const strong = s.score >= 0.6;
  return (
    <div className="px-5 py-3.5">
      <div className="flex items-baseline justify-between gap-4 mb-2">
        <div className="flex items-baseline gap-2.5 min-w-0">
          <span className="text-sm text-ink truncate">{s.title}</span>
          <span className="num text-2xs text-ink-3">{s.key}</span>
        </div>
        <span className={`num text-sm shrink-0 ${strong ? 'text-high' : 'text-ink-3'}`}>
          {(s.score * 100).toFixed(0)}%
        </span>
      </div>
      <div className="h-1 rounded-full bg-line overflow-hidden mb-2">
        <div
          className={`h-full rounded-full ${strong ? 'bg-high' : 'bg-ink-3/60'}`}
          style={{ width: `${Math.round(s.score * 100)}%` }}
        />
      </div>
      <p className="text-2xs text-ink-3 leading-relaxed max-w-[72ch]">{s.detail}</p>
    </div>
  );
};

const MediaReport: React.FC<{ scan: ScanResult }> = ({ scan }) => {
  const { cls, ring, Icon } = verdictTone(scan.verdict || 'Inconclusive');
  const frames = scan.frames ?? [];
  const isVideo = scan.media?.mediaType === 'video';
  const chartData = frames.map((f) => ({ ...f, t: Number(f.timestamp.toFixed(2)) }));
  const flagged = frames.filter((f) => f.score >= FRAME_ALERT);

  const facts = scan.media
    ? [
        {
          icon: isVideo ? Film : ImageIcon,
          label: 'File',
          value: isVideo ? 'Video' : 'Image',
          sub: `${(scan.media.sizeBytes / 1048576).toFixed(2)} MB`,
        },
        {
          icon: Users,
          label: 'Faces',
          value: String(scan.media.facesDetected ?? 0),
          sub: scan.media.facesDetected ? 'largest scored' : 'whole frame scored',
        },
        isVideo
          ? {
              icon: Clock,
              label: 'Duration',
              value: scan.media.durationSeconds ? `${scan.media.durationSeconds.toFixed(1)}s` : '—',
              sub: `${scan.media.framesSampled ?? 0} frames sampled`,
            }
          : {
              icon: ImageIcon,
              label: 'Dimensions',
              value: scan.media.width ? `${scan.media.width}×${scan.media.height}` : '—',
              sub: scan.media.mimetype,
            },
        {
          icon: Info,
          label: 'Flagged',
          value: String(flagged.length),
          sub: isVideo ? `of ${frames.length} frames` : 'single image',
        },
      ]
    : [];

  return (
    <div className="space-y-10">
      {/* ------------------------------------------------- no model: say so loudly */}
      {!scan.mlAvailable && (
        <section role="alert" className="rounded-lg border border-high/50 bg-high/10 p-5">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-high shrink-0 mt-0.5" strokeWidth={1.75} />
            <div className="min-w-0">
              <h2 className="text-base font-semibold tracking-tight text-high">
                No trained model loaded — this is not a detection
              </h2>
              <p className="mt-2 text-sm text-ink-2 leading-relaxed max-w-[70ch]">
                The classifier weights are missing, so only the forensic signals ran. On the
                held-out set those score <span className="num">AUC 0.58</span> — near chance
                once media has been re-encoded, which covers nearly everything people share.
                Authentic and manipulated files land on similar numbers here, so comparing two
                scans tells you nothing.
              </p>
              <p className="mt-2 text-sm text-ink-2 leading-relaxed">
                Run{' '}
                <code className="font-mono text-2xs rounded border border-line bg-inset px-1.5 py-0.5">
                  ./start train
                </code>{' '}
                to train the model, then scan again.
              </p>
            </div>
          </div>
        </section>
      )}

      {/* ------------------------------------------------------------ verdict */}
      <section className={`rounded-lg border ${ring} p-6`}>
        <div className="grid sm:grid-cols-[auto_1fr] gap-7 items-center">
          <RiskDial score={scan.riskScore} size={124} unscored={!scan.mlAvailable} />

          <div className="min-w-0">
            <div className="flex items-center gap-2.5 mb-1.5">
              <Icon className={`w-5 h-5 shrink-0 ${cls}`} strokeWidth={1.75} />
              <h2 className={`text-xl font-semibold tracking-tight ${cls}`}>{scan.verdict}</h2>
            </div>
            <p className="text-sm text-ink-3">
              {scan.confidence} confidence
              {isVideo && ' · 80th percentile across sampled frames'}
            </p>

            <dl className="mt-5 grid grid-cols-2 gap-x-8 gap-y-4 max-w-md">
              <div>
                <dt className="label mb-1.5 flex items-center gap-1.5">
                  <Cpu className="w-3 h-3" strokeWidth={1.75} />
                  Model
                </dt>
                <dd className="num text-lg text-ink">{scan.mlAvailable ? pct(scan.mlScore) : 'n/a'}</dd>
                <dd className="text-2xs text-ink-3">
                  {isVideo ? 'mean across frames' : 'drives the score'}
                </dd>
              </div>
              <div>
                <dt className="label mb-1.5 flex items-center gap-1.5">
                  <Fingerprint className="w-3 h-3" strokeWidth={1.75} />
                  Forensics
                </dt>
                <dd className="num text-lg text-ink-2">{pct(scan.forensicScore)}</dd>
                <dd className="text-2xs text-ink-3">evidence only, no weight</dd>
              </div>
            </dl>
          </div>
        </div>
      </section>

      {/* -------------------------------------------------------------- facts */}
      {facts.length > 0 && (
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {facts.map((f, i) => (
            <div key={i} className="panel p-4">
              <div className="flex items-center gap-2 mb-2.5">
                <f.icon className="w-3.5 h-3.5 text-ink-3" strokeWidth={1.75} />
                <span className="label">{f.label}</span>
              </div>
              <p className="num text-lg text-ink truncate">{f.value}</p>
              <p className="text-2xs text-ink-3 truncate">{f.sub}</p>
            </div>
          ))}
        </section>
      )}

      {/* ----------------------------------------------------------- timeline */}
      {isVideo && chartData.length > 1 && (
        <section className="panel overflow-hidden">
          <div className="panel-head">
            <div>
              <h3 className="text-[15px] font-semibold tracking-tight">Score per sampled frame</h3>
              <p className="mt-1 text-2xs text-ink-3 max-w-[70ch] leading-relaxed">
                Frames at or above {FRAME_ALERT * 100}% are marked. The verdict uses the
                80th percentile, so a few bad frames are not averaged away and a lone
                outlier does not convict.
              </p>
            </div>
          </div>
          {/* Explicit pixel height rather than height="100%": ResponsiveContainer
              measures its parent, and any moment the parent computes to zero -
              a viewport resize, a print or full-page capture - renders an empty
              chart. Width still flexes. */}
          <div className="w-full px-2 pt-4 pb-2">
            <ResponsiveContainer width="100%" height={216}>
              <AreaChart data={chartData} margin={{ top: 6, right: 58, bottom: 4, left: -18 }}>
                <defs>
                  <linearGradient id="frameFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#A7B5B2" stopOpacity={0.22} />
                    <stop offset="100%" stopColor="#A7B5B2" stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="#222B29" vertical={false} />
                <XAxis
                  dataKey="t"
                  tick={{ fill: '#7A8885', fontSize: 11 }}
                  tickLine={false}
                  axisLine={{ stroke: '#222B29' }}
                  tickFormatter={(v) => `${v}s`}
                  interval="preserveStartEnd"
                  minTickGap={36}
                />
                <YAxis
                  domain={[0, 1]}
                  tick={{ fill: '#7A8885', fontSize: 11 }}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(v) => `${Math.round(v * 100)}%`}
                />
                <ReferenceLine
                  y={FRAME_ALERT}
                  stroke="#2F3B39"
                  strokeDasharray="3 3"
                  label={{ value: 'review', position: 'right', fill: '#7A8885', fontSize: 10 }}
                />
                <Tooltip content={<FrameTooltip />} cursor={{ stroke: '#2F3B39', strokeWidth: 1 }} />
                <Area
                  type="monotone"
                  dataKey="score"
                  stroke="#A7B5B2"
                  strokeWidth={1.75}
                  fill="url(#frameFill)"
                  /* A chart that redraws itself on every measure is noise, and it
                     replays on any resize. The data is static; show it. */
                  isAnimationActive={false}
                  dot={(p: any) =>
                    p.payload.score >= FRAME_ALERT ? (
                      <Dot key={p.key} cx={p.cx} cy={p.cy} r={3.5} fill="#F2635A" stroke="#111614" strokeWidth={2} />
                    ) : (
                      <React.Fragment key={p.key} />
                    )
                  }
                  activeDot={{ r: 4.5, fill: '#E9EFED', stroke: '#111614', strokeWidth: 2 }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}

      {/* ----------------------------------------------------------- heatmaps */}
      {!!scan.heatmaps?.length && (
        <section className="panel overflow-hidden">
          <div className="panel-head">
            <div>
              <h3 className="text-[15px] font-semibold tracking-tight">Where the model objected</h3>
              <p className="mt-1 text-2xs text-ink-3 max-w-[70ch] leading-relaxed">
                {scan.heatmaps[0].method === 'grad-cam'
                  ? 'Grad-CAM over the final convolutional block — brighter regions pushed the score up.'
                  : 'Compression residual — brighter regions recompress differently from their surroundings.'}
              </p>
            </div>
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 p-5">
            {scan.heatmaps.map((h, i) => (
              <figure key={i} className="rounded border border-line overflow-hidden bg-inset">
                <img src={h.overlay} alt={`${h.label} heat map`} className="w-full block" />
                <figcaption className="flex items-center justify-between gap-2 px-2.5 py-2">
                  <span className="text-2xs text-ink-3 truncate">{h.label}</span>
                  {h.score !== null && <span className="num text-2xs text-ink-2">{pct(h.score)}</span>}
                </figcaption>
              </figure>
            ))}
          </div>
        </section>
      )}

      {/* ------------------------------------------------------------ signals */}
      {!!scan.signals?.length && (
        <section className="panel overflow-hidden">
          <div className="panel-head">
            <div>
              <h3 className="text-[15px] font-semibold tracking-tight">Forensic signals</h3>
              <p className="mt-1 text-2xs text-ink-3 max-w-[70ch] leading-relaxed">
                Deterministic measurements, independent of the model
                {isVideo ? ', taken from the most suspicious frame.' : '.'} Measured at
                chance on re-encoded media, so they carry no weight in the score — but a
                decisive one, such as metadata naming a generation tool, can override it.
              </p>
            </div>
          </div>
          <div className="divide-y divide-line">
            {scan.signals.map((s) => (
              <SignalRow key={s.key} s={s} />
            ))}
          </div>
        </section>
      )}

      {/* -------------------------------------------------------- limitations */}
      <section className="rounded-lg border border-line bg-raised/40 p-5">
        <h3 className="label mb-3">How to read this</h3>
        <ul className="space-y-2 text-sm text-ink-3 leading-relaxed max-w-[76ch]">
          {[
            'An indicator for human review, not proof. Never act on it alone.',
            'Forensic signals depend on compression history and sensor noise. Anything that has passed through a platform arrives laundered and shows little signal, authentic or not.',
            'The model was trained on synthesised faces, not face swaps. Accuracy drops on faces, lighting and generators unlike its training data — that gap is the central open problem in this field, not a defect of this build.',
            'A false accusation is far more damaging than a missed fake. The thresholds lean toward inconclusive on purpose.',
          ].map((t) => (
            <li key={t} className="flex gap-2.5">
              <span className="mt-[0.55rem] h-px w-3 bg-line-strong shrink-0" />
              {t}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
};

export default MediaReport;
