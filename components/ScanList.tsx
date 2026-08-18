import React from 'react';
import { Link } from 'react-router-dom';
import { Code2, Globe, Image as ImageIcon, Film, Inbox, ChevronRight } from 'lucide-react';
import { ScanResult } from '../types';
import RiskBadge from './RiskBadge';

const KIND: Record<string, { icon: React.ElementType; label: string }> = {
  url: { icon: Globe, label: 'URL' },
  code: { icon: Code2, label: 'Code' },
  image: { icon: ImageIcon, label: 'Image' },
  video: { icon: Film, label: 'Video' },
};

const relative = (iso: string) => {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 604800) return `${Math.floor(s / 86400)}d ago`;
  return new Date(iso).toLocaleDateString();
};

const ScanList: React.FC<{ scans: ScanResult[] }> = ({ scans }) => {
  if (scans.length === 0) {
    return (
      <div className="panel px-6 py-14 text-center">
        <Inbox className="w-7 h-7 text-ink-3/60 mx-auto mb-3" strokeWidth={1.5} />
        <p className="text-sm text-ink-2">No scans yet</p>
        <p className="text-2xs text-ink-3 mt-1">Run one above and it will appear here.</p>
      </div>
    );
  }

  return (
    <div className="panel overflow-hidden">
      {/* Column heads are hidden on small screens, where each row becomes a
          stacked card rather than a squeezed table. */}
      <div className="hidden md:grid grid-cols-[1fr_auto_150px_auto_20px] gap-4 px-5 py-2.5 border-b border-line">
        <span className="label">Target</span>
        <span className="label">Findings</span>
        <span className="label">Risk</span>
        <span className="label text-right">When</span>
        <span />
      </div>

      <ul className="divide-y divide-line">
        {scans.map((scan) => {
          const kind = KIND[scan.inputType] ?? KIND.code;
          const Icon = kind.icon;
          const high = scan.issues.filter((i) => i.severity === 'High').length;
          return (
            <li key={scan._id}>
              <Link
                to={`/scans/${scan._id}`}
                className="group grid md:grid-cols-[1fr_auto_150px_auto_20px] gap-x-4 gap-y-2
                           px-5 py-3.5 items-center hover:bg-raised/60 transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-7 h-7 rounded border border-line bg-inset grid place-items-center shrink-0">
                    <Icon className="w-3.5 h-3.5 text-ink-3" strokeWidth={1.75} />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm text-ink-2 group-hover:text-ink transition-colors truncate font-mono">
                      {scan.target}
                    </p>
                    {scan.verdict && (
                      <p className="text-2xs text-ink-3 truncate">{scan.verdict}</p>
                    )}
                  </div>
                </div>

                <div className="num text-sm text-ink-3 md:text-center">
                  {scan.issues.length}
                  {high > 0 && <span className="text-crit ml-1.5">{high} high</span>}
                </div>

                <RiskBadge score={scan.riskScore} />

                <time className="text-2xs text-ink-3 md:text-right" dateTime={scan.createdAt}>
                  {relative(scan.createdAt)}
                </time>

                <ChevronRight
                  className="hidden md:block w-4 h-4 text-ink-3/50 group-hover:text-ink-2 transition-colors"
                  strokeWidth={1.75}
                />
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
};

export default ScanList;
