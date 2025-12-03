import React from 'react';
import { Outlet, Link, useLocation } from 'react-router-dom';
import { Shield, LayoutDashboard, LogOut, Activity, Lock, Terminal } from 'lucide-react';
import { useAuth } from '../App';

const Layout: React.FC = () => {
  const { logout, user } = useAuth();
  const location = useLocation();

  const isActive = (path: string) => location.pathname === path;

  return (
    <div className="flex h-screen bg-cyber-900 text-slate-100 font-mono overflow-hidden selection:bg-cyber-500 selection:text-black">
      {/* Background Grid Effect */}
      <div className="absolute inset-0 bg-grid-pattern pointer-events-none opacity-50 z-0"></div>

      {/* Sidebar */}
      <aside className="relative z-10 w-64 bg-cyber-800/80 backdrop-blur-md border-r border-cyber-700 flex flex-col shadow-[0_0_15px_rgba(0,0,0,0.5)]">
        <div className="p-6 flex items-center space-x-3 border-b border-cyber-700 bg-cyber-900/50">
          <div className="relative">
            <Shield className="w-8 h-8 text-cyber-500" />
            <div className="absolute inset-0 bg-cyber-500 blur-lg opacity-20"></div>
          </div>
          <span className="text-xl font-bold tracking-tight text-white">Secur<span className="text-cyber-500">AI</span></span>
        </div>

        <nav className="flex-1 p-4 space-y-2">
          <Link
            to="/"
            className={`group flex items-center space-x-3 px-4 py-3 rounded-lg transition-all border border-transparent ${
              isActive('/') 
                ? 'bg-cyber-500/10 text-cyber-400 border-cyber-500/20 shadow-[0_0_10px_rgba(34,211,238,0.1)]' 
                : 'text-slate-400 hover:bg-cyber-700/50 hover:text-cyber-400'
            }`}
          >
            <LayoutDashboard className="w-5 h-5 group-hover:scale-110 transition-transform" />
            <span>Command Center</span>
          </Link>
          
          <div className="mt-8 px-4">
            <p className="text-xs font-bold text-slate-600 uppercase tracking-widest mb-4">System Status</p>
            <div className="space-y-3">
                <div className="flex items-center justify-between text-xs text-slate-400">
                    <span className="flex items-center gap-2"><Activity className="w-3 h-3 text-green-500" /> API Gateway</span>
                    <span className="text-green-500">ONLINE</span>
                </div>
                <div className="flex items-center justify-between text-xs text-slate-400">
                    <span className="flex items-center gap-2"><Terminal className="w-3 h-3 text-green-500" /> ML Engine</span>
                    <span className="text-green-500">READY</span>
                </div>
                <div className="flex items-center justify-between text-xs text-slate-400">
                    <span className="flex items-center gap-2"><Lock className="w-3 h-3 text-cyber-500" /> Encryption</span>
                    <span className="text-cyber-500">AES-256</span>
                </div>
            </div>
          </div>
        </nav>

        <div className="p-4 border-t border-cyber-700 bg-cyber-900/30">
          <div className="flex items-center space-x-3 px-4 py-2 mb-4 border border-cyber-700 rounded bg-cyber-900">
             <div className="w-8 h-8 rounded bg-cyber-800 flex items-center justify-center text-xs font-bold text-cyber-400 border border-cyber-700">
                {user?.email?.[0].toUpperCase()}
             </div>
             <div className="overflow-hidden">
                 <p className="text-sm font-medium truncate text-cyber-100">{user?.email}</p>
                 <p className="text-[10px] text-cyber-500 uppercase tracking-wider">Operator</p>
             </div>
          </div>
          <button
            onClick={logout}
            className="w-full flex items-center justify-center space-x-2 p-2 rounded hover:bg-red-500/10 hover:text-red-500 text-slate-400 transition-all border border-transparent hover:border-red-500/20"
          >
            <LogOut className="w-4 h-4" />
            <span className="text-sm">Disconnect</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="relative z-10 flex-1 overflow-y-auto p-8">
        <Outlet />
      </main>
    </div>
  );
};

export default Layout;