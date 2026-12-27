import { useEffect, useRef, useState } from 'react';
import { Send } from 'lucide-react';
import { apiRequest } from '../api.js';

export function FanChat({ matchId, messages, user, token, onRequireAuth }) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const listRef = useRef(null);

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages?.length]);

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
        setError(`Blocked by moderation: ${err.data?.reason || 'Please keep chat respectful.'}`);
      } else if (err.status === 429) {
        setError(err.message || 'Slow down — max 5 messages per 10 seconds.');
      } else {
        setError(err.message || 'Could not send message.');
      }
    } finally {
      setSending(false);
    }
  }

  return (
    <section
      aria-label="Live fan chat"
      className="flex flex-col rounded-lg border border-[#E5E7EB] bg-white overflow-hidden h-[calc(100dvh-230px)] min-h-[360px] lg:h-[420px]"
    >
      <div className="flex items-center justify-between px-4 py-3 border-b border-[#E5E7EB]">
        <h3 className="text-sm font-bold text-[#1A1D21]">Fan Chat</h3>
        <span className="text-[11px] font-medium text-[#6B7280]">Moderated · 5 msgs / 10s</span>
      </div>

      <div ref={listRef} className="flex-1 overflow-y-auto divide-y divide-[#E5E7EB] px-4">
        {!messages || messages.length === 0 ? (
          <p className="py-10 text-center text-xs text-[#6B7280]">
            No messages yet. Start the match discussion.
          </p>
        ) : (
          messages.map((msg) => (
            <div key={msg._id} className="py-2.5">
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="font-semibold text-[#0B6E4F]">
                  {msg.userName}
                  {msg.userRole === 'admin' ? (
                    <span className="ml-1.5 rounded bg-[#F5F6F7] border border-[#E5E7EB] px-1 py-0.5 text-[10px] text-[#1A1D21]">
                      Admin
                    </span>
                  ) : null}
                </span>
                <span className="text-[#6B7280] tabular-nums">
                  {new Date(msg.createdAt).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>
              <p className="mt-0.5 text-sm text-[#1A1D21] break-words">{msg.text}</p>
            </div>
          ))
        )}
      </div>

      <div className="border-t border-[#E5E7EB] bg-[#F5F6F7] p-3 space-y-2">
        {sending ? (
          <p className="text-[11px] font-medium text-[#6B7280]">Sending message…</p>
        ) : null}
        {error ? (
          <p role="alert" className="text-xs font-medium text-[#D92D20]">
            {error}
          </p>
        ) : null}
        <form onSubmit={handleSubmit} className="flex gap-2">
          <label htmlFor="chat-input" className="sr-only">
            Chat message
          </label>
          <input
            id="chat-input"
            type="text"
            maxLength={500}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={user ? 'Write a message…' : 'Sign in to join fan chat'}
            className="min-h-[44px] flex-1 rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-sm text-[#1A1D21] placeholder-[#6B7280] focus:border-[#0B6E4F] focus:outline-none"
          />
          <button
            type="submit"
            disabled={sending}
            aria-label="Send chat message"
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg bg-[#0B6E4F] px-3.5 text-sm font-semibold text-white hover:opacity-95 disabled:opacity-50"
          >
            <Send className="h-4 w-4" />
          </button>
        </form>
      </div>
    </section>
  );
}
