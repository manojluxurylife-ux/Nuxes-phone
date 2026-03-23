// ─── LocalAISettings.jsx ──────────────────────────────────────────────────────
// Settings panel shown inside AdvocatePortal → Settings tab.
// Shows the download status of Gemma 3-1B and lets the advocate
// trigger the download with one tap.
// ─────────────────────────────────────────────────────────────────────────────

import { useState, useEffect } from 'react';
import localAI, { AI_STATUS } from '../utils/LocalAIController.js';

export default function LocalAISettings() {
  const [state, setState] = useState({
    status:       localAI.status,
    progress:     localAI.progress,
    progressText: localAI.progressText,
    error:        localAI.error,
  });

  useEffect(() => {
    const unsub = localAI.subscribe(s => setState(s));
    setState({ status: localAI.status, progress: localAI.progress, progressText: localAI.progressText, error: localAI.error });
    return unsub;
  }, []);

  const handleDownload = async () => {
    try {
      await localAI.init((pct, text) => setState(s => ({ ...s, progress: pct, progressText: text })));
    } catch (e) {
      console.error('[LocalAI]', e);
    }
  };

  const { status, progress, progressText, error } = state;
  const isCached      = localAI.isCached();
  const isDownloading = [AI_STATUS.DOWNLOADING, AI_STATUS.LOADING, AI_STATUS.CHECKING].includes(status);
  const isReady       = status === AI_STATUS.READY;
  const isError       = status === AI_STATUS.ERROR;

  // ── Colours ──────────────────────────────────────────────────────────────
  const statusColor = isReady ? '#22C55E' : isError ? '#EF4444' : isDownloading ? '#F59E0B' : '#64748B';

  const statusLabel = {
    [AI_STATUS.IDLE]:         isCached ? '✓ Cached — tap to load' : 'Not downloaded',
    [AI_STATUS.CHECKING]:     'Checking cache…',
    [AI_STATUS.DOWNLOADING]:  'Downloading…',
    [AI_STATUS.LOADING]:      'Loading into memory…',
    [AI_STATUS.READY]:        '✓ On-device AI active',
    [AI_STATUS.ERROR]:        `Error: ${error}`,
    [AI_STATUS.UNSUPPORTED]:  'Browser not supported',
    'api-ready':              'Cloud AI active',
  }[status] || status;

  return (
    <div style={{
      background: '#141824', border: '1px solid rgba(255,255,255,.08)',
      borderRadius: 16, padding: 24, maxWidth: 520,
    }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 20 }}>
        <div style={{
          width: 48, height: 48, borderRadius: 14,
          background: 'rgba(96,165,250,.12)', border: '1px solid rgba(96,165,250,.2)',
          display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 24,
        }}>🧠</div>
        <div>
          <div style={{ fontWeight: 700, fontSize: 15 }}>Gemma 3-1B — On-device AI</div>
          <div style={{ fontSize: 12, color: '#64748B', marginTop: 2 }}>
            Runs in your browser · No internet after download
          </div>
        </div>
      </div>

      {/* Status */}
      <div style={{
        display: 'flex', alignItems: 'center', gap: 10,
        background: 'rgba(255,255,255,.03)', borderRadius: 10,
        padding: '10px 14px', marginBottom: 16, border: '1px solid rgba(255,255,255,.06)',
      }}>
        <div style={{ width: 8, height: 8, borderRadius: '50%', background: statusColor, flexShrink: 0,
          boxShadow: isReady ? `0 0 8px ${statusColor}` : 'none',
          animation: isDownloading ? 'pulse 1.5s ease infinite' : 'none',
        }} />
        <span style={{ fontSize: 13, color: statusColor, fontWeight: 600 }}>{statusLabel}</span>
        {progressText && progressText !== statusLabel && (
          <span style={{ fontSize: 12, color: '#475569', marginLeft: 'auto' }}>{progressText}</span>
        )}
      </div>

      {/* Progress bar */}
      {isDownloading && (
        <div style={{ marginBottom: 16 }}>
          <div style={{ height: 6, background: 'rgba(255,255,255,.06)', borderRadius: 3, overflow: 'hidden' }}>
            <div style={{
              height: '100%', borderRadius: 3, transition: 'width .3s ease',
              width: `${progress}%`,
              background: 'linear-gradient(90deg, #3B82F6, #60A5FA)',
            }} />
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 6 }}>
            <span style={{ fontSize: 11, color: '#475569' }}>{progressText}</span>
            <span style={{ fontSize: 11, color: '#60A5FA', fontWeight: 700 }}>{Math.round(progress)}%</span>
          </div>
        </div>
      )}

      {/* Info rows */}
      <div style={{ marginBottom: 20 }}>
        {[
          { label: 'Model',         val: 'Gemma 3-1B-Instruct (Q4)' },
          { label: 'Download size', val: '~600 MB (once only)' },
          { label: 'Runs on',       val: navigator.gpu ? 'WebGPU (fast)' : 'WASM (compatible)' },
          { label: 'After download', val: 'Works with no internet' },
        ].map(r => (
          <div key={r.label} style={{
            display: 'flex', justifyContent: 'space-between', alignItems: 'center',
            padding: '8px 0', borderBottom: '1px solid rgba(255,255,255,.04)',
            fontSize: 13,
          }}>
            <span style={{ color: '#64748B' }}>{r.label}</span>
            <span style={{ color: '#CBD5E1', fontWeight: 500 }}>{r.val}</span>
          </div>
        ))}
      </div>

      {/* Warning: needs Wi-Fi */}
      {!isReady && (
        <div style={{
          background: 'rgba(245,158,11,.07)', border: '1px solid rgba(245,158,11,.2)',
          borderRadius: 10, padding: '10px 14px', marginBottom: 16, fontSize: 13, color: '#D97706',
        }}>
          💡 <strong>Tip:</strong> Download over Wi-Fi to save your mobile data.
          Once downloaded, the model stays on your device permanently.
        </div>
      )}

      {/* Button */}
      {!isReady && (
        <button
          onClick={handleDownload}
          disabled={isDownloading}
          style={{
            width: '100%', padding: '14px', borderRadius: 12, border: 'none', cursor: isDownloading ? 'not-allowed' : 'pointer',
            background: isDownloading ? 'rgba(255,255,255,.06)' : 'linear-gradient(135deg, #3B82F6, #1D4ED8)',
            color: isDownloading ? '#475569' : '#fff',
            fontSize: 14, fontWeight: 700, fontFamily: 'inherit',
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10,
            transition: 'all .2s',
          }}
        >
          {isDownloading ? (
            <><span style={{ width:16, height:16, border:'2px solid #47556944', borderTopColor:'#475569', borderRadius:'50%', animation:'spin .7s linear infinite', display:'inline-block' }} />
            {progress < 90 ? `Downloading… ${Math.round(progress)}%` : 'Loading into memory…'}</>
          ) : isCached ? (
            <>⚡ Load AI into Memory</>
          ) : (
            <>⬇ Download AI Brain (~600 MB)</>
          )}
        </button>
      )}

      {isReady && (
        <div style={{
          background: 'rgba(34,197,94,.08)', border: '1px solid rgba(34,197,94,.2)',
          borderRadius: 12, padding: '14px', textAlign: 'center',
          fontSize: 14, color: '#22C55E', fontWeight: 700,
        }}>
          ✓ On-device AI is active — all features work offline
        </div>
      )}

      <style>{`@keyframes spin{to{transform:rotate(360deg)}} @keyframes pulse{0%,100%{opacity:.5}50%{opacity:1}}`}</style>
    </div>
  );
}
