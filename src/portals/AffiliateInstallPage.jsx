// ─── AffiliateInstallPage.jsx ─────────────────────────────────────────────────
// Shown when a user opens an affiliate referral link: /signup?ref=XXXX
//
// FLOW:
//   Step 1 — Install Nexus Justice PWA (browser install prompt)
//   Step 2 — Download & install Nexus Dialer APK (auto-answer AI calls)
//   Step 3 — Set Nexus Dialer as default phone app (with exact Android guide)
//   Step 4 — Sign up inside the PWA (ref code auto-filled)
//
// The APK download link points to /nexus-dialer.apk served from backend/public.
// ─────────────────────────────────────────────────────────────────────────────

import { useState, useEffect, useRef } from 'react';

const S = `
  @keyframes fadeUp   { from{opacity:0;transform:translateY(28px)} to{opacity:1;transform:translateY(0)} }
  @keyframes pulse    { 0%,100%{opacity:.6;transform:scale(1)} 50%{opacity:1;transform:scale(1.06)} }
  @keyframes spin     { to{transform:rotate(360deg)} }
  @keyframes shimmer  { 0%{opacity:.7} 50%{opacity:1} 100%{opacity:.7} }
  @keyframes checkPop { 0%{transform:scale(0)} 60%{transform:scale(1.3)} 100%{transform:scale(1)} }
  .nil-page { min-height:100vh; background:#020617; color:#e2e8f0; font-family:'Inter',system-ui,sans-serif; display:flex; flex-direction:column; align-items:center; padding:0 0 48px; }
  .nil-card  { width:100%; max-width:480px; background:#070b14; border:1px solid rgba(255,255,255,.07); border-radius:24px; padding:28px 24px; margin-bottom:16px; animation:fadeUp .4s ease both; }
  .nil-btn   { width:100%; padding:15px; border:none; border-radius:14px; font-size:14px; font-weight:900; cursor:pointer; letter-spacing:.03em; font-family:inherit; display:flex; align-items:center; justify-content:center; gap:10px; transition:all .18s; }
  .nil-gold  { background:linear-gradient(135deg,#f59e0b,#d97706); color:#000; }
  .nil-gold:hover  { transform:translateY(-2px); box-shadow:0 12px 32px rgba(245,158,11,.35); }
  .nil-gold:disabled { opacity:.5; cursor:not-allowed; transform:none; box-shadow:none; }
  .nil-ghost { background:rgba(255,255,255,.04); border:1px solid rgba(255,255,255,.08); color:#64748b; }
  .nil-step  { display:flex; align-items:flex-start; gap:14px; padding:14px 16px; border-radius:12px; border:1px solid rgba(255,255,255,.06); margin-bottom:10px; background:rgba(255,255,255,.02); transition:all .2s; }
  .nil-step.done  { border-color:rgba(16,185,129,.3); background:rgba(16,185,129,.04); }
  .nil-step.active{ border-color:rgba(245,158,11,.4); background:rgba(245,158,11,.04); }
  .nil-num   { width:28px; height:28px; border-radius:50%; display:flex; align-items:center; justify-content:center; font-size:11px; font-weight:900; flex-shrink:0; margin-top:1px; }
  .nil-pill  { font-size:9px; font-weight:900; letter-spacing:.12em; text-transform:uppercase; padding:3px 10px; border-radius:20px; }
  .nil-instr { background:rgba(99,102,241,.06); border:1px solid rgba(99,102,241,.15); border-radius:12px; padding:14px 16px; margin-top:12px; }
  .nil-instr-row { display:flex; align-items:center; gap:10px; margin-bottom:8px; }
  .nil-instr-row:last-child { margin-bottom:0; }
  .nil-arrow { font-size:16px; color:#818cf8; flex-shrink:0; width:20px; text-align:center; }
`;

// ── Step status indicator ─────────────────────────────────────────────────────
function StepNum({ n, status }) {
  if (status === 'done')
    return (
      <div className="nil-num" style={{ background:'rgba(16,185,129,.15)', animation:'checkPop .35s ease' }}>
        <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
          <path d="M2.5 7L5.5 10L11.5 4" stroke="#10b981" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
        </svg>
      </div>
    );
  if (status === 'active')
    return (
      <div className="nil-num" style={{ background:'rgba(245,158,11,.2)', color:'#f59e0b', animation:'shimmer 2s ease infinite' }}>
        {n}
      </div>
    );
  return (
    <div className="nil-num" style={{ background:'rgba(255,255,255,.05)', color:'#334155' }}>{n}</div>
  );
}

// ── Spinner ───────────────────────────────────────────────────────────────────
function Spinner({ color = '#000' }) {
  return (
    <span style={{
      width:18, height:18, border:`2px solid ${color}44`,
      borderTopColor: color, borderRadius:'50%',
      animation:'spin .7s linear infinite', display:'inline-block',
    }}/>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// STEP 1 — Install the Nexus Justice PWA
// ─────────────────────────────────────────────────────────────────────────────
function StepPWA({ status, onDone }) {
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [installing, setInstalling]         = useState(false);
  const [isIOS, setIsIOS]                   = useState(false);
  const [isAndroid, setIsAndroid]           = useState(false);

  useEffect(() => {
    const ua = navigator.userAgent;
    setIsIOS(/iPhone|iPad|iPod/.test(ua) && !window.MSStream);
    setIsAndroid(/Android/.test(ua));
    const handler = (e) => { e.preventDefault(); setDeferredPrompt(e); };
    window.addEventListener('beforeinstallprompt', handler);
    window.addEventListener('appinstalled', () => { setInstalling(false); onDone(); });
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const handleInstall = async () => {
    if (!deferredPrompt) return;
    setInstalling(true);
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    setInstalling(false);
    if (outcome === 'accepted') onDone();
  };

  return (
    <div className={`nil-step ${status}`}>
      <StepNum n="1" status={status} />
      <div style={{ flex:1 }}>
        <div style={{ display:'flex', alignItems:'center', gap:8, marginBottom:4 }}>
          <span style={{ fontSize:13, fontWeight:800, color: status==='done' ? '#10b981' : '#e2e8f0' }}>
            Install Nexus Justice App
          </span>
          <span className="nil-pill" style={{
            background: status==='done' ? 'rgba(16,185,129,.15)' : 'rgba(245,158,11,.15)',
            color: status==='done' ? '#10b981' : '#f59e0b',
          }}>{status === 'done' ? 'Done' : 'PWA'}</span>
        </div>
        <div style={{ fontSize:11, color:'#475569', lineHeight:1.5, marginBottom: status==='active' ? 14 : 0 }}>
          AI legal assistant · offline capable · works like a native app
        </div>

        {status === 'active' && (
          isIOS ? (
            <div className="nil-instr">
              <div style={{ fontSize:10, color:'#818cf8', fontWeight:900, letterSpacing:'.12em', textTransform:'uppercase', marginBottom:10 }}>
                iPhone / iPad install steps
              </div>
              {[
                ['↑', 'Tap the Share button at the bottom of Safari'],
                ['⊕', 'Scroll down and tap Add to Home Screen'],
                ['✓', 'Tap Add — Nexus Justice appears on your home screen'],
              ].map(([icon, text]) => (
                <div key={icon} className="nil-instr-row">
                  <span className="nil-arrow">{icon}</span>
                  <span style={{ fontSize:12, color:'#94a3b8' }}>{text}</span>
                </div>
              ))}
            </div>
          ) : deferredPrompt ? (
            <button className="nil-btn nil-gold" onClick={handleInstall} disabled={installing}>
              {installing ? <><Spinner/> Installing…</> : <>📱 Install Nexus Justice</>}
            </button>
          ) : (
            <div className="nil-instr">
              <div style={{ fontSize:12, color:'#64748b', lineHeight:1.6 }}>
                {isAndroid
                  ? 'Tap the ⋮ menu in Chrome → "Add to Home screen" to install.'
                  : 'Open this link in Chrome on Android for the best install experience.'}
              </div>
              <button className="nil-btn nil-gold" style={{ marginTop:12 }} onClick={onDone}>
                Already installed — continue →
              </button>
            </div>
          )
        )}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// STEP 2 — Download & install the Nexus Dialer APK
// ─────────────────────────────────────────────────────────────────────────────
function StepAPK({ status, onDone }) {
  const [downloading, setDownloading] = useState(false);
  const [downloaded, setDownloaded]   = useState(false);

  const handleDownload = () => {
    setDownloading(true);
    // Trigger APK download from the backend's /public folder
    const link = document.createElement('a');
    link.href     = '/nexus-dialer.apk';
    link.download = 'nexus-dialer.apk';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => {
      setDownloading(false);
      setDownloaded(true);
    }, 1500);
  };

  return (
    <div className={`nil-step ${status}`}>
      <StepNum n="2" status={status} />
      <div style={{ flex:1 }}>
        <div style={{ display:'flex', alignItems:'center', gap:8, marginBottom:4 }}>
          <span style={{ fontSize:13, fontWeight:800, color: status==='done' ? '#10b981' : '#e2e8f0' }}>
            Install Nexus Dialer
          </span>
          <span className="nil-pill" style={{
            background: status==='done' ? 'rgba(16,185,129,.15)' : 'rgba(99,102,241,.15)',
            color: status==='done' ? '#10b981' : '#818cf8',
          }}>{status === 'done' ? 'Done' : 'APK'}</span>
        </div>
        <div style={{ fontSize:11, color:'#475569', lineHeight:1.5, marginBottom: status==='active' ? 14 : 0 }}>
          Auto-answers calls with Gemma 3n AI · transcribes · saves to Nexus
        </div>

        {status === 'active' && (
          <>
            {/* What this APK does */}
            <div style={{
              background:'rgba(99,102,241,.05)', border:'1px solid rgba(99,102,241,.12)',
              borderRadius:12, padding:'12px 14px', marginBottom:14,
            }}>
              <div style={{ fontSize:10, color:'#818cf8', fontWeight:900, letterSpacing:'.12em', textTransform:'uppercase', marginBottom:8 }}>
                What the dialer does
              </div>
              {[
                ['📞', 'Auto-answers incoming calls on your behalf'],
                ['🧠', 'Gemma 3n AI speaks to callers in real time'],
                ['📝', 'Full transcript saved to Nexus automatically'],
                ['🔔', 'Shows live call notification in Nexus web app'],
              ].map(([icon, text]) => (
                <div key={icon} style={{ display:'flex', alignItems:'center', gap:8, marginBottom:6 }}>
                  <span style={{ fontSize:14, flexShrink:0 }}>{icon}</span>
                  <span style={{ fontSize:12, color:'#94a3b8' }}>{text}</span>
                </div>
              ))}
            </div>

            {/* Android "Unknown sources" warning */}
            <div style={{
              background:'rgba(245,158,11,.05)', border:'1px solid rgba(245,158,11,.2)',
              borderRadius:10, padding:'10px 14px', marginBottom:14, fontSize:11, color:'#92400e',
            }}>
              <span style={{ fontWeight:900, color:'#f59e0b' }}>⚠ Note: </span>
              Android will ask to "Allow from this source" before installing.
              Tap <strong style={{ color:'#f59e0b' }}>Settings → Allow</strong>, then install.
            </div>

            <button className="nil-btn nil-gold" onClick={handleDownload} disabled={downloading}>
              {downloading ? <><Spinner/> Downloading…</> : <>⬇ Download Nexus Dialer APK</>}
            </button>

            {downloaded && (
              <div style={{ marginTop:12, fontSize:12, color:'#10b981', fontWeight:700, textAlign:'center' }}>
                ✓ Download started — open the APK file to install
              </div>
            )}

            <button
              className="nil-btn nil-ghost"
              style={{ marginTop:10 }}
              onClick={onDone}
            >
              Installed — next step →
            </button>
          </>
        )}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// STEP 3 — Set Nexus Dialer as default phone app
// ─────────────────────────────────────────────────────────────────────────────
function StepDefault({ status, onDone }) {
  return (
    <div className={`nil-step ${status}`}>
      <StepNum n="3" status={status} />
      <div style={{ flex:1 }}>
        <div style={{ display:'flex', alignItems:'center', gap:8, marginBottom:4 }}>
          <span style={{ fontSize:13, fontWeight:800, color: status==='done' ? '#10b981' : '#e2e8f0' }}>
            Set as default dialer
          </span>
          <span className="nil-pill" style={{
            background: status==='done' ? 'rgba(16,185,129,.15)' : 'rgba(239,68,68,.15)',
            color: status==='done' ? '#10b981' : '#f87171',
          }}>{status === 'done' ? 'Done' : 'Required'}</span>
        </div>
        <div style={{ fontSize:11, color:'#475569', lineHeight:1.5, marginBottom: status==='active' ? 14 : 0 }}>
          Required for AI to auto-answer calls automatically
        </div>

        {status === 'active' && (
          <>
            {/* Android step-by-step guide */}
            <div className="nil-instr">
              <div style={{ fontSize:10, color:'#818cf8', fontWeight:900, letterSpacing:'.12em', textTransform:'uppercase', marginBottom:12 }}>
                Android — set default dialer
              </div>

              {[
                { step:'1', icon:'⚙️', title:'Open Settings',       desc:'Tap the Settings app on your phone' },
                { step:'2', icon:'📱', title:'Apps',                 desc:'Scroll to "Apps" or "Application Manager"' },
                { step:'3', icon:'🔗', title:'Default apps',         desc:'Tap "Default apps" or "Choose default apps"' },
                { step:'4', icon:'📞', title:'Phone app',            desc:'Tap "Phone app" or "Calling app"' },
                { step:'5', icon:'✅', title:'Select Nexus Dialer',  desc:'Choose "Nexus Dialer" from the list' },
              ].map(({ step, icon, title, desc }) => (
                <div key={step} className="nil-instr-row" style={{ alignItems:'flex-start' }}>
                  <div style={{
                    width:22, height:22, borderRadius:'50%',
                    background:'rgba(99,102,241,.2)', color:'#818cf8',
                    fontSize:10, fontWeight:900,
                    display:'flex', alignItems:'center', justifyContent:'center',
                    flexShrink:0, marginTop:1,
                  }}>{step}</div>
                  <div>
                    <div style={{ fontSize:12, fontWeight:700, color:'#cbd5e1' }}>
                      {icon} {title}
                    </div>
                    <div style={{ fontSize:11, color:'#475569', marginTop:1 }}>{desc}</div>
                  </div>
                </div>
              ))}

              {/* Shortcut button to Android settings */}
              <button
                className="nil-btn"
                style={{
                  marginTop:14, background:'rgba(99,102,241,.12)',
                  border:'1px solid rgba(99,102,241,.25)', color:'#818cf8',
                  fontSize:12, padding:'11px',
                }}
                onClick={() => {
                  // Deep-link to Android default apps settings
                  try {
                    window.location.href = 'android-app://com.android.settings/android.settings.MANAGE_DEFAULT_APPS_SETTINGS';
                  } catch {}
                }}
              >
                ⚙ Open Default Apps Settings
              </button>
            </div>

            {/* Warning about AI call handling */}
            <div style={{
              marginTop:12, background:'rgba(16,185,129,.05)',
              border:'1px solid rgba(16,185,129,.2)', borderRadius:10,
              padding:'10px 14px', fontSize:11, color:'#064e3b',
            }}>
              <span style={{ color:'#10b981', fontWeight:900 }}>💡 Why this is needed: </span>
              Android only allows ONE app to handle call audio at a time.
              Setting Nexus Dialer as default gives it access to answer calls
              and play the AI voice response to your callers.
            </div>

            <button className="nil-btn nil-gold" style={{ marginTop:14 }} onClick={onDone}>
              Done — I set it as default ✓
            </button>
            <button className="nil-btn nil-ghost" style={{ marginTop:8 }} onClick={onDone}>
              Skip for now
            </button>
          </>
        )}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// STEP 4 — Sign up with ref code pre-filled
// ─────────────────────────────────────────────────────────────────────────────
function StepSignup({ status, refCode, onDone }) {
  return (
    <div className={`nil-step ${status}`}>
      <StepNum n="4" status={status} />
      <div style={{ flex:1 }}>
        <div style={{ display:'flex', alignItems:'center', gap:8, marginBottom:4 }}>
          <span style={{ fontSize:13, fontWeight:800, color: status==='done' ? '#10b981' : '#e2e8f0' }}>
            Create your account
          </span>
          <span className="nil-pill" style={{
            background:'rgba(16,185,129,.15)', color:'#10b981',
          }}>Free to start</span>
        </div>
        <div style={{ fontSize:11, color:'#475569', lineHeight:1.5, marginBottom: status==='active' ? 14 : 0 }}>
          Your referral code <strong style={{ color:'#f59e0b' }}>{refCode}</strong> is already filled in
        </div>

        {status === 'active' && (
          <button className="nil-btn nil-gold" onClick={onDone}>
            📝 Create Account →
          </button>
        )}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// MAIN — AffiliateInstallPage
// ─────────────────────────────────────────────────────────────────────────────
export default function AffiliateInstallPage({ refCode, onProceedToSignup }) {
  // Steps: pwa → apk → default → signup
  const [step, setStep] = useState('pwa');
  const stepOrder = ['pwa', 'apk', 'default', 'signup'];

  const getStatus = (s) => {
    const cur = stepOrder.indexOf(step);
    const idx = stepOrder.indexOf(s);
    if (idx < cur) return 'done';
    if (idx === cur) return 'active';
    return 'idle';
  };

  const isAndroid = /Android/.test(navigator.userAgent);

  return (
    <>
      <style>{S}</style>
      <div className="nil-page">

        {/* ── Header ─────────────────────────────────────────────────────── */}
        <div style={{
          width:'100%', maxWidth:480,
          padding:'40px 24px 24px',
          animation:'fadeUp .3s ease both',
        }}>
          <div style={{ display:'flex', alignItems:'center', gap:16, marginBottom:20 }}>
            <img
              src="/icon-192x192.png"
              alt="Nexus Justice"
              style={{ width:64, height:64, borderRadius:18, border:'2px solid rgba(245,158,11,.35)', flexShrink:0 }}
            />
            <div>
              <div style={{ fontSize:9, color:'#f59e0b', fontWeight:900, letterSpacing:'.25em', textTransform:'uppercase', marginBottom:4 }}>
                You were invited to
              </div>
              <div style={{ fontSize:24, fontWeight:900, color:'#e2e8f0', letterSpacing:'-0.03em', lineHeight:1 }}>
                Nexus Justice
              </div>
              <div style={{ fontSize:12, color:'#475569', fontWeight:600, marginTop:4 }}>
                AI-powered legal assistant for Indian advocates
              </div>
            </div>
          </div>

          {/* Referral code badge */}
          {refCode && (
            <div style={{
              display:'inline-flex', alignItems:'center', gap:8,
              background:'rgba(245,158,11,.08)', border:'1px solid rgba(245,158,11,.2)',
              borderRadius:10, padding:'7px 14px',
            }}>
              <span style={{ fontSize:10, color:'#78350f', fontWeight:900, letterSpacing:'.1em', textTransform:'uppercase' }}>
                Referral code
              </span>
              <span style={{ fontSize:13, color:'#f59e0b', fontWeight:900, letterSpacing:'.1em' }}>
                {refCode}
              </span>
            </div>
          )}
        </div>

        {/* ── Progress header ─────────────────────────────────────────────── */}
        <div style={{
          width:'100%', maxWidth:480,
          padding:'0 24px 16px',
          animation:'fadeUp .35s ease .05s both',
        }}>
          <div style={{ fontSize:12, color:'#334155', fontWeight:700, marginBottom:10 }}>
            Complete {isAndroid ? '4' : '2'} quick steps to get started:
          </div>

          {/* Progress bar */}
          <div style={{ display:'flex', gap:4 }}>
            {stepOrder.map((s) => {
              const st = getStatus(s);
              return (
                <div key={s} style={{
                  flex:1, height:4, borderRadius:4,
                  background: st==='done' ? '#10b981' : st==='active' ? '#f59e0b' : 'rgba(255,255,255,.06)',
                  transition:'background .3s',
                }}/>
              );
            })}
          </div>
        </div>

        {/* ── Steps card ──────────────────────────────────────────────────── */}
        <div style={{ width:'100%', maxWidth:480, padding:'0 16px', animation:'fadeUp .4s ease .1s both' }}>
          <div className="nil-card" style={{ padding:'16px' }}>

            <StepPWA
              status={getStatus('pwa')}
              onDone={() => setStep('apk')}
            />

            {/* Only show APK steps on Android — iOS can't sideload */}
            {isAndroid ? (
              <>
                <StepAPK
                  status={getStatus('apk')}
                  onDone={() => setStep('default')}
                />
                <StepDefault
                  status={getStatus('default')}
                  onDone={() => setStep('signup')}
                />
              </>
            ) : (
              // On iOS: skip APK steps automatically
              step === 'apk' && (() => { setStep('signup'); return null; })()
            )}

            <StepSignup
              status={getStatus('signup')}
              refCode={refCode}
              onDone={onProceedToSignup}
            />
          </div>

          {/* ── Feature strip ──────────────────────────────────────────────── */}
          <div style={{
            display:'flex', flexWrap:'wrap', gap:8,
            padding:'0 8px', justifyContent:'center',
          }}>
            {[
              '⚡ Gemma 3n AI',
              '📞 Auto-answer calls',
              '📝 Legal drafting',
              '🔍 Live case search',
              '🇮🇳 Malayalam · Hindi · Tamil',
            ].map(f => (
              <span key={f} style={{
                fontSize:11, color:'#334155',
                background:'rgba(255,255,255,.03)',
                border:'1px solid rgba(255,255,255,.06)',
                borderRadius:20, padding:'5px 12px',
              }}>{f}</span>
            ))}
          </div>

          {/* ── Footer ─────────────────────────────────────────────────────── */}
          <div style={{ textAlign:'center', marginTop:24, fontSize:11, color:'#1e293b' }}>
            By continuing you agree to the Nexus Justice Terms of Service.
          </div>
        </div>

      </div>
    </>
  );
}
