import React, { useEffect, useState } from 'react';
import ScanForm from '../components/ScanForm';
import ScanList from '../components/ScanList';
import { fetchScans } from '../services/api';
import { ScanResult } from '../types';
import { Radar, RadarChart, PolarGrid, PolarAngleAxis, PolarRadiusAxis, ResponsiveContainer, Tooltip } from 'recharts';
import { Activity, ShieldCheck, AlertTriangle, Radio } from 'lucide-react';

// Mock Threat Data
const THREAT_FEED = [
    { id: 1, text: "SQL Injection attempt blocked from IP 192.168.1.42", type: "blocked" },
    { id: 2, text: "New CVE-2024-8932 detected in npm package 'express-body'", type: "warn" },
    { id: 3, text: "Malicious payload signature matched: 'UNION SELECT'", type: "critical" },
    { id: 4, text: "Brute force attack detected on port 22", type: "blocked" },
    { id: 5, text: "XSS payload sanitized in /api/comments", type: "info" },
];

const Dashboard: React.FC = () => {
  const [scans, setScans] = useState<ScanResult[]>([]);
  const [loading, setLoading] = useState(true);

  const loadScans = async () => {
    setLoading(true);
    try {
      const data = await fetchScans();
      setScans(data);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadScans();
  }, []);

  // Process data for Radar Chart
  const vulnCounts = { SQLi: 0, XSS: 0, CSRF: 0, RCE: 0, Auth: 0, Secrets: 0 };
  scans.forEach(scan => {
      scan.issues.forEach(issue => {
          const type = issue.type.split(' ')[0] || 'General';
          // @ts-ignore
          if (vulnCounts[type] !== undefined) vulnCounts[type]++;
          else vulnCounts['Auth']++; // Fallback bucket
      });
  });

  const radarData = Object.keys(vulnCounts).map(key => ({
      subject: key,
      // @ts-ignore
      A: vulnCounts[key],
      fullMark: 20,
  }));

  return (
    <div className="max-w-7xl mx-auto space-y-8">
      <div className="flex justify-between items-end border-b border-cyber-700 pb-4">
        <div>
            <h1 className="text-3xl font-bold text-white mb-2 tracking-tight">Command Center</h1>
            <p className="text-cyber-400 font-mono text-sm">System Ready. Monitoring Active.</p>
        </div>
        <div className="flex items-center space-x-2 text-xs font-mono text-slate-500">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-green-500"></span>
            </span>
            <span>LIVE CONNECTION</span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Left Column: Input */}
        <div className="lg:col-span-7">
            <ScanForm onScanStart={() => {}} onScanComplete={loadScans} />
            
            <div className="mb-4 flex items-center justify-between">
                <h2 className="text-lg font-bold text-white flex items-center gap-2">
                    <Radio className="w-5 h-5 text-cyber-500" />
                    Recent Operations
                </h2>
                <button onClick={loadScans} className="text-xs text-cyber-400 hover:text-white uppercase font-bold tracking-wider">Refetch Data</button>
            </div>
            {loading ? (
                <div className="space-y-4">
                    {[1,2,3].map(i => <div key={i} className="h-16 bg-cyber-800 rounded animate-pulse" />)}
                </div>
            ) : (
                <ScanList scans={scans} />
            )}
        </div>
        
        {/* Right Column: Intelligence */}
        <div className="lg:col-span-5 space-y-6">
            
            {/* Stats Grid */}
            <div className="grid grid-cols-2 gap-4">
                <div className="bg-cyber-800/50 border border-cyber-700 p-4 rounded-lg">
                    <div className="flex justify-between items-start mb-2">
                        <ShieldCheck className="w-6 h-6 text-green-500" />
                        <span className="text-xs text-slate-500">AVG SCORE</span>
                    </div>
                    <div className="text-3xl font-bold text-white">
                        {scans.length ? Math.round(scans.reduce((a, b) => a + b.riskScore, 0) / scans.length) : 0}
                    </div>
                    <div className="w-full bg-cyber-900 h-1 mt-2 rounded-full overflow-hidden">
                        <div className="bg-green-500 h-full" style={{width: '75%'}}></div>
                    </div>
                </div>
                <div className="bg-cyber-800/50 border border-cyber-700 p-4 rounded-lg">
                    <div className="flex justify-between items-start mb-2">
                        <AlertTriangle className="w-6 h-6 text-cyber-500" />
                        <span className="text-xs text-slate-500">THREATS</span>
                    </div>
                    <div className="text-3xl font-bold text-white">
                        {scans.reduce((acc, s) => acc + s.issues.length, 0)}
                    </div>
                     <div className="w-full bg-cyber-900 h-1 mt-2 rounded-full overflow-hidden">
                        <div className="bg-cyber-500 h-full" style={{width: '45%'}}></div>
                    </div>
                </div>
            </div>

            {/* Attack Surface Chart */}
            <div className="bg-cyber-800/50 border border-cyber-700 rounded-xl p-6 shadow-lg min-h-[300px]">
                <h3 className="text-sm font-bold text-slate-400 uppercase tracking-widest mb-4 flex items-center gap-2">
                    <Activity className="w-4 h-4" />
                    Vulnerability Heatmap
                </h3>
                <div className="h-64 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                        <RadarChart cx="50%" cy="50%" outerRadius="80%" data={radarData}>
                            <PolarGrid stroke="#334155" />
                            <PolarAngleAxis dataKey="subject" tick={{ fill: '#94a3b8', fontSize: 12 }} />
                            <PolarRadiusAxis angle={30} domain={[0, 'auto']} tick={false} axisLine={false} />
                            <Radar
                                name="Vulnerabilities"
                                dataKey="A"
                                stroke="#06b6d4"
                                strokeWidth={2}
                                fill="#06b6d4"
                                fillOpacity={0.3}
                            />
                            <Tooltip 
                                contentStyle={{ backgroundColor: '#0f172a', borderColor: '#1e293b', color: '#f8fafc' }}
                                itemStyle={{ color: '#22d3ee' }}
                            />
                        </RadarChart>
                    </ResponsiveContainer>
                </div>
            </div>

            {/* Live Threat Feed */}
            <div className="bg-black border border-cyber-700 rounded-xl p-4 shadow-lg overflow-hidden">
                <h3 className="text-xs font-bold text-red-500 uppercase tracking-widest mb-3 flex items-center gap-2">
                    <span className="animate-pulse w-2 h-2 rounded-full bg-red-500"></span>
                    Global Threat Intelligence
                </h3>
                <div className="space-y-3 font-mono text-xs h-48 overflow-y-hidden relative">
                    {/* Gradient overlay for fade effect */}
                    <div className="absolute bottom-0 left-0 right-0 h-12 bg-gradient-to-t from-black to-transparent pointer-events-none z-10"></div>
                    
                    {THREAT_FEED.map((feed, i) => (
                        <div key={feed.id} className="flex gap-2 opacity-80 hover:opacity-100 transition-opacity">
                            <span className="text-slate-500">[{new Date().toLocaleTimeString()}]</span>
                            <span className={`${
                                feed.type === 'critical' ? 'text-red-400' : 
                                feed.type === 'blocked' ? 'text-green-400' : 'text-cyber-400'
                            }`}>
                                {feed.text}
                            </span>
                        </div>
                    ))}
                    {/* Repeat for scrolling effect visual */}
                     {THREAT_FEED.map((feed, i) => (
                        <div key={`dup-${feed.id}`} className="flex gap-2 opacity-50">
                            <span className="text-slate-500">[{new Date().toLocaleTimeString()}]</span>
                             <span className="text-slate-600">{feed.text}</span>
                        </div>
                    ))}
                </div>
            </div>
        </div>
      </div>
    </div>
  );
};

export default Dashboard;