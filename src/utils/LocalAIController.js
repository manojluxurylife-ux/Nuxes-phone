// ─── LocalAIController.js ─────────────────────────────────────────────────────
// Nexus Justice v5 — REAL on-device Gemma 3-1B via Transformers.js
//
// Architecture:
//   Online  → Gemma 3n-E4B-IT on Railway backend (fast, server-side)
//   Offline → Gemma-3-1B-Instruct running IN THE BROWSER via WebGPU/WASM
//
// The on-device model is downloaded once via Transformers.js which uses
// the browser's Cache Storage API automatically. Files persist forever
// (navigator.storage.persist() is called on first download).
//
// Model: HuggingFace  onnx-community/gemma-3-1b-it-ONNX-GQA-Q4
// Size:  ~600 MB (downloaded once, cached permanently)
// Runs:  WebGPU (fast) → WASM fallback (slower, always works)
// ─────────────────────────────────────────────────────────────────────────────

import api from '../api.js';

// ── Status constants ──────────────────────────────────────────────────────────
export const AI_STATUS = {
  IDLE:         'idle',         // Not initialised yet
  CHECKING:     'checking',     // Checking if model is cached
  DOWNLOADING:  'downloading',  // Actively downloading
  LOADING:      'loading',      // Loading into memory / WebGPU
  READY:        'ready',        // On-device model is ready
  API_READY:    'api-ready',    // Using server-side API (online)
  ERROR:        'error',        // Something went wrong
  UNSUPPORTED:  'unsupported',  // Browser doesn't support WebGPU/WASM
};

// ── Response cache (avoids duplicate calls) ───────────────────────────────────
const _cache   = new Map();
const CACHE_TTL = 5 * 60 * 1000;
function getCached(k)    { const e = _cache.get(k); if (!e || Date.now()-e.ts > CACHE_TTL) { _cache.delete(k); return null; } return e.v; }
function setCache(k, v)  { if (_cache.size > 40) _cache.delete(_cache.keys().next().value); _cache.set(k, { v, ts: Date.now() }); }

// ── Singleton pipeline reference ──────────────────────────────────────────────
let _pipeline  = null;
let _initPromise = null;

class LocalAIController {
  constructor() {
    this.status      = AI_STATUS.IDLE;
    this.progress    = 0;          // 0–100
    this.progressText = '';
    this.error       = null;
    this.model       = 'gemma-3-1b-it';
    this._listeners  = new Set();

    // On construction, check if already cached
    this._checkCacheQuietly();
  }

  // ── Listener system so React components can re-render on status change ────
  subscribe(fn)   { this._listeners.add(fn); return () => this._listeners.delete(fn); }
  _emit()         { this._listeners.forEach(fn => fn({ status: this.status, progress: this.progress, progressText: this.progressText, error: this.error })); }

  _setState(status, progress = this.progress, progressText = '', error = null) {
    this.status = status; this.progress = progress;
    this.progressText = progressText; this.error = error;
    this._emit();
  }

  // ── Quietly check cache without triggering a download ─────────────────────
  async _checkCacheQuietly() {
    try {
      this._setState(AI_STATUS.CHECKING, 0, 'Checking for cached model…');
      const caches   = await window.caches.keys();
      const hasModel = caches.some(c => c.includes('transformers') || c.includes('gemma'));
      if (hasModel) {
        // Model files found — mark as downloadable without full load
        this._setState(AI_STATUS.IDLE, 100, 'Model cached — tap to activate');
        localStorage.setItem('nj_dl_gemma', Date.now().toString());
      } else {
        this._setState(AI_STATUS.IDLE, 0, 'Not downloaded yet');
      }
    } catch {
      this._setState(AI_STATUS.IDLE, 0, '');
    }
  }

  // ── Main init: downloads model if needed, loads into WebGPU/WASM ──────────
  async init(onProgress) {
    if (_pipeline) { this._setState(AI_STATUS.READY, 100, 'On-device AI ready'); return; }
    if (_initPromise) return _initPromise;

    _initPromise = this._doInit(onProgress);
    return _initPromise;
  }

  async _doInit(onProgress) {
    try {
      // 1. Request persistent storage so browser never deletes the model
      if (navigator.storage?.persist) {
        const persisted = await navigator.storage.persist();
        console.log('[NexusAI] Storage persist:', persisted ? '✓ permanent' : 'best-effort');
      }

      // 2. Dynamically import Transformers.js (CDN — not bundled to keep APK small)
      this._setState(AI_STATUS.DOWNLOADING, 1, 'Loading AI library…');
      const { pipeline, env } = await import(
        'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1'
      );

      // 3. Force cache storage (prevents re-download on next open)
      env.useBrowserCache = true;
      env.allowRemoteModels = true;

      // 4. Determine best execution provider
      const hasWebGPU = !!navigator.gpu;
      const device    = hasWebGPU ? 'webgpu' : 'wasm';
      console.log(`[NexusAI] Using ${device.toUpperCase()}`);

      this._setState(AI_STATUS.DOWNLOADING, 5, `Preparing AI model download…`);

      // 5. Load / download the model
      // onnx-community/gemma-3-1b-it-ONNX-GQA-Q4 is ~600 MB, 4-bit quantised
      _pipeline = await pipeline(
        'text-generation',
        'onnx-community/gemma-3-1b-it-ONNX-GQA-Q4',
        {
          device,
          dtype: 'q4',                    // 4-bit quantisation — fits in ~600 MB
          progress_callback: (info) => {
            if (info.status === 'downloading') {
              const pct = info.total > 0
                ? Math.round((info.loaded / info.total) * 100)
                : 0;
              const mb    = (info.loaded  / 1024 / 1024).toFixed(0);
              const total = (info.total   / 1024 / 1024).toFixed(0);
              const text  = `Downloading AI brain… ${mb} MB / ${total} MB`;
              this._setState(AI_STATUS.DOWNLOADING, 5 + pct * 0.85, text);
              onProgress?.(5 + pct * 0.85, text);
              localStorage.setItem('nj_dl_gemma', Date.now().toString());
            } else if (info.status === 'loading') {
              this._setState(AI_STATUS.LOADING, 92, 'Loading AI into memory…');
              onProgress?.(92, 'Loading AI into memory…');
            }
          },
        }
      );

      this._setState(AI_STATUS.READY, 100, 'On-device Gemma 3-1B ready ✓');
      onProgress?.(100, 'On-device Gemma 3-1B ready ✓');
      _initPromise = null;

    } catch (e) {
      _pipeline = null;
      _initPromise = null;
      const msg = e.message?.includes('WebGPU')
        ? 'WebGPU not supported — try Chrome on Android'
        : e.message || 'Unknown error';
      this._setState(AI_STATUS.ERROR, 0, msg, msg);
      throw e;
    }
  }

  isReady()   { return !!_pipeline && this.status === AI_STATUS.READY; }
  isLoading() { return [AI_STATUS.DOWNLOADING, AI_STATUS.LOADING, AI_STATUS.CHECKING].includes(this.status); }
  isCached()  { return !!localStorage.getItem('nj_dl_gemma'); }

  // ── Generate text on-device ───────────────────────────────────────────────
  async _generate(messages, maxTokens = 512) {
    if (!_pipeline) throw new Error('Local model not initialised');

    const output = await _pipeline(messages, {
      max_new_tokens: maxTokens,
      temperature:    0.7,
      do_sample:      true,
      top_p:          0.9,
      repetition_penalty: 1.1,
    });

    // Transformers.js returns array; extract assistant reply
    const generated = output[0]?.generated_text;
    if (Array.isArray(generated)) {
      // Chat format — find last assistant message
      const assistant = [...generated].reverse().find(m => m.role === 'assistant');
      return assistant?.content?.trim() || '';
    }
    return String(generated || '').trim();
  }

  // ── Legal system prompt ───────────────────────────────────────────────────
  _legalSystem(advocateName = 'the advocate') {
    return `You are Nexus, an AI legal assistant for ${advocateName}, a practising advocate in India.
You have deep knowledge of Indian law: IPC, CrPC, CPC, Evidence Act, Constitution of India, and key Supreme Court and High Court judgments.
Answer concisely and professionally. Use plain language. When citing law, give section numbers.
If unsure, say so honestly. Never fabricate case names or section numbers.
Keep responses under 200 words unless asked for a detailed draft.`;
  }

  // ── Main chat (used offline) ──────────────────────────────────────────────
  async chatOffline(userMessage, history = [], advocateName = '') {
    const cacheKey = `offline:${userMessage}:${history.length}`;
    const cached = getCached(cacheKey);
    if (cached) return cached;

    const messages = [
      { role: 'system',    content: this._legalSystem(advocateName) },
      ...history.slice(-4).map(h => ({ role: h.role, content: h.text || h.content })),
      { role: 'user',      content: userMessage },
    ];

    const reply = await this._generate(messages, 400);
    setCache(cacheKey, reply);
    return reply;
  }

  // ── Draft document offline ────────────────────────────────────────────────
  async draftOffline(instruction, caseFacts = '') {
    const messages = [
      { role: 'system', content: `You are a legal document drafting assistant for Indian advocates.
Draft professional legal documents in formal English.
Include all standard clauses. Use proper legal language.
Facts provided: ${caseFacts || 'none'}` },
      { role: 'user', content: instruction },
    ];
    return this._generate(messages, 800);
  }

  // ── Server-side API chat (used online) ───────────────────────────────────
  async chatOnline(userMessage, history = [], options = {}) {
    const cacheKey = JSON.stringify({ userMessage, history: history.slice(-2) });
    const cached = getCached(cacheKey);
    if (cached) return cached;

    const res = await api.post('/api/ai/consult', {
      message: userMessage,
      history: history.slice(-6).map(h => ({ role: h.role, text: h.text })),
      language:            options.language || 'en',
      languageInstruction: options.systemPrompt || '',
    });
    const text = res.data.reply || '';
    setCache(cacheKey, text);
    return text;
  }

  async destroy() {
    if (_pipeline) { try { await _pipeline.dispose?.(); } catch {} }
    _pipeline = null; _initPromise = null;
    this._setState(AI_STATUS.IDLE, 0, '');
  }

  async classifyIntent(query) {
    if (/draft|write|prepare|format|document|petition|notice|agreement|contract/i.test(query)) return 'DRAFT';
    if (/latest|recent|current|news|judgment|2024|2025|2026|today|now/i.test(query)) return 'SEARCH';
    return 'CHAT';
  }
}

// ── Singleton export ──────────────────────────────────────────────────────────
export const localAI = new LocalAIController();
export default localAI;
