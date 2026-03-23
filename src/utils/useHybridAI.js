// ─── useHybridAI.js ───────────────────────────────────────────────────────────
// Nexus Justice v5 — Phone-first AI routing
//
// PRIORITY ORDER FOR CHAT:
//   1. Gemma 3-1B on the advocate's phone (WebGPU/WASM via Transformers.js)
//      → Works completely offline. Zero cost. Total privacy.
//      → Downloaded once (~600 MB) via the landing page Day 2 download.
//   2. Sarvam-30B on Railway server (fallback if phone model not ready yet)
//      → Used only while Gemma is still downloading or loading.
//
// DRAFTING & RESEARCH always go to server (Sarvam-30B):
//   → Complex tasks need the full 30B model, phone Gemma 3-1B is too small.
//
// WEB SEARCH always goes to server (Serper.dev):
//   → Needs live internet anyway, no point running locally.
//
// RESULT: after Day 2 download, the advocate never pays per-token for chat.
// Sarvam API usage drops by ~80% once advocates have the model downloaded.
// ─────────────────────────────────────────────────────────────────────────────

import { useState, useEffect, useCallback, useRef } from 'react';
import api from '../api.js';
import localAI, { AI_STATUS } from './LocalAIController.js';

// ── Network status ────────────────────────────────────────────────────────────
export function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  useEffect(() => {
    const on  = () => setIsOnline(true);
    const off = () => setIsOnline(false);
    window.addEventListener('online',  on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online',  on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return isOnline;
}

// ── Main hook ─────────────────────────────────────────────────────────────────
export function useHybridAI(user) {
  const isOnline = useOnlineStatus();

  const [localStatus,   setLocalStatus]   = useState(localAI.status);
  const [localProgress, setLocalProgress] = useState(localAI.progress);
  const [localProgText, setLocalProgText] = useState(localAI.progressText);
  const initRef = useRef(false);

  // Subscribe to LocalAIController state changes
  useEffect(() => {
    const unsub = localAI.subscribe(({ status, progress, progressText }) => {
      setLocalStatus(status);
      setLocalProgress(progress);
      setLocalProgText(progressText);
    });
    setLocalStatus(localAI.status);
    setLocalProgress(localAI.progress);
    setLocalProgText(localAI.progressText);
    return unsub;
  }, []);

  // Auto-load model into memory when app starts (if already downloaded)
  useEffect(() => {
    if (localAI.isCached() && !localAI.isReady() && !localAI.isLoading() && !initRef.current) {
      initRef.current = true;
      // Load silently in background — no download, just load cached files into WebGPU
      localAI.init().catch(console.error).finally(() => { initRef.current = false; });
    }
  }, []); // Run once on mount

  const initLocalModel = useCallback(async (onProgress) => {
    if (localAI.isReady()) return;
    await localAI.init(onProgress);
  }, []);

  // ════════════════════════════════════════════════════════════════════════════
  // CHAT — Phone Gemma 3-1B FIRST, Sarvam server as fallback
  // ════════════════════════════════════════════════════════════════════════════
  const askAI = useCallback(async (message, history = [], options = {}) => {

    // ── PATH 1: On-device Gemma 3-1B (phone) ─────────────────────────────
    // Use this whenever the model is ready — online OR offline.
    // This is the primary path after Day 2 download.
    if (localAI.isReady()) {
      try {
        const reply = await localAI.chatOffline(
          message,
          history,
          user?.name || 'the advocate'
        );
        return {
          text:    reply,
          model:   'Gemma 3-1B (on your phone 📱)',
          source:  'local',
          searched: false,
          intent:  'CHAT',
          subscriptionExpired: false,
        };
      } catch (e) {
        console.warn('[HybridAI] On-device Gemma failed, falling back to server:', e.message);
        // fall through to server
      }
    }

    // ── PATH 2: Model downloaded but still loading into memory ────────────
    // Trigger load and ask server in the meantime
    if (localAI.isCached() && !localAI.isReady() && !localAI.isLoading()) {
      localAI.init().catch(console.error); // Start loading in background
    }

    // ── PATH 3: Server Sarvam-30B (fallback — while model loads or not downloaded) ──
    if (isOnline) {
      try {
        const res = await api.post('/api/ai/consult', {
          message,
          history: history.slice(-6).map(h => ({ role: h.role, text: h.text || h.content })),
          language:            options.language || 'en',
          languageInstruction: options.languageInstruction || '',
          detectedLanguage:    options.detectedLanguage    || '',
        });

        // If model is loading, add a hint to the response
        const hint = (localAI.isCached() && localAI.isLoading())
          ? '\n\n_⏳ On-device AI is loading — next message will be answered by Gemma on your phone._'
          : (!localAI.isCached()
            ? '\n\n_💡 Download the AI Brain (Settings → AI Brain) to answer offline without using data._'
            : '');

        return {
          text:    (res.data.reply || '') + hint,
          model:   'Sarvam-30B (server)',
          source:  'cloud',
          searched: res.data.searched || false,
          intent:  res.data.intent    || 'CHAT',
          subscriptionExpired: false,
        };
      } catch (e) {
        if (e.response?.status === 402 || e.response?.data?.error === 'subscription_expired') {
          return {
            text: '🔒 Your subscription has expired. Go to Notifications to renew.',
            model: 'blocked', source: 'blocked', subscriptionExpired: true,
          };
        }
        // Server also failed
      }
    }

    // ── PATH 4: Completely offline and model not ready ─────────────────────
    if (!localAI.isCached()) {
      return {
        text: '📥 **You are offline and the AI Brain is not downloaded yet.**\n\nTo use Nexus offline:\n1. Connect to Wi-Fi\n2. Go to **Settings → AI Brain**\n3. Download Gemma 3-1B (~600 MB, once only)\n\nAfter that, all chat works with zero internet.',
        model: 'not-downloaded', source: 'offline', subscriptionExpired: false,
      };
    }

    if (localAI.isLoading()) {
      return {
        text: '⏳ On-device AI is loading into memory (first time takes ~30 seconds). Please try again in a moment.',
        model: 'loading', source: 'offline', subscriptionExpired: false,
      };
    }

    return {
      text: '⚠️ No internet and on-device AI is not ready. Please try again.',
      model: 'unavailable', source: 'offline', subscriptionExpired: false,
    };

  }, [isOnline, user]);

  // ════════════════════════════════════════════════════════════════════════════
  // DRAFTING — always Sarvam-30B on server (needs full 30B for quality drafts)
  // ════════════════════════════════════════════════════════════════════════════
  const draftDocument = useCallback(async (instruction, currentDraft = '', caseFacts = '') => {
    if (!isOnline) {
      // Offline drafting with Gemma 3-1B — lower quality but works
      if (localAI.isReady()) {
        const text = await localAI.draftOffline(instruction, caseFacts);
        return {
          text,
          model: 'Gemma 3-1B (on-device — basic draft)',
          source: 'local',
          subscriptionExpired: false,
        };
      }
      return {
        text: '⚠️ Document drafting needs internet (uses Sarvam-30B for quality legal drafts). Connect to Wi-Fi and try again.',
        model: 'offline', subscriptionExpired: false,
      };
    }

    // Online — use Sarvam-30B via server for professional quality
    try {
      const res = await api.post('/api/ai/voice-draft', { instruction, currentDraft, caseFacts });
      return {
        text: res.data.reply || '',
        model: 'Sarvam-30B (server)',
        source: 'cloud',
        subscriptionExpired: false,
      };
    } catch (e) {
      if (e.response?.status === 402 || e.response?.data?.error === 'subscription_expired') {
        return { text: '🔒 Subscription expired.', model: 'blocked', subscriptionExpired: true };
      }
      // Server failed — try phone Gemma as last resort
      if (localAI.isReady()) {
        const text = await localAI.draftOffline(instruction, caseFacts);
        return { text, model: 'Gemma 3-1B (on-device fallback)', source: 'local', subscriptionExpired: false };
      }
      return { text: `Draft error: ${e.message}`, model: 'error', subscriptionExpired: false };
    }
  }, [isOnline]);

  // ════════════════════════════════════════════════════════════════════════════
  // RESEARCH — always server (needs live Serper.dev + Sarvam-30B)
  // ════════════════════════════════════════════════════════════════════════════
  const researchLegal = useCallback(async (query) => {
    if (!isOnline) {
      // If offline, phone Gemma can answer from training knowledge (no live search)
      if (localAI.isReady()) {
        const reply = await localAI.chatOffline(
          `Legal research question (answer from training knowledge, note you cannot access live case law): ${query}`,
          [], user?.name
        );
        return {
          text: reply + '\n\n_⚠️ This answer is from training data only. Connect to internet for live case law from Serper.dev._',
          model: 'Gemma 3-1B (offline — no live search)',
          results: [],
          source: 'local',
          subscriptionExpired: false,
        };
      }
      return {
        text: '🔍 Case law search needs internet (Serper.dev). Connect and try again.',
        model: 'offline', results: [], subscriptionExpired: false,
      };
    }

    try {
      const res = await api.post('/api/ai/search', { query });
      return {
        text:    res.data.summary || '',
        model:   'Serper.dev + Sarvam-30B',
        results: res.data.results || [],
        source:  'cloud',
        subscriptionExpired: false,
      };
    } catch (e) {
      if (e.response?.status === 402 || e.response?.data?.error === 'subscription_expired') {
        return { text: '🔒 Subscription expired.', model: 'blocked', results: [], subscriptionExpired: true };
      }
      return { text: `Research error: ${e.message}`, model: 'error', results: [], subscriptionExpired: false };
    }
  }, [isOnline, user]);

  const classifyIntent = useCallback((q) => localAI.classifyIntent(q), []);

  // ── Status helpers for UI ─────────────────────────────────────────────────
  const localAIReady    = localStatus === AI_STATUS.READY;
  const usingLocalAI    = localAIReady; // now always preferred, not just offline
  const localModelStatus = localAIReady ? 'ready' : localStatus;

  // What the UI should show as the current model
  const modelLabel = localAIReady
    ? 'Gemma 3-1B (on your phone 📱)'
    : isOnline
      ? (localAI.isCached() ? 'Sarvam-30B (loading phone AI…)' : 'Sarvam-30B (server)')
      : 'Offline';

  return {
    askAI,
    draftDocument,
    researchLegal,
    classifyIntent,

    isOnline,
    usingLocalAI,
    localAIReady,
    localModelStatus,
    localModelProgress:     localProgress,
    localModelProgressText: localProgText,
    initLocalModel,

    currentModel:  localAIReady ? 'gemma-3-1b-it' : 'sarvam-30b',
    modelLabel,
    draftModel:    'sarvam-30b',
    source:        localAIReady ? 'local' : (isOnline ? 'cloud' : 'offline'),

    // Backwards-compat stubs
    enableLocalModel:  () => {},
    setAutoDownload:   () => {},
    autoDownload:      false,
    localModelProgressText: localProgText,
  };
}

export default useHybridAI;
