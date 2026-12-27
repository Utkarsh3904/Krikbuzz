import { useState } from 'react';
import { apiRequest } from '../api.js';
import { useVoiceAsk } from '../hooks/useVoiceAsk.js';

const SUGGESTED_QUESTIONS = [
  'What is the current score?',
  'Who is the top scorer?',
  'Who has the most wickets?',
  'What are the extras?',
];

export function AskTheMatch({ matchId, user, token, onRequireAuth }) {
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [history, setHistory] = useState([]);
  const [speakReplies, setSpeakReplies] = useState(false);

  async function submitQuestion(rawQuestion) {
    const q = (rawQuestion ?? question).trim();
    if (!q) return;

    if (!token || !user) {
      onRequireAuth();
      return;
    }

    setLoading(true);
    setError('');
    try {
      const data = await apiRequest(`/api/matches/${matchId}/ask`, {
        method: 'POST',
        token,
        body: { question: q },
      });
      setHistory((prev) => [{ id: Date.now(), question: q, ...data }, ...prev]);
      setQuestion('');
      if (speakReplies && data.answer) {
        speak(data.answer);
      }
    } catch (err) {
      setError(err.message || 'Failed to ask the match');
    } finally {
      setLoading(false);
    }
  }

  const { supported, listening, voiceError, toggleListening, speak } = useVoiceAsk({
    onTranscript: (transcript) => {
      setQuestion(transcript);
      submitQuestion(transcript);
    },
  });

  return (
    <section
      aria-label="Ask the match AI"
      className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5 space-y-3"
    >
      <div className="flex items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-white">Ask the Match</h3>
          <p className="text-[11px] text-slate-400">
            Grounded strictly in live match data (no guessed numbers)
          </p>
        </div>
        {supported ? (
          <label className="flex items-center gap-1.5 text-[11px] text-slate-400 cursor-pointer">
            <input
              type="checkbox"
              checked={speakReplies}
              onChange={(e) => setSpeakReplies(e.target.checked)}
              className="rounded border-slate-700 bg-slate-950 text-emerald-500 focus:ring-emerald-400"
            />
            Read aloud
          </label>
        ) : null}
      </div>

      <div className="flex flex-wrap gap-1.5">
        {SUGGESTED_QUESTIONS.map((q) => (
          <button
            key={q}
            type="button"
            onClick={() => submitQuestion(q)}
            className="rounded-full border border-slate-700 bg-slate-800/80 px-2.5 py-1 text-[11px] text-slate-300 hover:border-emerald-500/60 hover:text-white focus:outline-none focus:ring-2 focus:ring-emerald-400"
          >
            {q}
          </button>
        ))}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          submitQuestion();
        }}
        className="flex gap-2"
      >
        <label htmlFor="ask-input" className="sr-only">
          Ask a question about this match
        </label>
        <input
          id="ask-input"
          type="text"
          maxLength={300}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder={user ? 'Ask stats, batters, bowlers…' : 'Sign in to ask the match'}
          className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
        />
        {supported ? (
          <button
            type="button"
            onClick={toggleListening}
            aria-label={listening ? 'Stop voice input' : 'Ask by voice'}
            title={listening ? 'Stop listening' : 'Voice Ask'}
            className={`rounded-lg border px-3 py-2 text-xs font-medium transition focus:outline-none focus:ring-2 focus:ring-emerald-400 ${
              listening
                ? 'border-rose-500 bg-rose-500/20 text-rose-300 animate-pulse'
                : 'border-slate-700 bg-slate-800 text-slate-200 hover:border-slate-600'
            }`}
          >
            {listening ? 'Listening…' : 'Mic'}
          </button>
        ) : null}
        <button
          type="submit"
          disabled={loading}
          className="rounded-lg bg-indigo-500 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-400 disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-indigo-300"
        >
          {loading ? '…' : 'Ask'}
        </button>
      </form>

      {error || voiceError ? (
        <p role="alert" className="text-xs text-rose-400">
          {error || voiceError}
        </p>
      ) : null}

      {history.length > 0 ? (
        <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
          {history.map((item) => (
            <div
              key={item.id}
              className="rounded-lg border border-slate-800 bg-slate-950/70 p-2.5 text-xs space-y-1"
            >
              <p className="font-medium text-slate-400">Q: {item.question}</p>
              <p className="text-slate-100 leading-relaxed">{item.answer}</p>
              <div className="flex items-center gap-2 text-[10px] text-slate-500">
                <span
                  className={
                    item.refused
                      ? 'text-amber-300'
                      : item.source === 'unavailable'
                        ? 'text-rose-300'
                        : item.source === 'gemini'
                          ? 'text-indigo-300'
                          : 'text-emerald-400'
                  }
                >
                  {item.refused
                    ? 'Out of scope / Unavailable'
                    : item.source === 'gemini'
                      ? 'AI Generated (Gemini)'
                      : item.source === 'db'
                        ? 'Deterministic Fallback (Live DB)'
                        : 'AI Temporarily Unavailable'}
                </span>
              </div>
            </div>
          ))}
        </div>
      ) : null}
    </section>
  );
}
