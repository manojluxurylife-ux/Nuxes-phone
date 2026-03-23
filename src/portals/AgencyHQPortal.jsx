// ─── AgencyHQPortal.jsx ──────────────────────────────────────────────────────
// Agency HQ admin portal — manages all 2000+ advocates
// New features added: HQ Chat overview, Important Messages, Send HQ Notification
// ─────────────────────────────────────────────────────────────────────────────

import React, { useState, useEffect, useRef } from 'react';
import api from '../api.js';

const Icon = ({ path, size = 18, strokeWidth = 2 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
    <path d={path} />
  </svg>
);

// ── HQ Chat Overview — compact advocate list + full chat on click ──────────
function HQChatPanel() {
  const [advocates, setAdvocates]       = useState([]);
  const [selected, setSelected]         = useState(null); // { _id, advocateName }
  const [chatMsgs, setChatMsgs]         = useState([]);
  const [replyText, setReplyText]       = useState('');
  const [replying, setReplying]         = useState(false);
  const [loading, setLoading]           = useState(true);
  const [search, setSearch]             = useState('');
  const chatEndRef                      = useRef(null);

  useEffect(() => {
    api.get('/api/agency/hq-chat/overview')
      .then(r => { if (r.data.ok) setAdvocates(r.data.chats); })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMsgs]);

  const openChat = (adv) => {
    setSelected(adv);
    setChatMsgs([]);
    api.get(`/api/agency/hq-chat/${adv._id}`)
      .then(r => { if (r.data.ok) setChatMsgs(r.data.messages); })
      .catch(() => {});
    // Mark unread as read locally
    setAdvocates(prev => prev.map(a => a._id === adv._id ? { ...a, unreadCount: 0 } : a));
  };

  const sendReply = async () => {
    if (!replyText.trim() || !selected || replying) return;
    setReplying(true);
    try {
      const r = await api.post(`/api/agency/hq-chat/${selected._id}/reply`, { text: replyText.trim() });
      if (r.data.ok) {
        setChatMsgs(m => [...m, r.data.message]);
        setReplyText('');
      }
    } catch {}
    setReplying(false);
  };

  const filtered = advocates.filter(a =>
    !search || (a.advocateName || '').toLowerCase().includes(search.toLowerCase())
  );

  const S = {
    card: { background: '#0a0f1d', borderRadius: 14, border: '1px solid rgba(255,255,255,.05)', padding: 16 },
  };

  return (
    <div style={{ height: '100%', display: 'flex', gap: 0, overflow: 'hidden' }}>

      {/* LEFT: Advocate list — compact, searchable */}
      <div style={{ width: 260, flexShrink: 0, background: '#070b14', borderRight: '1px solid rgba(255,255,255,.06)', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        <div style={{ padding: '14px 14px 10px', flexShrink: 0 }}>
          <div style={{ fontSize: 9, color: '#10b981', fontWeight: 700, letterSpacing: '.2em', textTransform: 'uppercase', marginBottom: 8 }}>Advocate Chats</div>
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search advocate…"
            style={{ width: '100%', background: 'rgba(255,255,255,.04)', border: '1px solid rgba(255,255,255,.08)', borderRadius: 9, padding: '7px 11px', fontSize: 12, color: '#e2e8f0', fontFamily: 'inherit' }}
          />
        </div>
        <div style={{ flex: 1, overflowY: 'auto' }}>
          {loading ? (
            <div style={{ padding: 20, textAlign: 'center', color: '#334155', fontSize: 12 }}>Loading…</div>
          ) : filtered.length === 0 ? (
            <div style={{ padding: 20, textAlign: 'center', color: '#334155', fontSize: 12 }}>No chats yet</div>
          ) : filtered.map(adv => (
            <div
              key={adv._id}
              onClick={() => openChat(adv)}
              style={{
                padding: '10px 14px', cursor: 'pointer', borderBottom: '1px solid rgba(255,255,255,.04)',
                background: selected?._id === adv._id ? 'rgba(16,185,129,.08)' : 'transparent',
                borderLeft: selected?._id === adv._id ? '2px solid #10b981' : '2px solid transparent',
                transition: 'all .15s',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <div style={{ width: 30, height: 30, borderRadius: '50%', background: 'rgba(99,102,241,.15)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 700, color: '#818cf8', flexShrink: 0 }}>
                  {(adv.advocateName || 'A').slice(0, 2).toUpperCase()}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 12, fontWeight: 600, color: '#e2e8f0', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{adv.advocateName || 'Unknown'}</div>
                  <div style={{ fontSize: 10, color: '#475569', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{adv.lastMessage || '—'}</div>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 3, flexShrink: 0 }}>
                  {adv.unreadCount > 0 && (
                    <div style={{ background: '#6366f1', color: '#fff', borderRadius: 10, fontSize: 9, fontWeight: 700, padding: '1px 6px', minWidth: 18, textAlign: 'center' }}>{adv.unreadCount}</div>
                  )}
                  {adv.flaggedCount > 0 && (
                    <div style={{ background: 'rgba(245,158,11,.15)', color: '#f59e0b', borderRadius: 10, fontSize: 9, fontWeight: 700, padding: '1px 6px' }}>⚠{adv.flaggedCount}</div>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* RIGHT: Full chat */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        {!selected ? (
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 12, color: '#334155' }}>
            <Icon path="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" size={40} strokeWidth={1} />
            <p style={{ fontSize: 13 }}>Select an advocate to view their chat</p>
          </div>
        ) : (
          <>
            {/* Chat header */}
            <div style={{ padding: '12px 18px', borderBottom: '1px solid rgba(255,255,255,.05)', background: '#0a0f1d', flexShrink: 0, display: 'flex', alignItems: 'center', gap: 12 }}>
              <div style={{ width: 34, height: 34, borderRadius: '50%', background: 'rgba(99,102,241,.15)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 700, color: '#818cf8' }}>
                {(selected.advocateName || 'A').slice(0, 2).toUpperCase()}
              </div>
              <div>
                <div style={{ fontSize: 14, fontWeight: 700, color: '#e2e8f0' }}>{selected.advocateName}</div>
                <div style={{ fontSize: 10, color: '#475569' }}>{chatMsgs.length} messages</div>
              </div>
            </div>

            {/* Messages */}
            <div style={{ flex: 1, overflowY: 'auto', padding: '14px 18px', display: 'flex', flexDirection: 'column', gap: 10 }}>
              {chatMsgs.map((msg, i) => (
                <div key={msg._id || i} style={{ display: 'flex', gap: 8, alignItems: 'flex-start', flexDirection: msg.role === 'hq' ? 'row-reverse' : 'row' }}>
                  <div style={{ width: 26, height: 26, borderRadius: '50%', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 9, fontWeight: 700,
                    background: msg.role === 'advocate' ? 'rgba(245,158,11,.15)' : msg.role === 'hq' ? 'rgba(99,102,241,.2)' : 'rgba(16,185,129,.12)',
                    color: msg.role === 'advocate' ? '#f59e0b' : msg.role === 'hq' ? '#818cf8' : '#10b981'
                  }}>
                    {msg.role === 'advocate' ? 'Adv' : msg.role === 'hq' ? 'HQ' : 'AI'}
                  </div>
                  <div style={{ maxWidth: '80%' }}>
                    <div style={{ padding: '9px 13px', borderRadius: 12, fontSize: 12, lineHeight: 1.6,
                      background: msg.role === 'advocate' ? 'rgba(245,158,11,.08)' : msg.role === 'hq' ? 'rgba(99,102,241,.15)' : 'rgba(255,255,255,.04)',
                      border: `1px solid ${msg.role === 'advocate' ? 'rgba(245,158,11,.2)' : msg.role === 'hq' ? 'rgba(99,102,241,.3)' : 'rgba(255,255,255,.06)'}`,
                      color: '#cbd5e1',
                    }}>
                      {msg.text}
                    </div>
                    {msg.flaggedForAdmin && msg.role === 'advocate' && (
                      <div style={{ fontSize: 9, color: '#f59e0b', marginTop: 3, display: 'flex', alignItems: 'center', gap: 3 }}>
                        ⚠ {msg.flagReason || 'Flagged for admin'}
                      </div>
                    )}
                    <div style={{ fontSize: 9, color: '#334155', marginTop: 2 }}>
                      {new Date(msg.createdAt).toLocaleString('en-IN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: 'short' })}
                    </div>
                  </div>
                </div>
              ))}
              <div ref={chatEndRef} />
            </div>

            {/* Reply bar */}
            <div style={{ padding: '10px 18px', borderTop: '1px solid rgba(255,255,255,.05)', background: '#0a0f1d', display: 'flex', gap: 8, flexShrink: 0 }}>
              <input
                value={replyText}
                onChange={e => setReplyText(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && sendReply()}
                placeholder={`Reply to ${selected.advocateName}…`}
                style={{ flex: 1, background: 'rgba(255,255,255,.05)', border: '1px solid rgba(255,255,255,.08)', borderRadius: 10, padding: '9px 13px', fontSize: 12, color: '#e2e8f0', fontFamily: 'inherit' }}
              />
              <button onClick={sendReply} disabled={!replyText.trim() || replying}
                style={{ padding: '9px 18px', background: replyText.trim() ? '#6366f1' : 'rgba(255,255,255,.05)', border: 'none', borderRadius: 10, color: replyText.trim() ? '#fff' : '#334155', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}>
                Reply →
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ── Important Messages — flagged fee/billing/payment messages ────────────────
function ImportantMessagesPanel() {
  const [msgs, setMsgs]     = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get('/api/agency/hq-chat/flagged/all')
      .then(r => { if (r.data.ok) setMsgs(r.data.messages); })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  return (
    <div style={{ height: '100%', overflowY: 'auto', padding: 24 }}>
      <div style={{ marginBottom: 20 }}>
        <div style={{ fontSize: 9, color: '#ef4444', fontWeight: 700, letterSpacing: '.2em', textTransform: 'uppercase', marginBottom: 4 }}>Needs Admin Action</div>
        <h2 style={{ fontSize: 24, fontWeight: 700, fontStyle: 'italic', margin: 0 }}>Important <span style={{ color: '#475569', fontStyle: 'normal' }}>Messages</span></h2>
        <p style={{ fontSize: 12, color: '#475569', marginTop: 6, lineHeight: 1.6 }}>
          These messages were flagged because they contain fee, payment, or billing queries that the AI cannot handle. Each one needs a manual response from Agency HQ staff.
        </p>
      </div>

      {loading ? (
        <div style={{ textAlign: 'center', padding: 40, color: '#334155' }}>Loading…</div>
      ) : msgs.length === 0 ? (
        <div style={{ textAlign: 'center', padding: 60, color: '#334155' }}>
          <div style={{ fontSize: 32, marginBottom: 12 }}>✓</div>
          <div style={{ fontSize: 14, fontWeight: 700 }}>No important messages</div>
          <div style={{ fontSize: 12, marginTop: 4 }}>All fee/billing queries have been handled</div>
        </div>
      ) : msgs.map(msg => (
        <div key={msg._id} style={{ background: 'rgba(245,158,11,.05)', border: '1px solid rgba(245,158,11,.25)', borderRadius: 14, padding: '16px 18px', marginBottom: 12 }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
            <div style={{ width: 36, height: 36, borderRadius: 10, background: 'rgba(245,158,11,.12)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18, flexShrink: 0 }}>⚠️</div>
            <div style={{ flex: 1 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 13, fontWeight: 700, color: '#e2e8f0' }}>{msg.advocateName || 'Unknown Advocate'}</span>
                <span style={{ fontSize: 9, padding: '2px 8px', background: 'rgba(245,158,11,.12)', border: '1px solid rgba(245,158,11,.2)', borderRadius: 8, color: '#f59e0b', fontWeight: 700 }}>{msg.flagReason || 'Fee/payment related'}</span>
                <span style={{ fontSize: 10, color: '#334155', marginLeft: 'auto' }}>{new Date(msg.createdAt).toLocaleString('en-IN')}</span>
              </div>
              <div style={{ fontSize: 13, color: '#94a3b8', lineHeight: 1.65, background: 'rgba(0,0,0,.2)', borderRadius: 9, padding: '10px 13px', marginBottom: 10, fontStyle: 'italic' }}>
                "{msg.text}"
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button onClick={() => window.open(`/admin/chat/${msg.advocateId}`, '_self')}
                  style={{ padding: '7px 16px', background: '#6366f1', border: 'none', borderRadius: 8, color: '#fff', fontSize: 10, fontWeight: 700, cursor: 'pointer' }}>
                  Reply in Chat →
                </button>
                <button style={{ padding: '7px 16px', background: 'rgba(16,185,129,.1)', border: '1px solid rgba(16,185,129,.2)', borderRadius: 8, color: '#10b981', fontSize: 10, fontWeight: 700, cursor: 'pointer' }}>
                  ✓ Mark Resolved
                </button>
              </div>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

// ── Send HQ Notification panel ───────────────────────────────────────────────
function SendNotificationPanel() {
  const [advocates, setAdvocates] = useState([]);
  const [form, setForm] = useState({
    advocateId: '', advocateName: '', title: '', body: '',
    type: 'general', commissionAmount: ''
  });
  const [sending, setSending]     = useState(false);
  const [sent, setSent]           = useState(false);
  const [sentHistory, setSentHistory] = useState([]);

  useEffect(() => {
    api.get('/api/agency/advocates').then(r => setAdvocates(r.data || [])).catch(() => {});
    api.get('/api/agency/hq-notifications').then(r => { if (r.data.ok) setSentHistory(r.data.notifications); }).catch(() => {});
  }, []);

  const handleSend = async () => {
    if (!form.title.trim() || !form.body.trim()) return;
    setSending(true);
    try {
      await api.post('/api/agency/hq-notifications', {
        ...form,
        commissionAmount: form.commissionAmount ? Number(form.commissionAmount) : 0,
      });
      setSent(true);
      setForm({ advocateId: '', advocateName: '', title: '', body: '', type: 'general', commissionAmount: '' });
      const r = await api.get('/api/agency/hq-notifications');
      if (r.data.ok) setSentHistory(r.data.notifications);
      setTimeout(() => setSent(false), 3000);
    } catch {}
    setSending(false);
  };

  const TYPE_COLORS = { general: '#6366f1', commission: '#10b981', system: '#f59e0b', urgent: '#ef4444' };

  return (
    <div style={{ height: '100%', display: 'flex', gap: 0, overflow: 'hidden' }}>

      {/* Compose form */}
      <div style={{ width: 380, flexShrink: 0, padding: '20px 20px', overflowY: 'auto', borderRight: '1px solid rgba(255,255,255,.06)', background: '#070b14' }}>
        <div style={{ fontSize: 9, color: '#6366f1', fontWeight: 700, letterSpacing: '.2em', textTransform: 'uppercase', marginBottom: 6 }}>Send Notification</div>
        <h3 style={{ fontSize: 18, fontWeight: 700, margin: '0 0 18px' }}>Compose HQ Alert</h3>

        {/* Type selector */}
        <div style={{ marginBottom: 14 }}>
          <div style={{ fontSize: 10, color: '#475569', fontWeight: 700, letterSpacing: '.1em', textTransform: 'uppercase', marginBottom: 7 }}>Type</div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {['general', 'commission', 'system', 'urgent'].map(t => (
              <button key={t} onClick={() => setForm(f => ({ ...f, type: t }))}
                style={{ padding: '5px 13px', borderRadius: 20, font: 'inherit', cursor: 'pointer', fontSize: 10, fontWeight: 700, textTransform: 'capitalize', letterSpacing: '.04em',
                  background: form.type === t ? `rgba(${t==='general'?'99,102,241':t==='commission'?'16,185,129':t==='system'?'245,158,11':'239,68,68'},.15)` : 'rgba(255,255,255,.04)',
                  border: `1px solid ${form.type === t ? TYPE_COLORS[t] + '55' : 'rgba(255,255,255,.08)'}`,
                  color: form.type === t ? TYPE_COLORS[t] : '#475569',
                }}>
                {t === 'commission' ? '💰' : t === 'urgent' ? '🚨' : t === 'system' ? '⚙️' : '📢'} {t}
              </button>
            ))}
          </div>
        </div>

        {/* Recipient */}
        <div style={{ marginBottom: 14 }}>
          <div style={{ fontSize: 10, color: '#475569', fontWeight: 700, letterSpacing: '.1em', textTransform: 'uppercase', marginBottom: 7 }}>Send to</div>
          <select value={form.advocateId} onChange={e => {
              const adv = advocates.find(a => a._id === e.target.value);
              setForm(f => ({ ...f, advocateId: e.target.value, advocateName: adv?.name || '' }));
            }}
            style={{ width: '100%', background: 'rgba(255,255,255,.04)', border: '1px solid rgba(255,255,255,.08)', borderRadius: 10, padding: '9px 12px', fontSize: 12, color: '#e2e8f0', fontFamily: 'inherit' }}>
            <option value="">📢 All advocates (broadcast)</option>
            {advocates.map(a => <option key={a._id} value={a._id}>{a.name} — {a.email}</option>)}
          </select>
        </div>

        {/* Title */}
        <div style={{ marginBottom: 12 }}>
          <div style={{ fontSize: 10, color: '#475569', fontWeight: 700, letterSpacing: '.1em', textTransform: 'uppercase', marginBottom: 6 }}>Title</div>
          <input value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))}
            placeholder="e.g. Your affiliate commission is ready!"
            style={{ width: '100%', background: 'rgba(255,255,255,.05)', border: '1px solid rgba(255,255,255,.08)', borderRadius: 10, padding: '9px 13px', fontSize: 13, color: '#e2e8f0', fontFamily: 'inherit' }}
          />
        </div>

        {/* Body */}
        <div style={{ marginBottom: 12 }}>
          <div style={{ fontSize: 10, color: '#475569', fontWeight: 700, letterSpacing: '.1em', textTransform: 'uppercase', marginBottom: 6 }}>Message</div>
          <textarea value={form.body} onChange={e => setForm(f => ({ ...f, body: e.target.value }))}
            placeholder="Write your message here…" rows={4}
            style={{ width: '100%', background: 'rgba(255,255,255,.05)', border: '1px solid rgba(255,255,255,.08)', borderRadius: 10, padding: '9px 13px', fontSize: 13, color: '#e2e8f0', fontFamily: 'inherit', resize: 'vertical' }}
          />
        </div>

        {/* Commission amount (only for commission type) */}
        {form.type === 'commission' && (
          <div style={{ marginBottom: 14 }}>
            <div style={{ fontSize: 10, color: '#10b981', fontWeight: 700, letterSpacing: '.1em', textTransform: 'uppercase', marginBottom: 6 }}>Commission Amount (₹)</div>
            <input type="number" value={form.commissionAmount} onChange={e => setForm(f => ({ ...f, commissionAmount: e.target.value }))}
              placeholder="e.g. 200"
              style={{ width: '100%', background: 'rgba(16,185,129,.06)', border: '1px solid rgba(16,185,129,.2)', borderRadius: 10, padding: '9px 13px', fontSize: 14, color: '#10b981', fontFamily: 'inherit', fontWeight: 700 }}
            />
          </div>
        )}

        <button onClick={handleSend} disabled={!form.title.trim() || !form.body.trim() || sending}
          style={{ width: '100%', padding: '12px', background: !form.title.trim() || !form.body.trim() || sending ? 'rgba(255,255,255,.05)' : '#6366f1', border: 'none', borderRadius: 11, color: !form.title.trim() || !form.body.trim() || sending ? '#334155' : '#fff', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', transition: 'all .2s' }}>
          {sending ? 'Sending…' : sent ? '✓ Sent!' : `Send ${form.advocateId ? 'to ' + (form.advocateName || 'advocate') : 'to all advocates'} →`}
        </button>
      </div>

      {/* Sent history */}
      <div style={{ flex: 1, overflowY: 'auto', padding: 20 }}>
        <div style={{ fontSize: 9, color: '#475569', fontWeight: 700, letterSpacing: '.18em', textTransform: 'uppercase', marginBottom: 14 }}>Recently Sent</div>
        {sentHistory.length === 0 ? (
          <div style={{ textAlign: 'center', padding: 40, color: '#334155', fontSize: 12 }}>No notifications sent yet</div>
        ) : sentHistory.map(n => (
          <div key={n._id} style={{ background: '#0d1117', borderRadius: 12, border: '1px solid rgba(255,255,255,.06)', padding: '14px 16px', marginBottom: 10 }}>
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
              <div style={{ fontSize: 20, flexShrink: 0 }}>
                {n.type === 'commission' ? '💰' : n.type === 'urgent' ? '🚨' : n.type === 'system' ? '⚙️' : '📢'}
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 700, fontSize: 13, color: '#e2e8f0', marginBottom: 2 }}>{n.title}</div>
                <div style={{ fontSize: 11, color: '#64748b', marginBottom: 6, lineHeight: 1.5 }}>{n.body}</div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', fontSize: 9, color: '#334155' }}>
                  <span>To: {n.advocateName || 'All advocates'}</span>
                  <span>·</span>
                  <span>{new Date(n.sentAt).toLocaleString('en-IN')}</span>
                  {n.commissionAmount > 0 && <><span>·</span><span style={{ color: '#10b981', fontWeight: 700 }}>₹{n.commissionAmount} commission</span></>}
                </div>
              </div>
              <span style={{ fontSize: 8, padding: '2px 8px', borderRadius: 8, fontWeight: 700, textTransform: 'capitalize', background: `rgba(${n.type==='commission'?'16,185,129':n.type==='urgent'?'239,68,68':n.type==='system'?'245,158,11':'99,102,241'},.1)`, color: TYPE_COLORS[n.type] || '#818cf8', flexShrink: 0 }}>
                {n.type}
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Main Agency HQ Portal ─────────────────────────────────────────────────────
export default function AgencyHQPortal({ user, onLogout }) {
  const [view, setView] = useState('hq-chat');

  const TABS = [
    { id: 'hq-chat',           label: '💬 Chat with Advocates' },
    { id: 'important-messages', label: '⚠️ Important Messages' },
    { id: 'send-notification',  label: '📢 Send HQ Notification' },
  ];

  const S = {
    page: { display: 'flex', height: 'calc(var(--vh,1vh)*100)', background: '#020617', color: '#e2e8f0', fontFamily: "'Inter',system-ui,sans-serif", flexDirection: 'column', overflow: 'hidden', fontSize: 14 },
    header: { height: 54, background: '#0a0f1d', borderBottom: '1px solid rgba(255,255,255,.05)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 24px', flexShrink: 0 },
    tabbar: { background: '#070b14', borderBottom: '1px solid rgba(255,255,255,.05)', display: 'flex', padding: '0 24px', gap: 4, flexShrink: 0 },
    tab: (active) => ({ padding: '10px 18px', background: 'none', border: 'none', borderBottom: active ? '2px solid #6366f1' : '2px solid transparent', color: active ? '#6366f1' : '#475569', fontSize: 11, fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap', letterSpacing: '.06em', transition: 'color .15s' }),
  };

  return (
    <div style={S.page}>
      <div style={S.header}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ width: 34, height: 34, borderRadius: 10, background: '#f59e0b', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 17, fontWeight: 900, color: '#000', fontStyle: 'italic' }}>N</div>
          <div>
            <div style={{ fontSize: 13, fontWeight: 700 }}>Nexus Justice — Agency HQ</div>
            <div style={{ fontSize: 9, color: '#f59e0b', fontWeight: 700, letterSpacing: '.15em', textTransform: 'uppercase' }}>Admin Portal</div>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <span style={{ fontSize: 12, color: '#475569' }}>{user?.name || user?.email}</span>
          <button onClick={onLogout} style={{ padding: '5px 14px', background: 'rgba(239,68,68,.08)', border: '1px solid rgba(239,68,68,.15)', borderRadius: 9, color: '#f87171', fontSize: 10, fontWeight: 700, cursor: 'pointer' }}>Sign Out</button>
        </div>
      </div>

      <div style={S.tabbar}>
        {TABS.map(t => (
          <button key={t.id} onClick={() => setView(t.id)} style={S.tab(view === t.id)}>{t.label}</button>
        ))}
      </div>

      <div style={{ flex: 1, overflow: 'hidden' }}>
        {view === 'hq-chat'            && <HQChatPanel />}
        {view === 'important-messages' && <ImportantMessagesPanel />}
        {view === 'send-notification'  && <SendNotificationPanel />}
      </div>
    </div>
  );
}
