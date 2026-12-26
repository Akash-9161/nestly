import React, { useState } from 'react';
import { ArrowLeft, Loader2, Lock, Mail, User } from 'lucide-react';
import { NestlyLogo } from './NestlyLogo';

interface AuthViewProps {
  initialMode: 'signup' | 'login';
  onBack: () => void;
  onSignup: (params: {
    name: string;
    email: string;
    password: string;
    timezone: string;
  }) => Promise<void>;
  onLogin: (params: { email: string; password: string }) => Promise<void>;
  onDemoLogin: (persona: 'akash' | 'maya') => Promise<void>;
  firebaseMode: boolean;
}

export const AuthView: React.FC<AuthViewProps> = ({
  initialMode,
  onBack,
  onSignup,
  onLogin,
  onDemoLogin,
  firebaseMode,
}) => {
  const [mode, setMode] = useState<'signup' | 'login'>(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const detectedTz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (mode === 'signup') {
        await onSignup({
          name: name.trim(),
          email: email.trim(),
          password,
          timezone: detectedTz,
        });
      } else {
        await onLogin({ email: email.trim(), password });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8F8F4] flex flex-col justify-center px-4 py-8">
      <div className="max-w-md w-full mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#616961] hover:text-[#242824]"
          >
            <ArrowLeft className="w-4 h-4" />
            Back
          </button>
          <NestlyLogo size="sm" />
        </div>

        <div className="rounded-3xl bg-white border border-[#E4E6DF] shadow-soft p-6 sm:p-7 space-y-5">
          <div>
            <h1 className="text-xl font-semibold text-[#242824]">
              {mode === 'signup' ? 'Create your Nestly account' : 'Welcome back'}
            </h1>
            <p className="text-xs text-[#616961] mt-1">
              {mode === 'signup'
                ? 'Set up your profile, then create or join a shared household.'
                : 'Sign in to check today’s household tasks and reminders.'}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#F4F5F0]">
            <button
              type="button"
              onClick={() => {
                setMode('signup');
                setError(null);
              }}
              className={`py-2 rounded-lg text-xs font-medium transition-colors ${
                mode === 'signup' ? 'bg-white text-[#242824] shadow-sm' : 'text-[#616961]'
              }`}
            >
              Sign up
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`py-2 rounded-lg text-xs font-medium transition-colors ${
                mode === 'login' ? 'bg-white text-[#242824] shadow-sm' : 'text-[#616961]'
              }`}
            >
              Log in
            </button>
          </div>

          {error && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-800">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'signup' && (
              <div>
                <label className="block text-xs font-medium text-[#242824] mb-1.5">Your name</label>
                <div className="relative">
                  <User className="w-4 h-4 text-[#7D857D] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Akash"
                    className="w-full pl-9 pr-3.5 py-2.5 rounded-xl border border-[#D8DCD3] bg-[#FCFDFB] text-sm focus:outline-none focus:ring-2 focus:ring-[#244C3A]/20 focus:border-[#244C3A]"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-[#242824] mb-1.5">Email</label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[#7D857D] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="akash@example.com"
                  className="w-full pl-9 pr-3.5 py-2.5 rounded-xl border border-[#D8DCD3] bg-[#FCFDFB] text-sm focus:outline-none focus:ring-2 focus:ring-[#244C3A]/20 focus:border-[#244C3A]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#242824] mb-1.5">Password</label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#7D857D] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 6 characters"
                  className="w-full pl-9 pr-3.5 py-2.5 rounded-xl border border-[#D8DCD3] bg-[#FCFDFB] text-sm focus:outline-none focus:ring-2 focus:ring-[#244C3A]/20 focus:border-[#244C3A]"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 rounded-xl bg-[#244C3A] text-white text-sm font-medium hover:bg-[#1D3E2F] transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              {mode === 'signup' ? 'Continue' : 'Log in'}
            </button>
          </form>

          {!firebaseMode && (
            <div className="pt-4 border-t border-[#F0F1EC] space-y-2">
              <p className="text-[11px] text-[#616961] text-center">
                Quick demo access (pre-seeded household “Our Home”)
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => onDemoLogin('akash')}
                  className="py-2 px-3 rounded-xl border border-[#D8DCD3] text-xs font-medium hover:border-[#244C3A] transition-colors"
                >
                  Demo: Akash
                </button>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => onDemoLogin('maya')}
                  className="py-2 px-3 rounded-xl border border-[#D8DCD3] text-xs font-medium hover:border-[#244C3A] transition-colors"
                >
                  Demo: Maya
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
