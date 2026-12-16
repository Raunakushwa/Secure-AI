import React, { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  ArrowLeft, Download, ShieldCheck, Cpu, CircleOff, AlertCircle, Wrench, Loader2,
} from 'lucide-react';
import { fetchScanById, downloadReport, ApiError } from '../services/api';
import { ScanResult, Issue } from '../types';
import { RiskDial, SeverityChip } from '../components/RiskBadge';
import MediaReport from '../components/MediaReport';

const RAIL: Record<string, string> = {
  High: 'before:bg-crit',
  Medium: 'before:bg-high',
  Low: 'before:bg-med',
};

/**
 * One finding.
 *
 * Ordered the way a person triages: what it is, where it is, why it matters,
 * then the fix. The severity rail on the left lets the eye scan the column and
 * find the reds without reading a word.
 */
const Finding: React.FC<{ issue: Issue }> = ({ issue }) => (
  <article
    className={`relative pl-5 pr-5 py-5 before:absolute before:left-0 before:top-0 before:bottom-0
                before:w-[3px] ${RAIL[issue.severity] ?? 'before:bg-line-strong'}`}
  >
    <div className="flex flex-wrap items-center gap-2.5 mb-2">
      <SeverityChip severity={issue.severity} />
      <h3 className="text-[15px] font-semibold tracking-tight">{issue.type}</h3>
      {issue.ruleId && <span className="num text-2xs text-ink-3">{issue.ruleId}</span>}
      {issue.location && (
        <span className="num text-2xs text-ink-2 ml-auto shrink-0">{issue.location}</span>
      )}
    </div>

    {(issue.cwe || issue.owasp || issue.confidence) && (
      <div className="flex flex-wrap gap-1.5 mb-3">
        {issue.cwe && issue.cwe !== 'n/a' && <span className="chip-neutral">{issue.cwe}</span>}
        {issue.owasp && issue.owasp !== 'n/a' && <span className="chip-neutral">{issue.owasp}</span>}
        {issue.confidence && <span className="chip-neutral">{issue.confidence} confidence</span>}
      </div>
    )}

    <p className="text-sm text-ink-2 leading-relaxed max-w-[68ch]">{issue.description}</p>

    {issue.snippet && (
      <pre className="mt-3 rounded border border-line bg-inset px-3 py-2.5 overflow-x-auto">
        <code className="font-mono text-xs text-ink-2">
          <span className="text-ink-3/60 select-none mr-4 tabular">{issue.line}</span>
          {issue.snippet}
        </code>
      </pre>
    )}

    <div className="mt-3 flex items-start gap-2.5 rounded border border-line bg-raised/60 px-3 py-2.5">
      <Wrench className="w-3.5 h-3.5 text-ink-3 mt-0.5 shrink-0" strokeWidth={1.75} />
      <p className="text-sm text-ink-2 leading-relaxed max-w-[68ch]">{issue.recommendation}</p>
    </div>
  </article>
);

const ScanReport: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const [scan, setScan] = useState<ScanResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    fetchScanById(id)
      .then(setScan)
      .catch((e: ApiError) => setError(e.message))
      .finally(() => setLoading(false));
  }, [id]);

  const handleDownload = async () => {
    if (!scan) return;
    setDownloading(true);
    setError('');
    try {
      await downloadReport(scan._id, `securai-${scan._id.slice(-6)}.pdf`);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'The report could not be downloaded.');
    } finally {
      setDownloading(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl px-5 sm:px-8 py-20 flex items-center gap-2.5 text-ink-3">
        <Loader2 className="w-4 h-4 animate-spin" strokeWidth={2} />
        <span className="text-sm">Loading report…</span>
      </div>
    );
  }

  if (!scan) {
    return (
      <div className="mx-auto max-w-lg px-5 py-24 text-center">
        <CircleOff className="w-8 h-8 text-ink-3 mx-auto mb-4" strokeWidth={1.5} />
        <p className="text-ink-2">{error || 'That scan could not be found.'}</p>
        <Link to="/" className="btn-ghost mt-6">
          Back to console
        </Link>
      </div>
    );
  }

  const isMedia = scan.scanType === 'media';
  const counts = scan.issues.reduce<Record<string, number>>(
    (a, i) => ({ ...a, [i.severity]: (a[i.severity] || 0) + 1 }),
    {}
  );
  const ordered = ['High', 'Medium', 'Low'];
  const issues = [...scan.issues].sort(
    (a, b) => ordered.indexOf(a.severity) - ordered.indexOf(b.severity) || (a.line ?? 0) - (b.line ?? 0)
  );

  return (
    <div className="mx-auto max-w-5xl px-5 sm:px-8 py-8 sm:py-10 animate-fade-up">
      <Link
        to="/"
        className="inline-flex items-center gap-1.5 text-sm text-ink-3 hover:text-ink transition-colors mb-6"
      >
        <ArrowLeft className="w-4 h-4" strokeWidth={1.75} />
        Console
      </Link>

      <header className="flex flex-wrap items-start justify-between gap-6 pb-6 border-b border-line">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5 mb-2">
            <h1 className="text-2xl font-semibold tracking-tight">
              {isMedia ? 'Media authenticity' : 'Code analysis'}
            </h1>
            <span className="num text-2xs text-ink-3">#{scan._id.slice(-6)}</span>
          </div>
          <p className="font-mono text-sm text-ink-2 break-all max-w-[60ch]">{scan.target}</p>
          <p className="mt-1.5 text-2xs text-ink-3">
            {new Date(scan.createdAt).toLocaleString()}
            {scan.linesScanned ? ` · ${scan.linesScanned} lines` : ''}
            {scan.language && scan.language !== 'any' ? ` · ${scan.language}` : ''}
          </p>
        </div>

        <button onClick={handleDownload} disabled={downloading} className="btn-ghost shrink-0">
          {downloading ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={2} />
          ) : (
            <Download className="w-3.5 h-3.5" strokeWidth={1.75} />
          )}
          {downloading ? 'Preparing' : 'Export PDF'}
        </button>
      </header>

      {error && (
        <p role="alert" className="mt-5 flex items-start gap-2 text-sm text-crit">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" strokeWidth={1.75} />
          {error}
        </p>
      )}

      {isMedia ? (
        <div className="mt-8">
          <MediaReport scan={scan} />
        </div>
      ) : (
        <>
          {/* ------------------------------------------------------- summary */}
          <section className="mt-8 grid sm:grid-cols-[auto_1fr] gap-8 items-center">
            <div><RiskDial score={scan.riskScore} /><p className="text-xs text-ink-3 mt-2">Score reflects matched evidence, not proof of safety. Review all findings regardless of score.</p></div>

            <dl className="grid grid-cols-2 sm:grid-cols-4 gap-x-6 gap-y-5">
              {[
                ['Findings', scan.issues.length, null],
                ['High', counts.High ?? 0, (counts.High ?? 0) > 0 ? 'text-crit' : null],
                ['Medium', counts.Medium ?? 0, (counts.Medium ?? 0) > 0 ? 'text-high' : null],
                ['Low', counts.Low ?? 0, (counts.Low ?? 0) > 0 ? 'text-med' : null],
              ].map(([label, value, tone]) => (
                <div key={String(label)}>
                  <dt className="label mb-1.5">{label}</dt>
                  <dd className={`num text-xl font-semibold ${(tone as string) ?? 'text-ink'}`}>
                    {value as number}
                  </dd>
                </div>
              ))}

              <div className="col-span-2 sm:col-span-4 pt-1">
                <dt className="label mb-1.5 flex items-center gap-1.5">
                  <Cpu className="w-3 h-3" strokeWidth={1.75} />
                  Classifier
                </dt>
                <dd className="text-sm text-ink-2">
                  {scan.mlAvailable && scan.mlScore != null ? (
                    <>
                      <span className="num text-ink">{(scan.mlScore * 100).toFixed(1)}%</span>
                      <span className="text-ink-3"> · separate review signal; not included in the score</span>
                    </>
                  ) : (
                    <span className="text-high">
                      Unavailable — scored from rules alone
                    </span>
                  )}
                </dd>
              </div>
            </dl>
          </section>

          {/* ------------------------------------------------------ findings */}
          <section className="mt-10">
            <div className="flex items-baseline justify-between gap-4 mb-3">
              <h2 className="text-lg font-semibold tracking-tight">Findings</h2>
              {issues.length > 0 && (
                <span className="text-2xs text-ink-3">most severe first</span>
              )}
            </div>

            {issues.length === 0 ? (
              <div className="panel px-6 py-14 text-center">
                <ShieldCheck className="w-8 h-8 text-ok mx-auto mb-3" strokeWidth={1.5} />
                <p className="text-ink">No rule matched</p>
                <p className="mt-1.5 text-sm text-ink-3 max-w-md mx-auto leading-relaxed">
                  That is not proof the input is safe — the scanner only reports patterns
                  it has rules for.
                </p>
              </div>
            ) : (
              <div className="panel divide-y divide-line overflow-hidden">
                {issues.map((issue, i) => (
                  <Finding key={`${issue.ruleId}-${issue.line}-${i}`} issue={issue} />
                ))}
              </div>
            )}
          </section>

          {scan.rawInput && (
            <section className="mt-10">
              <h2 className="text-lg font-semibold tracking-tight mb-3">Submitted input</h2>
              <pre className="panel p-4 overflow-auto max-h-80">
                <code className="font-mono text-xs text-ink-2 whitespace-pre-wrap break-all">
                  {scan.rawInput}
                </code>
              </pre>
            </section>
          )}
        </>
      )}
    </div>
  );
};

export default ScanReport;
