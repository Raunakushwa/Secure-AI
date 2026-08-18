import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ShieldHalf, AlertCircle, ArrowRight, Loader2 } from 'lucide-react';
import { useAuth } from '../App';
import { loginUser, registerUser, ApiError, USE_MOCKS } from '../services/api';

const Login: React.FC = () => {
  const [isLogin, setIsLogin] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const { login } = useAuth();
  const navigate = useNavigate();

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
    <div className="min-h-screen grid lg:grid-cols-[1fr_460px]">
      {/* ---------------------------------------------------------- editorial
          The left panel states what the tool does, in plain words. A security
          product earns trust by being specific, not by looking futuristic. */}
      <section className="hidden lg:flex flex-col justify-between p-12 border-r border-line bg-panel/40">
        <div className="flex items-center gap-2.5">
          <ShieldHalf className="w-[18px] h-[18px]" strokeWidth={1.75} />
          <span className="text-[15px] font-semibold tracking-tight">
            Secur<span className="text-ink-3">AI</span>
          </span>
        </div>

        <div className="max-w-md">
          <h1 className="text-3xl font-semibold tracking-tight text-balance">
            Two attack surfaces, one evidence trail.
          </h1>
          <p className="mt-4 text-ink-2 leading-relaxed">
            Submit source code, a URL, or an image or video. Each is examined by a
            rule engine and a trained model, and returns a score you can trace back
            to the line or the frame that caused it.
          </p>

          <dl className="mt-10 space-y-5">
            {[
              ['Code and URL', '37 rules mapped to CWE and OWASP, reported with line numbers and a fix.'],
              ['Media', 'A CNN scores the face; six forensic signals stand beside it as checkable evidence.'],
              ['Every verdict', 'Shows which half produced it, and says plainly where it is unreliable.'],
            ].map(([term, desc]) => (
              <div key={term} className="grid grid-cols-[112px_1fr] gap-5 items-baseline">
                <dt className="label">{term}</dt>
                <dd className="text-sm text-ink-2 leading-relaxed">{desc}</dd>
              </div>
            ))}
          </dl>
        </div>

        <p className="text-2xs text-ink-3 max-w-md leading-relaxed">
          Detection is an aid to review, not proof. Findings should be confirmed
          before anyone acts on them.
        </p>
      </section>

      {/* ------------------------------------------------------------ the form */}
      <section className="flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-sm animate-fade-up">
          <div className="lg:hidden flex items-center gap-2.5 mb-10">
            <ShieldHalf className="w-[18px] h-[18px]" strokeWidth={1.75} />
            <span className="text-[15px] font-semibold tracking-tight">
              Secur<span className="text-ink-3">AI</span>
            </span>
          </div>

          <h2 className="text-xl font-semibold tracking-tight">
            {isLogin ? 'Sign in' : 'Create an account'}
          </h2>
          <p className="mt-1.5 text-sm text-ink-3">
            {isLogin ? 'Your scans stay private to your account.' : 'No email confirmation required.'}
          </p>

          <form onSubmit={submit} className="mt-8 space-y-4">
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

          {USE_MOCKS && (
            <p className="mt-8 rounded border border-high/40 bg-high/10 px-3 py-2 text-2xs text-high leading-relaxed">
              Demo mode is on — data is fabricated and no backend is used.
            </p>
          )}
        </div>
      </section>
    </div>
  );
};

export default Login;
