import { useState } from 'react';
import { apiRequest } from '../api.js';

export function FanChat({ matchId, messages, user, token, onRequireAuth }) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    if (!token || !user) {
      onRequireAuth();
      return;
    }
    const trimmed = text.trim();
    if (!trimmed) return;

    setSending(true);
    setError('');
    try {
      await apiRequest(`/api/matches/${matchId}/chat`, {
        method: 'POST',
        token,
        body: { text: trimmed },
      });
      setText('');
    } catch (err) {
      if (err.status === 422) {
        setError(`Blocked by moderation: ${err.data?.reason || 'Abusive content'}`);
      } else if (err.status === 429) {
        setError(err.message || 'Slow down! Max 5 messages per 10 seconds.');
      } else {
        setError(err.message || 'Could not send message');
      }
    } finally {
      setSending(false);
    }
  }

  return (
    <section
      aria-label="Live fan chat"
      className="flex flex-col rounded-xl border border-slate-800 bg-slate-900/70 p-3.5 h-[420px]"
    >
      <div className="flex items-center justify-between border-b border-slate-800 pb-2">
        <h3 className="text-sm font-semibold text-white">Fan Chat</h3>
        <span className="text-[11px] text-slate-400">5 msgs / 10s · AI moderated</span>
      </div>

      <div className="mt-2.5 flex-1 overflow-y-auto space-y-2 pr-1">
        {!messages || messages.length === 0 ? (
          <p className="text-xs text-slate-500 pt-4 text-center">
            No messages yet. Start the stadium banter!
          </p>
        ) : (
          messages.map((msg) => (
            <div
              key={msg._id}
              className="rounded-lg bg-slate-950/70 border border-slate-800/70 px-3 py-2"
            >
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="font-semibold text-emerald-300">
                  {msg.userName}
                  {msg.userRole === 'admin' ? (
                    <span className="ml-1.5 rounded bg-amber-500/20 px-1 py-0.5 text-[9px] text-amber-300">
                      ADMIN
                    </span>
                  ) : null}
                </span>
                <span className="text-slate-500">
                  {new Date(msg.createdAt).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-200 break-words">{msg.text}</p>
            </div>
          ))
        )}
      </div>

      {error ? (
        <p role="alert" className="mt-2 text-xs text-rose-400">
          {error}
        </p>
      ) : null}

      <form onSubmit={handleSubmit} className="mt-2.5 flex gap-2">
        <label htmlFor="chat-input" className="sr-only">
          Chat message
        </label>
        <input
          id="chat-input"
          type="text"
          maxLength={500}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={user ? 'Cheer your team…' : 'Sign in to join fan chat'}
          className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
        />
        <button
          type="submit"
          disabled={sending}
          className="rounded-lg bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-emerald-300"
        >
          {sending ? '…' : 'Send'}
        </button>
      </form>
    </section>
  );
}
