import React, { useState } from 'react';
import { Play, Code, Globe, AlertCircle, Cpu } from 'lucide-react';
import { createScan } from '../services/api';
import { useNavigate } from 'react-router-dom';
import Terminal from './Terminal';

const ScanForm: React.FC<{ onScanStart: () => void, onScanComplete: () => void }> = ({ onScanStart, onScanComplete }) => {
  const [mode, setMode] = useState<'url' | 'code'>('url');
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim()) return;

    setLoading(true);
    onScanStart();
    setError('');

    try {
      // Simulate delay to show off the terminal effect
      await new Promise(resolve => setTimeout(resolve, 2500));
      
      const data = mode === 'url' ? { inputType: mode, url: input } : { inputType: mode, code: input };
      // @ts-ignore
      const result = await createScan(data);
      onScanComplete();
      navigate(`/scans/${result._id}`);
    } catch (err) {
      setError('Connection to scanner refused. Backend offline.');
      setLoading(false);
    }
  };

  if (loading) {
      return (
          <div className="bg-cyber-800 border border-cyber-700 rounded-xl p-6 shadow-[0_0_30px_rgba(6,182,212,0.1)] mb-8">
              <h2 className="text-lg font-bold text-cyber-400 mb-4 flex items-center gap-2">
                  <Cpu className="w-5 h-5 animate-spin" />
                  ANALYZING TARGET...
              </h2>
              <Terminal />
          </div>
      )
  }

  return (
    <div className="bg-cyber-800/50 backdrop-blur-sm border border-cyber-700 rounded-xl p-6 shadow-xl mb-8 relative overflow-hidden group">
      {/* Decorative glow */}
      <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-transparent via-cyber-500 to-transparent opacity-50"></div>

      <div className="flex items-center justify-between mb-6">
        <h2 className="text-xl font-bold text-white tracking-tight flex items-center gap-2">
            <span className="w-2 h-6 bg-cyber-500 rounded-sm"></span>
            Initiate Scan
        </h2>
        <div className="flex bg-cyber-900 rounded-lg p-1 border border-cyber-700">
          <button
            onClick={() => setMode('url')}
            className={`px-4 py-2 rounded text-xs font-bold uppercase tracking-wider transition-all flex items-center space-x-2 ${
              mode === 'url' ? 'bg-cyber-700 text-cyber-400 shadow' : 'text-slate-500 hover:text-slate-300'
            }`}
          >
            <Globe className="w-4 h-4" />
            <span>Target URL</span>
          </button>
          <button
            onClick={() => setMode('code')}
            className={`px-4 py-2 rounded text-xs font-bold uppercase tracking-wider transition-all flex items-center space-x-2 ${
              mode === 'code' ? 'bg-cyber-700 text-cyber-400 shadow' : 'text-slate-500 hover:text-slate-300'
            }`}
          >
            <Code className="w-4 h-4" />
            <span>Source Code</span>
          </button>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        <div className="relative group">
          <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
              <span className="text-cyber-500 font-mono font-bold">{'>'}</span>
          </div>
          {mode === 'url' ? (
            <input
              type="url"
              placeholder="https://target-system.com"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              className="w-full bg-cyber-900 border border-cyber-700 rounded-lg pl-10 pr-4 py-4 text-white placeholder-slate-600 focus:outline-none focus:border-cyber-500 focus:ring-1 focus:ring-cyber-500 transition-all font-mono text-sm"
              required
            />
          ) : (
            <textarea
              placeholder="// Paste suspect code snippet here for analysis..."
              value={input}
              onChange={(e) => setInput(e.target.value)}
              rows={6}
              className="w-full bg-cyber-900 border border-cyber-700 rounded-lg pl-10 pr-4 py-4 text-white placeholder-slate-600 font-mono text-xs focus:outline-none focus:border-cyber-500 focus:ring-1 focus:ring-cyber-500 transition-all"
              required
            />
          )}
        </div>

        {error && (
            <div className="flex items-center space-x-2 text-red-400 text-sm bg-red-500/10 border border-red-500/20 p-3 rounded">
                <AlertCircle className="w-4 h-4" />
                <span>{error}</span>
            </div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            className="group relative flex items-center space-x-2 bg-cyber-500/10 hover:bg-cyber-500/20 text-cyber-400 border border-cyber-500/50 hover:border-cyber-500 px-8 py-3 rounded font-bold uppercase tracking-wider transition-all overflow-hidden"
          >
            <div className="absolute inset-0 w-0 bg-cyber-500 transition-all duration-[250ms] ease-out group-hover:w-full opacity-10"></div>
            <Play className="w-5 h-5 fill-current" />
            <span>Execute Analysis</span>
          </button>
        </div>
      </form>
    </div>
  );
};

export default ScanForm;