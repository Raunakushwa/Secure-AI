import React, { useEffect, useMemo, useState } from 'react';
import { RefreshCw, AlertCircle, ShieldCheck, ShieldAlert, Layers, Clock } from 'lucide-react';
import ScanForm from '../components/ScanForm';
import ScanList from '../components/ScanList';
import { fetchScans, ApiError } from '../services/api';
import { ScanResult } from '../types';

/** A single figure with its unit and a one-line reading of what it means. */
const Stat: React.FC<{
  icon: React.ElementType;
  label: string;
  value: React.ReactNode;
  unit?: string;
  note?: string;
  tone?: 'neutral' | 'crit' | 'ok';
}> = ({ icon: Icon, label, value, unit, note, tone = 'neutral' }) => (
  <div className="panel p-4">
    <div className="flex items-center gap-2 mb-3">
      <Icon className="w-3.5 h-3.5 text-ink-3" strokeWidth={1.75} />
      <span className="label">{label}</span>
    </div>
    <p className="flex items-baseline gap-1.5">
      <span
        className={`num text-2xl font-semibold ${
          tone === 'crit' ? 'text-crit' : tone === 'ok' ? 'text-ok' : 'text-ink'
        }`}
      >
        {value}
      </span>
      {unit && <span className="text-2xs text-ink-3">{unit}</span>}
    </p>
    {note && <p className="mt-1 text-2xs text-ink-3 leading-relaxed">{note}</p>}
  </div>
);

const Dashboard: React.FC = () => {
  const [scans, setScans] = useState<ScanResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const load = async (quiet = false) => {
    quiet ? setRefreshing(true) : setLoading(true);
    setError('');
    try {
      setScans(await fetchScans());
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not load your scans.');
      setScans([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const stats = useMemo(() => {
    const findings = scans.reduce((a, s) => a + s.issues.length, 0);
    const high = scans.reduce((a, s) => a + s.issues.filter((i) => i.severity === 'High').length, 0);
    const worst = scans.reduce((a, s) => Math.max(a, s.riskScore), 0);
    const categories = new Set(
      scans.filter((s) => s.scanType !== 'media').flatMap((s) => s.issues.map((i) => i.type))
    );
    return { findings, high, worst, categories: categories.size };
  }, [scans]);

  return (
    <div className="mx-auto max-w-6xl px-5 sm:px-8 py-8 sm:py-10">
      <header className="flex flex-wrap items-end justify-between gap-4 pb-6 mb-8 border-b border-line">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Console</h1>
          <p className="mt-1 text-sm text-ink-3">
            {loading
              ? 'Loading…'
              : scans.length === 0
                ? 'Nothing scanned yet.'
                : `${scans.length} scan${scans.length === 1 ? '' : 's'} · ${stats.findings} finding${
                    stats.findings === 1 ? '' : 's'
                  }`}
          </p>
        </div>
        <button
          onClick={() => load(true)}
          disabled={refreshing}
          className="btn-ghost"
          aria-label="Refresh scans"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} strokeWidth={1.75} />
          Refresh
        </button>
      </header>

      <div className="grid lg:grid-cols-[minmax(0,1fr)_300px] gap-8 items-start">
        <div className="space-y-8 min-w-0">
          <ScanForm onScanStart={() => {}} onScanComplete={() => load(true)} />

          <section>
            <div className="flex items-baseline justify-between gap-4 mb-3">
              <h2 className="text-lg font-semibold tracking-tight">History</h2>
              {scans.length > 0 && (
                <span className="text-2xs text-ink-3">newest first</span>
              )}
            </div>

            {error && (
              <p role="alert" className="mb-3 flex items-start gap-2 text-sm text-crit">
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" strokeWidth={1.75} />
                {error}
              </p>
            )}

            {loading ? (
              <div className="panel divide-y divide-line">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="px-5 py-3.5 flex items-center gap-3">
                    <div className="w-7 h-7 rounded bg-raised" />
                    <div className="h-2.5 rounded bg-raised flex-1 max-w-[40%]" />
                    <div className="h-2.5 rounded bg-raised w-16 ml-auto" />
                  </div>
                ))}
              </div>
            ) : (
              <ScanList scans={scans} />
            )}
          </section>
        </div>

        {/* ------------------------------------------------------- right rail */}
        <aside className="space-y-4 lg:sticky lg:top-8">
          <div className="grid grid-cols-2 lg:grid-cols-1 gap-4">
            <Stat
              icon={ShieldAlert}
              label="Highest risk"
              value={stats.worst}
              unit="/ 100"
              note={scans.length ? 'Worst single scan recorded.' : 'No scans yet.'}
              tone={stats.worst > 70 ? 'crit' : 'neutral'}
            />
            <Stat
              icon={ShieldCheck}
              label="High severity"
              value={stats.high}
              unit={stats.high === 1 ? 'finding' : 'findings'}
              note={stats.high ? 'Fix these before anything else.' : 'Nothing high severity found.'}
              tone={stats.high > 0 ? 'crit' : 'ok'}
            />
            <Stat
              icon={Layers}
              label="Rule categories hit"
              value={stats.categories}
              unit="of 15"
              note="Distinct vulnerability classes seen across your code scans."
            />
            <Stat
              icon={Clock}
              label="Last scan"
              value={
                scans[0] ? new Date(scans[0].createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '—'
              }
              note={scans[0] ? new Date(scans[0].createdAt).toLocaleDateString() : 'Run your first scan.'}
            />
          </div>

          <div className="panel p-4">
            <p className="label mb-2">How scoring works</p>
            <p className="text-2xs text-ink-3 leading-relaxed">
              Severity and confidence are weighted, then saturated so twenty findings
              outrank one without pinning the scale. Repeat hits of the same rule
              count less each time. The number is comparable between scans, not an
              absolute measure of danger.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
};

export default Dashboard;
