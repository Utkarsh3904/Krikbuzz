import { useState } from 'react';
import { Mic, MicOff, Send } from 'lucide-react';
import { apiRequest } from '../api.js';
import { useVoiceAsk } from '../hooks/useVoiceAsk.js';

const SUGGESTED_QUESTIONS = [
  'What is the current score?',
  'Who is the top scorer?',
  'Who has the most wickets?',
  'Compare both teams so far',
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
      setError(err.message || 'Unable to answer right now.');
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

  function getSourceLabel(item) {
    if (item.refused) return { text: 'Out of scope', cls: 'text-[#C4600A]' };
    if (item.source === 'gemini') return { text: 'AI Assistant', cls: 'text-[#0B6E4F]' };
    if (item.source === 'db') return { text: 'Live Match Stats', cls: 'text-[#0B6E4F]' };
    return { text: 'Service notice', cls: 'text-[#6B7280]' };
  }

  return (
    <section
      aria-label="Ask the Match"
      className="flex flex-col rounded-lg border border-[#E5E7EB] bg-white overflow-hidden h-[calc(100dvh-230px)] min-h-[380px] lg:h-[440px]"
    >
      <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-[#E5E7EB]">
        <h3 className="text-sm font-bold text-[#1A1D21]">Ask the Match</h3>
        {supported ? (
          <label className="flex items-center gap-1.5 text-xs text-[#6B7280] cursor-pointer">
            <input
              type="checkbox"
              checked={speakReplies}
              onChange={(e) => setSpeakReplies(e.target.checked)}
              className="rounded border-[#D1D5DB] text-[#0B6E4F] focus:ring-[#0B6E4F]"
            />
            Read aloud
          </label>
        ) : null}
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        <div className="flex flex-wrap gap-1.5">
          {SUGGESTED_QUESTIONS.map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => submitQuestion(q)}
              className="min-h-[36px] rounded-lg border border-[#E5E7EB] bg-[#F5F6F7] px-2.5 py-1 text-xs font-medium text-[#1A1D21] hover:border-[#0B6E4F]"
            >
              {q}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="rounded-lg border border-[#E5E7EB] bg-[#F5F6F7] px-3 py-2.5 text-xs font-medium text-[#6B7280]">
            Checking live match stats…
          </div>
        ) : null}

        {history.length === 0 && !loading ? (
          <p className="py-6 text-center text-xs text-[#6B7280]">
            Ask anything about scores, batters, bowlers, partnerships, or overs in this match.
          </p>
        ) : (
          <div className="divide-y divide-[#E5E7EB]">
            {history.map((item) => {
              const badge = getSourceLabel(item);
              return (
                <div key={item.id} className="py-3 space-y-1">
                  <p className="text-xs font-semibold text-[#6B7280]">{item.question}</p>
                  <p className="text-sm text-[#1A1D21] leading-snug">{item.answer}</p>
                  <p className={`text-[11px] font-medium ${badge.cls}`}>{badge.text}</p>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="border-t border-[#E5E7EB] bg-[#F5F6F7] p-3 space-y-2">
        {error || voiceError ? (
          <p role="alert" className="text-xs font-medium text-[#D92D20]">
            {error || voiceError}
          </p>
        ) : null}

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
            placeholder={user ? 'Ask about this match…' : 'Sign in to ask'}
            className="min-h-[44px] flex-1 rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-sm text-[#1A1D21] placeholder-[#6B7280] focus:border-[#0B6E4F] focus:outline-none"
          />
          {supported ? (
            <button
              type="button"
              onClick={toggleListening}
              aria-label={listening ? 'Stop voice input' : 'Ask by voice'}
              className={`min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg border px-3 transition ${
                listening
                  ? 'border-[#D92D20] bg-[#D92D20] text-white'
                  : 'border-[#E5E7EB] bg-white text-[#1A1D21] hover:border-[#0B6E4F]'
              }`}
            >
              {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            </button>
          ) : null}
          <button
            type="submit"
            disabled={loading}
            aria-label="Submit question"
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg bg-[#0B6E4F] px-3.5 text-sm font-semibold text-white hover:opacity-95 disabled:opacity-50"
          >
            <Send className="h-4 w-4" />
          </button>
        </form>
      </div>
    </section>
  );
}
