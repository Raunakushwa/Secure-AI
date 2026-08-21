import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { ShieldHalf, AlertCircle, ArrowRight, Loader2, ChevronDown, BookOpen, FileCode2, ScanSearch, Lock } from 'lucide-react';
import { useAuth } from '../App';
import { loginUser, registerUser, ApiError, USE_MOCKS } from '../services/api';

const Login: React.FC = () => {
  const [phase, setPhase] = useState<'hero' | 'reveal'>('hero');
  const [isLogin, setIsLogin] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [docsOpen, setDocsOpen] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    const t = setTimeout(() => setPhase('reveal'), 3200);
    return () => clearTimeout(t);
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const data = isLogin ? await loginUser(email, password) : await registerUser(email, password);
      login(data.token, data.user);
      navigate('/');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong. Try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative min-h-screen flex flex-col items-center justify-center px-6 overflow-hidden">
      {/* ----------------------------------------------------------- background
          A faint constellation of the project's surface areas drifts along an
          oval behind the hero, so the empty moment has something to read. */}
      <div
        aria-hidden
        className={`pointer-events-none absolute inset-0 transition-opacity duration-1000 ${phase === 'hero' ? 'opacity-100' : 'opacity-0'}`}
      >
        {[
          { Icon: FileCode2, color: 'text-low', ring: 'w-[26vmin]', dur: '46s', o: 'opacity-40', x: '16%', y: '24%' },
          { Icon: ScanSearch, color: 'text-med', ring: 'w-[32vmin]', dur: '30s', o: 'opacity-30', x: '82%', y: '20%', reverse: true },
          { Icon: Lock, color: 'text-ink-3', ring: 'w-[22vmin]', dur: '36s', o: 'opacity-35', x: '14%', y: '74%', reverse: true },
          { Icon: ShieldHalf, color: 'text-high', ring: 'w-[28vmin]', dur: '40s', o: 'opacity-20', x: '80%', y: '76%' },
          { Icon: ScanSearch, color: 'text-low', ring: 'w-[18vmin]', dur: '26s', o: 'opacity-25', x: '50%', y: '50%' },
        ].map(({ Icon, color, ring, dur, o, x, y, reverse }, i) => (
          <div key={i} className="absolute" style={{ left: x, top: y }}>
            <div
              className={`orbit-ring ${ring}`}
              style={{ ['--dur' as any]: dur, ['--dir' as any]: reverse ? 'reverse' : 'normal' }}
            >
              <div className="orbit-sat">
                <Icon className={`w-8 h-8 ${color} ${o}`} strokeWidth={1.25} />
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* -------------------------------------------------------------- wordmark
          First load shows only this: the mark and one line. Nothing else. */}
      <div
        className={`relative z-10 flex flex-col items-center text-center transition-all duration-3000 ease-[cubic-bezier(.16,.84,.22,1)] ${
          phase === 'hero' ? 'translate-y-0 scale-100 opacity-100' : '-translate-y-6 scale-95 opacity-95'
        }`}
      >
        <ShieldHalf className="w-20 h-20" strokeWidth={1.5} />
        <h1 className="mt-6 text-7xl sm:text-8xl font-semibold tracking-tight">
          Secur<span className="text-ink-3">AI</span>
        </h1>
        <p className="mt-5 text-lg text-ink-2 max-w-md leading-relaxed">
          Bad code. Fake faces. We spot both.
        </p>
      </div>

      {phase === 'reveal' && (
      <div className="relative z-10 w-full flex justify-center">
        <div className="w-full max-w-sm animate-fade-up-slow">
          <p className="text-lg md:text-xl text-ink font-medium leading-snug text-center">
            Can't tell a deepfake from a bug? Neither can we. That's the point.
          </p>

          <h2 className="mt-8 text-2xl font-semibold tracking-tight text-center">
            {isLogin ? 'Sign in' : 'Create an account'}
          </h2>
          <p className="mt-1.5 text-sm text-ink-3 text-center">
            {isLogin
              ? 'Get in and start blaming the right thing.'
              : 'No confirmation emails. Just vibes and code.'}
          </p>

          <form onSubmit={submit} className="mt-6 space-y-4">
            <div>
              <label htmlFor="email" className="label block mb-1.5">
                Email
              </label>
              <input
                id="email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="field"
                placeholder="you@college.edu"
                required
              />
            </div>

            <div>
              <label htmlFor="password" className="label block mb-1.5">
                Password
              </label>
              <input
                id="password"
                type="password"
                autoComplete={isLogin ? 'current-password' : 'new-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="field"
                placeholder={isLogin ? '••••••••' : 'At least 8 characters'}
                minLength={8}
                required
              />
            </div>

            {error && (
              <p role="alert" className="flex items-start gap-2 text-sm text-crit">
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" strokeWidth={1.75} />
                {error}
              </p>
            )}

            <button type="submit" disabled={loading} className="btn-primary w-full group !py-2.5">
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" strokeWidth={2} />
                  Working
                </>
              ) : (
                <>
                  {isLogin ? 'Sign in' : 'Create account'}
                  <ArrowRight
                    className="w-4 h-4 transition-transform group-hover:translate-x-0.5"
                    strokeWidth={2}
                  />
                </>
              )}
            </button>
          </form>

          <button
            onClick={() => {
              setIsLogin(!isLogin);
              setError('');
            }}
            className="mt-6 -mx-2 px-2 py-1.5 text-sm text-ink-3 hover:text-ink transition-colors rounded"
          >
            {isLogin ? (
              <>
                Need an account? <span className="text-ink underline underline-offset-4">Register</span>
              </>
            ) : (
              <>
                Already registered? <span className="text-ink underline underline-offset-4">Sign in</span>
              </>
            )}
          </button>

          <button
            onClick={() => setDocsOpen(!docsOpen)}
            className="w-full mt-6 flex items-center justify-center gap-2 text-sm text-ink-3 hover:text-ink transition-colors rounded"
          >
            <BookOpen className="w-4 h-4" strokeWidth={1.75} />
            What's behind this?
            <ChevronDown
              className={`w-4 h-4 transition-transform duration-300 ${docsOpen ? 'rotate-180' : ''}`}
              strokeWidth={1.75}
            />
          </button>

          <div className={docsOpen ? 'grid transition-all' : 'grid grid-rows-[0fr] transition-all'}>
            <div className="overflow-hidden">
              <div className="mt-4 rounded border border-line bg-panel/60 p-4 text-left space-y-4">
                <p className="text-sm text-ink leading-relaxed">
                  <strong className="font-semibold">SecurAI</strong> is an artifact risk
                  platform. Submit source code, a URL, or an image or video — two
                  analyzers examine it and return a calibrated risk score with itemised
                  evidence.
                </p>
                <div className="space-y-3">
                  {[
                    [
                      'Machine-facing',
                      '37-rule engine + classifier catch injection, leaked secrets and misconfiguration, reported with a line number, CWE, OWASP category and a fix.',
                    ],
                    [
                      'Human-facing',
                      'A CNN plus six forensic signals score synthetic media used for fraud — with a Grad-CAM overlay and a frame timeline as checkable evidence.',
                    ],
                    [
                      'One score',
                      'Both halves are deterministic rules fused with a learned model, combined into a single explainable score you can trace.',
                    ],
                    [
                      'Security',
                      'Every scan route enforces ownership, URL targets refuse private addresses, and uploaded media is held in memory and never written to disk.',
                    ],
                  ].map(([term, desc]) => (
                    <div key={term} className="grid grid-cols-[110px_1fr] gap-3 items-baseline">
                      <dt className="label">{term}</dt>
                      <dd className="text-sm text-ink-2 leading-relaxed">{desc}</dd>
                    </div>
                  ))}
                </div>
                <p className="text-xs text-ink-3 leading-relaxed">
                  A verdict is an indicator for human review, never proof. Full details
                  live in the README.
                </p>
              </div>
            </div>
          </div>

          {USE_MOCKS && (
            <p className="mt-8 rounded border border-high/40 bg-high/10 px-3 py-2 text-2xs text-high leading-relaxed">
              Demo mode is on — data is fabricated and no backend is used.
            </p>
          )}
        </div>
      </div>
      )}
    </div>
  );
};

export default Login;
