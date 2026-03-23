// ─── useLiveVoice.js ──────────────────────────────────────────────────────────
// Live Streaming Voice AI for Nexus Justice v5
//
// FLOW:
//   Browser Web Speech STT (instant, free, multilingual)
//       ↓ transcript
//   Sarvam-30B ORCHESTRATOR (routes intent — CHAT / SEARCH / DRAFT)
//   OR Ollama Gemma3 if self-hosted VPS is configured
//       ├── CHAT   → /api/ai/consult    → Sarvam-30B answers
//       │             + Serper.dev web search if orchestrator decides needed
//       ├── SEARCH → /api/ai/search     → Serper.dev + Sarvam-30B synthesis
//       └── DRAFT  → /api/ai/voice-draft → Sarvam-30B legal drafting
//       ↓ reply text
//   Sarvam Bulbul v3 TTS OR Browser Web Speech TTS fallback
//
// AI keys needed: SARVAM_API_KEY (+ SERPER_API_KEY for web search)
// No Google / Gemini dependency.
// ─────────────────────────────────────────────────────────────────────────────

import { useState, useRef, useCallback, useEffect } from 'react';
import api from '../api.js';

// ── Cloud AI — routes to Gemma 3n on backend ─────────────────────────────────
async function cloudChat(message, history = [], context = '') {
  try {
    const res = await api.post('/api/ai/consult', {
      message: context ? `Context: ${context.slice(0, 400)}\n\nQuery: ${message}` : message,
      history: history.slice(-6),
    });
    if (res.data.reply) return { text: res.data.reply, source: res.data.model || 'gemma-3n' };
  } catch (e) {
    if (e.response?.status === 402) {
      return { text: '🔒 Subscription expired. Contact your Agency to renew.', source: 'blocked', expired: true };
    }
  }
  return { text: 'AI service unavailable. Please try again.', source: 'error' };
}

async function cloudDraft(instruction, caseFacts = '', context = '') {
  try {
    const res = await api.post('/api/ai/voice-draft', {
      instruction, caseFacts, context: context.slice(0, 800),
    });
    return { text: res.data.reply || '', source: res.data.model || 'gemma-3n' };
  } catch (e) {
    if (e.response?.status === 402) {
      return { text: '🔒 Subscription expired. Contact your Agency to renew.', source: 'blocked', expired: true };
    }
    return { text: 'Drafting unavailable. Please try again.', source: 'error' };
  }
}

async function cloudSearch(query) {
  try {
    const res = await api.post('/api/ai/search', { query });
    return { text: res.data.summary || '', source: res.data.model || 'sarvam-30b' };
  } catch {
    return { text: '', source: 'error' };
  }
}

// ── Intent classifier — local regex, no API round-trip ───────────────────────
function classifyIntent(text) {
  if (/draft|write|prepare|format|document|petition|notice|agreement|contract|vakalatnama/i.test(text))
    return 'DRAFT';
  if (/latest|recent|current|news|judgment|2024|2025|2026|today|now|case law|amendment/i.test(text))
    return 'SEARCH';
  return 'CHAT';
}

// ── Detect language from text ────────────────────────────────────────────────
function detectLang(text) {
  if (!text) return 'en-IN';
  if (/[\u0D00-\u0D7F]/.test(text)) return 'ml-IN';
  if (/[\u0900-\u097F]/.test(text)) return 'hi-IN';
  if (/[\u0B80-\u0BFF]/.test(text)) return 'ta-IN';
  if (/[\u0C00-\u0C7F]/.test(text)) return 'te-IN';
  if (/[\u0C80-\u0CFF]/.test(text)) return 'kn-IN';
  return 'en-IN';
}

// ── Browser TTS ───────────────────────────────────────────────────────────────
function browserSpeak(text, lang, onStart, onEnd) {
  if (!window.speechSynthesis || !text?.trim()) { onEnd?.(); return null; }
  window.speechSynthesis.cancel();
  const utt = new SpeechSynthesisUtterance(text.slice(0, 800));
  utt.lang = lang;
  utt.rate = 0.95;
  utt.pitch = 1.0;
  const voices = window.speechSynthesis.getVoices();
  const indVoice = voices.find(v =>
    v.lang === lang || v.lang.startsWith(lang.split('-')[0]) || v.lang.includes('IN')
  );
  if (indVoice) utt.voice = indVoice;
  utt.onstart = () => onStart?.();
  utt.onend = () => onEnd?.();
  utt.onerror = () => onEnd?.();
  window.speechSynthesis.speak(utt);
  return utt;
}

// ── Speak sentence-by-sentence so first words play instantly ─────────────────
async function speakInstant(text, lang, onStart, onDone, shouldContinue) {
  if (!text?.trim()) { onDone?.(); return; }
  const sentences = text
    .replace(/([.!?।॥\n])\s*/g, '$1|||')
    .split('|||')
    .map(s => s.trim())
    .filter(s => s.length > 2);
  if (!sentences.length) { onDone?.(); return; }
  for (let i = 0; i < sentences.length; i++) {
    if (shouldContinue && !shouldContinue()) break;
    await new Promise(resolve => {
      browserSpeak(sentences[i], lang, i === 0 ? onStart : undefined, resolve);
    });
    if (i < sentences.length - 1) await new Promise(r => setTimeout(r, 100));
  }
  onDone?.();
}

// ─────────────────────────────────────────────────────────────────────────────
// Main hook
// ─────────────────────────────────────────────────────────────────────────────
export function useLiveVoice({
  onTranscript,
  onThinking,
  onReply,
  onSpeaking,
  onListening,
  onError,
  onDraftReady,
  history = [],
  context = '',
  autoRestart = true,
} = {}) {

  const [status, setStatus] = useState('idle'); // idle|listening|thinking|speaking|error
  // modelStatus is always 'ready' — no download needed
  const modelStatus   = 'ready';
  const modelProgress = 100;
  const modelText     = 'Sarvam-30B Orchestrator + Serper.dev Search';

  const activeRef      = useRef(false);
  const busyRef        = useRef(false);
  const recognitionRef = useRef(null);
  const speakingRef    = useRef(false);
  const langRef        = useRef('en-IN');
  const autoRestartRef = useRef(autoRestart);
  autoRestartRef.current = autoRestart;

  // ── Main AI orchestrator ──────────────────────────────────────────────────
  const processQuery = useCallback(async (transcript) => {
    onTranscript?.(transcript);
    langRef.current = detectLang(transcript);
    onThinking?.();
    setStatus('thinking');
    busyRef.current = true;

    let replyText = '';
    let source = 'gemma-3n';

    try {
      if (!navigator.onLine) {
        replyText = '📵 You are offline. Nexus AI requires an internet connection. Please reconnect.';
        source = 'offline';
      } else {
        const intent = classifyIntent(transcript);

        if (intent === 'DRAFT') {
          const result = await cloudDraft(transcript, '', context);
          replyText = result.text;
          source = result.source;
          if (replyText && !result.expired) onDraftReady?.(replyText);

        } else if (intent === 'SEARCH') {
          const result = await cloudSearch(transcript);
          replyText = result.text;
          source = result.source;
          // fallback to chat if search returns nothing
          if (!replyText) {
            const chat = await cloudChat(transcript, history, context);
            replyText = chat.text;
            source = chat.source;
          }

        } else {
          // CHAT — Gemma 3n
          const result = await cloudChat(transcript, history, context);
          replyText = result.text;
          source = result.source;
        }
      }
    } catch (e) {
      console.error('Voice AI error:', e);
      replyText = 'An error occurred. Please try again.';
      source = 'error';
      onError?.(e.message);
    }

    setStatus('speaking');
    onReply?.(replyText, source);
    onSpeaking?.(true);
    busyRef.current = true;

    await speakInstant(
      replyText,
      langRef.current,
      undefined,
      () => {
        onSpeaking?.(false);
        speakingRef.current = false;
        busyRef.current = false;
        setStatus('idle');
        if (activeRef.current && autoRestartRef.current) {
          setTimeout(() => startListening(), 300);
        }
      },
      () => activeRef.current
    );
  }, [history, context, onTranscript, onThinking, onReply, onSpeaking, onError, onDraftReady]);

  // ── Browser Web Speech STT ────────────────────────────────────────────────
  const startListening = useCallback(() => {
    if (!activeRef.current || busyRef.current) return;
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { onError?.('Speech recognition not supported on this browser.'); return; }

    if (recognitionRef.current) {
      try { recognitionRef.current.abort(); } catch {}
      recognitionRef.current = null;
    }

    const rec = new SR();
    rec.continuous = false;
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.lang = langRef.current || 'en-IN';

    rec.onstart = () => { setStatus('listening'); onListening?.(true); };
    rec.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript?.trim();
      if (transcript && transcript.length > 1) {
        recognitionRef.current = null;
        onListening?.(false);
        processQuery(transcript);
      }
    };
    rec.onnomatch = () => {
      onListening?.(false);
      setStatus('idle');
      if (activeRef.current) setTimeout(() => startListening(), 500);
    };
    rec.onerror = (e) => {
      onListening?.(false);
      setStatus('idle');
      if (e.error === 'no-speech' || e.error === 'audio-capture') {
        if (activeRef.current && !busyRef.current) setTimeout(() => startListening(), 800);
      } else if (e.error === 'not-allowed') {
        onError?.('Microphone access denied. Please allow mic permission in browser settings.');
      }
    };
    rec.onend = () => {
      onListening?.(false);
      if (activeRef.current && !busyRef.current && status !== 'thinking' && status !== 'speaking') {
        setTimeout(() => startListening(), 400);
      }
    };

    recognitionRef.current = rec;
    try { rec.start(); } catch {}
  }, [processQuery, onListening, onError, status]);

  // ── Stop all ──────────────────────────────────────────────────────────────
  const stopAll = useCallback(() => {
    activeRef.current = false;
    busyRef.current = false;
    speakingRef.current = false;
    if (recognitionRef.current) {
      try { recognitionRef.current.abort(); } catch {}
      recognitionRef.current = null;
    }
    window.speechSynthesis?.cancel();
    setStatus('idle');
    onListening?.(false);
    onSpeaking?.(false);
  }, [onListening, onSpeaking]);

  // ── Start / Stop ──────────────────────────────────────────────────────────
  const start = useCallback(async () => {
    activeRef.current = true;
    busyRef.current = false;
    startListening();
  }, [startListening]);

  const stop = useCallback(() => stopAll(), [stopAll]);

  // ── Speak arbitrary text ──────────────────────────────────────────────────
  const speak = useCallback((text, onDone) => {
    const lang = detectLang(text);
    speakInstant(text, lang, undefined, onDone, () => true);
  }, []);

  const speakReply = useCallback(async (text) => {
    if (!text?.trim()) return;
    const lang = detectLang(text);
    onSpeaking?.(true);
    await speakInstant(text, lang, undefined, () => onSpeaking?.(false), () => true);
  }, [onSpeaking]);

  const stopSpeaking = useCallback(() => {
    window.speechSynthesis?.cancel();
    speakingRef.current = false;
    onSpeaking?.(false);
  }, [onSpeaking]);

  // Backwards-compat stub — no-op since there's no model to download
  const enableLocalModel = useCallback(() => {
    localStorage.removeItem('nx_local_ai_enabled');
  }, []);

  // Cleanup on unmount
  useEffect(() => {
    return () => { stopAll(); };
  }, []);

  return {
    status,
    modelStatus,    // always 'ready'
    modelProgress,  // always 100
    modelText,
    start,
    stop,
    speak,
    speakReply,
    stopSpeaking,
    enableLocalModel,
    isReady: true,  // always true — Gemma 3n is server-side
  };
}

export default useLiveVoice;
