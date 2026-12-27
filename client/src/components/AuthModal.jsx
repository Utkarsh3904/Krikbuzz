import { useState } from 'react';
import { X } from 'lucide-react';
import { apiRequest } from '../api.js';

export function AuthModal({ open, onClose, onSuccess }) {
  const [mode, setMode] = useState('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  if (!open) return null;

  async function handleSubmit(e) {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const path = mode === 'signup' ? '/api/auth/signup' : '/api/auth/login';
      const body = mode === 'signup' ? { name, email, password } : { email, password };
      const data = await apiRequest(path, { method: 'POST', body });
      onSuccess(data.token, data.user);
      onClose();
    } catch (err) {
      setError(err.message || 'Authentication failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
    >
      <div className="w-full max-w-sm rounded-lg border border-[#E5E7EB] bg-white p-5">
        <div className="flex items-center justify-between">
          <h2 id="auth-modal-title" className="text-base font-bold text-[#1A1D21]">
            {mode === 'login' ? 'Sign in to Krikbuzz Live' : 'Create Fan Account'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sign in dialog"
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg text-[#6B7280] hover:bg-[#F5F6F7] hover:text-[#1A1D21]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-3 grid grid-cols-2 rounded-lg border border-[#E5E7EB] bg-[#F5F6F7] p-1 text-xs">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError('');
            }}
            className={`min-h-[40px] rounded-md font-semibold ${
              mode === 'login'
                ? 'bg-white text-[#1A1D21] border border-[#E5E7EB]'
                : 'text-[#6B7280]'
            }`}
          >
            Log In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('signup');
              setError('');
            }}
            className={`min-h-[40px] rounded-md font-semibold ${
              mode === 'signup'
                ? 'bg-white text-[#1A1D21] border border-[#E5E7EB]'
                : 'text-[#6B7280]'
            }`}
          >
            Sign Up
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          {mode === 'signup' ? (
            <div>
              <label
                htmlFor="auth-name"
                className="block text-xs font-semibold text-[#1A1D21] mb-1"
              >
                Name
              </label>
              <input
                id="auth-name"
                type="text"
                required
                minLength={2}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your name"
                className="min-h-[44px] w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-sm text-[#1A1D21] focus:border-[#0B6E4F] focus:outline-none"
              />
            </div>
          ) : null}

          <div>
            <label htmlFor="auth-email" className="block text-xs font-semibold text-[#1A1D21] mb-1">
              Email
            </label>
            <input
              id="auth-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="fan@example.com"
              className="min-h-[44px] w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-sm text-[#1A1D21] focus:border-[#0B6E4F] focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="auth-password"
              className="block text-xs font-semibold text-[#1A1D21] mb-1"
            >
              Password
            </label>
            <input
              id="auth-password"
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Min 6 characters"
              className="min-h-[44px] w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-sm text-[#1A1D21] focus:border-[#0B6E4F] focus:outline-none"
            />
          </div>

          {error ? (
            <p role="alert" className="text-xs font-medium text-[#D92D20]">
              {error}
            </p>
          ) : null}

          <button
            type="submit"
            disabled={loading}
            className="min-h-[44px] w-full rounded-lg bg-[#0B6E4F] py-2.5 text-sm font-semibold text-white hover:opacity-95 disabled:opacity-50"
          >
            {loading ? 'Please wait…' : mode === 'login' ? 'Sign In' : 'Create Account'}
          </button>
        </form>
      </div>
    </div>
  );
}
