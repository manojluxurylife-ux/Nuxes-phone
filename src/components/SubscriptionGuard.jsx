// ─── SubscriptionGuard.jsx ────────────────────────────────────────────────────
// Wraps the AdvocatePortal — checks subscription on mount.
// Expired wall + grace banner both show Razorpay pay button.
// All payment data is stored in MongoDB and immediately visible in Admin portal.
// ─────────────────────────────────────────────────────────────────────────────

import { useState, useEffect, useCallback } from 'react';
import api from '../api.js';
import { usePlans } from '../utils/usePlans.js';

async function loadRazorpaySDK() {
  if (window.Razorpay) return;
  await new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.onload = res; s.onerror = () => rej(new Error('Failed to load Razorpay'));
    document.head.appendChild(s);
  });
}

// ── Reusable pay hook ─────────────────────────────────────────────────────────
function useRazorpayRenewal({ user, plan, onSuccess }) {
  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState('');

  const pay = useCallback(async (months = 1) => {
    setLoading(true); setError('');
    try {
      const orderRes = await api.post('/api/payment/create-order', { months, plan: plan || 'Pro' });
      const { order, key } = orderRes.data;
      if (!key || !order) throw new Error('Payment gateway not configured. Contact your Agency.');
      await loadRazorpaySDK();
      new window.Razorpay({
        key, amount: order.amount, currency: order.currency,
        name: 'Nexus Justice',
        description: `${plan || 'Pro'} Plan — ${months} month${months > 1 ? 's' : ''}`,
        order_id: order.id,
        prefill: { name: user?.name || '', email: user?.email || '' },
        theme: { color: '#6366f1' },
        handler: async (resp) => {
          try {
            await api.post('/api/payment/verify', {
              razorpay_order_id:   resp.razorpay_order_id,
              razorpay_payment_id: resp.razorpay_payment_id,
              razorpay_signature:  resp.razorpay_signature,
              months, plan: plan || 'Pro',
            });
            setLoading(false);
            onSuccess?.();
          } catch (e) {
            setError('Payment verification failed. Contact Agency HQ.');
            setLoading(false);
          }
        },
        modal: { ondismiss: () => setLoading(false) },
      }).open();
    } catch (e) {
      setError(e.response?.data?.error || e.message || 'Payment failed.');
      setLoading(false);
    }
  }, [user, plan, onSuccess]);

  return { pay, loading, error };
}

// ── Grace period banner — shown as sticky top bar ─────────────────────────────
export function GraceBanner({ user, subStatus }) {
  const [months, setMonths]   = useState(1);
  const [showPay, setShowPay] = useState(false);
  const plan = user?.plan || 'Pro';
  const { planMap } = usePlans();
  const amount = (planMap[plan] || 999) * months;

  const { pay, loading, error } = useRazorpayRenewal({
    user, plan,
    onSuccess: () => window.location.reload(),
  });

  return (
    <div style={{
      position: 'fixed', top: 0, left: 0, right: 0, zIndex: 10000,
      background: 'rgba(245,158,11,0.97)', backdropFilter: 'blur(12px)',
      boxShadow: '0 2px 20px rgba(245,158,11,0.4)',
    }}>
      {/* Main bar */}
      <div style={{ padding: '7px 20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 11, fontWeight: 800, color: '#000' }}>
        <span>⚠️ Subscription expires in <strong>{subStatus.daysLeft} day{subStatus.daysLeft !== 1 ? 's' : ''}</strong> — Renew now to avoid interruption.</span>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <button
            onClick={() => setShowPay(v => !v)}
            style={{ padding: '4px 14px', background: 'rgba(0,0,0,0.15)', border: '1px solid rgba(0,0,0,0.2)', borderRadius: 8, color: '#000', fontSize: 11, fontWeight: 900, cursor: 'pointer', fontFamily: 'inherit' }}
          >
            {showPay ? '✕ Close' : '💳 Renew Now'}
          </button>
          <span style={{ fontSize: 10, opacity: 0.6, fontWeight: 700 }}>All features still active</span>
        </div>
      </div>
      {/* Inline pay panel */}
      {showPay && (
        <div style={{ padding: '12px 20px 14px', borderTop: '1px solid rgba(0,0,0,0.1)', background: 'rgba(0,0,0,0.06)', display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: '#000' }}>
            Plan: <strong>{plan}</strong>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ fontSize: 11, fontWeight: 700, color: '#000' }}>Duration:</span>
            {[1, 3, 6].map(m => (
              <button key={m} onClick={() => setMonths(m)} style={{
                padding: '4px 12px', borderRadius: 8, fontSize: 11, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit',
                background: months === m ? 'rgba(0,0,0,0.2)' : 'transparent',
                border: `1px solid ${months === m ? 'rgba(0,0,0,0.3)' : 'rgba(0,0,0,0.15)'}`,
                color: '#000',
              }}>{m}mo</button>
            ))}
          </div>
          <div style={{ fontSize: 13, fontWeight: 900, color: '#000' }}>₹{amount.toLocaleString('en-IN')}</div>
          <button
            onClick={() => pay(months)}
            disabled={loading}
            style={{ padding: '7px 20px', background: loading ? 'rgba(0,0,0,0.2)' : '#000', border: 'none', borderRadius: 9, color: '#f59e0b', fontSize: 12, fontWeight: 900, cursor: loading ? 'not-allowed' : 'pointer', fontFamily: 'inherit' }}
          >
            {loading ? '⏳ Opening...' : `Pay ₹${amount.toLocaleString('en-IN')}`}
          </button>
          {error && <span style={{ fontSize: 11, color: '#7f1d1d', fontWeight: 700 }}>⚠ {error}</span>}
        </div>
      )}
    </div>
  );
}

// ── Main SubscriptionGuard ────────────────────────────────────────────────────
export default function SubscriptionGuard({ children, user }) {
  const [subStatus, setSubStatus]         = useState(null);
  const [loading, setLoading]             = useState(true);
  const [limitedAccess, setLimitedAccess] = useState(false);
  const [months, setMonths]               = useState(1);
  const plan = user?.plan || 'Pro';
  const { plans, planMap } = usePlans();
  const amount = (planMap[plan] || 999) * months;

  useEffect(() => {
    if (!user || user.role !== 'advocate') {
      setSubStatus({ status: 'active' }); setLoading(false); return;
    }
    api.get('/api/advocate/subscription')
      .then(r => { setSubStatus(r.data); setLoading(false); })
      .catch(() => { setSubStatus({ status: 'active' }); setLoading(false); });
  }, [user]);

  const { pay, loading: payLoading, error: payError } = useRazorpayRenewal({
    user, plan,
    onSuccess: () => window.location.reload(),
  });

  // ── Loading ─────────────────────────────────────────────────────────────────
  if (loading) return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: 'calc(var(--vh,1vh)*100)', background: '#020617', fontFamily: "'Inter',system-ui,sans-serif" }}>
      <div style={{ textAlign: 'center' }}>
        <div style={{ width: 40, height: 40, border: '3px solid rgba(99,102,241,0.2)', borderTopColor: '#6366f1', borderRadius: '50%', animation: 'spin 0.8s linear infinite', margin: '0 auto 16px' }} />
        <style>{'@keyframes spin{to{transform:rotate(360deg)}}'}</style>
        <div style={{ fontSize: 11, color: '#475569', fontWeight: 700, letterSpacing: '0.15em', textTransform: 'uppercase' }}>Checking subscription…</div>
      </div>
    </div>
  );

  // ── Active ──────────────────────────────────────────────────────────────────
  if (!subStatus || subStatus.status === 'active') return children;

  // ── Limited access mode (dismissed expired wall) ────────────────────────────
  if (limitedAccess) return (
    <>
      {/* Sticky expired banner with pay button */}
      <ExpiredBanner
        user={user} plan={plan} months={months} setMonths={setMonths}
        amount={amount} pay={pay} payLoading={payLoading} payError={payError}
        compact
      />
      <div style={{ paddingTop: 42 }}>{children}</div>
    </>
  );

  // ── Grace period ─────────────────────────────────────────────────────────────
  if (subStatus.status === 'grace') return (
    <>
      <GraceBanner user={user} subStatus={subStatus} />
      <div style={{ paddingTop: 80 }}>{children}</div>
    </>
  );

  // ── Expired — full-screen wall with Razorpay ─────────────────────────────────
  return (
    <div style={{ position: 'fixed', inset: 0, background: '#020617', zIndex: 10000, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: "'Inter',system-ui,sans-serif", padding: 20, overflowY: 'auto' }}>
      <style>{`
        @keyframes fadeIn { from { opacity:0; transform:translateY(20px); } to { opacity:1; transform:translateY(0); } }
        .plan-pill { padding:6px 14px; border-radius:20px; font-size:11px; font-weight:900; cursor:pointer; transition:all .15s; font-family:inherit; }
        .plan-pill:hover { opacity:.85; }
        .month-pill { padding:5px 14px; border-radius:8px; font-size:12px; font-weight:800; cursor:pointer; font-family:inherit; transition:all .15s; }
      `}</style>
      <div style={{ maxWidth: 480, width: '100%', background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 24, padding: '36px 28px', animation: 'fadeIn 0.4s ease', boxShadow: '0 20px 60px rgba(0,0,0,0.5)' }}>

        {/* Header */}
        <div style={{ textAlign: 'center', marginBottom: 24 }}>
          <div style={{ width: 68, height: 68, borderRadius: 20, background: 'rgba(239,68,68,0.12)', border: '1px solid rgba(239,68,68,0.25)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px', fontSize: 30 }}>🔒</div>
          <h2 style={{ color: '#e2e8f0', fontSize: 22, fontWeight: 900, margin: '0 0 8px', letterSpacing: '-0.02em' }}>Subscription Expired</h2>
          <p style={{ color: '#475569', fontSize: 13, lineHeight: 1.6, margin: 0 }}>
            Renew to restore full cloud AI access.<br />
            <span style={{ fontSize: 11, color: '#334155' }}>Payment is secure via Razorpay — all plans include unlimited local AI.</span>
          </p>
        </div>

        {/* Plan selector */}
        <div style={{ marginBottom: 16 }}>
          <div style={{ fontSize: 9, color: '#475569', fontWeight: 900, letterSpacing: '0.15em', textTransform: 'uppercase', marginBottom: 10 }}>Select Plan</div>
          <div style={{ display: 'flex', gap: 8 }}>
            {['Starter', 'Pro', 'Elite'].map(p => (
              <button key={p} className="plan-pill" onClick={() => {}}
                style={{
                  flex: 1, background: p === plan ? 'rgba(99,102,241,.15)' : 'rgba(255,255,255,.04)',
                  border: `1px solid ${p === plan ? 'rgba(99,102,241,.4)' : 'rgba(255,255,255,.08)'}`,
                  color: p === plan ? '#818cf8' : '#475569', textAlign: 'center',
                }}>
                <div>{p}</div>
                <div style={{ fontSize: 10, marginTop: 2, opacity: 0.8 }}>₹{planMap[p] ?? '—'}/mo</div>
              </button>
            ))}
          </div>
          <div style={{ fontSize: 10, color: '#334155', marginTop: 6 }}>Your current plan: <strong style={{ color: '#6366f1' }}>{plan}</strong>. Contact Agency HQ to change plan.</div>
        </div>

        {/* Duration selector */}
        <div style={{ marginBottom: 20 }}>
          <div style={{ fontSize: 9, color: '#475569', fontWeight: 900, letterSpacing: '0.15em', textTransform: 'uppercase', marginBottom: 10 }}>Duration</div>
          <div style={{ display: 'flex', gap: 8 }}>
            {[1, 3, 6, 12].map(m => (
              <button key={m} className="month-pill" onClick={() => setMonths(m)}
                style={{
                  flex: 1, background: months === m ? 'rgba(99,102,241,.15)' : 'rgba(255,255,255,.04)',
                  border: `1px solid ${months === m ? 'rgba(99,102,241,.4)' : 'rgba(255,255,255,.08)'}`,
                  color: months === m ? '#818cf8' : '#475569',
                }}>
                {m}mo
                {m >= 3 && <div style={{ fontSize: 9, marginTop: 1, color: '#10b981' }}>-{m >= 12 ? '15' : m >= 6 ? '10' : '5'}%</div>}
              </button>
            ))}
          </div>
        </div>

        {/* Total + Pay button */}
        <div style={{ background: 'rgba(99,102,241,.06)', border: '1px solid rgba(99,102,241,.15)', borderRadius: 14, padding: '16px 18px', marginBottom: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
            <div>
              <div style={{ fontSize: 11, color: '#64748b', fontWeight: 700 }}>{plan} Plan × {months} month{months > 1 ? 's' : ''}</div>
              <div style={{ fontSize: 24, fontWeight: 900, color: '#e2e8f0', letterSpacing: '-0.02em' }}>₹{amount.toLocaleString('en-IN')}</div>
            </div>
            <div style={{ fontSize: 10, color: '#475569', textAlign: 'right' }}>
              <div>Secure payment</div>
              <div style={{ color: '#10b981', fontWeight: 700 }}>via Razorpay</div>
            </div>
          </div>
          <button
            onClick={() => pay(months)}
            disabled={payLoading}
            style={{
              width: '100%', padding: '14px',
              background: payLoading ? 'rgba(99,102,241,0.4)' : 'linear-gradient(135deg, #6366f1, #818cf8)',
              border: 'none', borderRadius: 12, color: '#fff',
              fontSize: 14, fontWeight: 900, cursor: payLoading ? 'not-allowed' : 'pointer',
              letterSpacing: '0.02em', boxShadow: payLoading ? 'none' : '0 4px 20px rgba(99,102,241,0.4)',
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
            }}
          >
            {payLoading
              ? <><span style={{ width: 14, height: 14, border: '2px solid rgba(255,255,255,.3)', borderTopColor: '#fff', borderRadius: '50%', animation: 'spin .7s linear infinite', display: 'inline-block' }} /> Opening Razorpay…</>
              : `💳 Pay ₹${amount.toLocaleString('en-IN')} — Renew Now`}
          </button>
          {payError && <div style={{ marginTop: 10, fontSize: 11, color: '#f87171', background: 'rgba(239,68,68,.08)', borderRadius: 8, padding: '7px 10px' }}>⚠ {payError}</div>}
        </div>

        {/* What's blocked / what still works */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 16 }}>
          <div style={{ background: 'rgba(16,185,129,0.05)', border: '1px solid rgba(16,185,129,0.12)', borderRadius: 12, padding: '12px 14px' }}>
            <div style={{ fontSize: 9, fontWeight: 900, color: '#10b981', textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 8 }}>✅ Still Free</div>
            {['📱 Local AI', '🎙️ Voice input', '📋 Clients', '🔔 Notifications'].map(f => (
              <div key={f} style={{ fontSize: 11, color: '#64748b', padding: '2px 0' }}>{f}</div>
            ))}
          </div>
          <div style={{ background: 'rgba(239,68,68,0.04)', border: '1px solid rgba(239,68,68,0.12)', borderRadius: 12, padding: '12px 14px' }}>
            <div style={{ fontSize: 9, fontWeight: 900, color: '#ef4444', textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 8 }}>🔒 Needs Renewal</div>
            {['☁️ Cloud AI', '📝 Drafting', '🔍 Web search', '🌐 Translation'].map(f => (
              <div key={f} style={{ fontSize: 11, color: '#64748b', padding: '2px 0' }}>{f}</div>
            ))}
          </div>
        </div>

        {/* Continue limited */}
        <button
          onClick={() => setLimitedAccess(true)}
          style={{ width: '100%', padding: '12px', background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)', borderRadius: 12, color: '#334155', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}
          onMouseOver={e => e.currentTarget.style.background = 'rgba(255,255,255,0.06)'}
          onMouseOut={e => e.currentTarget.style.background = 'rgba(255,255,255,0.03)'}
        >
          Continue with Limited Access (Local AI only) →
        </button>
      </div>
    </div>
  );
}

// ── Compact expired banner (shown in limited access mode) ─────────────────────
function ExpiredBanner({ user, plan, months, setMonths, amount, pay, payLoading, payError, compact }) {
  const [open, setOpen] = useState(false);
  return (
    <div style={{ position: 'fixed', top: 0, left: 0, right: 0, zIndex: 10000, background: 'rgba(239,68,68,0.93)', backdropFilter: 'blur(12px)' }}>
      <div style={{ padding: '7px 20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 11, fontWeight: 800, color: '#fff' }}>
        <span>🔒 Subscription Expired — Cloud AI disabled.</span>
        <button onClick={() => setOpen(v => !v)} style={{ padding: '4px 14px', background: 'rgba(255,255,255,.15)', border: '1px solid rgba(255,255,255,.25)', borderRadius: 8, color: '#fff', fontSize: 11, fontWeight: 900, cursor: 'pointer', fontFamily: 'inherit' }}>
          {open ? '✕ Close' : '💳 Renew Now'}
        </button>
      </div>
      {open && (
        <div style={{ padding: '10px 20px 14px', borderTop: '1px solid rgba(255,255,255,.15)', background: 'rgba(0,0,0,.15)', display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 11, color: '#fecaca', fontWeight: 700 }}>Duration:</span>
          {[1, 3, 6].map(m => (
            <button key={m} onClick={() => setMonths(m)} style={{ padding: '4px 12px', borderRadius: 8, fontSize: 11, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit', background: months === m ? 'rgba(255,255,255,.25)' : 'rgba(255,255,255,.08)', border: '1px solid rgba(255,255,255,.2)', color: '#fff' }}>{m}mo</button>
          ))}
          <span style={{ fontSize: 13, fontWeight: 900, color: '#fff' }}>₹{amount.toLocaleString('en-IN')}</span>
          <button onClick={() => pay(months)} disabled={payLoading} style={{ padding: '6px 18px', background: payLoading ? 'rgba(255,255,255,.2)' : '#fff', border: 'none', borderRadius: 9, color: '#dc2626', fontSize: 12, fontWeight: 900, cursor: payLoading ? 'not-allowed' : 'pointer', fontFamily: 'inherit' }}>
            {payLoading ? '⏳' : `Pay ₹${amount.toLocaleString('en-IN')}`}
          </button>
          {payError && <span style={{ fontSize: 11, color: '#fecaca' }}>⚠ {payError}</span>}
        </div>
      )}
    </div>
  );
}
