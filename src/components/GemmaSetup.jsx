// ─── GemmaSetup.jsx ───────────────────────────────────────────────────────────
// Dedicated full-screen view for Gemma 3-1B on-device AI setup.
// Shown as the "🧠 AI Brain" tab in the sidebar.
// Also auto-shown on first login if Gemma is not yet downloaded.
//
// Features:
//   • Clear 3-step download guide (Dialer APK → Gemma Brain → SmolVLM Eyes)
//   • Real download with live progress bar powered by LocalAIController
//   • localStorage tracks what's downloaded (nj_dl_gemma, nj_dl_smolvlm)
//   • Test the model live inside the portal before going offline
//   • Shows current AI routing: phone vs cloud
// ─────────────────────────────────────────────────────────────────────────────

import { useState, useEffect, useRef } from 'react';
import localAI, { AI_STATUS } from '../utils/LocalAIController.js';

const LS_DIALER  = 'nj_dl_dialer';
const LS_GEMMA   = 'nj_dl_gemma';
const LS_SMOLVLM = 'nj_dl_smolvlm';

function Spinner({ size = 16, color = '#fff' }) {
  return (
    <span style={{
      width: size, height: size, display: 'inline-block', flexShrink: 0,
      border: `2px solid ${color}33`, borderTopColor: color,
      borderRadius: '50%', animation: 'gspin .7s linear infinite',
    }} />
  );
}

function StatusDot({ active, pulse }) {
  return (
    <span style={{
      width: 8, height: 8, borderRadius: '50%', display: 'inline-block', flexShrink: 0,
      background: active ? '#22C55E' : '#334155',
      boxShadow: active ? '0 0 6px #22C55E' : 'none',
      animation: pulse ? 'gspulse 1.2s ease infinite' : 'none',
    }} />
  );
}

// ─────────────────────────────────────────────────────────────────────────────
export default function GemmaSetup({ user, isOnline }) {
  // ── LocalAI state ─────────────────────────────────────────────────────────
  const [aiState, setAiState] = useState({
    status:       localAI.status,
    progress:     localAI.progress,
    progressText: localAI.progressText,
    error:        localAI.error,
  });

  useEffect(() => {
    const unsub = localAI.subscribe(s => setAiState({ ...s }));
    setAiState({ status: localAI.status, progress: localAI.progress, progressText: localAI.progressText, error: localAI.error });
    return unsub;
  }, []);

  // ── Download flags ────────────────────────────────────────────────────────
  const [dialerDone,  setDialerDone]  = useState(!!localStorage.getItem(LS_DIALER));
  const [smolvlmDone, setSmolvlmDone] = useState(!!localStorage.getItem(LS_SMOLVLM));

  // ── Live test chat ────────────────────────────────────────────────────────
  const [testInput,  setTestInput]  = useState('');
  const [testMsgs,   setTestMsgs]   = useState([
    { role: 'ai', text: 'I am Gemma 3-1B running on your device. Ask me a legal question to test.' }
  ]);
  const [testLoading, setTestLoading] = useState(false);
  const testEndRef = useRef(null);

  useEffect(() => { testEndRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [testMsgs]);

  const { status, progress, progressText, error } = aiState;
  const isReady       = status === AI_STATUS.READY;
  const isDownloading = [AI_STATUS.DOWNLOADING, AI_STATUS.LOADING, AI_STATUS.CHECKING].includes(status);
  const isCached      = localAI.isCached();
  const hasWebGPU     = !!navigator.gpu;

  // ── Start Gemma download ──────────────────────────────────────────────────
  const handleDownload = async () => {
    try {
      await localAI.init();
    } catch (e) {
      console.error('[GemmaSetup] download error:', e);
    }
  };

  // ── Test the model ────────────────────────────────────────────────────────
  const handleTest = async () => {
    if (!testInput.trim() || testLoading) return;
    const q = testInput.trim();
    setTestInput('');
    setTestMsgs(m => [...m, { role: 'user', text: q }]);
    setTestLoading(true);
    try {
      const reply = await localAI.chatOffline(q, [], user?.name);
      setTestMsgs(m => [...m, { role: 'ai', text: reply }]);
    } catch (e) {
      setTestMsgs(m => [...m, { role: 'ai', text: `Error: ${e.message}` }]);
    } finally {
      setTestLoading(false);
    }
  };

  // ── Dialer APK download ───────────────────────────────────────────────────
  const handleDialerDownload = () => {
    localStorage.setItem(LS_DIALER, Date.now().toString());
    setDialerDone(true);
    window.location.href = '/nexus-dialer.apk';
  };

  // ── SmolVLM ───────────────────────────────────────────────────────────────
  const handleSmolVLM = () => {
    localStorage.setItem(LS_SMOLVLM, Date.now().toString());
    setSmolvlmDone(true);
    alert('📥 SmolVLM will download automatically in the background the next time you open the app on Day 3. Make sure you\'re on Wi-Fi.');
  };

  // ── Styles ────────────────────────────────────────────────────────────────
  const card = {
    background: '#0D1117', border: '1px solid rgba(255,255,255,.07)',
    borderRadius: 18, padding: 24, marginBottom: 16,
  };

  const stepNum = (n, done) => (
    <div style={{
      width: 32, height: 32, borderRadius: '50%', flexShrink: 0,
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      background: done ? 'rgba(34,197,94,.15)' : 'rgba(255,255,255,.06)',
      border: `1px solid ${done ? 'rgba(34,197,94,.4)' : 'rgba(255,255,255,.1)'}`,
      fontSize: 13, fontWeight: 800, color: done ? '#22C55E' : '#64748B',
    }}>
      {done ? '✓' : n}
    </div>
  );

  return (
    <div style={{ height: '100%', overflowY: 'auto', padding: '28px 24px', fontFamily: 'inherit' }}>
      <style>{`
        @keyframes gspin { to { transform: rotate(360deg); } }
        @keyframes gspulse { 0%,100% { opacity:.5; } 50% { opacity:1; } }
        @keyframes gfadeup { from { opacity:0; transform:translateY(10px); } to { opacity:1; transform:translateY(0); } }
        .gs-card { animation: gfadeup .4s ease both; }
      `}</style>

      <div style={{ maxWidth: 640, margin: '0 auto' }}>

        {/* ── Header ─────────────────────────────────────────────────────── */}
        <div style={{ marginBottom: 28 }}>
          <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: '.2em', textTransform: 'uppercase', color: '#60A5FA', marginBottom: 8 }}>
            On-Device AI
          </div>
          <h2 style={{ fontSize: 26, fontWeight: 900, margin: '0 0 8px', letterSpacing: '-.02em' }}>
            🧠 Gemma 3-1B Setup
          </h2>
          <p style={{ fontSize: 14, color: '#64748B', lineHeight: 1.7, margin: 0 }}>
            Download the AI brain to your device once. After that, all chat works completely
            offline — no internet, no data usage, no cost per message.
          </p>
        </div>

        {/* ── Current AI Status card ─────────────────────────────────────── */}
        <div className="gs-card" style={{
          ...card,
          border: `1px solid ${isReady ? 'rgba(34,197,94,.3)' : 'rgba(96,165,250,.2)'}`,
          background: isReady ? 'rgba(34,197,94,.05)' : 'rgba(96,165,250,.04)',
          marginBottom: 24,
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <div style={{
              width: 52, height: 52, borderRadius: 16, flexShrink: 0,
              background: isReady ? 'rgba(34,197,94,.15)' : 'rgba(96,165,250,.1)',
              display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 26,
            }}>
              {isReady ? '✅' : isCached ? '⚡' : '🧠'}
            </div>
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 800, fontSize: 15, marginBottom: 3 }}>
                {isReady ? 'Gemma 3-1B is running on your device' :
                 isCached ? 'Gemma 3-1B is cached — ready to load' :
                 isDownloading ? 'Downloading Gemma 3-1B…' :
                 'Gemma 3-1B not downloaded yet'}
              </div>
              <div style={{ fontSize: 12, color: '#475569' }}>
                {isReady
                  ? `Running on ${hasWebGPU ? 'WebGPU (fast)' : 'WASM (compatible)'} · All chat is FREE and works offline`
                  : isDownloading
                  ? progressText
                  : isCached
                  ? 'Tap Load to activate — no download needed'
                  : `~600 MB · Download once on Wi-Fi · Works on ${hasWebGPU ? 'WebGPU (fast)' : 'WASM'}`}
              </div>
            </div>
            <StatusDot active={isReady} pulse={isDownloading} />
          </div>

          {/* Progress bar */}
          {isDownloading && (
            <div style={{ marginTop: 16 }}>
              <div style={{ height: 8, background: 'rgba(255,255,255,.06)', borderRadius: 4, overflow: 'hidden' }}>
                <div style={{
                  height: '100%', borderRadius: 4,
                  width: `${progress}%`, transition: 'width .4s ease',
                  background: 'linear-gradient(90deg, #3B82F6, #60A5FA)',
                }} />
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 6, fontSize: 12 }}>
                <span style={{ color: '#475569' }}>{progressText}</span>
                <span style={{ color: '#60A5FA', fontWeight: 700 }}>{Math.round(progress)}%</span>
              </div>
            </div>
          )}

          {/* Current routing info */}
          <div style={{
            marginTop: 16, padding: '10px 14px',
            background: 'rgba(255,255,255,.03)', borderRadius: 10,
            fontSize: 12, color: '#475569', display: 'flex', gap: 20, flexWrap: 'wrap',
          }}>
            <span>💬 Chat: <strong style={{ color: isReady ? '#22C55E' : '#60A5FA' }}>{isReady ? 'Gemma on your phone (FREE)' : 'Sarvam-30B on server'}</strong></span>
            <span>📝 Drafting: <strong style={{ color: '#F59E0B' }}>Sarvam-30B (server)</strong></span>
            <span>🔍 Search: <strong style={{ color: '#F59E0B' }}>Serper.dev (server)</strong></span>
          </div>
        </div>

        {/* ── 3-Step Download Guide ──────────────────────────────────────── */}
        <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: '.15em', textTransform: 'uppercase', color: '#475569', marginBottom: 14 }}>
          3-Day Download Plan — Save your daily data limit
        </div>

        {/* Step 1 — Dialer APK */}
        <div className="gs-card" style={{ ...card, display: 'flex', gap: 16, alignItems: 'flex-start' }}>
          {stepNum(1, dialerDone)}
          <div style={{ flex: 1 }}>
            <div style={{ fontWeight: 800, fontSize: 14, marginBottom: 4 }}>
              Day 1 — Download Nexus Dialer APK
            </div>
            <div style={{ fontSize: 13, color: '#64748B', lineHeight: 1.7, marginBottom: 12 }}>
              The Android phone app that auto-answers your calls. Only <strong style={{ color: '#E2E8F0' }}>~15 MB</strong> —
              takes seconds. Install it and set it as your default phone app.
            </div>
            {dialerDone ? (
              <div style={{ fontSize: 13, color: '#22C55E', fontWeight: 700 }}>✓ Downloaded</div>
            ) : (
              <button
                onClick={handleDialerDownload}
                style={{
                  padding: '10px 20px', borderRadius: 10, border: 'none', cursor: 'pointer',
                  background: 'linear-gradient(135deg, #F59E0B, #D97706)', color: '#000',
                  fontSize: 13, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8,
                }}
              >
                ⬇ Download Nexus Dialer APK
              </button>
            )}
          </div>
          <div style={{ fontSize: 11, color: '#334155', fontWeight: 700, whiteSpace: 'nowrap' }}>~15 MB</div>
        </div>

        {/* Step 2 — Gemma Brain */}
        <div className="gs-card" style={{
          ...card, display: 'flex', gap: 16, alignItems: 'flex-start',
          border: !dialerDone ? '1px solid rgba(255,255,255,.07)' : isCached || isReady ? 'rgba(34,197,94,.3)' : '1px solid rgba(96,165,250,.25)',
        }}>
          {stepNum(2, isReady || (isCached && !isDownloading))}
          <div style={{ flex: 1 }}>
            <div style={{ fontWeight: 800, fontSize: 14, marginBottom: 4 }}>
              Day 2 — Download Gemma 3-1B AI Brain
            </div>
            <div style={{ fontSize: 13, color: '#64748B', lineHeight: 1.7, marginBottom: 4 }}>
              The language model that runs in your browser. After this, <strong style={{ color: '#E2E8F0' }}>all chat is FREE and offline</strong> —
              even inside Vanchiyoor courthouse with no signal.
            </div>
            <div style={{
              fontSize: 12, color: '#F59E0B', background: 'rgba(245,158,11,.06)',
              border: '1px solid rgba(245,158,11,.15)', borderRadius: 8, padding: '6px 10px',
              marginBottom: 12, display: 'inline-block',
            }}>
              💡 Do this on Wi-Fi — saves your 1.5 GB daily mobile data
            </div>

            {error && (
              <div style={{ fontSize: 12, color: '#EF4444', marginBottom: 10 }}>
                ⚠ {error}. {hasWebGPU ? '' : 'Try Chrome on Android for better performance.'}
              </div>
            )}

            {isReady ? (
              <div style={{ fontSize: 13, color: '#22C55E', fontWeight: 700 }}>✅ Active and running on your device</div>
            ) : isCached && !isDownloading ? (
              <button
                onClick={handleDownload}
                style={{
                  padding: '10px 20px', borderRadius: 10, border: 'none', cursor: 'pointer',
                  background: 'linear-gradient(135deg, #3B82F6, #1D4ED8)', color: '#fff',
                  fontSize: 13, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8,
                }}
              >
                ⚡ Load AI into Memory
              </button>
            ) : isDownloading ? (
              <button disabled style={{
                padding: '10px 20px', borderRadius: 10, border: 'none',
                background: 'rgba(255,255,255,.06)', color: '#475569',
                fontSize: 13, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8, cursor: 'not-allowed',
              }}>
                <Spinner size={14} color="#475569" />
                {progress < 92 ? `Downloading… ${Math.round(progress)}%` : 'Loading into memory…'}
              </button>
            ) : (
              <button
                onClick={handleDownload}
                style={{
                  padding: '10px 20px', borderRadius: 10, border: 'none', cursor: 'pointer',
                  background: 'linear-gradient(135deg, #3B82F6, #1D4ED8)', color: '#fff',
                  fontSize: 13, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8,
                }}
              >
                🧠 Download AI Brain (~600 MB)
              </button>
            )}
          </div>
          <div style={{ fontSize: 11, color: '#334155', fontWeight: 700, whiteSpace: 'nowrap' }}>~600 MB</div>
        </div>

        {/* Step 3 — SmolVLM Eyes */}
        <div className="gs-card" style={{ ...card, display: 'flex', gap: 16, alignItems: 'flex-start' }}>
          {stepNum(3, smolvlmDone)}
          <div style={{ flex: 1 }}>
            <div style={{ fontWeight: 800, fontSize: 14, marginBottom: 4 }}>
              Day 3 — Download SmolVLM AI Eyes (OCR)
            </div>
            <div style={{ fontSize: 13, color: '#64748B', lineHeight: 1.7, marginBottom: 12 }}>
              The vision model that reads photos of court documents. Point your camera
              at any handwritten or printed paper — the AI reads and files it. Only needed
              for OCR features.
            </div>
            {smolvlmDone ? (
              <div style={{ fontSize: 13, color: '#22C55E', fontWeight: 700 }}>✓ Scheduled for download</div>
            ) : (
              <button
                onClick={handleSmolVLM}
                style={{
                  padding: '10px 20px', borderRadius: 10, border: 'none', cursor: 'pointer',
                  background: 'linear-gradient(135deg, #16A34A, #15803D)', color: '#fff',
                  fontSize: 13, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8,
                }}
              >
                👁 Schedule SmolVLM Download (~900 MB)
              </button>
            )}
          </div>
          <div style={{ fontSize: 11, color: '#334155', fontWeight: 700, whiteSpace: 'nowrap' }}>~900 MB</div>
        </div>

        {/* ── Live Test Section (only when Gemma is ready) ─────────────── */}
        {isReady && (
          <div className="gs-card" style={{ ...card, border: '1px solid rgba(34,197,94,.2)' }}>
            <div style={{ fontWeight: 800, fontSize: 15, marginBottom: 4 }}>
              🧪 Test Gemma 3-1B Live
            </div>
            <div style={{ fontSize: 13, color: '#64748B', marginBottom: 16 }}>
              Ask any legal question. This runs entirely on your device — no internet used.
            </div>

            {/* Chat area */}
            <div style={{
              background: '#070B14', borderRadius: 12, padding: 16,
              height: 220, overflowY: 'auto', marginBottom: 12,
              border: '1px solid rgba(255,255,255,.05)',
            }}>
              {testMsgs.map((m, i) => (
                <div key={i} style={{
                  marginBottom: 12,
                  display: 'flex', justifyContent: m.role === 'user' ? 'flex-end' : 'flex-start',
                }}>
                  <div style={{
                    maxWidth: '85%', padding: '10px 14px', borderRadius: 12,
                    fontSize: 13, lineHeight: 1.6,
                    background: m.role === 'user' ? 'rgba(96,165,250,.15)' : 'rgba(255,255,255,.04)',
                    color: m.role === 'user' ? '#93C5FD' : '#CBD5E1',
                    border: `1px solid ${m.role === 'user' ? 'rgba(96,165,250,.2)' : 'rgba(255,255,255,.06)'}`,
                  }}>
                    {m.text}
                  </div>
                </div>
              ))}
              {testLoading && (
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '8px 0' }}>
                  <Spinner size={14} color="#60A5FA" />
                  <span style={{ fontSize: 12, color: '#475569' }}>Gemma is thinking…</span>
                </div>
              )}
              <div ref={testEndRef} />
            </div>

            {/* Input */}
            <div style={{ display: 'flex', gap: 10 }}>
              <input
                value={testInput}
                onChange={e => setTestInput(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && !e.shiftKey && handleTest()}
                placeholder="Ask a legal question… (runs offline on Gemma)"
                style={{
                  flex: 1, background: 'rgba(255,255,255,.04)', border: '1px solid rgba(255,255,255,.08)',
                  borderRadius: 10, padding: '10px 14px', fontSize: 13, color: '#E2E8F0',
                  fontFamily: 'inherit', outline: 'none',
                }}
              />
              <button
                onClick={handleTest}
                disabled={!testInput.trim() || testLoading}
                style={{
                  padding: '10px 18px', borderRadius: 10, border: 'none',
                  background: testInput.trim() && !testLoading ? '#3B82F6' : 'rgba(255,255,255,.05)',
                  color: testInput.trim() && !testLoading ? '#fff' : '#334155',
                  fontSize: 13, fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap',
                  display: 'flex', alignItems: 'center', gap: 8,
                }}
              >
                {testLoading ? <Spinner size={14} /> : 'Send →'}
              </button>
            </div>
          </div>
        )}

        {/* ── Not downloaded — explain what will happen ─────────────────── */}
        {!isReady && !isDownloading && (
          <div style={{
            ...card, fontSize: 13, color: '#475569', lineHeight: 1.8,
          }}>
            <div style={{ fontWeight: 700, color: '#E2E8F0', marginBottom: 8 }}>📌 What happens after you download Gemma?</div>
            <div>After the ~600 MB download completes on Wi-Fi:</div>
            <div style={{ marginLeft: 16, marginTop: 8 }}>
              {[
                'Every chat message is answered by Gemma on your phone — FREE, zero data',
                'Works inside courthouses with no signal',
                'Client conversations never leave your device',
                'Sarvam-30B still handles drafting and case law search (needs internet)',
                'The model stays permanently — browser never deletes it',
              ].map((t, i) => (
                <div key={i} style={{ display: 'flex', gap: 10, marginBottom: 6 }}>
                  <span style={{ color: '#22C55E', flexShrink: 0 }}>✓</span>
                  <span>{t}</span>
                </div>
              ))}
            </div>
          </div>
        )}

      </div>
    </div>
  );
}
