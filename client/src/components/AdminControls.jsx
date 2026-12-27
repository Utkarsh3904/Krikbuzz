import { useState } from 'react';
import { apiRequest } from '../api.js';

export function AdminControls({ matchId, paused, token }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function trigger(body) {
    setBusy(true);
    setError('');
    try {
      await apiRequest(`/api/matches/${matchId}/simulate`, {
        method: 'POST',
        token,
        body,
      });
    } catch (err) {
      setError(err.message || 'Simulate command failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      aria-label="Admin simulator controls"
      className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold text-amber-300">Admin Simulator Controls</span>
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            disabled={busy}
            onClick={() => trigger({ action: paused ? 'resume' : 'pause' })}
            className="rounded-lg border border-amber-500/40 bg-slate-900 px-2.5 py-1 text-amber-200 hover:bg-slate-800 disabled:opacity-50"
          >
            {paused ? 'Resume Loop' : 'Pause Loop'}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => trigger({})}
            className="rounded-lg bg-amber-500 px-2.5 py-1 font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
          >
            +1 Ball
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => trigger({ runs: 6 })}
            className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-slate-200 hover:bg-slate-700 disabled:opacity-50"
          >
            Sim 6
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => trigger({ isWicket: true, wicketType: 'bowled' })}
            className="rounded-lg border border-rose-500/40 bg-rose-500/15 px-2.5 py-1 text-rose-300 hover:bg-rose-500/25 disabled:opacity-50"
          >
            Sim Wicket
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => trigger({ extrasType: 'wide', extrasRuns: 1, runs: 0 })}
            className="rounded-lg border border-sky-500/40 bg-sky-500/15 px-2.5 py-1 text-sky-300 hover:bg-sky-500/25 disabled:opacity-50"
          >
            Sim Wide
          </button>
        </div>
      </div>
      {error ? <p className="mt-1.5 text-rose-400">{error}</p> : null}
    </section>
  );
}
