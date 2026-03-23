import { useState, useEffect } from 'react';
import api from '../api.js';
import { usePlans } from '../utils/usePlans.js';

const Icon = ({ path, size = 20, strokeWidth = 2 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
    {Array.isArray(path) ? path.map((d, i) => <path key={i} d={d} />) : <path d={path} />}
  </svg>
);

export default function AffiliatePortal({ user, onLogout, onBackToAdvocate }) {
  const [data, setData]       = useState(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab]         = useState('dashboard');
  const [copied, setCopied]   = useState('');   // which item was copied

  useEffect(() => {
    api.get('/api/affiliate/dashboard')
      .then(res => { setData(res.data); setLoading(false); })
      .catch(() => setLoading(false));
  }, []);

  const copyText = (text, key) => {
    navigator.clipboard.writeText(text);
    setCopied(key);
    setTimeout(() => setCopied(''), 2000);
  };

  const S = {
    page:   { display:'flex', height:'calc(var(--vh, 1vh) * 100)', background:'#020617', color:'#e2e8f0', fontFamily:"'Inter',system-ui,sans-serif", overflow:'hidden', fontSize:14 },
    card:   { background:'#0a0f1d', borderRadius:20, padding:22, border:'1px solid rgba(255,255,255,.05)' },
    navBtn: (active) => ({ padding:'10px 18px', margin:'2px 10px', borderRadius:12, background:active?'rgba(16,185,129,.08)':'transparent', border:active?'1px solid rgba(16,185,129,.15)':'1px solid transparent', color:active?'#10b981':'#475569', fontSize:12, fontWeight:700, cursor:'pointer', textAlign:'left', width:'calc(100% - 20px)', fontFamily:'inherit', display:'flex', alignItems:'center', gap:8 }),
  };

  if (loading) return (
    <div style={{ display:'flex', alignItems:'center', justifyContent:'center', height:'calc(var(--vh, 1vh) * 100)', background:'#020617' }}>
      <div style={{ textAlign:'center' }}>
        <div style={{ width:40, height:40, border:'3px solid rgba(16,185,129,.2)', borderTopColor:'#10b981', borderRadius:'50%', animation:'spin 1s linear infinite', margin:'0 auto 12px' }} />
        <style>{'@keyframes spin{to{transform:rotate(360deg)}}'}</style>
        <div style={{ fontSize:12, color:'#475569' }}>Loading Affiliate Portal…</div>
      </div>
    </div>
  );

  const aff          = data?.aff || user;
  const subscribers  = data?.subscribers || [];
  const totalEarned  = data?.totalEarned ?? data?.earned ?? 0;
  const potentialEarnings = data?.potentialEarnings || 0;
  const pendingCount = data?.pendingCount || 0;
  const payments     = data?.paymentHistory || [];
  const { plans, planMap } = usePlans();
  const PLAN_FEE     = planMap;   // live prices from DB
  const COMMISSION   = 0.20; // 20% first month only

  const APP_URL       = import.meta.env.VITE_ADVOCATE_APP_URL || window.location.origin;
  const affiliateLink = `${APP_URL}/signup?ref=${aff?.code}`;

  return (
    <div style={S.page}>
      <style>{`::-webkit-scrollbar{width:4px}::-webkit-scrollbar-thumb{background:rgba(16,185,129,.3);border-radius:4px}button:focus{outline:none}@keyframes spin{to{transform:rotate(360deg)}}@keyframes pulse{0%,100%{opacity:.5}50%{opacity:1}}`}</style>

      {/* ── Sidebar ─────────────────────────────────────────────────── */}
      <div style={{ width:220, background:'#070b14', borderRight:'1px solid rgba(255,255,255,.05)', display:'flex', flexDirection:'column', padding:'20px 0', flexShrink:0 }}>
        <div style={{ padding:'0 18px 20px', borderBottom:'1px solid rgba(255,255,255,.05)', marginBottom:10 }}>
          <div style={{ width:44, height:44, background:'#10b981', borderRadius:12, display:'flex', alignItems:'center', justifyContent:'center', marginBottom:10 }}>
            <span style={{ fontSize:22, fontWeight:900, color:'#000' }}>A</span>
          </div>
          <div style={{ fontSize:8, color:'#10b981', fontWeight:900, letterSpacing:'0.3em', textTransform:'uppercase' }}>Affiliate Portal</div>
          <div style={{ fontSize:14, fontWeight:900, color:'#e2e8f0' }}>{aff?.name}</div>
          <div style={{ fontSize:10, color:'#475569', marginTop:2 }}>{aff?.email}</div>
          {aff?.code && (
            <div style={{ marginTop:8, padding:'4px 10px', background:'rgba(16,185,129,.08)', border:'1px solid rgba(16,185,129,.15)', borderRadius:8, fontSize:10, color:'#10b981', fontWeight:900, fontFamily:'monospace' }}>
              {aff.code}
            </div>
          )}
        </div>

        {[
          ['dashboard',  'Dashboard',       'M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6'],
          ['subscribers','Subscribers',     'M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z'],
          ['payments',   'Commissions',     'M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z'],
          ['share',      'Share & Earn',    'M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z'],
        ].map(([id, label, icon]) => (
          <button key={id} onClick={() => setTab(id)} style={S.navBtn(tab === id)}>
            <Icon path={icon} size={15} strokeWidth={2} />
            {label}
          </button>
        ))}

        <div style={{ marginTop:'auto', padding:'16px 18px', borderTop:'1px solid rgba(255,255,255,.05)', display:'flex', flexDirection:'column', gap:8 }}>
          {/* Back to Advocate Portal — only shown when accessed from advocate login */}
          {onBackToAdvocate && (
            <button onClick={onBackToAdvocate} style={{ display:'flex', alignItems:'center', gap:8, padding:'9px 14px', width:'100%', background:'rgba(99,102,241,.08)', border:'1px solid rgba(99,102,241,.15)', borderRadius:11, color:'#818cf8', fontSize:11, fontWeight:700, cursor:'pointer', fontFamily:'inherit' }}>
              <Icon path="M10 19l-7-7m0 0l7-7m-7 7h18" size={14} /> Back to Advocate Portal
            </button>
          )}
          <button onClick={onLogout} style={{ display:'flex', alignItems:'center', gap:8, padding:'9px 14px', width:'100%', background:'rgba(239,68,68,.08)', border:'1px solid rgba(239,68,68,.15)', borderRadius:11, color:'#f87171', fontSize:11, fontWeight:700, cursor:'pointer', fontFamily:'inherit' }}>
            <Icon path="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" size={14} /> Sign Out
          </button>
        </div>
      </div>

      {/* ── Main ────────────────────────────────────────────────────── */}
      <div style={{ flex:1, display:'flex', flexDirection:'column', overflow:'hidden' }}>
        {/* Header */}
        <div style={{ height:54, background:'#0a0f1d', borderBottom:'1px solid rgba(255,255,255,.05)', display:'flex', alignItems:'center', padding:'0 24px', justifyContent:'space-between', flexShrink:0 }}>
          <div style={{ fontSize:13, fontWeight:900 }}>Nexus Justice <span style={{ color:'#10b981' }}>Affiliate Portal</span></div>
          <div style={{ display:'flex', alignItems:'center', gap:10 }}>
            <div style={{ padding:'4px 12px', background:'rgba(16,185,129,.08)', border:'1px solid rgba(16,185,129,.15)', borderRadius:20, fontSize:10, color:'#10b981', fontWeight:900 }}>Code: {aff?.code}</div>
            <div style={{ padding:'4px 12px', background:'rgba(245,158,11,.08)', border:'1px solid rgba(245,158,11,.15)', borderRadius:20, fontSize:10, color:'#f59e0b', fontWeight:900 }}>₹{Number(totalEarned).toFixed(2)} Earned</div>
            {pendingCount > 0 && (
              <div style={{ padding:'4px 12px', background:'rgba(99,102,241,.08)', border:'1px solid rgba(99,102,241,.15)', borderRadius:20, fontSize:10, color:'#818cf8', fontWeight:900 }}>₹{Number(potentialEarnings).toFixed(2)} Pending</div>
            )}
          </div>
        </div>

        {/* Content */}
        <div style={{ flex:1, overflowY:'auto', padding:24 }}>

          {/* ── DASHBOARD ─────────────────────────────────────────── */}
          {tab === 'dashboard' && (
            <div>
              <h2 style={{ fontSize:28, fontWeight:900, fontStyle:'italic', margin:'0 0 20px', letterSpacing:'-0.02em' }}>Affiliate <span style={{ color:'#475569', fontStyle:'normal' }}>Dashboard</span></h2>

              {/* Stats */}
              <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit,minmax(160px,1fr))', gap:14, marginBottom:24 }}>
                {[
                  ['Referral Code',      aff?.code,                                          '#f59e0b'],
                  ['Total Referrals',    subscribers.length,                                  '#6366f1'],
                  ['Paid First Month',   subscribers.filter(s => s.status === 'active').length,'#10b981'],
                  ['Commission Earned',  `₹${Number(totalEarned).toFixed(2)}`,               '#8b5cf6'],
                  ['Pending Commission', `₹${Number(potentialEarnings).toFixed(2)}`,          '#f59e0b'],
                ].map(([label, val, color]) => (
                  <div key={label} style={S.card}>
                    <div style={{ fontSize:9, color:'#475569', fontWeight:900, letterSpacing:'0.15em', textTransform:'uppercase', marginBottom:6 }}>{label}</div>
                    <div style={{ fontSize:22, fontWeight:900, color }}>{val}</div>
                  </div>
                ))}
              </div>

              {/* Commission explainer */}
              <div style={{ ...S.card, marginBottom:20, background:'rgba(16,185,129,.03)', border:'1px solid rgba(16,185,129,.15)' }}>
                <div style={{ fontSize:10, color:'#10b981', fontWeight:900, letterSpacing:'0.2em', textTransform:'uppercase', marginBottom:10 }}>💰 Commission Structure</div>
                <div style={{ display:'flex', gap:16, flexWrap:'wrap' }}>
                  <div style={{ flex:1, minWidth:200 }}>
                    <div style={{ fontSize:28, fontWeight:900, color:'#10b981', marginBottom:4 }}>20%</div>
                    <div style={{ fontSize:12, color:'#94a3b8', lineHeight:1.6 }}>
                      You earn <strong style={{ color:'#e2e8f0' }}>20% of the first month's subscription fee</strong> for every advocate who signs up through your link and pays. <br/>
                      <span style={{ color:'#475569' }}>No recurring commission — just one strong reward per referral.</span>
                    </div>
                  </div>
                  <div style={{ display:'flex', flexDirection:'column', gap:8, justifyContent:'center' }}>
                    {plans.filter(p => p.isActive).sort((a,b) => a.order - b.order).map(p => {
                      const comm = p.price * COMMISSION;
                      return (
                        <div key={p.name} style={{ display:'flex', alignItems:'center', gap:12, padding:'8px 14px', background:'rgba(255,255,255,.03)', borderRadius:10 }}>
                          <span style={{ fontSize:12, color:'#64748b', width:90 }}>{p.name} plan</span>
                          <span style={{ fontSize:12, color:'#475569' }}>₹{p.price}/mo →</span>
                          <span style={{ fontSize:14, fontWeight:900, color:'#10b981' }}>₹{comm % 1 === 0 ? comm : comm.toFixed(2)} commission</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Affiliate link card */}
              <div style={{ ...S.card, marginBottom:20, background:'rgba(245,158,11,.04)', border:'1px solid rgba(245,158,11,.15)' }}>
                <div style={{ fontSize:10, color:'#f59e0b', fontWeight:900, letterSpacing:'0.2em', textTransform:'uppercase', marginBottom:12 }}>🔗 Your Referral Link</div>
                <div style={{ display:'flex', alignItems:'center', gap:12, background:'rgba(0,0,0,.3)', borderRadius:12, padding:'12px 16px', marginBottom:10 }}>
                  <div style={{ flex:1, fontSize:12, color:'#94a3b8', fontFamily:'monospace', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{affiliateLink}</div>
                  <button onClick={() => copyText(affiliateLink, 'afflink')} style={{ padding:'7px 16px', background:'rgba(245,158,11,.15)', border:'1px solid rgba(245,158,11,.3)', borderRadius:9, color:'#f59e0b', fontSize:10, fontWeight:900, cursor:'pointer', whiteSpace:'nowrap', fontFamily:'inherit' }}>
                    {copied === 'afflink' ? '✓ Copied!' : '📋 Copy Link'}
                  </button>
                </div>
                <p style={{ fontSize:12, color:'#64748b', margin:0 }}>Share this link on WhatsApp, LinkedIn, Facebook or directly with advocate friends. When they sign up and pay their first subscription, you earn <strong style={{ color:'#f59e0b' }}>20% commission</strong> — automatically.</p>
              </div>

              {/* Recent subscribers */}
              <div style={S.card}>
                <div style={{ fontSize:10, color:'#10b981', fontWeight:900, letterSpacing:'0.2em', textTransform:'uppercase', marginBottom:14 }}>Recent Referrals</div>
                {subscribers.slice(0, 5).map(s => (
                  <div key={s._id} style={{ display:'flex', alignItems:'center', gap:12, padding:'10px 0', borderBottom:'1px solid rgba(255,255,255,.04)' }}>
                    <div style={{ width:32, height:32, borderRadius:9, background:'rgba(99,102,241,.1)', display:'flex', alignItems:'center', justifyContent:'center', color:'#818cf8', fontWeight:900, fontSize:12, flexShrink:0 }}>{s.name?.[0]}</div>
                    <div style={{ flex:1 }}>
                      <div style={{ fontWeight:700, fontSize:13 }}>{s.name}</div>
                      <div style={{ fontSize:11, color:'#475569' }}>{s.email} · {s.plan}</div>
                    </div>
                    <div style={{ textAlign:'right' }}>
                      <span style={{ fontSize:10, fontWeight:900, color:s.status==='active'?'#10b981':'#f59e0b' }}>{s.status}</span>
                      {s.status === 'active' && <div style={{ fontSize:11, color:'#10b981', fontWeight:700 }}>₹{((PLAN_FEE[s.plan]||999)*COMMISSION).toFixed(2)} commission</div>}
                    </div>
                  </div>
                ))}
                {subscribers.length === 0 && <div style={{ textAlign:'center', padding:24, color:'#334155', fontSize:13 }}>No referrals yet. Share your link to start earning!</div>}
              </div>
            </div>
          )}

          {/* ── SUBSCRIBERS ───────────────────────────────────────── */}
          {tab === 'subscribers' && (
            <div>
              <h2 style={{ fontSize:26, fontWeight:900, fontStyle:'italic', margin:'0 0 18px' }}>Referred <span style={{ color:'#475569', fontStyle:'normal' }}>Advocates</span></h2>
              <div style={{ ...S.card, overflowX:'auto' }}>
                <table style={{ width:'100%', borderCollapse:'collapse' }}>
                  <thead>
                    <tr style={{ borderBottom:'1px solid rgba(255,255,255,.07)' }}>
                      {['Name','Email','Plan','Status','Joined','Commission (First Month)'].map(h => (
                        <th key={h} style={{ paddingBottom:10, paddingLeft:12, textAlign:'left', fontSize:9, fontWeight:900, color:'#475569', textTransform:'uppercase', letterSpacing:'0.12em', whiteSpace:'nowrap' }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {subscribers.map(s => (
                      <tr key={s._id} style={{ borderBottom:'1px solid rgba(255,255,255,.03)' }}>
                        <td style={{ padding:'11px 12px', fontWeight:700, fontSize:13 }}>{s.name}</td>
                        <td style={{ padding:'11px 12px', color:'#64748b', fontSize:12 }}>{s.email}</td>
                        <td style={{ padding:'11px 12px' }}><span style={{ fontSize:10, fontWeight:900, color:'#818cf8', background:'rgba(99,102,241,.1)', padding:'3px 9px', borderRadius:20 }}>{s.plan}</span></td>
                        <td style={{ padding:'11px 12px' }}><span style={{ fontSize:10, fontWeight:900, color:s.status==='active'?'#10b981':'#f59e0b' }}>{s.status}</span></td>
                        <td style={{ padding:'11px 12px', color:'#475569', fontSize:12 }}>{s.joinedAt?.slice(0,10)}</td>
                        <td style={{ padding:'11px 12px', fontWeight:900, color:'#10b981', fontSize:13 }}>
                          {s.status === 'active' ? `₹${((PLAN_FEE[s.plan]||999)*COMMISSION).toFixed(2)}` : <span style={{ color:'#334155' }}>Pending first payment</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {subscribers.length === 0 && <div style={{ textAlign:'center', padding:40, color:'#334155', fontSize:13 }}>No referrals yet. Share your link to earn commissions!</div>}
              </div>
            </div>
          )}

          {/* ── COMMISSIONS ───────────────────────────────────────── */}
          {tab === 'payments' && (
            <div>
              <h2 style={{ fontSize:26, fontWeight:900, fontStyle:'italic', margin:'0 0 18px' }}>Commission <span style={{ color:'#475569', fontStyle:'normal' }}>History</span></h2>
              <div style={{ ...S.card, marginBottom:18, background:'rgba(16,185,129,.04)', border:'1px solid rgba(16,185,129,.15)' }}>
                <div style={{ fontSize:9, color:'#10b981', fontWeight:900, letterSpacing:'0.2em', textTransform:'uppercase', marginBottom:6 }}>Commission Policy</div>
                <p style={{ fontSize:13, color:'#94a3b8', margin:0, lineHeight:1.7 }}>
                  You earn <strong style={{ color:'#10b981' }}>20% of the first month's subscription fee</strong> for each referred advocate. Commission is credited automatically when their first payment is processed. No recurring commission after the first month.
                </p>
              </div>
              <div style={S.card}>
                <table style={{ width:'100%', borderCollapse:'collapse' }}>
                  <thead>
                    <tr style={{ borderBottom:'1px solid rgba(255,255,255,.07)' }}>
                      {['Month','Amount','For Advocate','Paid On','Tx ID','Status'].map(h => (
                        <th key={h} style={{ paddingBottom:10, paddingLeft:12, textAlign:'left', fontSize:9, fontWeight:900, color:'#475569', textTransform:'uppercase', letterSpacing:'0.12em', whiteSpace:'nowrap' }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {payments.map((p, i) => (
                      <tr key={i} style={{ borderBottom:'1px solid rgba(255,255,255,.03)' }}>
                        <td style={{ padding:'12px', fontWeight:700 }}>{p.month}</td>
                        <td style={{ padding:'12px', color:'#10b981', fontWeight:900, fontSize:15 }}>₹{Number(p.amount).toFixed(2)}</td>
                        <td style={{ padding:'12px', color:'#64748b', fontSize:12 }}>{p.note?.replace('First-month commission (20%) for ','') || '—'}</td>
                        <td style={{ padding:'12px', color:'#64748b', fontSize:12 }}>{p.paidOn ? new Date(p.paidOn).toLocaleDateString('en-IN') : '—'}</td>
                        <td style={{ padding:'12px', color:'#818cf8', fontSize:11, fontFamily:'monospace' }}>{p.txId}</td>
                        <td style={{ padding:'12px' }}><span style={{ fontSize:10, fontWeight:900, color:'#10b981', background:'rgba(16,185,129,.1)', padding:'3px 9px', borderRadius:20 }}>{p.status}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {payments.length === 0 && <div style={{ textAlign:'center', padding:40, color:'#334155', fontSize:13 }}>No commissions yet — share your link to start earning!</div>}
              </div>
            </div>
          )}

          {/* ── SHARE & EARN ──────────────────────────────────────── */}
          {tab === 'share' && (
            <div>
              <h2 style={{ fontSize:26, fontWeight:900, fontStyle:'italic', margin:'0 0 18px' }}>Share <span style={{ color:'#475569', fontStyle:'normal' }}>& Earn</span></h2>

              {/* Social share buttons */}
              <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit,minmax(260px,1fr))', gap:16, marginBottom:20 }}>
                {[
                  ['WhatsApp', '#25D366', '💬', 'Share on WhatsApp',  `https://wa.me/?text=${encodeURIComponent('Join Nexus Justice — AI-powered legal platform for advocates! Sign up here: ' + affiliateLink)}`],
                  ['LinkedIn', '#0077B5', '💼', 'Share on LinkedIn',  `https://linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(affiliateLink)}`],
                  ['Twitter/X','#1DA1F2', '🐦', 'Share on Twitter/X',`https://twitter.com/intent/tweet?text=${encodeURIComponent("Advocates — join Nexus Justice, India's AI-powered legal platform! " + affiliateLink)}`],
                  ['Facebook', '#1877F2', '📘', 'Share on Facebook',  `https://facebook.com/sharer/sharer.php?u=${encodeURIComponent(affiliateLink)}`],
                ].map(([platform, color, emoji, label, url]) => (
                  <a key={platform} href={url} target="_blank" rel="noopener noreferrer"
                    style={{ ...S.card, display:'flex', alignItems:'center', gap:14, textDecoration:'none', border:`1px solid ${color}22`, cursor:'pointer' }}
                    onMouseEnter={e => e.currentTarget.style.borderColor = color + '66'}
                    onMouseLeave={e => e.currentTarget.style.borderColor = color + '22'}>
                    <div style={{ width:48, height:48, borderRadius:14, background:color+'22', display:'flex', alignItems:'center', justifyContent:'center', fontSize:24, flexShrink:0 }}>{emoji}</div>
                    <div>
                      <div style={{ fontSize:14, fontWeight:700, color:'#e2e8f0', marginBottom:4 }}>{label}</div>
                      <div style={{ fontSize:11, color:'#64748b' }}>Earn 20% commission on first month</div>
                    </div>
                    <div style={{ marginLeft:'auto', color, fontSize:18 }}>→</div>
                  </a>
                ))}
              </div>

              {/* How it works */}
              <div style={S.card}>
                <div style={{ fontSize:10, color:'#f59e0b', fontWeight:900, letterSpacing:'0.2em', textTransform:'uppercase', marginBottom:14 }}>How It Works</div>
                {[
                  ['1', 'Share your unique affiliate link on social media, WhatsApp groups, or directly with advocate friends.'],
                  ['2', `An advocate clicks your link, signs up, and subscribes to any paid plan (${plans.filter(p=>p.isActive && p.price > 0).map(p=>`${p.name} ₹${p.price}/mo`).join(', ') || 'Pro ₹999/mo or Elite ₹2499/mo'}).`],
                  ['3', `You earn 20% of their first month's fee — automatically credited when they pay. e.g. ₹${((planMap['Pro'] || 999) * 0.20).toFixed(2)} for Pro plan.`],
                  ['4', 'Commission is credited instantly to your account. No forms, no waiting, no manual claims.'],
                ].map(([num, text]) => (
                  <div key={num} style={{ display:'flex', gap:14, padding:'10px 0', borderBottom:'1px solid rgba(255,255,255,.04)' }}>
                    <div style={{ width:28, height:28, borderRadius:'50%', background:'rgba(245,158,11,.1)', border:'1px solid rgba(245,158,11,.2)', display:'flex', alignItems:'center', justifyContent:'center', color:'#f59e0b', fontWeight:900, fontSize:13, flexShrink:0 }}>{num}</div>
                    <p style={{ fontSize:13, color:'#94a3b8', lineHeight:1.6, margin:0 }}>{text}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

        </div>
      </div>
    </div>
  );
}
