import React, { useState } from 'react';
import { useAuth } from '../App';
import { useNavigate } from 'react-router-dom';
import { loginUser, registerUser } from '../services/api';
import { Shield, Lock, Cpu } from 'lucide-react';

const Login: React.FC = () => {
  const [isLogin, setIsLogin] = useState(true);
  const [email, setEmail] = useState('demo@example.com');
  const [password, setPassword] = useState('password');
  const [loading, setLoading] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      let data;
      if (isLogin) {
        data = await loginUser(email, password);
      } else {
        await registerUser(email, password);
        data = await loginUser(email, password);
      }
      login(data.token, data.user);
      navigate('/');
    } catch (err) {
      alert("Auth failed. For Demo, use email: demo@example.com");
    } finally {
        setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-cyber-900 relative overflow-hidden font-mono text-slate-300">
      {/* Background Effects */}
      <div className="absolute inset-0 bg-grid-pattern opacity-30"></div>
      <div className="absolute top-0 left-0 w-full h-full bg-gradient-to-b from-transparent via-cyber-900/50 to-cyber-900 pointer-events-none"></div>

      <div className="w-full max-w-md bg-cyber-800/80 backdrop-blur border border-cyber-700 rounded-xl p-8 shadow-[0_0_50px_rgba(6,182,212,0.1)] relative z-10">
        <div className="flex justify-center mb-8">
            <div className="relative p-4 bg-cyber-900 rounded-full border border-cyber-500 shadow-[0_0_15px_rgba(6,182,212,0.5)]">
                <Shield className="w-12 h-12 text-cyber-500" />
                <div className="absolute top-0 right-0 w-3 h-3 bg-green-500 rounded-full animate-pulse"></div>
            </div>
        </div>
        
        <div className="text-center mb-8">
            <h2 className="text-3xl font-bold text-white mb-1 tracking-tight">Secur<span className="text-cyber-500">AI</span></h2>
            <p className="text-xs text-cyber-400 uppercase tracking-[0.3em]">Vulnerability Defense System</p>
        </div>
        
        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1 ml-1">Identity</label>
            <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                    <Cpu className="w-4 h-4 text-slate-600" />
                </div>
                <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full bg-cyber-900 border border-cyber-700 rounded pl-10 pr-4 py-3 text-white focus:ring-1 focus:ring-cyber-500 focus:border-cyber-500 focus:outline-none transition-all placeholder-slate-700"
                placeholder="user@corp.net"
                required
                />
            </div>
          </div>
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1 ml-1">Access Key</label>
             <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                    <Lock className="w-4 h-4 text-slate-600" />
                </div>
                <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full bg-cyber-900 border border-cyber-700 rounded pl-10 pr-4 py-3 text-white focus:ring-1 focus:ring-cyber-500 focus:border-cyber-500 focus:outline-none transition-all placeholder-slate-700"
                placeholder="••••••••"
                required
                />
            </div>
          </div>
          <button
            type="submit"
            disabled={loading}
            className="w-full bg-cyber-500 hover:bg-cyber-400 text-black font-bold uppercase tracking-widest py-3 px-4 rounded transition-all shadow-[0_0_20px_rgba(6,182,212,0.3)] hover:shadow-[0_0_30px_rgba(6,182,212,0.5)] disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loading ? 'Authenticating...' : (isLogin ? 'Establish Connection' : 'Register Operator')}
          </button>
        </form>

        <div className="mt-8 text-center">
            <button 
                onClick={() => setIsLogin(!isLogin)}
                className="text-xs text-slate-500 hover:text-cyber-400 transition-colors"
            >
                {isLogin ? "REQ: CREATE_NEW_IDENTITY" : "REQ: AUTH_EXISTING_USER"}
            </button>
        </div>
        <div className="mt-6 pt-6 border-t border-cyber-700 text-center">
            <div className="inline-block px-3 py-1 bg-cyber-900/50 rounded border border-cyber-700/50">
                <p className="text-[10px] text-slate-600">
                    <span className="text-cyber-500">DEMO ACCESS:</span> demo@example.com // password
                </p>
            </div>
        </div>
      </div>
    </div>
  );
};

export default Login;