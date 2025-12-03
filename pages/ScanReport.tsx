import React, { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { fetchScanById, getReportPdfUrl } from '../services/api';
import { ScanResult, Issue } from '../types';
import RiskBadge from '../components/RiskBadge';
import { ArrowLeft, Download, AlertTriangle, CheckCircle, ShieldAlert, Cpu, Terminal, FileCode } from 'lucide-react';

const ScanReport: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const [scan, setScan] = useState<ScanResult | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (id) {
      fetchScanById(id).then(setScan).finally(() => setLoading(false));
    }
  }, [id]);

  if (loading) return <div className="p-8 text-center text-cyber-400 font-mono animate-pulse">Decrypting Report Data...</div>;
  if (!scan) return <div className="p-8 text-center text-red-400 font-mono">ERROR: Report Corrupted or Missing</div>;

  const downloadReport = () => {
      window.open(getReportPdfUrl(scan._id), '_blank');
  };

  return (
    <div className="max-w-6xl mx-auto pb-12 font-mono">
      <Link to="/" className="inline-flex items-center space-x-2 text-cyber-400 hover:text-white mb-6 transition-colors uppercase text-xs font-bold tracking-widest">
        <ArrowLeft className="w-4 h-4" />
        <span>Return to Base</span>
      </Link>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 mb-8">
          {/* Header Card */}
          <div className="lg:col-span-2 bg-cyber-800/80 backdrop-blur border border-cyber-700 rounded-xl p-8 shadow-2xl relative overflow-hidden">
             {/* Background Decoration */}
            <div className="absolute top-0 right-0 p-4 opacity-10">
                <ShieldAlert className="w-64 h-64 text-cyber-500" />
            </div>

            <div className="relative z-10">
                <div className="flex justify-between items-start mb-6">
                    <div>
                        <h1 className="text-2xl font-bold text-white mb-2 flex items-center gap-3">
                            Analysis Report
                            <span className="text-xs bg-cyber-900 border border-cyber-500 text-cyber-400 px-2 py-1 rounded">#{scan._id.slice(-6)}</span>
                        </h1>
                        <div className="flex items-center space-x-2 text-slate-400 text-sm">
                            <FileCode className="w-4 h-4" />
                            <span className="break-all">{scan.target}</span>
                        </div>
                    </div>
                    <button 
                        onClick={downloadReport}
                        className="flex items-center space-x-2 bg-cyber-900 hover:bg-black border border-cyber-700 text-white px-4 py-2 rounded text-xs font-bold uppercase tracking-wider transition-colors"
                    >
                        <Download className="w-4 h-4" />
                        <span>Export PDF</span>
                    </button>
                </div>

                <div className="grid grid-cols-2 md:grid-cols-3 gap-4 mt-8">
                    <div className="bg-cyber-900/80 p-4 rounded border border-cyber-700">
                        <p className="text-[10px] text-slate-500 uppercase tracking-widest mb-1">Threat Level</p>
                        <RiskBadge score={scan.riskScore} size="lg" />
                    </div>
                    <div className="bg-cyber-900/80 p-4 rounded border border-cyber-700">
                        <p className="text-[10px] text-slate-500 uppercase tracking-widest mb-1">AI Probability</p>
                        <div className="text-3xl font-bold text-cyber-400 font-sans">{(scan.mlScore * 100).toFixed(1)}%</div>
                        <div className="w-full bg-slate-800 h-1 mt-2">
                             <div className="bg-cyber-500 h-full transition-all duration-1000" style={{width: `${scan.mlScore * 100}%`}}></div>
                        </div>
                    </div>
                    <div className="bg-cyber-900/80 p-4 rounded border border-cyber-700">
                        <p className="text-[10px] text-slate-500 uppercase tracking-widest mb-1">Detections</p>
                        <div className="text-3xl font-bold text-white font-sans">{scan.issues.length}</div>
                        <p className="text-xs text-slate-500 mt-1">Anomalies Found</p>
                    </div>
                </div>
            </div>
          </div>

          {/* Raw Input Preview */}
          <div className="lg:col-span-1 bg-black border border-cyber-700 rounded-xl p-0 overflow-hidden flex flex-col">
              <div className="bg-cyber-900 p-3 border-b border-cyber-700 flex items-center justify-between">
                  <span className="text-xs text-slate-400 font-bold uppercase">Payload Preview</span>
                  <Terminal className="w-4 h-4 text-cyber-500" />
              </div>
              <div className="p-4 overflow-auto text-xs text-slate-300 font-mono flex-1 opacity-80">
                  {scan.rawInput ? (
                      <pre className="whitespace-pre-wrap break-all">{scan.rawInput}</pre>
                  ) : (
                      <span className="italic text-slate-600">No raw data available.</span>
                  )}
              </div>
          </div>
      </div>

      {/* Issues List */}
      <div className="bg-cyber-800/50 border border-cyber-700 rounded-xl overflow-hidden shadow-xl">
          <div className="p-4 border-b border-cyber-700 bg-cyber-900/80 flex items-center space-x-3">
             <div className="p-1 bg-red-500/20 rounded">
                 <ShieldAlert className="w-5 h-5 text-red-400" />
             </div>
             <h3 className="text-lg font-bold text-white tracking-tight">Vulnerability Manifest</h3>
          </div>
          
          <div className="divide-y divide-cyber-700">
            {scan.issues.length === 0 ? (
                <div className="p-12 text-center flex flex-col items-center">
                    <CheckCircle className="w-16 h-16 text-green-500 mb-4 opacity-80" />
                    <h3 className="text-xl font-bold text-white mb-2">System Secure</h3>
                    <p className="text-slate-400 max-w-md">Heuristic analysis and ML models detected no active threats in the submitted payload.</p>
                </div>
            ) : (
                scan.issues.map((issue, idx) => (
                    <div key={idx} className="p-6 hover:bg-cyber-700/30 transition-colors group">
                        <div className="flex items-start justify-between mb-3">
                            <div className="flex items-center space-x-4">
                                <span className={`px-3 py-1 rounded-sm text-xs font-bold uppercase tracking-wider border 
                                    ${issue.severity === 'High' ? 'bg-red-500/10 text-red-400 border-red-500/30' : 
                                      issue.severity === 'Medium' ? 'bg-yellow-500/10 text-yellow-400 border-yellow-500/30' : 
                                      'bg-blue-500/10 text-blue-400 border-blue-500/30'}`}>
                                    {issue.severity}
                                </span>
                                <span className="text-lg font-bold text-slate-200 group-hover:text-white transition-colors">{issue.type}</span>
                            </div>
                            {issue.type === 'ML_FLAG' && (
                                <div className="flex items-center space-x-1 text-[10px] font-bold text-purple-400 bg-purple-500/10 px-2 py-1 rounded border border-purple-500/30">
                                    <Cpu className="w-3 h-3" />
                                    <span>AI INFERENCE</span>
                                </div>
                            )}
                        </div>
                        <p className="text-slate-400 mb-4 text-sm leading-relaxed border-l-2 border-cyber-700 pl-4">{issue.description}</p>
                        
                        <div className="bg-cyber-900/50 p-4 rounded border border-cyber-700/50 flex items-start gap-3">
                            <AlertTriangle className="w-4 h-4 text-cyber-500 mt-0.5" />
                            <div>
                                <h4 className="text-xs font-bold text-cyber-500 uppercase mb-1">Remediation Protocol</h4>
                                <p className="text-sm text-slate-300">{issue.recommendation}</p>
                            </div>
                        </div>
                    </div>
                ))
            )}
          </div>
      </div>
    </div>
  );
};

export default ScanReport;