import { useCallback, useEffect, useRef, useState } from 'react';

function mapSpeechError(code) {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'Microphone permission denied. Please allow mic access in browser settings.';
    case 'no-speech':
      return 'No speech detected. Tap Mic and speak clearly.';
    case 'audio-capture':
      return 'No microphone detected. Connect a microphone and try again.';
    case 'network':
      return 'Speech recognition requires an active internet connection.';
    case 'aborted':
      return '';
    default:
      return 'Speech recognition could not complete. Try typing your question.';
  }
}

/**
 * Wraps the browser Web Speech API for Voice "Ask the match" with clear error handling.
 */
export function useVoiceAsk({ onTranscript }) {
  const SpeechRecognition =
    typeof window !== 'undefined'
      ? window.SpeechRecognition || window.webkitSpeechRecognition
      : null;

  const [listening, setListening] = useState(false);
  const [voiceError, setVoiceError] = useState('');
  const recognitionRef = useRef(null);
  const onTranscriptRef = useRef(onTranscript);

  useEffect(() => {
    onTranscriptRef.current = onTranscript;
  }, [onTranscript]);

  const supported = Boolean(SpeechRecognition);

  const toggleListening = useCallback(() => {
    if (!SpeechRecognition) {
      setVoiceError('Voice input is not supported in this browser. Try Chrome or Edge.');
      return;
    }

    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setVoiceError('Voice recognition requires an internet connection.');
      return;
    }

    setVoiceError('');
    try {
      const recognition = new SpeechRecognition();
      recognition.lang = 'en-IN';
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;

      recognition.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript?.trim();
        if (transcript) {
          onTranscriptRef.current?.(transcript);
        } else {
          setVoiceError('Could not catch that. Please tap Mic and try again.');
        }
      };

      recognition.onerror = (event) => {
        const msg = mapSpeechError(event?.error);
        if (msg) setVoiceError(msg);
        setListening(false);
      };

      recognition.onend = () => {
        setListening(false);
      };

      recognitionRef.current = recognition;
      setListening(true);
      recognition.start();
    } catch {
      setVoiceError('Unable to start microphone. Check browser permissions or type your question.');
      setListening(false);
    }
  }, [SpeechRecognition, listening]);

  const speak = useCallback((text) => {
    if (typeof window === 'undefined' || !window.speechSynthesis || !text) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 1.05;
    window.speechSynthesis.speak(utterance);
  }, []);

  return {
    supported,
    listening,
    voiceError,
    toggleListening,
    speak,
  };
}
