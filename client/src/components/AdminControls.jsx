import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { X } from 'lucide-react';
import { apiRequest } from '../api.js';

export function AdminDrawer({ open, onClose, matchId, paused, token }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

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
      setError(err.message || 'Simulator action failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <AnimatePresence>
      {open ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Admin Simulator Controls"
          className="fixed inset-0 z-50 flex justify-end"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/30"
          />

          <motion.aside
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
            className="relative z-10 w-full max-w-xs bg-white border-l border-[#E5E7EB] p-5 flex flex-col gap-4"
          >
            <div className="flex items-center justify-between border-b border-[#E5E7EB] pb-3">
              <h2 className="text-base font-bold text-[#1A1D21]">Match Simulator</h2>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close simulator drawer"
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg text-[#6B7280] hover:bg-[#F5F6F7] hover:text-[#1A1D21]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => trigger({ action: paused ? 'resume' : 'pause' })}
                className="min-h-[44px] w-full rounded-lg border border-[#E5E7EB] bg-[#F5F6F7] px-4 py-2 text-sm font-semibold text-[#1A1D21] hover:border-[#0B6E4F] disabled:opacity-50"
              >
                {paused ? 'Resume Auto-Simulator' : 'Pause Auto-Simulator'}
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={() => trigger({})}
                className="min-h-[44px] w-full rounded-lg bg-[#0B6E4F] px-4 py-2 text-sm font-semibold text-white hover:opacity-95 disabled:opacity-50"
              >
                Bowl Next Delivery
              </button>

              <div className="grid grid-cols-2 gap-2 pt-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => trigger({ runs: 4 })}
                  className="min-h-[44px] rounded-lg border border-[#1570EF] bg-white px-3 py-2 text-xs font-bold text-[#1570EF] hover:bg-[#F5F6F7] disabled:opacity-50"
                >
                  Bowl 4
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => trigger({ runs: 6 })}
                  className="min-h-[44px] rounded-lg border border-[#C4600A] bg-white px-3 py-2 text-xs font-bold text-[#C4600A] hover:bg-[#F5F6F7] disabled:opacity-50"
                >
                  Bowl 6
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => trigger({ isWicket: true, wicketType: 'bowled' })}
                  className="min-h-[44px] rounded-lg border border-[#D92D20] bg-white px-3 py-2 text-xs font-bold text-[#D92D20] hover:bg-[#F5F6F7] disabled:opacity-50"
                >
                  Bowl Wicket
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => trigger({ extrasType: 'wide', extrasRuns: 1, runs: 0 })}
                  className="min-h-[44px] rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-xs font-bold text-[#1A1D21] hover:bg-[#F5F6F7] disabled:opacity-50"
                >
                  Bowl Wide
                </button>
              </div>
            </div>

            {error ? (
              <p role="alert" className="text-xs font-medium text-[#D92D20]">
                {error}
              </p>
            ) : null}
          </motion.aside>
        </div>
      ) : null}
    </AnimatePresence>
  );
}
