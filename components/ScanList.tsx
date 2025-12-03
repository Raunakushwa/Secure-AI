import React from 'react';
import { ScanResult } from '../types';
import RiskBadge from './RiskBadge';
import { Eye, Code, Globe, Calendar, Terminal } from 'lucide-react';
import { Link } from 'react-router-dom';

interface ScanListProps {
  scans: ScanResult[];
}

const ScanList: React.FC<ScanListProps> = ({ scans }) => {
  if (scans.length === 0) {
      return (
          <div className="text-center py-12 border border-dashed border-cyber-700 rounded-xl bg-cyber-800/30">
              <Terminal className="w-12 h-12 text-slate-600 mx-auto mb-3" />
              <p className="text-slate-500 font-mono text-sm">Log is empty. Initiate scan sequence.</p>
          </div>
      )
  }

  return (
    <div className="bg-cyber-800/50 border border-cyber-700 rounded-xl overflow-hidden shadow-lg">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm text-slate-400 font-mono">
          <thead className="bg-cyber-900 text-slate-500 uppercase text-xs font-bold tracking-wider border-b border-cyber-700">
            <tr>
              <th className="px-6 py-4">Target Identity</th>
              <th className="px-6 py-4">Vector</th>
              <th className="px-6 py-4">Risk Level</th>
              <th className="px-6 py-4">Timestamp</th>
              <th className="px-6 py-4 text-right">Ops</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-cyber-700">
            {scans.map((scan) => (
              <tr key={scan._id} className="hover:bg-cyber-700/30 transition-colors group">
                <td className="px-6 py-4">
                  <div className="flex items-center space-x-3">
                    <div className={`p-2 rounded ${scan.inputType === 'url' ? 'bg-blue-500/10 text-blue-400' : 'bg-purple-500/10 text-purple-400'}`}>
                        {scan.inputType === 'url' ? <Globe className="w-4 h-4" /> : <Code className="w-4 h-4" />}
                    </div>
                    <span className="font-medium text-slate-300 truncate max-w-xs group-hover:text-white">{scan.target}</span>
                  </div>
                </td>
                <td className="px-6 py-4">
                  <span className="capitalize text-xs bg-cyber-900 px-2 py-1 rounded border border-cyber-700 text-slate-400">{scan.inputType}</span>
                </td>
                <td className="px-6 py-4">
                  <RiskBadge score={scan.riskScore} />
                </td>
                <td className="px-6 py-4">
                  <div className="flex items-center space-x-2 text-xs">
                    <Calendar className="w-3 h-3 text-slate-600" />
                    <span>{new Date(scan.createdAt).toLocaleDateString()}</span>
                  </div>
                </td>
                <td className="px-6 py-4 text-right">
                  <Link
                    to={`/scans/${scan._id}`}
                    className="inline-flex items-center space-x-1 text-cyber-400 hover:text-cyber-300 font-bold text-xs uppercase tracking-wider transition-colors border border-transparent hover:border-cyber-500/50 px-2 py-1 rounded"
                  >
                    <Eye className="w-3 h-3" />
                    <span>Report</span>
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default ScanList;