import React, { useEffect, useState } from 'react';
import { Outlet, Link, useLocation } from 'react-router-dom';
import { LayoutGrid, LogOut, Activity, Database, Cpu, ScanFace, ShieldHalf } from 'lucide-react';
import { useAuth } from '../App';
import { fetchHealth, USE_MOCKS } from '../services/api';
import { HealthReport, ServiceState } from '../types';

/**
 * A status row that tells the truth.
 *
 * The dot is not the only signal — the word beside it says the same thing — so
 * the state survives colour blindness and a greyscale print of the report.
 */
const StatusRow: React.FC<{ icon: React.ReactNode; label: string; state?: ServiceState }> = ({
  icon,
  label,
  state,
}) => {
  const unknown = state === undefined;
  const up = state?.up;
  return (
    <div className="flex items-center justify-between gap-3 py-1.5 group" title={state?.detail}>
      <span className="flex items-center gap-2.5 text-sm text-ink-3 group-hover:text-ink-2 transition-colors">
        <span className="text-ink-3/70">{icon}</span>
        {label}
      </span>
      <span className="flex items-center gap-1.5">
        <span
          className={`h-1.5 w-1.5 rounded-full ${
            unknown ? 'bg-ink-3/40' : up ? 'bg-ok' : 'bg-crit'
          }`}
        />
        <span
          className={`font-mono text-2xs uppercase tracking-[0.1em] ${
            unknown ? 'text-ink-3/60' : up ? 'text-ok' : 'text-crit'
          }`}
        >
          {unknown ? '····' : up ? 'up' : 'down'}
        </span>
      </span>
    </div>
  );
};

const Layout: React.FC = () => {
  const { logout, user } = useAuth();
  const location = useLocation();
  const [health, setHealth] = useState<HealthReport | null>(null);

  useEffect(() => {
    let alive = true;
    const load = () => fetchHealth().then((h) => alive && setHealth(h));
    load();
    const t = setInterval(load, 15000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);

  const onDashboard = location.pathname === '/';
  const s = health?.services;

  return (
    <div className="min-h-screen bg-ground text-ink flex">
      {/* ----------------------------------------------------------- sidebar */}
      <aside className="hidden md:flex w-[248px] shrink-0 flex-col border-r border-line bg-panel/60 sticky top-0 h-screen">
        <div className="px-5 h-16 flex items-center gap-2.5 border-b border-line">
          <ShieldHalf className="w-[18px] h-[18px] text-ink" strokeWidth={1.75} />
          <span className="text-[15px] font-semibold tracking-tight">
            Secur<span className="text-ink-3">AI</span>
          </span>
        </div>

        <nav className="p-3">
          <Link
            to="/"
            aria-current={onDashboard ? 'page' : undefined}
            className={`flex items-center gap-2.5 px-3 py-2 rounded text-sm transition-colors ${
              onDashboard
                ? 'bg-raised text-ink border border-line'
                : 'text-ink-3 hover:text-ink hover:bg-raised/60 border border-transparent'
            }`}
          >
            <LayoutGrid className="w-4 h-4" strokeWidth={1.75} />
            Console
          </Link>
        </nav>

        <div className="px-5 pt-4 mt-1 border-t border-line">
          <p className="label mb-1">Services</p>
          <StatusRow icon={<Activity className="w-3.5 h-3.5" strokeWidth={1.75} />} label="API" state={s?.api} />
          <StatusRow icon={<Database className="w-3.5 h-3.5" strokeWidth={1.75} />} label="Database" state={s?.database} />
          <StatusRow icon={<Cpu className="w-3.5 h-3.5" strokeWidth={1.75} />} label="Code model" state={s?.mlService} />
          <StatusRow icon={<ScanFace className="w-3.5 h-3.5" strokeWidth={1.75} />} label="Media model" state={s?.deepfakeService} />

          {s?.deepfakeService?.detail && (
            <p className="mt-2 text-2xs text-ink-3/80 leading-relaxed font-mono">
              {s.deepfakeService.detail}
            </p>
          )}
        </div>

        {USE_MOCKS && (
          <div className="mx-5 mt-4 rounded border border-high/40 bg-high/10 px-3 py-2">
            <p className="text-2xs text-high leading-relaxed">
              Demo mode — every figure on screen is fabricated.
            </p>
          </div>
        )}

        <div className="mt-auto p-3 border-t border-line">
          <div className="flex items-center gap-2.5 px-2 py-2">
            <div className="w-7 h-7 rounded bg-raised border border-line grid place-items-center font-mono text-xs text-ink-2">
              {user?.email?.[0]?.toUpperCase() ?? '?'}
            </div>
            <p className="text-xs text-ink-2 truncate flex-1" title={user?.email}>
              {user?.email}
            </p>
          </div>
          <button
            onClick={logout}
            className="w-full mt-1 flex items-center gap-2.5 px-3 py-2 rounded text-sm text-ink-3
                       hover:text-crit hover:bg-crit/10 transition-colors"
          >
            <LogOut className="w-4 h-4" strokeWidth={1.75} />
            Sign out
          </button>
        </div>
      </aside>

      {/* -------------------------------------------------------- mobile bar */}
      <header className="md:hidden fixed inset-x-0 top-0 z-20 h-14 px-4 flex items-center justify-between border-b border-line bg-panel/90 backdrop-blur">
        <Link to="/" className="flex items-center gap-2">
          <ShieldHalf className="w-[18px] h-[18px]" strokeWidth={1.75} />
          <span className="font-semibold tracking-tight">
            Secur<span className="text-ink-3">AI</span>
          </span>
        </Link>
        <div className="flex items-center gap-3">
          <span className="flex items-center gap-1.5">
            <span className={`h-1.5 w-1.5 rounded-full ${health?.status === 'ok' ? 'bg-ok' : 'bg-high'}`} />
            <span className="label">{health?.status ?? '····'}</span>
          </span>
          <button onClick={logout} className="btn-quiet" aria-label="Sign out">
            <LogOut className="w-4 h-4" strokeWidth={1.75} />
          </button>
        </div>
      </header>

      <main className="flex-1 min-w-0 pt-14 md:pt-0">
        <Outlet />
      </main>
    </div>
  );
};

export default Layout;
