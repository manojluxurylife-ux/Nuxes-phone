import { useState, useEffect, useRef } from 'react';

// ─── localStorage keys ────────────────────────────────────────────────────────
const LS_DIALER    = 'nj_dl_dialer';
const LS_GEMMA     = 'nj_dl_gemma';
const LS_SMOLVLM   = 'nj_dl_smolvlm';

// ─── Styles ───────────────────────────────────────────────────────────────────
const CSS = `
  @import url('https://fonts.googleapis.com/css2?family=Playfair+Display:wght@700;900&family=DM+Sans:wght@300;400;500;600&display=swap');

  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

  :root {
    --gold:    #D4A853;
    --gold2:   #F0C060;
    --ink:     #0A0C10;
    --ink2:    #111520;
    --ink3:    #1A1F2E;
    --surface: #141824;
    --border:  rgba(212,168,83,.18);
    --muted:   #4A5568;
    --text:    #E8EAF0;
    --sub:     #8892A4;
    --green:   #22C55E;
    --amber:   #F59E0B;
    --blue:    #60A5FA;
  }

  html { scroll-behavior: smooth; }

  body {
    background: var(--ink);
    color: var(--text);
    font-family: 'DM Sans', sans-serif;
    overflow-x: hidden;
    line-height: 1.6;
  }

  /* ── Animated grain overlay ─────────────────────── */
  body::before {
    content: '';
    position: fixed; inset: 0; z-index: 0; pointer-events: none;
    background-image: url("data:image/svg+xml,%3Csvg viewBox='0 0 256 256' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noise'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noise)' opacity='0.04'/%3E%3C/svg%3E");
    opacity: .4;
  }

  .page { position: relative; z-index: 1; }

  /* ── HERO ───────────────────────────────────────── */
  .hero {
    min-height: 100vh;
    display: flex; flex-direction: column; align-items: center; justify-content: center;
    padding: 80px 20px 60px;
    background: radial-gradient(ellipse 80% 60% at 50% 0%, rgba(212,168,83,.12) 0%, transparent 70%),
                radial-gradient(ellipse 40% 30% at 80% 80%, rgba(96,165,250,.06) 0%, transparent 60%);
    text-align: center;
    position: relative;
    overflow: hidden;
  }

  .hero-lines {
    position: absolute; inset: 0; pointer-events: none;
    background-image:
      linear-gradient(rgba(212,168,83,.04) 1px, transparent 1px),
      linear-gradient(90deg, rgba(212,168,83,.04) 1px, transparent 1px);
    background-size: 60px 60px;
    mask-image: radial-gradient(ellipse 80% 80% at 50% 50%, black 30%, transparent 80%);
  }

  .badge {
    display: inline-flex; align-items: center; gap: 8px;
    background: rgba(212,168,83,.1); border: 1px solid var(--border);
    color: var(--gold); font-size: 11px; font-weight: 600; letter-spacing: .14em;
    text-transform: uppercase; padding: 6px 16px; border-radius: 100px;
    margin-bottom: 28px;
    animation: fadeDown .6s ease both;
  }

  .hero-logo {
    width: 72px; height: 72px; border-radius: 22px;
    background: linear-gradient(135deg, var(--gold), #8B6914);
    display: flex; align-items: center; justify-content: center;
    font-size: 36px; font-weight: 900; color: #000; font-style: italic;
    font-family: 'Playfair Display', serif;
    box-shadow: 0 0 60px rgba(212,168,83,.35), 0 8px 32px rgba(0,0,0,.5);
    margin: 0 auto 28px;
    animation: fadeDown .5s ease both;
  }

  .hero h1 {
    font-family: 'Playfair Display', serif;
    font-size: clamp(38px, 8vw, 72px);
    font-weight: 900; line-height: 1.05;
    letter-spacing: -.02em;
    background: linear-gradient(135deg, #fff 0%, var(--gold2) 60%, var(--gold) 100%);
    -webkit-background-clip: text; -webkit-text-fill-color: transparent;
    background-clip: text;
    max-width: 800px;
    animation: fadeUp .7s ease .1s both;
  }

  .hero-sub {
    font-size: clamp(15px, 2.5vw, 19px); color: var(--sub);
    max-width: 560px; margin: 20px auto 0; font-weight: 400;
    animation: fadeUp .7s ease .2s both;
  }

  .hero-cta {
    margin-top: 44px; display: flex; gap: 14px; flex-wrap: wrap; justify-content: center;
    animation: fadeUp .7s ease .3s both;
  }

  .btn-primary {
    padding: 16px 36px; border-radius: 14px; border: none; cursor: pointer;
    background: linear-gradient(135deg, var(--gold), #8B6914);
    color: #000; font-size: 15px; font-weight: 700; font-family: 'DM Sans', sans-serif;
    letter-spacing: .02em;
    box-shadow: 0 8px 32px rgba(212,168,83,.3);
    transition: all .2s; display: inline-flex; align-items: center; gap: 8px;
  }
  .btn-primary:hover { transform: translateY(-3px); box-shadow: 0 16px 48px rgba(212,168,83,.4); }

  .btn-outline {
    padding: 16px 36px; border-radius: 14px; cursor: pointer;
    background: transparent; border: 1px solid rgba(255,255,255,.12);
    color: var(--sub); font-size: 15px; font-weight: 600; font-family: 'DM Sans', sans-serif;
    transition: all .2s; display: inline-flex; align-items: center; gap: 8px;
  }
  .btn-outline:hover { border-color: var(--gold); color: var(--gold); }

  .scroll-hint {
    margin-top: 60px; color: var(--muted); font-size: 12px; letter-spacing: .1em;
    text-transform: uppercase; display: flex; flex-direction: column; align-items: center; gap: 10px;
    animation: fadeUp .7s ease .5s both;
  }
  .scroll-line {
    width: 1px; height: 50px;
    background: linear-gradient(to bottom, var(--gold), transparent);
    animation: scrollPulse 2s ease-in-out infinite;
  }

  /* ── STATS BAR ──────────────────────────────────── */
  .stats {
    background: var(--ink2); border-top: 1px solid rgba(255,255,255,.05);
    border-bottom: 1px solid rgba(255,255,255,.05);
    padding: 28px 20px;
    display: flex; justify-content: center; gap: 0; flex-wrap: wrap;
  }
  .stat-item {
    text-align: center; padding: 8px 40px;
    border-right: 1px solid rgba(255,255,255,.06);
  }
  .stat-item:last-child { border-right: none; }
  .stat-num { font-family: 'Playfair Display', serif; font-size: 30px; font-weight: 700; color: var(--gold); }
  .stat-label { font-size: 12px; color: var(--sub); letter-spacing: .08em; text-transform: uppercase; margin-top: 2px; }

  /* ── SECTIONS ────────────────────────────────────── */
  .section { max-width: 1100px; margin: 0 auto; padding: 100px 20px; }
  .section-label {
    font-size: 11px; font-weight: 700; letter-spacing: .2em; text-transform: uppercase;
    color: var(--gold); margin-bottom: 12px;
  }
  .section-title {
    font-family: 'Playfair Display', serif; font-size: clamp(28px, 5vw, 48px);
    font-weight: 900; line-height: 1.1; margin-bottom: 16px;
  }
  .section-sub { font-size: 17px; color: var(--sub); max-width: 540px; line-height: 1.7; }

  /* ── PROBLEM SECTION ─────────────────────────────── */
  .problem-grid {
    display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
    gap: 16px; margin-top: 56px;
  }
  .problem-card {
    background: var(--surface); border: 1px solid rgba(255,255,255,.06);
    border-radius: 20px; padding: 28px;
    transition: border-color .2s;
  }
  .problem-card:hover { border-color: rgba(212,168,83,.3); }
  .problem-icon { font-size: 32px; margin-bottom: 14px; }
  .problem-card h3 { font-size: 16px; font-weight: 700; margin-bottom: 8px; }
  .problem-card p { font-size: 14px; color: var(--sub); line-height: 1.7; }
  .problem-card .strike { text-decoration: line-through; color: var(--muted); }

  /* ── FEATURES ────────────────────────────────────── */
  .features-bg {
    background: var(--ink2);
    border-top: 1px solid rgba(255,255,255,.04);
    border-bottom: 1px solid rgba(255,255,255,.04);
  }
  .features-grid {
    display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
    gap: 2px; margin-top: 56px;
  }
  .feat-card {
    background: var(--ink2); padding: 36px 32px;
    border: 1px solid rgba(255,255,255,.04);
    position: relative; overflow: hidden;
    transition: background .2s;
  }
  .feat-card:hover { background: var(--surface); }
  .feat-card::before {
    content: ''; position: absolute; top: 0; left: 0; right: 0; height: 2px;
    background: linear-gradient(90deg, transparent, var(--gold), transparent);
    opacity: 0; transition: opacity .3s;
  }
  .feat-card:hover::before { opacity: 1; }
  .feat-num { font-family: 'Playfair Display', serif; font-size: 52px; font-weight: 900; color: rgba(212,168,83,.12); line-height: 1; margin-bottom: 8px; }
  .feat-icon { font-size: 28px; margin-bottom: 16px; }
  .feat-card h3 { font-size: 17px; font-weight: 700; margin-bottom: 8px; }
  .feat-card p { font-size: 14px; color: var(--sub); line-height: 1.7; }
  .feat-tag { display: inline-block; background: rgba(212,168,83,.1); color: var(--gold); font-size: 10px; font-weight: 700; letter-spacing: .1em; text-transform: uppercase; padding: 3px 10px; border-radius: 100px; margin-top: 14px; }

  /* ── DATA SAVING ─────────────────────────────────── */
  .data-section { position: relative; overflow: hidden; }
  .data-visual {
    background: var(--surface); border: 1px solid var(--border);
    border-radius: 24px; padding: 36px; margin-top: 48px;
    position: relative; overflow: hidden;
  }
  .data-visual::before {
    content: ''; position: absolute; top: -60px; right: -60px;
    width: 240px; height: 240px; border-radius: 50%;
    background: radial-gradient(circle, rgba(212,168,83,.1), transparent 70%);
  }
  .day-row {
    display: flex; align-items: center; gap: 16px; padding: 16px 0;
    border-bottom: 1px solid rgba(255,255,255,.05);
  }
  .day-row:last-child { border-bottom: none; }
  .day-badge {
    width: 52px; height: 52px; border-radius: 14px;
    display: flex; align-items: center; justify-content: center;
    font-size: 10px; font-weight: 800; letter-spacing: .08em; text-transform: uppercase;
    flex-shrink: 0;
  }
  .day-info { flex: 1; }
  .day-info h4 { font-size: 15px; font-weight: 700; margin-bottom: 4px; }
  .day-info p { font-size: 13px; color: var(--sub); }
  .day-size {
    font-family: 'Playfair Display', serif; font-size: 22px; font-weight: 700;
    color: var(--gold); text-align: right; white-space: nowrap;
  }
  .progress-bar {
    height: 4px; border-radius: 2px; background: rgba(255,255,255,.06); margin-top: 8px; overflow: hidden;
  }
  .progress-fill { height: 100%; border-radius: 2px; transition: width 1s ease; }

  /* ── DOWNLOAD CARDS ──────────────────────────────── */
  .downloads-bg {
    background: radial-gradient(ellipse 60% 40% at 50% 50%, rgba(212,168,83,.06) 0%, transparent 70%);
    padding: 100px 0;
  }
  .downloads-grid {
    display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
    gap: 20px; margin-top: 56px;
  }
  .dl-card {
    background: var(--surface); border-radius: 24px; overflow: hidden;
    border: 1px solid rgba(255,255,255,.07);
    transition: all .25s; position: relative;
  }
  .dl-card:hover { transform: translateY(-4px); box-shadow: 0 24px 64px rgba(0,0,0,.4); }
  .dl-card.featured { border-color: var(--border); }
  .dl-card.featured::before {
    content: 'RECOMMENDED FIRST';
    position: absolute; top: 16px; right: 16px;
    background: var(--gold); color: #000;
    font-size: 9px; font-weight: 800; letter-spacing: .15em;
    padding: 4px 10px; border-radius: 100px;
  }

  .dl-header { padding: 32px 28px 24px; }
  .dl-icon-wrap {
    width: 64px; height: 64px; border-radius: 18px;
    display: flex; align-items: center; justify-content: center;
    font-size: 30px; margin-bottom: 20px;
  }
  .dl-card-num {
    font-family: 'Playfair Display', serif; font-size: 13px; font-weight: 700;
    letter-spacing: .1em; text-transform: uppercase; margin-bottom: 6px;
  }
  .dl-card h3 { font-size: 20px; font-weight: 800; margin-bottom: 6px; }
  .dl-card .dl-desc { font-size: 14px; color: var(--sub); line-height: 1.7; }

  .dl-body { padding: 0 28px 28px; }
  .dl-steps { margin: 16px 0 24px; }
  .dl-step-row { display: flex; gap: 12px; margin-bottom: 12px; align-items: flex-start; }
  .dl-step-dot {
    width: 22px; height: 22px; border-radius: 50%; flex-shrink: 0; margin-top: 1px;
    display: flex; align-items: center; justify-content: center;
    font-size: 10px; font-weight: 800;
  }
  .dl-step-text { font-size: 13px; color: var(--sub); line-height: 1.5; }
  .dl-step-text strong { color: var(--text); }
  .dl-size-row {
    display: flex; align-items: center; justify-content: space-between;
    background: rgba(255,255,255,.03); border: 1px solid rgba(255,255,255,.06);
    border-radius: 12px; padding: 12px 16px; margin-bottom: 16px;
  }
  .dl-size-label { font-size: 12px; color: var(--sub); }
  .dl-size-val { font-size: 14px; font-weight: 700; color: var(--gold); }
  .dl-when { font-size: 12px; color: var(--muted); font-style: italic; margin-bottom: 20px; }

  .dl-btn {
    width: 100%; padding: 15px; border: none; border-radius: 14px; cursor: pointer;
    font-size: 14px; font-weight: 800; font-family: 'DM Sans', sans-serif;
    letter-spacing: .04em; display: flex; align-items: center; justify-content: center; gap: 10px;
    transition: all .2s; position: relative; overflow: hidden;
  }
  .dl-btn-gold { background: linear-gradient(135deg, var(--gold), #8B6914); color: #000; }
  .dl-btn-gold:hover { box-shadow: 0 8px 32px rgba(212,168,83,.4); transform: translateY(-1px); }
  .dl-btn-green { background: linear-gradient(135deg, #16A34A, #15803D); color: #fff; }
  .dl-btn-green:hover { box-shadow: 0 8px 32px rgba(22,163,74,.4); transform: translateY(-1px); }
  .dl-btn-blue { background: linear-gradient(135deg, #2563EB, #1D4ED8); color: #fff; }
  .dl-btn-blue:hover { box-shadow: 0 8px 32px rgba(37,99,235,.4); transform: translateY(-1px); }
  .dl-btn-done {
    background: rgba(34,197,94,.1); border: 1px solid rgba(34,197,94,.3);
    color: var(--green); cursor: default;
  }
  .dl-btn:disabled { opacity: .5; cursor: not-allowed; transform: none !important; box-shadow: none !important; }

  /* ── DONE checkmark ── */
  .done-badge {
    display: flex; align-items: center; gap: 8px;
    background: rgba(34,197,94,.08); border: 1px solid rgba(34,197,94,.2);
    border-radius: 10px; padding: 10px 14px; margin-bottom: 16px;
    font-size: 13px; color: var(--green); font-weight: 600;
  }

  /* ── PLANS ────────────────────────────────────────── */
  .plans-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 20px; margin-top: 56px; }
  .plan-card {
    background: var(--surface); border: 1px solid rgba(255,255,255,.07);
    border-radius: 22px; padding: 32px 28px; position: relative;
    transition: all .2s;
  }
  .plan-card:hover { transform: translateY(-3px); border-color: var(--border); }
  .plan-card.popular {
    border-color: var(--border);
    background: linear-gradient(135deg, rgba(212,168,83,.06), var(--surface));
  }
  .popular-tag {
    position: absolute; top: -12px; left: 50%; transform: translateX(-50%);
    background: linear-gradient(135deg, var(--gold), #8B6914); color: #000;
    font-size: 10px; font-weight: 800; letter-spacing: .14em; text-transform: uppercase;
    padding: 5px 18px; border-radius: 100px; white-space: nowrap;
  }
  .plan-name { font-family: 'Playfair Display', serif; font-size: 22px; font-weight: 700; margin-bottom: 4px; }
  .plan-price { margin: 16px 0; }
  .plan-price .amount { font-family: 'Playfair Display', serif; font-size: 40px; font-weight: 900; color: var(--gold); }
  .plan-price .period { font-size: 14px; color: var(--sub); }
  .plan-desc { font-size: 13px; color: var(--sub); margin-bottom: 20px; line-height: 1.6; }
  .plan-features { list-style: none; }
  .plan-features li { display: flex; gap: 10px; align-items: flex-start; font-size: 13px; color: var(--sub); margin-bottom: 10px; }
  .plan-features li::before { content: '✓'; color: var(--green); font-weight: 800; flex-shrink: 0; }

  /* ── TESTIMONIAL ─────────────────────────────────── */
  .testimonial-section { text-align: center; padding: 80px 20px; }
  .quote-mark { font-family: 'Playfair Display', serif; font-size: 80px; color: rgba(212,168,83,.2); line-height: .8; margin-bottom: -10px; }
  .quote-text { font-family: 'Playfair Display', serif; font-size: clamp(20px, 4vw, 30px); font-weight: 700; max-width: 700px; margin: 0 auto 24px; line-height: 1.4; }
  .quote-author { font-size: 14px; color: var(--sub); }

  /* ── FOOTER CTA ──────────────────────────────────── */
  .footer-cta {
    background: var(--ink2); border-top: 1px solid rgba(255,255,255,.05);
    text-align: center; padding: 80px 20px;
  }
  .footer-cta h2 { font-family: 'Playfair Display', serif; font-size: clamp(24px, 5vw, 42px); font-weight: 900; margin-bottom: 16px; }
  .footer-cta p { font-size: 16px; color: var(--sub); margin-bottom: 36px; }
  .footer { background: var(--ink); border-top: 1px solid rgba(255,255,255,.04); padding: 32px 20px; text-align: center; }
  .footer p { font-size: 13px; color: var(--muted); }

  /* ── ANIMATIONS ──────────────────────────────────── */
  @keyframes fadeDown { from{opacity:0;transform:translateY(-20px)} to{opacity:1;transform:translateY(0)} }
  @keyframes fadeUp   { from{opacity:0;transform:translateY(24px)} to{opacity:1;transform:translateY(0)} }
  @keyframes scrollPulse { 0%,100%{opacity:.3;transform:scaleY(.8)} 50%{opacity:1;transform:scaleY(1)} }
  @keyframes spin { to{transform:rotate(360deg)} }
  @keyframes pulse { 0%,100%{opacity:.6} 50%{opacity:1} }
  @keyframes checkBounce { 0%{transform:scale(0)} 70%{transform:scale(1.2)} 100%{transform:scale(1)} }

  .reveal { opacity:0; transform:translateY(32px); transition: opacity .7s ease, transform .7s ease; }
  .reveal.visible { opacity:1; transform:translateY(0); }

  /* ── Responsive ──────────────────────────────────── */
  @media(max-width:600px) {
    .stat-item { padding: 8px 20px; border-right: none; border-bottom: 1px solid rgba(255,255,255,.06); }
    .stat-item:last-child { border-bottom: none; }
    .dl-card.featured::before { display: none; }
    .day-row { flex-wrap: wrap; }
    .day-size { width: 100%; text-align: left; margin-top: 4px; }
  }
`;

// ─── Feature data ─────────────────────────────────────────────────────────────
const FEATURES = [
  { icon:'⚖️',  title:'AI Legal Consultant',     desc:'Ask any legal question in plain Malayalam or English. Get instant answers backed by Indian law — IPC, CPC, Evidence Act and more.',  tag:'Starter+',  num:'01' },
  { icon:'🎙️', title:'Voice AI Assistant',       desc:'Speak your query. The AI listens, understands, and responds in your language — perfect for hands-free use between court hearings.', tag:'Starter+',  num:'02' },
  { icon:'📞', title:'Auto-Answer Calls',         desc:'Never miss a client. When you\'re in court, the AI answers your phone, takes a message and sends you a summary instantly.',          tag:'All plans', num:'03' },
  { icon:'📝', title:'Legal Document Drafting',   desc:'Generate vakalatnamas, bail applications, legal notices and plaints in seconds. Reviewed by AI for accuracy before you sign.',      tag:'Pro+',      num:'04' },
  { icon:'🔍', title:'Case Law Search',           desc:'Find relevant judgments from Supreme Court and High Courts in real time. Cite correctly, win arguments.',                           tag:'Pro+',      num:'05' },
  { icon:'📷', title:'OCR Document Scan',         desc:'Point your camera at any document — handwritten or printed. The AI reads, extracts, and files it automatically.',                  tag:'Pro+',      num:'06' },
  { icon:'🌐', title:'12-Language Translation',   desc:'Translate documents between Malayalam, Tamil, Hindi, English and 8 more. Essential for multi-state cases.',                        tag:'Pro+',      num:'07' },
  { icon:'📊', title:'Client Registry',           desc:'Manage all your clients, cases, hearings and deadlines in one place. Never double-book a hearing date again.',                     tag:'Starter+',  num:'08' },
  { icon:'📡', title:'Works Offline',             desc:'No Wi-Fi? No problem. The AI runs locally on your phone using Gemma. Every feature works even inside the Vanchiyoor courthouse.',  tag:'All plans', num:'09' },
];

// ─── Spinner ──────────────────────────────────────────────────────────────────
function Spinner({ color = '#000', size = 18 }) {
  return (
    <span style={{
      width: size, height: size, flexShrink: 0,
      border: `2px solid ${color}44`, borderTopColor: color,
      borderRadius: '50%', animation: 'spin .7s linear infinite',
      display: 'inline-block',
    }} />
  );
}

// ─── Download Card ────────────────────────────────────────────────────────────
function DownloadCard({ num, icon, iconBg, title, desc, size, when, steps, btnLabel, btnClass, lsKey, onDownload, featured, cardClass }) {
  const done      = !!localStorage.getItem(lsKey);
  const [clicked, setClicked] = useState(false);

  const handleClick = () => {
    setClicked(true);
    onDownload();
    setTimeout(() => setClicked(false), 2000);
  };

  return (
    <div className={`dl-card ${featured ? 'featured' : ''} ${cardClass || ''}`}>
      <div className="dl-header">
        <div className="dl-icon-wrap" style={{ background: iconBg }}>
          <span style={{ fontSize: 30 }}>{icon}</span>
        </div>
        <div className="dl-card-num" style={{ color: 'var(--gold)' }}>Download {num}</div>
        <h3>{title}</h3>
        <p className="dl-desc">{desc}</p>
      </div>

      <div className="dl-body">
        {done && (
          <div className="done-badge">
            <span style={{ fontSize: 16, animation: 'checkBounce .4s ease' }}>✅</span>
            Already downloaded — saved on your device
          </div>
        )}

        <div className="dl-steps">
          {steps.map((s, i) => (
            <div className="dl-step-row" key={i}>
              <div className="dl-step-dot" style={{ background: 'rgba(212,168,83,.12)', color: 'var(--gold)' }}>
                {i + 1}
              </div>
              <div className="dl-step-text" dangerouslySetInnerHTML={{ __html: s }} />
            </div>
          ))}
        </div>

        <div className="dl-size-row">
          <span className="dl-size-label">Download size</span>
          <span className="dl-size-val">{size}</span>
        </div>
        <p className="dl-when">💡 {when}</p>

        <button
          className={`dl-btn ${done ? 'dl-btn-done' : btnClass}`}
          onClick={done ? undefined : handleClick}
          disabled={clicked}
        >
          {clicked ? <><Spinner color={done ? 'var(--green)' : '#fff'} /> Downloading…</> :
           done    ? <>✅ Downloaded — tap to re-download</> :
                     <>{btnLabel}</>}
        </button>
      </div>
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────
export default function NexusLandingPage({ refCode = '' }) {
  const downloadsRef = useRef(null);

  // ── Reveal on scroll ──────────────────────────────────────────────────────
  useEffect(() => {
    const els = document.querySelectorAll('.reveal');
    const io  = new IntersectionObserver(entries => {
      entries.forEach(e => { if (e.isIntersecting) e.target.classList.add('visible'); });
    }, { threshold: 0.1 });
    els.forEach(el => io.observe(el));
    return () => io.disconnect();
  }, []);

  const scrollToDownloads = () => downloadsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  // ── Download handlers with localStorage flags ──────────────────────────────
  const handleDialerDownload = () => {
    localStorage.setItem(LS_DIALER, Date.now().toString());
    window.location.href = '/nexus-dialer.apk';
  };

  const handleGemmaDownload = () => {
    localStorage.setItem(LS_GEMMA, Date.now().toString());
    // Gemma is downloaded inside the PWA on first open — this marks intent
    alert('📥 Open the Nexus Justice app after installing. It will automatically download Gemma AI in the background over your home Wi-Fi.');
  };

  const handleSmolVLMDownload = () => {
    localStorage.setItem(LS_SMOLVLM, Date.now().toString());
    alert('📥 The Eyes model downloads automatically the next time you open Nexus Justice on Day 2. Make sure you\'re on Wi-Fi.');
  };

  const signupUrl = refCode ? `/?ref=${refCode}#signup` : '/#signup';

  return (
    <>
      <style>{CSS}</style>
      <div className="page">

        {/* ══════════════════════════════════════════════════════════ HERO */}
        <section className="hero">
          <div className="hero-lines" />
          <div className="badge">⚡ India's first offline-first AI legal assistant</div>
          <div className="hero-logo">N</div>
          <h1>Your AI Legal Assistant.<br/>Works Even in Court.</h1>
          <p className="hero-sub">
            Nexus Justice gives Indian advocates an AI that drafts documents, answers clients,
            and runs entirely on your phone — no internet required after setup.
          </p>
          <div className="hero-cta">
            <button className="btn-primary" onClick={scrollToDownloads}>
              📥 Start Free Setup
            </button>
            <button className="btn-outline" onClick={() => document.getElementById('features')?.scrollIntoView({ behavior:'smooth' })}>
              See Features →
            </button>
          </div>
          <div className="scroll-hint">
            <span>Scroll to explore</span>
            <div className="scroll-line" />
          </div>
        </section>

        {/* ══════════════════════════════════════════════════════════ STATS */}
        <div className="stats">
          {[
            { num: '9', label: 'AI Features' },
            { num: '12', label: 'Languages' },
            { num: '₹499', label: 'Starting / Month' },
            { num: '100%', label: 'Works Offline' },
            { num: '0 MB', label: 'Data After Setup' },
          ].map(s => (
            <div className="stat-item reveal" key={s.label}>
              <div className="stat-num">{s.num}</div>
              <div className="stat-label">{s.label}</div>
            </div>
          ))}
        </div>

        {/* ══════════════════════════════════════════════════════════ PROBLEM */}
        <section className="section">
          <p className="section-label reveal">The problem we solve</p>
          <h2 className="section-title reveal">The reality of being an advocate<br/>in Kerala in 2026</h2>
          <p className="section-sub reveal">The courts are busy. The clients are impatient. The paperwork never ends. We built Nexus Justice for exactly this reality.</p>
          <div className="problem-grid">
            {[
              { icon:'📵', title:'No Signal in Court', desc:'Vanchiyoor, Ernakulam, Thiruvananthapuram courts all have weak signals. <span class="strike">Cloud AI fails.</span> Our AI runs locally on your phone.' },
              { icon:'📊', title:'1.5 GB Daily Data Cap', desc:'Downloading a 1 GB AI model in one shot will blow your entire daily limit. <span class="strike">We never do that.</span> We split it over 3 days.' },
              { icon:'📞', title:'Missed Client Calls', desc:'You cannot answer calls while arguing in court. <span class="strike">Clients go to other advocates.</span> Our AI answers for you and sends you a summary.' },
              { icon:'⏰', title:'Hours Lost to Drafting', desc:'Writing the same vakalatnama, bail application, legal notice again and again. <span class="strike">Hours of your time wasted.</span> We generate it in seconds.' },
              { icon:'🔒', title:'Client Data Privacy', desc:'Cloud AI sends your client data to foreign servers. <span class="strike">That is a data privacy risk.</span> Our AI runs entirely on your device — no data leaves.' },
              { icon:'💸', title:'Expensive Tools', desc:'Most legal software costs ₹5,000+ per month. <span class="strike">Not affordable for young advocates.</span> We start at ₹499 per month.' },
            ].map((c, i) => (
              <div className="problem-card reveal" key={i} style={{ animationDelay: `${i * .08}s` }}>
                <div className="problem-icon">{c.icon}</div>
                <h3>{c.title}</h3>
                <p dangerouslySetInnerHTML={{ __html: c.desc }} />
              </div>
            ))}
          </div>
        </section>

        {/* ══════════════════════════════════════════════════════════ FEATURES */}
        <div className="features-bg" id="features">
          <section className="section" style={{ paddingBottom: 80 }}>
            <p className="section-label reveal">What you get</p>
            <h2 className="section-title reveal">Every tool a practising<br/>advocate needs</h2>
            <p className="section-sub reveal">Built for the courtrooms of Kerala. Tested by advocates in Thiruvananthapuram, Ernakulam, and Thrissur.</p>
            <div className="features-grid">
              {FEATURES.map((f, i) => (
                <div className="feat-card reveal" key={i}>
                  <div className="feat-num">{f.num}</div>
                  <div className="feat-icon">{f.icon}</div>
                  <h3>{f.title}</h3>
                  <p>{f.desc}</p>
                  <span className="feat-tag">{f.tag}</span>
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* ══════════════════════════════════════════════════════════ DATA SAVING */}
        <section className="section data-section">
          <p className="section-label reveal">Smart data saving</p>
          <h2 className="section-title reveal">Designed for the<br/>Indian data reality</h2>
          <p className="section-sub reveal">
            Most people in India have a 1.5 GB daily mobile data limit.
            We split the AI brain into 3 separate downloads — one per day —
            so you never go over your limit.
          </p>
          <div className="data-visual reveal">
            <p style={{ fontSize: 13, color: 'var(--sub)', marginBottom: 24, textTransform: 'uppercase', letterSpacing: '.1em', fontWeight: 700 }}>
              3-Day Download Plan
            </p>
            {[
              { day:'Day 1', label:'Nexus Dialer APK', detail:'Your AI-powered phone app. Answers calls, takes messages, logs everything.', size:'~15 MB', barW:'2%',  barColor:'var(--gold)',  bg:'rgba(212,168,83,.12)', color:'var(--gold)' },
              { day:'Day 2', label:'Gemma 3-1B (AI Brain)', detail:'The language model that powers all text features — drafting, consulting, answering.', size:'~600 MB', barW:'40%', barColor:'#60A5FA', bg:'rgba(96,165,250,.12)', color:'var(--blue)' },
              { day:'Day 3', label:'SmolVLM (AI Eyes)', detail:'The vision model that reads documents and scans photos of court papers.', size:'~900 MB', barW:'60%', barColor:'var(--green)', bg:'rgba(34,197,94,.12)', color:'var(--green)' },
            ].map((r, i) => (
              <div className="day-row" key={i}>
                <div className="day-badge" style={{ background: r.bg }}>
                  <span style={{ fontSize: 9, fontWeight: 800, letterSpacing: '.08em', color: r.color, textTransform: 'uppercase' }}>{r.day}</span>
                </div>
                <div className="day-info">
                  <h4>{r.label}</h4>
                  <p>{r.detail}</p>
                  <div className="progress-bar" style={{ marginTop: 8 }}>
                    <div className="progress-fill" style={{ width: r.barW, background: r.barColor }} />
                  </div>
                </div>
                <div className="day-size">{r.size}</div>
              </div>
            ))}
            <div style={{ marginTop: 24, padding: '16px 20px', background: 'rgba(212,168,83,.06)', border: '1px solid rgba(212,168,83,.15)', borderRadius: 14 }}>
              <p style={{ fontSize: 13, color: 'var(--sub)', lineHeight: 1.8 }}>
                <strong style={{ color: 'var(--gold)' }}>Once downloaded, it stays forever.</strong>{' '}
                Your browser's Cache Storage locks the files in place even when you close the app.
                Day 2 and Day 3 — the app checks if the model is already there before downloading anything.
                <strong style={{ color: 'var(--text)' }}> You will never download the same file twice.</strong>
              </p>
            </div>
          </div>
        </section>

        {/* ══════════════════════════════════════════════════════════ DOWNLOADS */}
        <div className="downloads-bg" ref={downloadsRef} id="downloads">
          <div style={{ maxWidth: 1100, margin: '0 auto', padding: '0 20px' }}>
            <p className="section-label reveal" style={{ textAlign:'center' }}>Get started now</p>
            <h2 className="section-title reveal" style={{ textAlign:'center' }}>
              Three downloads.<br/>One powerful assistant.
            </h2>
            <p className="section-sub reveal" style={{ textAlign:'center', margin:'0 auto 0' }}>
              Follow the order below. Each download is designed to fit inside your daily data limit.
              Download one today, one tomorrow, one the day after.
            </p>
            <div className="downloads-grid" style={{ marginTop: 48 }}>

              {/* ── Download 1: Dialer APK ── */}
              <DownloadCard
                num="1"
                icon="📞"
                iconBg="rgba(212,168,83,.15)"
                title="Nexus Dialer"
                desc="The AI-powered phone app. Install it as your default dialer and never miss a client call again."
                size="~15 MB"
                when="Download this TODAY — it's tiny and works instantly"
                lsKey={LS_DIALER}
                btnLabel="⬇ Download Nexus Dialer APK"
                btnClass="dl-btn-gold"
                featured={true}
                steps={[
                  'Tap <strong>Download Nexus Dialer APK</strong> below.',
                  'When asked "Install from unknown source" → tap <strong>Allow</strong>.',
                  'Open the app → go to <strong>Settings → Set as default phone app</strong>.',
                  'Sign in with your Nexus Justice account to connect the AI.',
                ]}
                onDownload={handleDialerDownload}
              />

              {/* ── Download 2: Gemma Brain ── */}
              <DownloadCard
                num="2"
                icon="🧠"
                iconBg="rgba(96,165,250,.12)"
                title="Gemma 3-1B — AI Brain"
                desc="The language model that powers all text features. Downloads silently inside the app on Wi-Fi."
                size="~600 MB"
                when="Best downloaded TOMORROW over home Wi-Fi to protect your daily limit"
                lsKey={LS_GEMMA}
                btnLabel="🧠 Activate AI Brain Download"
                btnClass="dl-btn-blue"
                steps={[
                  'Connect to your <strong>home Wi-Fi</strong> (saves your mobile data).',
                  'Tap <strong>Activate AI Brain Download</strong> below.',
                  'Open the Nexus Justice app — the download starts automatically in the background.',
                  'A notification tells you when it\'s done. After that, <strong>everything works offline.</strong>',
                ]}
                onDownload={handleGemmaDownload}
              />

              {/* ── Download 3: SmolVLM Eyes ── */}
              <DownloadCard
                num="3"
                icon="👁️"
                iconBg="rgba(34,197,94,.1)"
                title="SmolVLM — AI Eyes"
                desc="The vision model that reads documents, scans photos of court papers, and understands images."
                size="~900 MB"
                when="Download this on DAY 3 — only needed for OCR and document scanning features"
                lsKey={LS_SMOLVLM}
                btnLabel="👁️ Activate AI Eyes Download"
                btnClass="dl-btn-green"
                steps={[
                  'Wait until <strong>Day 3</strong> — your data limit resets overnight.',
                  'Connect to <strong>Wi-Fi</strong> and tap <strong>Activate AI Eyes Download</strong>.',
                  'Nexus Justice downloads the vision model in the background.',
                  'Once done, point your camera at any court document — the AI reads it instantly.',
                ]}
                onDownload={handleSmolVLMDownload}
              />
            </div>

            {/* Ref code banner */}
            {refCode && (
              <div className="reveal" style={{
                marginTop: 32, textAlign: 'center', padding: '20px 24px',
                background: 'rgba(212,168,83,.07)', border: '1px solid rgba(212,168,83,.2)',
                borderRadius: 18,
              }}>
                <p style={{ fontSize: 14, color: 'var(--sub)', marginBottom: 6 }}>Your referral code is saved</p>
                <p style={{ fontSize: 22, fontFamily: 'Playfair Display, serif', fontWeight: 700, color: 'var(--gold)', letterSpacing: '.1em' }}>{refCode}</p>
                <p style={{ fontSize: 13, color: 'var(--muted)', marginTop: 6 }}>It will be automatically applied when you sign up inside the app.</p>
              </div>
            )}

            <div className="reveal" style={{ textAlign: 'center', marginTop: 40 }}>
              <a href={signupUrl} style={{ textDecoration: 'none' }}>
                <button className="btn-primary" style={{ fontSize: 16, padding: '18px 48px' }}>
                  Create Your Free Account →
                </button>
              </a>
              <p style={{ fontSize: 12, color: 'var(--muted)', marginTop: 14 }}>
                Free 30-day trial · No credit card required · Cancel anytime
              </p>
            </div>
          </div>
        </div>

        {/* ══════════════════════════════════════════════════════════ PLANS */}
        <section className="section">
          <p className="section-label reveal" style={{ textAlign:'center' }}>Simple pricing</p>
          <h2 className="section-title reveal" style={{ textAlign:'center' }}>Start free. Scale as you grow.</h2>
          <div className="plans-grid">
            {[
              { name:'Starter', price:'499', desc:'Essential tools for advocates just getting started.', popular:false, features:['AI Legal Consultant','Client Registry','Voice AI','Auto-answer calls','Offline AI (after setup)','Push Notifications'] },
              { name:'Pro',     price:'999', desc:'The full suite for practising advocates.', popular:true, features:['Everything in Starter','Legal Document Drafting','Case Law Web Search','OCR Document Scan','12-Language Translation','Affiliate Programme'] },
              { name:'Elite',   price:'2499',desc:'Maximum power for senior advocates.', popular:false, features:['Everything in Pro','Priority AI responses','Unlimited document drafts','Advanced analytics','Dedicated support','Custom branding'] },
            ].map((p, i) => (
              <div className={`plan-card reveal ${p.popular ? 'popular' : ''}`} key={i}>
                {p.popular && <div className="popular-tag">Most Popular</div>}
                <div className="plan-name">{p.name}</div>
                <div className="plan-price">
                  <span className="amount">₹{p.price}</span>
                  <span className="period"> / month</span>
                </div>
                <p className="plan-desc">{p.desc}</p>
                <ul className="plan-features">
                  {p.features.map((f, j) => <li key={j}>{f}</li>)}
                </ul>
              </div>
            ))}
          </div>
        </section>

        {/* ══════════════════════════════════════════════════════════ QUOTE */}
        <div className="testimonial-section">
          <div className="quote-mark">"</div>
          <p className="quote-text reveal">
            I used to spend three hours every morning drafting the same documents.
            Now Nexus does it in thirty seconds — and my phone answers clients while I argue in court.
          </p>
          <p className="quote-author reveal">Adv. Sreelakshmi R. · High Court of Kerala, Ernakulam</p>
        </div>

        {/* ══════════════════════════════════════════════════════════ FOOTER CTA */}
        <div className="footer-cta">
          <h2 className="reveal">Ready to work smarter?</h2>
          <p className="reveal">Download the Dialer today. The AI brain follows tomorrow. You'll wonder how you managed without it.</p>
          <button className="btn-primary reveal" onClick={scrollToDownloads} style={{ fontSize: 16, padding: '18px 48px' }}>
            📥 Start Your Free Setup
          </button>
        </div>

        <footer className="footer">
          <p>© 2026 Nexus Justice · Built for Indian Advocates · All data stays on your device</p>
        </footer>

      </div>
    </>
  );
}
