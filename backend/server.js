const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const axios = require('axios');
const path = require('path');
const crypto = require('crypto');

// ─── Razorpay (lazy-require so app still starts without it) ──────────────────
let razorpay = null;
function getRazorpay() {
  if (!razorpay) {
    try {
      const Razorpay = require('razorpay');
      if (process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET) {
        razorpay = new Razorpay({
          key_id:     process.env.RAZORPAY_KEY_ID,
          key_secret: process.env.RAZORPAY_KEY_SECRET,
        });
      }
    } catch (e) { console.warn('Razorpay not installed:', e.message); }
  }
  return razorpay;
}

const app = express();
app.use(cors({ origin: '*', credentials: true }));
app.use(express.json({ limit: '10mb' }));

// ─── MongoDB Connection ───────────────────────────────────────────────────────
const MONGO_URI = process.env.MONGO_URI || process.env.MONGODB_URL || 'mongodb://localhost:27017/nexusjustice';
mongoose.connect(MONGO_URI, { serverSelectionTimeoutMS: 5000 })
  .then(() => console.log('✅ MongoDB connected'))
  .catch(e => console.error('MongoDB error:', e.message));

// ─── Schemas ─────────────────────────────────────────────────────────────────
const AdvocateSchema = new mongoose.Schema({
  name: String, email: { type: String, unique: true }, phone: String,
  password: String, state: String, district: String, courtName: String,
  barCouncilNo: { type: String, default: '' },
  specialisation: { type: String, default: '' },
  plan: { type: String, default: 'Starter' },
  affiliateCode: String,
  status: { type: String, default: 'pending_approval' },
  role: { type: String, default: 'advocate' },
  joinedAt: { type: Date, default: Date.now },
  activeCases: { type: Number, default: 0 },
  monthlyRevenue: { type: Number, default: 0 },
  affiliateLink: String,
  notifications: [{
    message: { type: String },
    type:    { type: String },
    read:    { type: Boolean, default: false },
    createdAt: { type: Date, default: Date.now },
    link:    { type: String },
  }],
  // ── Subscription fields ──────────────────────────────────────────────────
  subscriptionStatus: { type: String, default: 'active' }, // active | grace | expired
  subscriptionExpiry: { type: Date, default: () => new Date(Date.now() + 30*24*60*60*1000) },
  gracePeriodEnd:     { type: Date, default: () => new Date(Date.now() + 37*24*60*60*1000) },
  // ── Razorpay / Payment fields ─────────────────────────────────────────────
  razorpayCustomerId: { type: String, default: '' },
  paymentHistory: [{ 
    orderId: String, paymentId: String, amount: Number, 
    currency: String, status: String, months: Number,
    paidAt: { type: Date, default: Date.now }
  }],
  // ── Device binding (max 2 devices) ───────────────────────────────────────
  devices: [{ type: String }], // array of device fingerprints
  // ── Affiliate tracking ────────────────────────────────────────────────────
  referredBy: { type: String, default: '' }, // affiliate code that referred this advocate
  // Nexus Dialer auto-answer settings
  autoAnswer:      { type: Boolean, default: false },
  autoAnswerDelay: { type: Number,  default: 2 },   // seconds
});

const AffiliateSchema = new mongoose.Schema({
  name: String, email: { type: String, unique: true }, phone: String,
  password: String, code: String,
  state: String, district: String,
  role: { type: String, default: 'affiliate' },
  joined: { type: Date, default: Date.now },
  subscribers: [{ advocateId: String, name: String, plan: String, joinDate: Date, paid: Boolean, lastPayDate: Date }],
  paymentHistory: [{ month: String, amount: Number, paidOn: Date, txId: String, status: String, note: { type: String, default: '' } }],
  totalEarned: { type: Number, default: 0 },
});

const BroadcastSchema = new mongoose.Schema({
  message: String, tier: String,
  sentBy: String, sentAt: { type: Date, default: Date.now },
});

const IncomingCallSchema = new mongoose.Schema({
  advocateId:  { type: String, required: true },
  caller:      { type: String, default: 'Unknown' },
  phone:       { type: String, default: '' },
  duration:    { type: String, default: '' },
  summary:     { type: String, default: '' },
  transcript:  { type: String, default: '' },
  status:      { type: String, default: 'incoming' },
  source:      { type: String, default: 'webhook' },
  receivedAt:  { type: Date, default: Date.now },
  endedAt:     { type: Date },
});

const Advocate = mongoose.model('Advocate', AdvocateSchema);
const Affiliate = mongoose.model('Affiliate', AffiliateSchema);
const Broadcast = mongoose.model('Broadcast', BroadcastSchema);
const IncomingCall = mongoose.model('IncomingCall', IncomingCallSchema);

// ─── Plan Schema ──────────────────────────────────────────────────────────────
// Stores subscription plans created/managed by Agency HQ admins.
// All portals fetch prices from this collection — no more hardcoded values.
const PlanSchema = new mongoose.Schema({
  name:        { type: String, required: true, unique: true },
  price:       { type: Number, required: true },                // INR per month
  description: { type: String, default: '' },
  features:    [{ type: String }],
  isActive:    { type: Boolean, default: true },
  order:       { type: Number, default: 0 },                    // display order
  createdAt:   { type: Date, default: Date.now },
  updatedAt:   { type: Date, default: Date.now },
});
const Plan = mongoose.model('Plan', PlanSchema);

// ─────────────────────────────────────────────────────────────────────────────
// ADVOCATE DATA SCHEMAS — clients, cases, KB, instructions, chat, documents
// ─────────────────────────────────────────────────────────────────────────────

// ── Client / Case ─────────────────────────────────────────────────────────────
const ClientSchema = new mongoose.Schema({
  advocateId:       { type: String, required: true, index: true },
  slNo:             { type: Number },
  name:             { type: String, required: true },
  phone:            { type: String, default: '' },
  email:            { type: String, default: '' },
  address:          { type: String, default: '' },
  courtName:        { type: String, default: '' },
  caseNumber:       { type: String, default: '' },
  caseType:         { type: String, default: '' },
  oppAdvocateName:  { type: String, default: '' },
  nextPostingDate:  { type: String, default: '' },
  purposeOfPosting: { type: String, default: '' },
  status:           { type: String, default: 'active' }, // active | closed | stayed
  notes:            { type: String, default: '' },
  createdAt:        { type: Date, default: Date.now },
  updatedAt:        { type: Date, default: Date.now },
});

// ── Knowledge Base Document ───────────────────────────────────────────────────
const KBDocSchema = new mongoose.Schema({
  advocateId: { type: String, required: true, index: true },
  category:   { type: String, default: 'general' },
  name:       { type: String, required: true },
  size:       { type: String, default: '' },
  pages:      { type: Number, default: 0 },
  content:    { type: String, default: '' }, // extracted text for AI search
  fileData:   { type: String, default: '' }, // base64 for small docs (< 1MB)
  uploadedAt: { type: Date, default: Date.now },
});

// ── Temporary Instruction ─────────────────────────────────────────────────────
const InstructionSchema = new mongoose.Schema({
  advocateId: { type: String, required: true, index: true },
  text:       { type: String, required: true },
  active:     { type: Boolean, default: true },
  createdAt:  { type: Date, default: Date.now },
});

// ── Consult Chat History ──────────────────────────────────────────────────────
const ChatMsgSchema = new mongoose.Schema({
  advocateId: { type: String, required: true, index: true },
  role:       { type: String, enum: ['user', 'ai'], required: true },
  text:       { type: String, required: true },
  model:      { type: String, default: '' },
  createdAt:  { type: Date, default: Date.now },
});

// ── Client Document (metadata only — actual file stored in Google Drive) ──────
const ClientDocSchema = new mongoose.Schema({
  advocateId: { type: String, required: true, index: true },
  clientSlNo: { type: Number, required: true },
  clientId:   { type: String, default: '' },
  name:       { type: String, required: true },
  size:       { type: String, default: '' },
  type:       { type: String, default: '' },
  gdriveId:   { type: String, default: '' }, // Google Drive file ID
  uploadedAt: { type: Date, default: Date.now },
});


// ── Draft Document (Writing Desk) ─────────────────────────────────────────────
const DraftSchema = new mongoose.Schema({
  advocateId: { type: String, required: true, index: true },
  title:      { type: String, default: 'Untitled Draft' },
  clientId:   { type: String, default: '' },
  clientName: { type: String, default: '' },
  caseNumber: { type: String, default: '' },
  pages:      [{ type: String }],   // array of page text content
  suggestions:[{ type: Object }],   // AI suggestions array
  updatedAt:  { type: Date, default: Date.now },
  createdAt:  { type: Date, default: Date.now },
});
const Draft = mongoose.model('Draft', DraftSchema);


// ── HQ Chat Message ───────────────────────────────────────────────────────────
// A message between an advocate and Agency HQ (admin).
// flaggedForAdmin = true when AI detects money/fee/payment topic → shown in admin Important Messages.
const HQChatSchema = new mongoose.Schema({
  advocateId:       { type: String, required: true, index: true },
  advocateName:     { type: String, default: '' },
  role:             { type: String, enum: ['advocate', 'hq', 'ai'], required: true },
  text:             { type: String, required: true },
  flaggedForAdmin:  { type: Boolean, default: false },  // true if money/fee related
  flagReason:       { type: String, default: '' },       // e.g. "fee refund request"
  readByAdmin:      { type: Boolean, default: false },
  createdAt:        { type: Date, default: Date.now },
});

// ── HQ Notification (sent by admin to advocate) ───────────────────────────────
const HQNotifSchema = new mongoose.Schema({
  advocateId:   { type: String, default: '' },        // blank = broadcast to all
  advocateName: { type: String, default: '' },
  title:        { type: String, required: true },
  body:         { type: String, required: true },
  type:         { type: String, default: 'general' }, // general | commission | system | urgent
  commissionAmount: { type: Number, default: 0 },
  read:         { type: Boolean, default: false },
  sentAt:       { type: Date, default: Date.now },
});

const HQChat  = mongoose.model('HQChat',  HQChatSchema);
const HQNotif = mongoose.model('HQNotif', HQNotifSchema);

const Client      = mongoose.model('Client',      ClientSchema);
const KBDoc       = mongoose.model('KBDoc',       KBDocSchema);
const Instruction = mongoose.model('Instruction', InstructionSchema);
const ChatMsg     = mongoose.model('ChatMsg',     ChatMsgSchema);
const ClientDoc   = mongoose.model('ClientDoc',   ClientDocSchema);


// ── Helper: get live plan prices as { PlanName: priceINR } ──────────────────
async function getPlanPrices() {
  const plans = await Plan.find({ isActive: true }).select('name price');
  const map = {};
  for (const p of plans) map[p.name] = p.price;
  return map;
}

// ─── Auth Middleware ──────────────────────────────────────────────────────────
const JWT_SECRET = process.env.JWT_SECRET || 'nexusjustice_secret_2026';

function authMiddleware(req, res, next) {
  const token = req.headers.authorization?.replace('Bearer ', '');
  if (!token) return res.status(401).json({ error: 'No token' });
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch { res.status(401).json({ error: 'Invalid token' }); }
}

// ─── Subscription Guard ───────────────────────────────────────────────────────
// Blocks cloud AI routes if subscription expired
// Agency/affiliate roles are exempt — only advocates are checked
async function subscriptionGuard(req, res, next) {
  if (!req.user || req.user.role !== 'advocate') return next();
  try {
    const advocate = await Advocate.findById(req.user.id).select('subscriptionExpiry gracePeriodEnd subscriptionStatus');
    if (!advocate) return next(); // fail open
    const now = new Date();
    const expiry = advocate.subscriptionExpiry;
    const graceEnd = advocate.gracePeriodEnd;
    if (!expiry) return next(); // no expiry = legacy active account
    if (now < expiry) return next(); // active
    if (graceEnd && now < graceEnd) {
      res.setHeader('X-Subscription-Status', 'grace');
      return next(); // grace period — allow but header set
    }
    // Expired — block with 402
    const daysExpired = Math.floor((now - expiry) / (1000*60*60*24));
    return res.status(402).json({
      error: 'subscription_expired',
      message: 'Your subscription has expired. Please contact your Agency to renew.',
      daysExpired,
    });
  } catch (e) {
    console.warn('Subscription check error:', e.message);
    return next(); // fail open — don't block on DB error
  }
}

// ─── Seed Data ────────────────────────────────────────────────────────────────
async function seedData() {
  try {
    const adminExists = await Advocate.findOne({ email: 'admin@nexusjustice.in' });
    if (!adminExists) {
      const hashed = await bcrypt.hash('admin1234', 10);
      await Advocate.create({
        name: 'Agency Admin', email: 'admin@nexusjustice.in',
        phone: '+91 9000000000', password: hashed, barCouncilNo: 'ADMIN',
        role: 'agency', status: 'active', plan: 'Elite',
      });
    }
    const demoExists = await Advocate.findOne({ email: 'sanjay@nexusjustice.in' });
    if (!demoExists) {
      const hashed = await bcrypt.hash('demo1234', 10);
      const affCode = 'AFF-' + crypto.randomBytes(3).toString('hex').toUpperCase();
      await Advocate.create({
        name: 'Adv. Sanjay Menon', email: 'sanjay@nexusjustice.in',
        phone: '+91 9876543210', password: hashed,
        barCouncilNo: 'KL/1234/2010', specialisation: 'Property Law',
        plan: 'Pro', status: 'active', role: 'advocate',
        subscriptionExpiry: new Date(Date.now() + 30*24*60*60*1000),
        gracePeriodEnd: new Date(Date.now() + 37*24*60*60*1000),
        affiliateCode: affCode,
        affiliateLink: `${process.env.APP_URL || 'https://nexusjustice.in'}/signup?ref=${affCode}`,
        notifications: [
          { message: 'Welcome to Nexus Justice v4.0 — Hybrid Offline AI!', type: 'general', read: false, createdAt: new Date() },
        ],
      });
    }
    const affExists = await Affiliate.findOne({ email: 'sarah@lawpartner.in' });
    if (!affExists) {
      const hashed = await bcrypt.hash('demo1234', 10);
      await Affiliate.create({
        name: 'Sarah Jenkins', email: 'sarah@lawpartner.in',
        phone: '+91 9876541001', password: hashed,
        code: 'SJ-NEXUS-24', state: 'Kerala', district: 'Ernakulam',
        totalEarned: 699.60,
        paymentHistory: [
          { month: 'Feb 2026', amount: 349.80, paidOn: new Date('2026-02-04'), txId: 'TXN-2402-001', status: 'paid' },
          { month: 'Jan 2026', amount: 249.90, paidOn: new Date('2026-01-04'), txId: 'TXN-2401-001', status: 'paid' },
        ],
      });
    }
    // ── Seed default plans if none exist ──────────────────────────────────
    const planCount = await Plan.countDocuments();
    if (planCount === 0) {
      await Plan.insertMany([
        { name: 'Starter', price: 499,  order: 1, description: 'Essential tools for new advocates', features: ['AI Legal Consultant', 'Client Registry', 'Voice AI', 'Knowledge Base', 'Notifications'] },
        { name: 'Pro',     price: 999,  order: 2, description: 'Full suite for practising advocates', features: ['Everything in Starter', 'Legal Drafting (Sarvam AI)', 'Web Search & Research', 'OCR Document Scan', 'Translation (12 languages)', 'Affiliate Programme'] },
        { name: 'Elite',   price: 2499, order: 3, description: 'Maximum power for senior advocates', features: ['Everything in Pro', 'Priority AI responses', 'Unlimited document drafts', 'Advanced analytics', 'Dedicated support'] },
      ]);
      console.log('✅ Default plans seeded');
    }
    console.log('✅ Seed data ready');
  } catch (e) { console.error('Seed error:', e.message); }
}

// ─── Gemini/Gemma API caller (shared transport) ───────────────────────────────
// Both Gemma 3n and Gemini use the same Google AI Studio key — just different
// model strings. No separate key needed.
// ─── AI PROVIDER CONFIGURATION ───────────────────────────────────────────────
//
//  SERVER handles only:  Sarvam-30B (drafting + research) + Serper.dev (search)
//  PHONE handles:         Gemma 3-1B via Transformers.js — all CHAT runs on device
//
//  WHY THIS DESIGN:
//    Chat is the most frequent operation (90% of API calls).
//    Running it on the advocate's phone means:
//      • Zero cost per chat message after model download
//      • Works inside courthouses with no signal
//      • Client data never leaves the device
//
//  SERVER AI STACK (this file):
//    DRAFTING      : Sarvam-30B — professional Indian legal document drafting
//    DEEP RESEARCH : Sarvam-30B — complex legal analysis, statute lookup
//    ORCHESTRATOR  : Sarvam-30B — routes CHAT/DRAFT/SEARCH (server-side fallback)
//    WEB SEARCH    : Serper.dev — real-time judgments, amendments, news
//    TTS           : Sarvam Bulbul v3 — 12 Indian languages
//    STT           : Sarvam + Browser Web Speech API
//
//  PHONE AI STACK (LocalAIController.js + useHybridAI.js):
//    CHAT          : Gemma 3-1B (ONNX Q4, ~600 MB, downloaded once to browser)
//    VISION / OCR  : SmolVLM (downloaded Day 3, ~900 MB)
//    Both run via Transformers.js (WebGPU → WASM fallback)
//
//  Optional: set OLLAMA_URL to run Gemma3 on a VPS for server-side chat too.
//  Not required — phone Gemma handles chat natively.
//
// ─────────────────────────────────────────────────────────────────────────────

// ── Ollama caller ─────────────────────────────────────────────────────────────
async function callOllama(prompt, systemPrompt = '', timeoutMs = 30000) {
  const base  = (process.env.OLLAMA_URL || '').replace(/\/+$/, '');
  const model = process.env.OLLAMA_MODEL || 'gemma3';
  if (!base) throw new Error('OLLAMA_URL not configured');

  const messages = [];
  if (systemPrompt) messages.push({ role: 'system', content: systemPrompt });
  messages.push({ role: 'user', content: prompt });

  // Ollama supports OpenAI-compatible /v1/chat/completions
  const res = await axios.post(
    `${base}/v1/chat/completions`,
    {
      model,
      messages,
      stream: false,
      options: { temperature: 0.7, num_predict: 1500 },
    },
    {
      timeout: timeoutMs,
      headers: { 'Content-Type': 'application/json' },
    }
  );
  const text = res.data.choices?.[0]?.message?.content;
  if (!text) throw new Error('Empty response from Ollama');
  return text;
}

// ── Sarvam AI caller — used for CHAT and all cloud AI calls ──────────────────
// Sarvam-30B handles both chat/orchestration AND drafting.
// No Gemini, no Google AI Studio — only Sarvam + Serper + Ollama.
async function callSarvamChat(prompt, systemPrompt = '', timeoutMs = 25000) {
  const sarvamKey = (process.env.SARVAM_API_KEY || '').replace(/\s/g, '');
  if (!sarvamKey) throw new Error('SARVAM_API_KEY not configured');
  const messages = [];
  if (systemPrompt) messages.push({ role: 'system', content: systemPrompt });
  messages.push({ role: 'user', content: prompt });
  const res = await axios.post(
    'https://api.sarvam.ai/v1/chat/completions',
    { model: 'sarvam-30b', messages, max_tokens: 1500, temperature: 0.7 },
    { headers: { 'api-subscription-key': sarvamKey }, timeout: timeoutMs }
  );
  const raw = res.data.choices?.[0]?.message?.content;
  if (!raw) throw new Error('Empty response from Sarvam AI');
  // Strip <think>…</think> reasoning blocks if present
  return raw.replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/<think>[\s\S]*/gi, '').trim();
}

// ── Primary AI dispatcher ─────────────────────────────────────────────────────
// Stack (in order of priority):
//   1. Self-hosted Ollama / Gemma3 on VPS  — fastest, private, free after setup
//   2. Sarvam-30B via Sarvam API           — cloud fallback for chat & orchestration
//   No Google / Gemini anywhere.
async function dispatchAI(prompt, systemPrompt = '', timeoutMs = 25000) {
  const ollamaUrl = process.env.OLLAMA_URL;

  // 1️⃣ Self-hosted Ollama (Gemma3 on your VPS) — tried first if configured
  if (ollamaUrl) {
    try {
      const text = await callOllama(prompt, systemPrompt, timeoutMs);
      return { text, model: process.env.OLLAMA_MODEL || 'gemma3', source: 'ollama' };
    } catch (e) {
      console.warn(`Ollama (${ollamaUrl}) failed: ${e.message}. Falling back to Sarvam-30B.`);
    }
  }

  // 2️⃣ Sarvam-30B — primary cloud model for all chat, orchestration, and routing
  try {
    const text = await callSarvamChat(prompt, systemPrompt, timeoutMs);
    return { text, model: 'sarvam-30b', source: 'sarvam' };
  } catch (e) {
    console.warn('Sarvam-30B dispatchAI failed:', e.message);
  }

  return { text: 'AI service temporarily unavailable. Please try again shortly.', model: 'none', source: 'none' };
}

// ─── ROUTING HELPERS — use dispatchAI (Ollama or Google) ─────────────────────

// Does this query need a live web search?
async function requiresWebSearch(message) {
  if (!process.env.SERPER_API_KEY) return false;
  try {
    const { text } = await dispatchAI(
      `You are a legal AI router. Does this query require real-time web search, breaking news, recent judgments, or current case law? Answer ONLY "YES" or "NO".\nQuery: "${message.slice(0, 300)}"`,
      '',
      6000
    );
    return text.trim().toUpperCase().startsWith('YES');
  } catch { return false; }
}

// Classify intent: DRAFT | SEARCH | CHAT
async function orchestrateIntent(message) {
  // Fast regex pre-filter — zero-latency, no API call needed for clear cases
  if (/draft|write|prepare|format|petition|notice|agreement|contract|vakalatnama|affidavit|plaint|reply|bail application/i.test(message))
    return 'DRAFT';
  if (/latest|recent|current|news|judgment|2024|2025|2026|today|now|case law|amendment|gazette/i.test(message))
    return 'SEARCH';
  try {
    const { text } = await dispatchAI(
      `You are a legal AI router. Classify this query into exactly one of: DRAFT, SEARCH, or CHAT.\n- DRAFT: user wants a legal document drafted\n- SEARCH: user needs current/recent legal info or case law\n- CHAT: general legal question or advice\nRespond ONLY with one word: DRAFT, SEARCH, or CHAT.\nQuery: "${message.slice(0, 300)}"`,
      '',
      5000
    );
    const intent = text.trim().toUpperCase().split(/\s/)[0];
    if (['DRAFT', 'SEARCH', 'CHAT'].includes(intent)) return intent;
  } catch { /* fall through */ }
  return 'CHAT';
}

// ─── AI CHAT — Ollama (self-hosted Gemma3) or Google AI Studio ─────────────
async function callAI(prompt, systemPrompt = '', options = {}) {
  const sys = systemPrompt || 'You are Nexus, a highly skilled Indian legal AI assistant for advocates. Provide precise, concise, actionable answers citing relevant Indian laws.';
  return dispatchAI(prompt, sys, 22000);
}

// ─── AI DRAFTING — Ollama first, then Sarvam-30B, then Google fallback ────────
// When on Ollama: Gemma3 handles drafting directly.
// When on cloud: Sarvam-30B is best for Indian-language legal drafting.
async function callAIDraft(prompt, systemPrompt = '') {
  const sys = systemPrompt || 'You are an expert Indian legal drafting assistant. Draft professional legal documents following proper Indian court formats, citing relevant statutes and rules. Be thorough, precise, and use formal legal language.';

  // 1️⃣ Ollama (self-hosted Gemma3) — if configured
  if (process.env.OLLAMA_URL) {
    try {
      const text = await callOllama(prompt, sys, 45000);
      return { text, model: process.env.OLLAMA_MODEL || 'gemma3', source: 'ollama' };
    } catch (e) { console.warn(`Ollama draft failed: ${e.message}. Falling back to cloud.`); }
  }

  // 2️⃣ Sarvam-30B — best for Indian-language legal drafting (cloud only)
  const sarvamKey = (process.env.SARVAM_API_KEY || '').replace(/\s/g, '');
  if (sarvamKey) {
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const res = await axios.post('https://api.sarvam.ai/v1/chat/completions', {
          model: 'sarvam-30b',
          messages: [{ role: 'system', content: sys }, { role: 'user', content: prompt }],
          max_tokens: 2000, temperature: 0.5,
        }, { headers: { 'api-subscription-key': sarvamKey }, timeout: 30000 });
        const raw = res.data.choices[0].message.content;
        const clean = raw.replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/<think>[\s\S]*/gi, '').trim();
        return { text: clean, model: 'sarvam-30b', source: 'sarvam' };
      } catch (e) { console.warn(`Sarvam-30B draft attempt ${attempt} failed:`, e.message); }
    }
  }

  // 3️⃣ dispatchAI fallback (Sarvam-30B again with shorter timeout)
  return dispatchAI(prompt, sys, 30000);
}

// ─── AI DEEP RESEARCH — Ollama first, then Sarvam-30B ────────────────────────
// Deep research = complex multi-step legal analysis, case law, statute breakdown.
// Sarvam-30B handles this well for Indian legal context.
async function callAIDeep(prompt, systemPrompt = '') {
  const sys = systemPrompt || 'You are Nexus, a senior Indian legal research AI. Provide thorough, well-cited analysis with relevant Indian statutes, rules, and landmark judgments. Cite section numbers accurately.';

  // 1️⃣ Ollama — if configured, use it for research too
  if (process.env.OLLAMA_URL) {
    try {
      const text = await callOllama(prompt, sys, 45000);
      return { text, model: process.env.OLLAMA_MODEL || 'gemma3', source: 'ollama' };
    } catch (e) { console.warn(`Ollama deep research failed: ${e.message}. Falling back to Sarvam-30B.`); }
  }

  // 2️⃣ Sarvam-30B — deep legal research (long context, Indian law aware)
  try {
    const text = await callSarvamChat(prompt, sys, 45000);
    return { text, model: 'sarvam-30b', source: 'sarvam' };
  } catch (e) { console.warn('Sarvam-30B deep research failed:', e.message); }

  // 3️⃣ Fall back to standard chat
  return callAI(prompt, systemPrompt);
}



// ─── Sarvam AI (TTS / Translation) ──────────────────────────────────────────
async function callSarvam(text, targetLang = 'hi-IN', action = 'translate') {
  if (!process.env.SARVAM_API_KEY) return { success: false, error: 'No Sarvam key' };
  try {
    if (action === 'translate') {
      const res = await axios.post('https://api.sarvam.ai/translate', {
        input: text, source_language_code: 'en-IN',
        target_language_code: targetLang, speaker_gender: 'Female',
        mode: 'formal', enable_preprocessing: true,
      }, { headers: { 'api-subscription-key': process.env.SARVAM_API_KEY }, timeout: 10000 });
      return { success: true, translated: res.data.translated_text };
    } else if (action === 'tts') {
      const voiceMap = {
        'hi-IN': 'kavya', 'bn-IN': 'roopa', 'pa-IN': 'rohan',
        'mr-IN': 'kavya', 'ta-IN': 'kavya', 'te-IN': 'kavya',
        'kn-IN': 'kavya', 'ml-IN': 'kavya', 'gu-IN': 'kavya',
        'od-IN': 'kavya', 'as-IN': 'kavya', 'ur-IN': 'kavya',
        'sa-IN': 'kavya', 'en-IN': 'kavya',
      };
      const speaker = voiceMap[targetLang] || 'kavya';
      const res = await axios.post('https://api.sarvam.ai/text-to-speech', {
        inputs: [text], target_language_code: targetLang,
        speaker, pitch: 0, pace: 1.0, loudness: 1.5,
        speech_sample_rate: 22050, enable_preprocessing: true, model: 'bulbul:v3',
      }, { headers: { 'api-subscription-key': process.env.SARVAM_API_KEY }, timeout: 15000 });
      return { success: true, audio: res.data.audios[0] };
    }
  } catch (e) { return { success: false, error: e.message }; }
}

// ─── Serper.dev Web Search ────────────────────────────────────────────────────
async function webSearch(query) {
  if (!process.env.SERPER_API_KEY) return { success: false, results: [] };
  try {
    const res = await axios.post('https://google.serper.dev/search', { q: query, num: 5 },
      { headers: { 'X-API-KEY': process.env.SERPER_API_KEY }, timeout: 8000 });
    return { success: true, results: res.data.organic || [] };
  } catch (e) { return { success: false, results: [], error: e.message }; }
}

// ─── Routes: Auth ─────────────────────────────────────────────────────────────
app.post('/api/auth/agency-signup', async (req, res) => {
  try {
    const { name, email, phone, password, orgName, inviteCode } = req.body;
    const INVITE = process.env.AGENCY_INVITE_CODE || 'NEXUS-HQ-2026';
    if (inviteCode !== INVITE) return res.status(403).json({ error: 'Invalid invite code.' });
    if (!name || !email || !password) return res.status(400).json({ error: 'Missing required fields.' });
    const exists = await Advocate.findOne({ email });
    if (exists) return res.status(400).json({ error: 'Email already registered.' });
    const hashed = await bcrypt.hash(password, 10);
    const admin = await Advocate.create({
      name, email, phone: phone || '',
      password: hashed, barCouncilNo: 'ADMIN',
      specialisation: orgName || 'Agency Administrator',
      role: 'agency', status: 'active', plan: 'Elite',
    });
    const token = jwt.sign({ id: admin._id, role: 'agency', email }, JWT_SECRET, { expiresIn: '7d' });
    res.json({ ok: true, token, user: { id: admin._id, name, email, role: 'agency', plan: 'Elite', status: 'active' } });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/auth/signup', async (req, res) => {
  try {
    const { name, email, phone, password, barCouncilNo, specialisation, affiliateCode } = req.body;
    if (!name || !email || !password || !barCouncilNo) return res.status(400).json({ error: 'Missing fields' });

    // ── Check email uniqueness ────────────────────────────────────────────────
    const emailExists = await Advocate.findOne({ email });
    if (emailExists) return res.status(400).json({ error: 'email_exists', message: 'This email address is already registered. Please sign in or use a different email.' });

    // ── Check phone uniqueness (only if phone provided) ───────────────────────
    if (phone && phone.trim()) {
      const phoneExists = await Advocate.findOne({ phone: phone.trim() });
      if (phoneExists) return res.status(400).json({ error: 'phone_exists', message: 'This phone number is already registered. Please sign in or use a different phone number.' });
    }

    const hashed = await bcrypt.hash(password, 10);
    const myAffCode = 'AFF-' + crypto.randomBytes(3).toString('hex').toUpperCase();
    const myAffLink = `${process.env.APP_URL || 'https://nexusjustice.in'}/signup?ref=${myAffCode}`;

    // ── Auto-approve: no duplicates found ─────────────────────────────────────
    const advocate = await Advocate.create({
      name, email, phone: phone?.trim() || '', password: hashed, barCouncilNo,
      specialisation, affiliateCode: myAffCode,
      affiliateLink: myAffLink, status: 'active',
      referredBy: affiliateCode || '',
      notifications: [
        { message: `🎉 Welcome ${name}! Your Nexus Justice account is ready.`, type: 'general', read: false, createdAt: new Date() },
        { message: `🔗 Your affiliate link: ${myAffLink}`, type: 'affiliate', read: false, createdAt: new Date(), link: myAffLink },
      ],
    });

    // Track affiliate referral
    if (affiliateCode) {
      const aff = await Affiliate.findOne({ code: affiliateCode });
      if (aff) { aff.subscribers.push({ advocateId: advocate._id, name, plan: 'Starter', joinDate: new Date(), paid: false }); await aff.save(); }
    }

    // Notify agency admins of new signup
    await Advocate.updateMany({ role: 'agency' }, {
      $push: { notifications: { message: `🆕 New advocate joined: ${name} (${email})`, type: 'general', read: false, createdAt: new Date() } }
    });

    // Return token so advocate is logged in immediately
    const token = jwt.sign({ id: advocate._id, role: 'advocate', email }, JWT_SECRET, { expiresIn: '7d' });
    res.json({
      ok: true,
      token,
      user: { id: advocate._id, name, email, role: 'advocate', plan: 'Starter', status: 'active', affiliateCode: myAffCode, affiliateLink: myAffLink },
    });
  } catch (e) { res.status(500).json({ error: e.message }); }
});
app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, password, deviceId } = req.body;
    let user = await Advocate.findOne({ email });
    if (user) {
      const valid = await bcrypt.compare(password, user.password);
      if (!valid) return res.status(401).json({ error: 'Invalid email or password.' });
      // ── Block suspended accounts ──────────────────────────────────────────
      if (user.role === 'advocate') {
        if (user.status === 'suspended') {
          return res.status(403).json({ error: 'suspended', message: 'Your account has been suspended. Please contact your Agency.' });
        }
      }
      // ── Device binding: max 2 devices per advocate ────────────────────────
      if (deviceId && user.role === 'advocate') {
        if (!user.devices.includes(deviceId)) {
          if (user.devices.length >= 2) {
            return res.status(403).json({ 
              error: 'device_limit',
              message: 'This account is already active on 2 devices. Please contact your Agency to reset devices.'
            });
          }
          user.devices.push(deviceId);
          await user.save();
        }
      }
      const token = jwt.sign({ id: user._id, role: user.role, email }, JWT_SECRET, { expiresIn: '7d' });
      const userPayload = { id: user._id, _id: user._id, name: user.name, email, role: user.role, plan: user.plan, status: user.status, affiliateCode: user.affiliateCode, affiliateLink: user.affiliateLink };
      return res.json({ ok: true, token, user: userPayload, advocate: userPayload });
    }
    let aff = await Affiliate.findOne({ email });
    if (aff) {
      const valid = await bcrypt.compare(password, aff.password);
      if (!valid) return res.status(401).json({ error: 'Invalid email or password.' });
      const token = jwt.sign({ id: aff._id, role: 'affiliate', email }, JWT_SECRET, { expiresIn: '7d' });
      return res.json({ ok: true, token, user: { id: aff._id, name: aff.name, email, role: 'affiliate', code: aff.code, totalEarned: aff.totalEarned } });
    }
    return res.status(401).json({ error: 'Invalid email or password.' });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/auth/forgot-password', async (req, res) => {
  const { email } = req.body;
  const user = await Advocate.findOne({ email });
  if (!user) return res.status(404).json({ error: 'No account with this email.' });
  res.json({ ok: true, message: 'Reset link sent.' });
});

// ─── Routes: Plans (public read, agency-only write) ──────────────────────────

// Public — all portals call this to get current plan prices
app.get('/api/plans', async (req, res) => {
  try {
    const plans = await Plan.find({ isActive: true }).sort({ order: 1, price: 1 });
    res.json(plans);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Agency: get all plans including inactive ones
app.get('/api/agency/plans', authMiddleware, async (req, res) => {
  if (!['agency', 'admin'].includes(req.user.role)) return res.status(403).json({ error: 'Forbidden' });
  try {
    const plans = await Plan.find().sort({ order: 1, price: 1 });
    res.json(plans);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Agency: create a new plan
app.post('/api/agency/plans', authMiddleware, async (req, res) => {
  if (!['agency', 'admin'].includes(req.user.role)) return res.status(403).json({ error: 'Forbidden' });
  try {
    const { name, price, description, features, isActive, order } = req.body;
    if (!name || price === undefined) return res.status(400).json({ error: 'name and price are required.' });
    if (typeof price !== 'number' || price < 0) return res.status(400).json({ error: 'price must be a non-negative number.' });
    const exists = await Plan.findOne({ name });
    if (exists) return res.status(400).json({ error: `A plan named "${name}" already exists.` });
    const plan = await Plan.create({
      name, price, description: description || '',
      features: features || [], isActive: isActive !== false,
      order: order || 0, updatedAt: new Date(),
    });
    res.json({ ok: true, plan });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Agency: update a plan — requires confirmed:true when price changes
app.put('/api/agency/plans/:id', authMiddleware, async (req, res) => {
  if (!['agency', 'admin'].includes(req.user.role)) return res.status(403).json({ error: 'Forbidden' });
  try {
    const { name, price, description, features, isActive, order, confirmed } = req.body;
    const existing = await Plan.findById(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Plan not found.' });

    // ── Price change guard ────────────────────────────────────────────────────
    const priceChanged = price !== undefined && price !== existing.price;
    if (priceChanged && !confirmed) {
      return res.status(409).json({
        error: 'price_change_confirmation_required',
        currentPrice: existing.price,
        newPrice: price,
        message: `You are changing the price of "${existing.name}" from ₹${existing.price}/mo to ₹${price}/mo. This affects all new payments. Existing subscriptions are unaffected. Are you sure?`,
      });
    }

    const update = { updatedAt: new Date() };
    if (name !== undefined)        update.name        = name;
    if (price !== undefined)       update.price       = price;
    if (description !== undefined) update.description = description;
    if (features !== undefined)    update.features    = features;
    if (isActive !== undefined)    update.isActive    = isActive;
    if (order !== undefined)       update.order       = order;

    const updated = await Plan.findByIdAndUpdate(req.params.id, update, { new: true });
    res.json({ ok: true, plan: updated });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Agency: delete (soft-deactivate) a plan
app.delete('/api/agency/plans/:id', authMiddleware, async (req, res) => {
  if (!['agency', 'admin'].includes(req.user.role)) return res.status(403).json({ error: 'Forbidden' });
  try {
    const { hardDelete } = req.query;
    if (hardDelete === 'true') {
      await Plan.findByIdAndDelete(req.params.id);
      res.json({ ok: true, deleted: true });
    } else {
      // Soft delete — deactivate so it doesn't show in checkout but history is preserved
      const updated = await Plan.findByIdAndUpdate(req.params.id, { isActive: false, updatedAt: new Date() }, { new: true });
      res.json({ ok: true, plan: updated });
    }
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ─── Routes: Advocate ─────────────────────────────────────────────────────────
app.get('/api/advocate/me', authMiddleware, async (req, res) => {
  const user = await Advocate.findById(req.user.id).select('-password');
  if (!user) return res.status(404).json({ error: 'Not found' });
  res.json(user);
});

app.get('/api/advocate/me/dialer-config', authMiddleware, async (req, res) => {
  try {
    const adv = await Advocate.findById(req.user.id)
      .select('name phone autoAnswer autoAnswerDelay courtName subscriptionStatus');
    if (!adv) return res.status(404).json({ error: 'Advocate not found' });
    res.json({
      ok: true,
      advocateId:        String(adv._id),
      advocateName:      adv.name,
      phone:             adv.phone,
      autoAnswer:        adv.autoAnswer       ?? false,
      autoAnswerDelay:   adv.autoAnswerDelay  ?? 2,
      courtName:         adv.courtName        || '',
      subscriptionStatus: adv.subscriptionStatus,
    });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.put('/api/advocate/me/dialer-config', authMiddleware, async (req, res) => {
  try {
    const { autoAnswer, autoAnswerDelay } = req.body;
    const update = {};
    if (typeof autoAnswer      === 'boolean') update.autoAnswer      = autoAnswer;
    if (typeof autoAnswerDelay === 'number')  update.autoAnswerDelay = Math.min(Math.max(autoAnswerDelay, 1), 30);
    const adv = await Advocate.findByIdAndUpdate(req.user.id, update, { new: true })
      .select('autoAnswer autoAnswerDelay');
    res.json({ ok: true, autoAnswer: adv.autoAnswer, autoAnswerDelay: adv.autoAnswerDelay });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/dialer/auto-answer-status', authMiddleware, async (req, res) => {
  try {
    const { phone, caller, status } = req.body;
    pushCallEvent(req.user.id, 'auto-answer', { phone, caller, status, ts: Date.now() });
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/advocate/notifications', authMiddleware, async (req, res) => {
  try {
    const user = await Advocate.findById(req.user.id).select('notifications');
    if (!user) return res.status(404).json({ error: 'Not found' });
    const sorted = [...(user.notifications || [])].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    res.json(sorted);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.put('/api/advocate/notifications/:notifId/read', authMiddleware, async (req, res) => {
  const user = await Advocate.findById(req.user.id);
  const notif = user.notifications.id(req.params.notifId);
  if (notif) { notif.read = true; await user.save(); }
  res.json({ ok: true });
});

// ─── Routes: Agency HQ ───────────────────────────────────────────────────────
app.get('/api/agency/advocates', authMiddleware, async (req, res) => {
  if (!['agency', 'admin'].includes(req.user.role)) return res.status(403).json({ error: 'Forbidden' });
  const advocates = await Advocate.find({ role: 'advocate' }).select('-password').sort({ joinedAt: -1 });
  res.json(advocates);
});

app.get('/api/agency/pending', authMiddleware, async (req, res) => {
  if (!['agency', 'admin'].includes(req.user.role)) return res.status(403).json({ error: 'Forbidden' });
  const pending = await Advocate.find({ status: 'pending_approval' }).select('-password');
  res.json(pending);
});

app.post('/api/agency/approve/:id', authMiddleware, async (req, res) => {
  if (!['agency', 'admin'].includes(req.user.role)) return res.status(403).json({ error: 'Forbidden' });
  const advocate = await Advocate.findById(req.params.id);
  if (!advocate) return res.status(404).json({ error: 'Advocate not found' });
  const affLink = advocate.affiliateLink || `${process.env.APP_URL || 'https://nexusjustice.in'}/signup?ref=${advocate.affiliateCode}`;
  const updated = await Advocate.findByIdAndUpdate(req.params.id,
    { status: 'active', $push: { notifications: [
      { message: '🎉 Your account has been approved! You can now sign in to Nexus Justice.', type: 'approval', read: false, createdAt: new Date() },
      { message: `🔗 Your affiliate link is ready: ${affLink}`, type: 'affiliate', read: false, createdAt: new Date(), link: affLink },
    ]}},
    { new: true });
  res.json({ ok: true, advocate: updated });
});

app.post('/api/agency/reject/:id', authMiddleware, async (req, res) => {
  if (!['agency', 'admin'].includes(req.user.role)) return res.status(403).json({ error: 'Forbidden' });
  await Advocate.findByIdAndDelete(req.params.id);
  res.json({ ok: true });
});

app.post('/api/agency/broadcast', authMiddleware, async (req, res) => {
  if (!['agency', 'admin'].includes(req.user.role)) return res.status(403).json({ error: 'Forbidden' });
  const { message, tier } = req.body;
  const broadcast = await Broadcast.create({ message, tier: tier || 'All', sentBy: req.user.email });
  const filter = tier && tier !== 'All' ? { plan: tier } : {};
  await Advocate.updateMany(filter, { $push: { notifications: { message, type: 'broadcast', read: false, createdAt: new Date() } } });
  res.json({ ok: true, broadcast });
});

app.get('/api/agency/broadcasts', authMiddleware, async (req, res) => {
  const broadcasts = await Broadcast.find().sort({ sentAt: -1 }).limit(50);
  res.json(broadcasts);
});

app.get('/api/agency/affiliates', authMiddleware, async (req, res) => {
  if (!['agency', 'admin'].includes(req.user.role)) return res.status(403).json({ error: 'Forbidden' });
  const affiliates = await Affiliate.find().select('-password').sort({ joined: -1 });
  res.json(affiliates);
});

app.post('/api/agency/affiliates/:id/generate-link', authMiddleware, async (req, res) => {
  if (!['agency', 'admin'].includes(req.user.role)) return res.status(403).json({ error: 'Forbidden' });
  const aff = await Affiliate.findById(req.params.id);
  if (!aff) return res.status(404).json({ error: 'Affiliate not found' });
  const link = `${process.env.APP_URL || 'https://nexusjustice.in'}/signup?ref=${aff.code}`;
  res.json({ ok: true, link, code: aff.code, affiliateName: aff.name });
});

app.post('/api/agency/affiliates/create', authMiddleware, async (req, res) => {
  if (!['agency', 'admin'].includes(req.user.role)) return res.status(403).json({ error: 'Forbidden' });
  try {
    const { name, email, phone, password, state, district } = req.body;
    if (!name || !email || !password) return res.status(400).json({ error: 'Missing fields.' });
    const exists = await Affiliate.findOne({ email });
    if (exists) return res.status(400).json({ error: 'Email already registered.' });
    const hashed = await bcrypt.hash(password, 10);
    const code = name.split(' ').map(w => w[0]).join('').toUpperCase().slice(0,3) + '-' + crypto.randomBytes(3).toString('hex').toUpperCase();
    const aff = await Affiliate.create({ name, email, phone, password: hashed, code, state: state||'', district: district||'', joined: new Date() });
    const link = `${process.env.APP_URL || 'https://nexusjustice.in'}/signup?ref=${code}`;
    res.json({ ok: true, aff: { ...aff.toObject(), password: undefined }, link });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/agency/affiliates/:id/pay', authMiddleware, async (req, res) => {
  if (!['agency', 'admin'].includes(req.user.role)) return res.status(403).json({ error: 'Forbidden' });
  const { amount, month } = req.body;
  const txId = 'TXN-' + Date.now();
  const aff = await Affiliate.findByIdAndUpdate(req.params.id, {
    $inc: { totalEarned: amount },
    $push: { paymentHistory: { month, amount, paidOn: new Date(), txId, status: 'paid' } }
  }, { new: true });
  res.json({ ok: true, aff });
});

app.get('/api/agency/stats', authMiddleware, async (req, res) => {
  if (!['agency', 'admin'].includes(req.user.role)) return res.status(403).json({ error: 'Forbidden' });
  const [totalAdvocates, pending, affiliates, broadcasts] = await Promise.all([
    Advocate.countDocuments({ role: 'advocate' }),
    Advocate.countDocuments({ status: 'pending_approval' }),
    Affiliate.countDocuments(),
    Broadcast.countDocuments(),
  ]);
  const activeCasesAgg = await Advocate.aggregate([{ $group: { _id: null, total: { $sum: '$activeCases' } } }]);
  res.json({ totalAdvocates, pending, affiliates, broadcasts, totalCases: activeCasesAgg[0]?.total || 0 });
});

// ─── Routes: Affiliate ────────────────────────────────────────────────────────
app.get('/api/affiliate/me', authMiddleware, async (req, res) => {
  // Works for both dedicated affiliates and advocate-affiliates
  if (req.user.role === 'affiliate') {
    const aff = await Affiliate.findById(req.user.id).select('-password');
    return res.json(aff);
  }
  if (req.user.role === 'advocate') {
    // Advocate acting as affiliate — return synthetic affiliate object from their own data
    const adv = await Advocate.findById(req.user.id).select('name email affiliateCode affiliateLink');
    if (!adv) return res.status(404).json({ error: 'Not found' });
    return res.json({ _id: adv._id, name: adv.name, email: adv.email, code: adv.affiliateCode, affiliateLink: adv.affiliateLink, role: 'advocate-affiliate' });
  }
  res.status(403).json({ error: 'Forbidden' });
});

app.get('/api/affiliate/dashboard', authMiddleware, async (req, res) => {
  try {
    const PLAN_FEE = await getPlanPrices();
    const FIRST_MONTH_RATE = 0.20;
    let affCode, affData, totalEarned = 0, paymentHistory = [];

    if (req.user.role === 'affiliate') {
      // Dedicated affiliate account
      const aff = await Affiliate.findById(req.user.id);
      if (!aff) return res.status(404).json({ error: 'Not found' });
      affCode = aff.code;
      affData = { _id: aff._id, name: aff.name, email: aff.email, code: aff.code, role: 'affiliate' };
      totalEarned = aff.totalEarned || 0;
      paymentHistory = aff.paymentHistory || [];
      const advocates = await Advocate.find({ referredBy: affCode }).select('name email plan status joinedAt');
      const pendingCount = (aff.subscribers || []).filter(s => !s.paid).length;
      const potentialEarnings = (aff.subscribers || []).filter(s => !s.paid).reduce((sum, s) => {
        const adv = advocates.find(a => String(a._id) === String(s.advocateId));
        return sum + (PLAN_FEE[adv?.plan || s.plan || 'Pro'] || 999) * FIRST_MONTH_RATE;
      }, 0);
      return res.json({ aff: affData, subscribers: advocates, totalEarned, potentialEarnings, pendingCount, commissionRate: FIRST_MONTH_RATE, paymentHistory });
    }

    if (req.user.role === 'advocate') {
      // Advocate using their own affiliate link — look up by their affiliateCode
      const adv = await Advocate.findById(req.user.id).select('name email affiliateCode affiliateLink');
      if (!adv || !adv.affiliateCode) return res.json({ aff: null, subscribers: [], totalEarned: 0, potentialEarnings: 0, pendingCount: 0, commissionRate: FIRST_MONTH_RATE, paymentHistory: [] });
      affCode = adv.affiliateCode;
      affData = { _id: adv._id, name: adv.name, email: adv.email, code: adv.affiliateCode, affiliateLink: adv.affiliateLink, role: 'advocate-affiliate' };
      // Find advocates who signed up through this advocate's affiliate link
      const subscribers = await Advocate.find({ referredBy: affCode }).select('name email plan status joinedAt');
      // Calculate earned commissions from their paymentHistory entries
      const allSubIds = subscribers.map(s => String(s._id));
      const paidAdvocates = await Advocate.find({ _id: { $in: allSubIds } }).select('paymentHistory referredBy');
      let earned = 0;
      const commissionLogs = [];
      for (const sub of paidAdvocates) {
        // Find the first payment entry (oldest) — that's the one that triggered the 20% commission
        const firstPay = sub.paymentHistory?.find(p => p.status === 'paid' || p.status === 'manual');
        if (firstPay) {
          const plan = subscribers.find(s => String(s._id) === String(sub._id))?.plan || 'Pro';
          const comm = (PLAN_FEE[plan] || 999) * FIRST_MONTH_RATE;
          earned += comm;
          commissionLogs.push({
            month: firstPay.paidAt ? new Date(firstPay.paidAt).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' }) : '—',
            amount: comm, paidOn: firstPay.paidAt, txId: 'COMM-' + String(sub._id).slice(-6), status: 'earned',
            note: `First-month commission for ${subscribers.find(s=>String(s._id)===String(sub._id))?.name || ''}`,
          });
        }
      }
      const pendingCount = subscribers.filter(s => {
        const paid = paidAdvocates.find(p => String(p._id) === String(s._id));
        return !paid?.paymentHistory?.length;
      }).length;
      const potentialEarnings = pendingCount * (PLAN_FEE['Pro'] || 999) * FIRST_MONTH_RATE; // rough estimate
      return res.json({ aff: affData, subscribers, totalEarned: earned, potentialEarnings, pendingCount, commissionRate: FIRST_MONTH_RATE, paymentHistory: commissionLogs });
    }

    res.status(403).json({ error: 'Forbidden' });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ─── Routes: AI — Gemma 3n Orchestrated ──────────────────────────────────────
//
//  ORCHESTRATION FLOW (routing decisions by Gemma 3n-E4B, free):
//  ┌─────────────────────────────────────────────────────────────────────┐
//  │  Browser STT (Web Speech API)  ──►  /api/ai/consult                │
//  │    Gemma 3n classifies: CHAT / SEARCH / DRAFT                      │
//  │      CHAT   → Gemma 3n answers (+ Serper if needed)                │
//  │      SEARCH → Serper.dev + Sarvam-30B summarises                    │
//  │      DRAFT  → Sarvam-30B drafts (no fallback needed)                │
//  │  Reply text  ──►  Browser TTS (SpeechSynthesis, sentence-stream)   │
//  └─────────────────────────────────────────────────────────────────────┘

// Main consult — Gemma 3n ORCHESTRATOR routes to the best downstream model
app.post('/api/ai/consult', authMiddleware, subscriptionGuard, async (req, res) => {
  try {
    const { message, history = [], language = 'en', languageInstruction, detectedLanguage,
            tempInstructions = [], callContext = null, ocrContext = '' } = req.body;

    // Build system prompt — inject active temporary instructions
    const activeInstructions = (tempInstructions || []).filter(i => i.active || i.active === 1);
    const instrBlock = activeInstructions.length > 0
      ? `\n\nADVOCATE'S ACTIVE INSTRUCTIONS (follow these strictly):\n${activeInstructions.map((i,n) => `${n+1}. ${i.text}`).join('\n')}`
      : '';

    const systemPrompt = `You are Nexus, a highly skilled Indian legal AI assistant for advocates.
    Provide precise legal advice citing relevant Indian laws (IPC, CPC, Evidence Act, etc.).
    Be concise, professional, and actionable. Format responses clearly.
    ${languageInstruction || ''}${instrBlock}`;

    // Build conversation history
    let historyText = history.map(h => `${h.role}: ${h.text}`).join('\n');

    // Inject call record context if available
    if (callContext) {
      const ctx = `[CALL CONTEXT] Client: ${callContext.client || callContext.caller || 'Unknown'} | Date: ${callContext.date || ''} | Duration: ${callContext.duration || ''} | Summary: ${callContext.summary || ''}`;
      historyText = ctx + (historyText ? '\n\n' + historyText : '');
    }

    // Inject OCR/scanned document text if available
    let fullMessage = message;
    if (ocrContext && ocrContext.trim()) {
      fullMessage = `[SCANNED DOCUMENT TEXT]\n${ocrContext.trim()}\n\n[ADVOCATE'S QUESTION]\n${message}`;
    }

    // ── Gemma 3n: classify intent (DRAFT / SEARCH / CHAT) ──────────────────
    const intent = await orchestrateIntent(fullMessage);

    if (intent === 'DRAFT') {
      const draftPrompt = `${historyText ? historyText + '\n\n' : ''}DRAFTING REQUEST: ${fullMessage}`;
      const result = await callAIDraft(draftPrompt, systemPrompt);
      return res.json({ ok: true, reply: result.text, model: result.model, intent: 'DRAFT', searched: false });
    }

    if (intent === 'SEARCH') {
      const searchResults = await webSearch(message + ' Indian law legal');
      let fullPrompt = `${historyText ? historyText + '\n\n' : ''}User: ${fullMessage}`;
      if (searchResults.success && searchResults.results.length > 0) {
        const context = searchResults.results.slice(0, 4).map(r => `${r.title}: ${r.snippet}`).join('\n');
        fullPrompt = `Recent web search results:\n${context}\n\n${fullPrompt}`;
      }
      const result = await callAIDeep(fullPrompt, systemPrompt);
      return res.json({ ok: true, reply: result.text, model: result.model, intent: 'SEARCH', searched: true });
    }

    // CHAT — Gemma 3n answers; also checks if Serper web search adds value
    let fullPrompt = `${historyText ? historyText + '\n\n' : ''}User: ${message}`;
    const needsSearch = await requiresWebSearch(message);
    if (needsSearch) {
      const searchResults = await webSearch(message + ' Indian law legal');
      if (searchResults.success && searchResults.results.length > 0) {
        const context = searchResults.results.slice(0, 3).map(r => `${r.title}: ${r.snippet}`).join('\n');
        fullPrompt = `Recent search results:\n${context}\n\n${fullPrompt}`;
      }
    }
    const result = await callAI(fullPrompt, systemPrompt, { language });
    res.json({ ok: true, reply: result.text, model: result.model, intent: 'CHAT', searched: needsSearch });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Heavy draft — Sarvam-30B
app.post('/api/ai/draft', authMiddleware, subscriptionGuard, async (req, res) => {
  try {
    const { instruction, currentDraft = '', pageNum = 1 } = req.body;
    const systemPrompt = `You are an expert Indian legal drafting assistant.
    Help draft professional legal documents following proper Indian court formats.
    Current draft context provided. Respond with specific, actionable drafting help.`;
    const result = await callAIDraft(
      `Current draft (Page ${pageNum}):\n${currentDraft}\n\nInstruction: ${instruction}`,
      systemPrompt
    );
    res.json({ ok: true, reply: result.text, model: result.model });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Voice-triggered drafting — Browser STT → Sarvam-30B draft → Browser TTS
// STT: Web Speech API (frontend, sentence-by-sentence)
// Draft: Sarvam-30B
// TTS: SpeechSynthesis (frontend, sentence-streamed for instant first-word playback)
app.post('/api/ai/voice-draft', authMiddleware, subscriptionGuard, async (req, res) => {
  try {
    const { instruction, caseFacts = '', context = '' } = req.body;
    const systemPrompt = `You are an expert Indian legal drafting assistant.
    The advocate's voice AI (Browser Web Speech STT) has gathered case facts and is requesting a formal legal document.
    Draft professionally following Indian court formats. Be thorough, precise, and cite relevant statutes.`;
    const prompt = `${caseFacts ? `CASE FACTS (captured via voice STT):\n${caseFacts}\n\n` : ''}DRAFTING INSTRUCTION:\n${instruction}${context ? `\n\nADDITIONAL CONTEXT:\n${context}` : ''}`;
    const result = await callAIDraft(prompt, systemPrompt);
    res.json({ ok: true, reply: result.text, model: result.model });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Dedicated web search — Serper.dev + Sarvam-30B deep research summary
app.post('/api/ai/search', authMiddleware, subscriptionGuard, async (req, res) => {
  try {
    const { query } = req.body;
    const searchResults = await webSearch(query + ' Indian law legal');
    if (searchResults.success && searchResults.results.length > 0) {
      const context = searchResults.results.slice(0, 4).map(r => `${r.title}: ${r.snippet}`).join('\n');
      const aiResult = await callAIDeep(
        `Based on these search results about: "${query}"\n\n${context}\n\nProvide a thorough legal summary with relevant Indian statutes and landmark judgments.`
      );
      res.json({ ok: true, results: searchResults.results, summary: aiResult.text, model: aiResult.model });
    } else {
      const aiResult = await callAIDeep(`Provide information about: ${query} (Indian legal context)`);
      res.json({ ok: true, results: [], summary: aiResult.text, model: aiResult.model });
    }
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ─── NEW: Offline sync endpoint ───────────────────────────────────────────────
// Called when advocate comes back online to sync any queued actions
app.post('/api/sync', authMiddleware, async (req, res) => {
  try {
    const { actions = [] } = req.body;
    const results = [];
    for (const action of actions) {
      try {
        if (action.type === 'ADD_CHAT') {
          // Chat history is local-only — just acknowledge
          results.push({ id: action.id, status: 'ok' });
        } else if (action.type === 'ADD_CLIENT') {
          // Future: sync client to backend
          results.push({ id: action.id, status: 'ok' });
        } else {
          results.push({ id: action.id, status: 'skipped' });
        }
      } catch (e) {
        results.push({ id: action.id, status: 'error', error: e.message });
      }
    }
    res.json({ ok: true, synced: results.filter(r => r.status === 'ok').length, results });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ─── Sarvam AI: TTS + Translation ────────────────────────────────────────────
app.post('/api/sarvam/tts', authMiddleware, subscriptionGuard, async (req, res) => {
  const { text, lang = 'en-IN' } = req.body;
  if (!text) return res.status(400).json({ ok: false, error: 'text required' });

  // TTS: Sarvam AI only — no Google/Gemini
  try {
    const sarvamKey = (process.env.SARVAM_API_KEY || '').replace(/\s/g, '');
    if (!sarvamKey) return res.json({ ok: false, error: 'No TTS API key configured' });
    const response = await axios.post('https://api.sarvam.ai/text-to-speech', {
      inputs: [text.slice(0, 500)], target_language_code: lang || 'en-IN',
      speaker: 'kavya', model: 'bulbul:v3',
    }, { headers: { 'api-subscription-key': sarvamKey }, timeout: 20000 });
    const audio = response.data?.audios?.[0];
    if (audio) return res.json({ ok: true, audio });
    return res.json({ ok: false, error: 'No audio returned' });
  } catch (e) {
    res.json({ ok: false, error: e.message });
  }
});

// ─── Sarvam STT ───────────────────────────────────────────────────────────────
app.post('/api/sarvam/stt', authMiddleware, subscriptionGuard, async (req, res) => {
  const { audioBase64, lang = 'auto', mimeType: clientMime } = req.body;
  const sarvamKey = (process.env.SARVAM_API_KEY || '').replace(/\s/g, '');
  if (!sarvamKey) return res.json({ ok: false, error: 'No Sarvam API key configured' });
  if (!audioBase64) return res.status(400).json({ ok: false, error: 'audioBase64 required' });
  try {
    const FormData = require('form-data');
    const formData = new FormData();
    const audioBuffer = Buffer.from(audioBase64, 'base64');
    const mime = (clientMime || 'audio/webm').split(';')[0];
    const ext = mime.includes('mp4') ? 'mp4' : mime.includes('ogg') ? 'ogg' : 'webm';
    formData.append('file', audioBuffer, { filename: `audio.${ext}`, contentType: mime });
    formData.append('model', 'saarika:v2.5');
    if (lang && lang !== 'auto') formData.append('language_code', lang);
    const response = await axios.post('https://api.sarvam.ai/speech-to-text', formData, {
      headers: { ...formData.getHeaders(), 'api-subscription-key': sarvamKey },
      timeout: 20000,
    });
    res.json({ ok: true, transcript: response.data.transcript || '', detectedLang: response.data.language_code || lang });
  } catch (e) {
    res.json({ ok: false, error: e.response?.data?.message || e.message });
  }
});

// ─── Sarvam Vision: OCR ───────────────────────────────────────────────────────
app.post('/api/sarvam/ocr', authMiddleware, subscriptionGuard, async (req, res) => {
  const { imageBase64, mimeType = 'image/jpeg' } = req.body;
  const sarvamKey = (process.env.SARVAM_API_KEY || '').replace(/\s/g, '');
  if (!sarvamKey) return res.json({ ok: false, error: 'No Sarvam API key configured' });
  if (!imageBase64) return res.status(400).json({ ok: false, error: 'imageBase64 required' });
  try {
    const response = await axios.post('https://api.sarvam.ai/v1/chat/completions', {
      model: 'sarvam-vision',
      messages: [{ role: 'user', content: [
        { type: 'image_url', image_url: { url: `data:${mimeType};base64,${imageBase64}` } },
        { type: 'text', text: 'Extract all text from this document image accurately. Preserve formatting, line breaks, and structure. Return only the extracted text.' }
      ]}],
      max_tokens: 2000,
    }, { headers: { 'api-subscription-key': sarvamKey, 'Content-Type': 'application/json' }, timeout: 30000 });
    const raw = response.data.choices?.[0]?.message?.content || '';
    const extractedText = raw.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
    res.json({ ok: true, text: extractedText });
  } catch (e) {
    res.json({ ok: false, error: e.response?.data?.message || e.message });
  }
});

// ─── Sarvam Translate ─────────────────────────────────────────────────────────
app.post('/api/sarvam/translate', authMiddleware, subscriptionGuard, async (req, res) => {
  const { text, targetLang = 'ml-IN' } = req.body;
  if (!text) return res.status(400).json({ ok: false, error: 'text required' });
  const result = await callSarvam(text, targetLang, 'translate');
  if (result.success) return res.json({ ok: true, translated: result.translated });
  res.json({ ok: false, error: result.error });
});

// ─── Razorpay Payment Routes (Agency-only) ───────────────────────────────────
// All Razorpay interactions are initiated by Agency HQ admins only.
// Advocates see subscription status but cannot trigger payments themselves.

// ── Plan prices are now fetched live from MongoDB via getPlanPrices() ─────────
// These fallback constants are only used if the DB call fails (fail-open safety).
const PLAN_PRICE_PAISE_FALLBACK = { Starter: 49900, Pro: 99900, Elite: 249900 };
const PLAN_PRICE_INR_FALLBACK   = { Starter: 499,   Pro: 999,   Elite: 2499   };

// Agency: create a Razorpay order for a specific advocate
app.post('/api/agency/payment/create-order', authMiddleware, async (req, res) => {
  if (!['agency', 'admin'].includes(req.user.role)) return res.status(403).json({ error: 'Forbidden' });
  const rp = getRazorpay();
  if (!rp) return res.status(503).json({ error: 'Razorpay not configured. Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET to env.' });
  try {
    const { advocateId, months = 1, plan = 'Pro' } = req.body;
    if (!advocateId) return res.status(400).json({ error: 'advocateId is required.' });
    const advocate = await Advocate.findById(advocateId).select('name email plan');
    if (!advocate) return res.status(404).json({ error: 'Advocate not found.' });
    const planPrices = await getPlanPrices();
    const priceINR  = planPrices[plan] ?? PLAN_PRICE_INR_FALLBACK[plan] ?? 999;
    const unitPrice = priceINR * 100; // convert to paise
    const amount    = unitPrice * months;
    const order = await rp.orders.create({
      amount, currency: 'INR',
      receipt: `NX-${advocateId}-${Date.now()}`,
      notes: { advocateId, months: String(months), plan, collectedBy: req.user.email },
    });
    res.json({ ok: true, order, key: process.env.RAZORPAY_KEY_ID, amount, plan, months, advocate: { name: advocate.name, email: advocate.email } });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Agency: verify payment and activate subscription for a specific advocate
app.post('/api/agency/payment/verify', authMiddleware, async (req, res) => {
  if (!['agency', 'admin'].includes(req.user.role)) return res.status(403).json({ error: 'Forbidden' });
  const rp = getRazorpay();
  try {
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature, advocateId, months = 1, plan = 'Pro' } = req.body;
    if (!advocateId) return res.status(400).json({ error: 'advocateId is required.' });

    // Verify Razorpay signature
    const body = razorpay_order_id + '|' + razorpay_payment_id;
    const expectedSig = crypto.createHmac('sha256', process.env.RAZORPAY_KEY_SECRET || '')
      .update(body).digest('hex');
    if (rp && expectedSig !== razorpay_signature) {
      return res.status(400).json({ error: 'Invalid payment signature.' });
    }

    const now = new Date();
    const advocate = await Advocate.findById(advocateId);
    if (!advocate) return res.status(404).json({ error: 'Advocate not found.' });

    const planPrices  = await getPlanPrices();
    const pricePerMo  = planPrices[plan] ?? PLAN_PRICE_INR_FALLBACK[plan] ?? 999;
    const base = advocate.subscriptionExpiry && advocate.subscriptionExpiry > now
      ? advocate.subscriptionExpiry : now;
    const newExpiry   = new Date(base.getTime() + months * 30 * 24*60*60*1000);
    const newGraceEnd = new Date(newExpiry.getTime() + 7 * 24*60*60*1000);
    const amountINR   = pricePerMo * months;

    advocate.subscriptionStatus = 'active';
    advocate.subscriptionExpiry = newExpiry;
    advocate.gracePeriodEnd = newGraceEnd;
    advocate.plan = plan;
    advocate.paymentHistory.push({
      orderId: razorpay_order_id, paymentId: razorpay_payment_id,
      amount: amountINR, currency: 'INR', status: 'paid', months,
    });
    advocate.notifications.push({
      message: `✅ Payment of ₹${amountINR} received. Subscription renewed for ${months} month${months>1?'s':''} (${plan} plan). Valid until ${newExpiry.toLocaleDateString('en-IN')}.`,
      type: 'payment', read: false, createdAt: new Date(),
    });
    await advocate.save();

    // Auto credit affiliate commission — 20% of first month's payment only
    if (advocate.referredBy) {
      try {
        const aff = await Affiliate.findOne({ code: advocate.referredBy });
        if (aff) {
          const sub = aff.subscribers.find(s => String(s.advocateId) === String(advocate._id));
          const isFirstPayment = !sub || !sub.paid;
          if (isFirstPayment) {
            const firstMonthAmount = pricePerMo;   // live price, 1 month only
            const commission = firstMonthAmount * 0.20;
            const txId = 'COMM-' + Date.now();
            aff.totalEarned += commission;
            aff.paymentHistory.push({
              month: new Date().toLocaleDateString('en-IN', { month: 'short', year: 'numeric' }),
              amount: commission, paidOn: new Date(), txId, status: 'earned',
              note: `First-month commission (20%) for ${advocate.name}`,
            });
            if (sub) { sub.paid = true; sub.lastPayDate = new Date(); }
            await aff.save();
            console.log(`Commission ₹${commission} (20% first month) credited to affiliate ${advocate.referredBy} for ${advocate.email}`);
          } else {
            // Subsequent payments — no commission, just update lastPayDate
            await Affiliate.updateOne(
              { code: advocate.referredBy, 'subscribers.advocateId': String(advocate._id) },
              { $set: { 'subscribers.$.lastPayDate': new Date() } }
            );
          }
        }
      } catch (e) { console.warn('Commission credit error:', e.message); }
    }
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Agency: record a manual (offline/cash) payment for an advocate
app.post('/api/agency/payment/manual', authMiddleware, async (req, res) => {
  if (!['agency', 'admin'].includes(req.user.role)) return res.status(403).json({ error: 'Forbidden' });
  try {
    const { advocateId, months = 1, plan, note = 'Manual payment recorded by Agency' } = req.body;
    if (!advocateId) return res.status(400).json({ error: 'advocateId is required.' });
    const advocate = await Advocate.findById(advocateId);
    if (!advocate) return res.status(404).json({ error: 'Advocate not found.' });
    const usePlan = plan || advocate.plan || 'Pro';
    const now = new Date();
    const planPrices  = await getPlanPrices();
    const pricePerMo  = planPrices[usePlan] ?? PLAN_PRICE_INR_FALLBACK[usePlan] ?? 999;
    const base = advocate.subscriptionExpiry && advocate.subscriptionExpiry > now ? advocate.subscriptionExpiry : now;
    const newExpiry   = new Date(base.getTime() + months * 30 * 24*60*60*1000);
    const newGraceEnd = new Date(newExpiry.getTime() + 7 * 24*60*60*1000);
    const amountINR   = pricePerMo * months;
    const manualTxId  = 'MAN-' + Date.now();

    advocate.subscriptionStatus = 'active';
    advocate.subscriptionExpiry = newExpiry;
    advocate.gracePeriodEnd = newGraceEnd;
    advocate.plan = usePlan;
    advocate.paymentHistory.push({
      orderId: manualTxId, paymentId: manualTxId,
      amount: amountINR, currency: 'INR', status: 'manual', months,
    });
    advocate.notifications.push({
      message: `✅ Subscription renewed for ${months} month${months>1?'s':''} (${usePlan} plan) by Agency. Valid until ${newExpiry.toLocaleDateString('en-IN')}.`,
      type: 'payment', read: false, createdAt: new Date(),
    });
    await advocate.save();

    // Auto credit affiliate commission — 20% first month only
    if (advocate.referredBy) {
      try {
        const affM = await Affiliate.findOne({ code: advocate.referredBy });
        if (affM) {
          const subM = affM.subscribers.find(s => String(s.advocateId) === String(advocate._id));
          const isFirst = !subM || !subM.paid;
          if (isFirst) {
            const commissionM = pricePerMo * 0.20;  // live price, 1 month only
            affM.totalEarned += commissionM;
            affM.paymentHistory.push({
              month: new Date().toLocaleDateString('en-IN', { month: 'short', year: 'numeric' }),
              amount: commissionM, paidOn: new Date(),
              txId: 'COMM-' + Date.now(), status: 'earned',
              note: `First-month commission (20%) for ${advocate.name} — manual payment`,
            });
            if (subM) { subM.paid = true; subM.lastPayDate = new Date(); }
            await affM.save();
          } else {
            await Affiliate.updateOne(
              { code: advocate.referredBy, 'subscribers.advocateId': String(advocate._id) },
              { $set: { 'subscribers.$.lastPayDate': new Date() } }
            );
          }
        }
      } catch (e) { console.warn('Manual payment commission error:', e.message); }
    }

    res.json({ ok: true, subscriptionExpiry: newExpiry, plan: usePlan, txId: manualTxId });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ─── Advocate self-service payment routes ────────────────────────────────────
// Advocates can pay themselves via Razorpay.
// ALL payment data (paymentHistory, subscription status, affiliate commission)
// is saved to MongoDB — the admin portal reads this same data.
// The admin portal remains the single source of truth and management dashboard.

// Advocate: create a Razorpay order for own subscription renewal
app.post('/api/payment/create-order', authMiddleware, async (req, res) => {
  if (req.user.role !== 'advocate') return res.status(403).json({ error: 'Forbidden' });
  const rp = getRazorpay();
  if (!rp) return res.status(503).json({ error: 'Payment gateway not configured. Contact your Agency.' });
  try {
    const { months = 1, plan } = req.body;
    const advocate = await Advocate.findById(req.user.id).select('name email plan');
    if (!advocate) return res.status(404).json({ error: 'Advocate not found.' });
    const usePlan = plan || advocate.plan || 'Pro';
    const planPrices = await getPlanPrices();
    const priceINR   = planPrices[usePlan] ?? PLAN_PRICE_INR_FALLBACK[usePlan] ?? 999;
    const amount     = priceINR * 100 * months; // paise
    const order = await rp.orders.create({
      amount, currency: 'INR',
      receipt: `NX-${req.user.id}-${Date.now()}`,
      notes: { advocateId: req.user.id, months: String(months), plan: usePlan, collectedBy: advocate.email },
    });
    res.json({ ok: true, order, key: process.env.RAZORPAY_KEY_ID, amount, plan: usePlan, months });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Advocate: verify payment, activate subscription, data goes into admin-visible records
app.post('/api/payment/verify', authMiddleware, async (req, res) => {
  if (req.user.role !== 'advocate') return res.status(403).json({ error: 'Forbidden' });
  const rp = getRazorpay();
  try {
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature, months = 1, plan } = req.body;

    // Verify signature
    const body = razorpay_order_id + '|' + razorpay_payment_id;
    const expectedSig = crypto.createHmac('sha256', process.env.RAZORPAY_KEY_SECRET || '')
      .update(body).digest('hex');
    if (rp && expectedSig !== razorpay_signature) {
      return res.status(400).json({ error: 'Invalid payment signature.' });
    }

    const now = new Date();
    const advocate = await Advocate.findById(req.user.id);
    if (!advocate) return res.status(404).json({ error: 'Advocate not found.' });

    const usePlan = plan || advocate.plan || 'Pro';
    const planPrices = await getPlanPrices();
    const pricePerMo = planPrices[usePlan] ?? PLAN_PRICE_INR_FALLBACK[usePlan] ?? 999;
    const base = advocate.subscriptionExpiry && advocate.subscriptionExpiry > now
      ? advocate.subscriptionExpiry : now;
    const newExpiry   = new Date(base.getTime() + months * 30 * 24*60*60*1000);
    const newGraceEnd = new Date(newExpiry.getTime() + 7 * 24*60*60*1000);
    const amountINR   = pricePerMo * months;

    // ── Update subscription — visible in admin portal immediately ──────────
    advocate.subscriptionStatus = 'active';
    advocate.subscriptionExpiry = newExpiry;
    advocate.gracePeriodEnd = newGraceEnd;
    advocate.plan = usePlan;
    // Payment record — shows in admin Payments tab
    advocate.paymentHistory.push({
      orderId: razorpay_order_id, paymentId: razorpay_payment_id,
      amount: amountINR, currency: 'INR', status: 'paid', months,
      paidAt: new Date(),
    });
    // Notify the advocate
    advocate.notifications.push({
      message: `✅ Payment of ₹${amountINR} successful! ${usePlan} plan renewed for ${months} month${months>1?'s':''}. Valid until ${newExpiry.toLocaleDateString('en-IN')}.`,
      type: 'payment', read: false, createdAt: new Date(),
    });
    await advocate.save();

    // ── Notify all agency admins so they see it immediately ────────────────
    await Advocate.updateMany({ role: 'agency' }, {
      $push: { notifications: {
        message: `💳 Payment received: ${advocate.name} paid ₹${amountINR} for ${usePlan} × ${months}mo. Subscription active until ${newExpiry.toLocaleDateString('en-IN')}.`,
        type: 'payment', read: false, createdAt: new Date(),
      }}
    });

    // ── Auto credit affiliate commission — 20% of first month's payment only ──
    if (advocate.referredBy) {
      try {
        const aff = await Affiliate.findOne({ code: advocate.referredBy });
        if (aff) {
          const sub = aff.subscribers.find(s => String(s.advocateId) === String(advocate._id));
          const isFirstPayment = !sub || !sub.paid;
          if (isFirstPayment) {
            const commission = pricePerMo * 0.20;  // live price, 1 month only
            const txId = 'COMM-' + Date.now();
            aff.totalEarned += commission;
            aff.paymentHistory.push({
              month: new Date().toLocaleDateString('en-IN', { month: 'short', year: 'numeric' }),
              amount: commission, paidOn: new Date(), txId, status: 'earned',
              note: `First-month commission (20%) for ${advocate.name}`,
            });
            if (sub) { sub.paid = true; sub.lastPayDate = new Date(); }
            await aff.save();
            console.log(`Commission ₹${commission} (20% first month) credited to affiliate ${advocate.referredBy} for ${advocate.email}`);
          } else {
            await Affiliate.updateOne(
              { code: advocate.referredBy, 'subscribers.advocateId': String(advocate._id) },
              { $set: { 'subscribers.$.lastPayDate': new Date() } }
            );
          }
        }
      } catch (e) { console.warn('Commission credit error:', e.message); }
    }

    res.json({ ok: true, subscriptionExpiry: newExpiry, plan: usePlan });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Razorpay webhook (called by Razorpay server for auto-renewal / subscription events)
app.post('/api/payment/webhook', async (req, res) => {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET || '';
  if (secret) {
    const sig = req.headers['x-razorpay-signature'];
    const expected = crypto.createHmac('sha256', secret)
      .update(JSON.stringify(req.body)).digest('hex');
    if (sig !== expected) return res.status(400).json({ error: 'Invalid webhook signature' });
  }
  const event = req.body.event;
  if (event === 'payment.captured') {
    const payment = req.body.payload.payment.entity;
    const notes   = payment.notes || {};
    if (notes.advocateId) {
      try {
        const months    = parseInt(notes.months) || 1;
        const plan      = notes.plan || 'Pro';
        const amountINR = Math.round((payment.amount || 0) / 100);
        const adv = await Advocate.findById(notes.advocateId);
        if (adv) {
          const base   = adv.subscriptionExpiry && adv.subscriptionExpiry > new Date() ? adv.subscriptionExpiry : new Date();
          const newExp = new Date(base.getTime() + months * 30*24*60*60*1000);
          const newGrace = new Date(newExp.getTime() + 7*24*60*60*1000);
          adv.subscriptionStatus = 'active';
          adv.subscriptionExpiry = newExp;
          adv.gracePeriodEnd     = newGrace;
          adv.plan               = plan;
          // Record payment so admin portal shows it
          adv.paymentHistory.push({
            orderId:   payment.order_id   || '',
            paymentId: payment.id         || '',
            amount:    amountINR,
            currency:  payment.currency   || 'INR',
            status:    'paid', months,
            paidAt:    new Date(),
          });
          adv.notifications.push({
            message: `✅ Payment of ₹${amountINR} confirmed (Razorpay webhook). ${plan} plan renewed for ${months} month${months>1?'s':''}. Valid until ${newExp.toLocaleDateString('en-IN')}.`,
            type: 'payment', read: false, createdAt: new Date(),
          });
          await adv.save();
          // Notify agency admins
          await Advocate.updateMany({ role: 'agency' }, {
            $push: { notifications: {
              message: `💳 Webhook payment confirmed: ${adv.name} paid ₹${amountINR} for ${plan} × ${months}mo.`,
              type: 'payment', read: false, createdAt: new Date(),
            }}
          });
          // Auto credit affiliate commission — 20% first month only
          if (adv.referredBy) {
            try {
              const affW = await Affiliate.findOne({ code: adv.referredBy });
              if (affW) {
                const subW = affW.subscribers.find(s => String(s.advocateId) === String(adv._id));
                const isFirst = !subW || !subW.paid;
                if (isFirst) {
                  const planPricesWH = await getPlanPrices();
                  const firstMonthAmt = planPricesWH[plan] ?? PLAN_PRICE_INR_FALLBACK[plan] ?? 999;
                  const commissionW = firstMonthAmt * 0.20;
                  affW.totalEarned += commissionW;
                  affW.paymentHistory.push({
                    month: new Date().toLocaleDateString('en-IN', { month: 'short', year: 'numeric' }),
                    amount: commissionW, paidOn: new Date(),
                    txId: 'COMM-WH-' + Date.now(), status: 'earned',
                    note: `First-month commission (20%) for ${adv.name}`,
                  });
                  if (subW) { subW.paid = true; subW.lastPayDate = new Date(); }
                  await affW.save();
                } else {
                  await Affiliate.updateOne(
                    { code: adv.referredBy, 'subscribers.advocateId': String(adv._id) },
                    { $set: { 'subscribers.$.lastPayDate': new Date() } }
                  );
                }
              }
            } catch (e) { console.warn('Webhook commission error:', e.message); }
          }
          console.log(`Webhook: Renewed subscription for ${adv.email} — ₹${amountINR}`);
        }
      } catch (e) { console.error('Webhook processing error:', e.message); }
    }
  }
  res.json({ ok: true });
});

// Agency: reset device list for an advocate
app.post('/api/agency/advocates/:id/reset-devices', authMiddleware, async (req, res) => {
  if (!['agency', 'admin'].includes(req.user.role)) return res.status(403).json({ error: 'Forbidden' });
  await Advocate.findByIdAndUpdate(req.params.id, { devices: [] });
  res.json({ ok: true, message: 'Devices reset. Advocate can login from any device.' });
});

// ─── Subscription Routes ─────────────────────────────────────────────────────

// Get own subscription status
app.get('/api/advocate/subscription', authMiddleware, async (req, res) => {
  try {
    const user = await Advocate.findById(req.user.id).select('subscriptionStatus subscriptionExpiry gracePeriodEnd plan');
    if (!user) return res.status(404).json({ error: 'Not found' });
    const now = new Date();
    const expiry = user.subscriptionExpiry;
    const graceEnd = user.gracePeriodEnd;
    let status = 'active';
    let daysLeft = null;
    if (expiry) {
      if (now > expiry) {
        if (graceEnd && now < graceEnd) {
          status = 'grace';
          daysLeft = Math.ceil((graceEnd - now) / (1000*60*60*24));
        } else {
          status = 'expired';
          daysLeft = 0;
        }
      } else {
        status = 'active';
        daysLeft = Math.ceil((expiry - now) / (1000*60*60*24));
      }
    }
    res.json({ status, daysLeft, expiry, gracePeriodEnd: graceEnd, plan: user.plan });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Agency: renew advocate subscription
app.post('/api/agency/advocates/:id/renew', authMiddleware, async (req, res) => {
  if (!['agency', 'admin'].includes(req.user.role)) return res.status(403).json({ error: 'Forbidden' });
  try {
    const { months = 1, plan } = req.body;
    const now = new Date();
    const advocate = await Advocate.findById(req.params.id);
    if (!advocate) return res.status(404).json({ error: 'Not found' });
    // Extend from today or existing expiry (whichever is later)
    const base = advocate.subscriptionExpiry && advocate.subscriptionExpiry > now
      ? advocate.subscriptionExpiry
      : now;
    const newExpiry    = new Date(base.getTime()          + months * 30 * 24*60*60*1000);
    const newGraceEnd  = new Date(newExpiry.getTime()     + 7       * 24*60*60*1000);
    const update = {
      subscriptionStatus: 'active',
      subscriptionExpiry: newExpiry,
      gracePeriodEnd: newGraceEnd,
      $push: {
        notifications: {
          message: `✅ Subscription renewed for ${months} month${months > 1 ? 's' : ''}! Valid until ${newExpiry.toLocaleDateString('en-IN', { day:'2-digit', month:'short', year:'numeric' })}.`,
          type: 'subscription',
          read: false,
          createdAt: new Date(),
        }
      }
    };
    if (plan) update.plan = plan;
    const updated = await Advocate.findByIdAndUpdate(req.params.id, update, { new: true }).select('-password');
    res.json({ ok: true, subscriptionExpiry: newExpiry, gracePeriodEnd: newGraceEnd, advocate: updated });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Agency: expire/suspend an advocate immediately
app.post('/api/agency/advocates/:id/suspend', authMiddleware, async (req, res) => {
  if (!['agency', 'admin'].includes(req.user.role)) return res.status(403).json({ error: 'Forbidden' });
  try {
    const updated = await Advocate.findByIdAndUpdate(req.params.id, {
      subscriptionStatus: 'expired',
      subscriptionExpiry: new Date(Date.now() - 1000), // set to past
      gracePeriodEnd: new Date(Date.now() - 1000),
      $push: {
        notifications: {
          message: '⚠️ Your account has been suspended. Please contact your Agency.',
          type: 'subscription', read: false, createdAt: new Date(),
        }
      }
    }, { new: true }).select('-password');
    res.json({ ok: true, advocate: updated });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Agency: get all subscription statuses at once
app.get('/api/agency/subscriptions', authMiddleware, async (req, res) => {
  if (!['agency', 'admin'].includes(req.user.role)) return res.status(403).json({ error: 'Forbidden' });
  try {
    const advocates = await Advocate.find({ role: 'advocate' })
      .select('name email plan subscriptionStatus subscriptionExpiry gracePeriodEnd joinedAt')
      .sort({ subscriptionExpiry: 1 }); // soonest expiry first
    const now = new Date();
    const result = advocates.map(a => {
      const expiry = a.subscriptionExpiry;
      const graceEnd = a.gracePeriodEnd;
      let status = 'active';
      let daysLeft = null;
      if (expiry) {
        if (now > expiry) {
          status = graceEnd && now < graceEnd ? 'grace' : 'expired';
          daysLeft = status === 'grace' ? Math.ceil((graceEnd - now) / (1000*60*60*24)) : 0;
        } else {
          daysLeft = Math.ceil((expiry - now) / (1000*60*60*24));
        }
      }
      return { ...a.toObject(), computedStatus: status, daysLeft };
    });
    res.json(result);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ─── Health Check ─────────────────────────────────────────────────────────────

// ═════════════════════════════════════════════════════════════════════════════
// ADVOCATE DATA ROUTES — clients, KB, instructions, chat history, client docs
// All routes are advocate-scoped: req.user.id is always the advocateId filter.
// ═════════════════════════════════════════════════════════════════════════════


// ─── DRAFTS (Writing Desk) ────────────────────────────────────────────────────

app.get('/api/drafts', authMiddleware, async (req, res) => {
  try {
    const drafts = await Draft.find({ advocateId: req.user.id })
      .select('-pages')   // exclude page content from list view
      .sort({ updatedAt: -1 }).limit(20);
    res.json({ ok: true, drafts });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/drafts/:id', authMiddleware, async (req, res) => {
  try {
    const draft = await Draft.findOne({ _id: req.params.id, advocateId: req.user.id });
    if (!draft) return res.status(404).json({ error: 'Draft not found' });
    res.json({ ok: true, draft });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/drafts', authMiddleware, async (req, res) => {
  try {
    const { title, clientId, clientName, caseNumber, pages, suggestions } = req.body;
    const draft = await Draft.create({
      advocateId: req.user.id,
      title: title || 'Untitled Draft',
      clientId: clientId || '', clientName: clientName || '',
      caseNumber: caseNumber || '',
      pages: pages || [''],
      suggestions: suggestions || [],
    });
    res.json({ ok: true, draft });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.put('/api/drafts/:id', authMiddleware, async (req, res) => {
  try {
    const { title, pages, suggestions, clientId, clientName, caseNumber } = req.body;
    const draft = await Draft.findOneAndUpdate(
      { _id: req.params.id, advocateId: req.user.id },
      { title, pages, suggestions, clientId, clientName, caseNumber, updatedAt: new Date() },
      { new: true }
    );
    if (!draft) return res.status(404).json({ error: 'Draft not found' });
    res.json({ ok: true, draft });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.delete('/api/drafts/:id', authMiddleware, async (req, res) => {
  try {
    await Draft.deleteOne({ _id: req.params.id, advocateId: req.user.id });
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Auto-save draft (upsert by advocateId + title — for the active Writing Desk session)
app.post('/api/drafts/autosave', authMiddleware, async (req, res) => {
  try {
    const { title, pages, suggestions, clientName, caseNumber } = req.body;
    const draft = await Draft.findOneAndUpdate(
      { advocateId: req.user.id, title },
      { pages, suggestions, clientName, caseNumber, updatedAt: new Date() },
      { upsert: true, new: true }
    );
    res.json({ ok: true, draftId: draft._id });
  } catch (e) { res.status(500).json({ error: e.message }); }
});


// ═════════════════════════════════════════════════════════════════════════════
// HQ CHAT — advocate ↔ Agency HQ
// AI replies unless message is money-related → flags for admin attention
// ═════════════════════════════════════════════════════════════════════════════

// Get chat history for this advocate
app.get('/api/hq-chat', authMiddleware, async (req, res) => {
  try {
    const msgs = await HQChat.find({ advocateId: req.user.id })
      .sort({ createdAt: 1 }).limit(100);
    res.json({ ok: true, messages: msgs });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Advocate sends a message to HQ
app.post('/api/hq-chat', authMiddleware, async (req, res) => {
  try {
    const { text } = req.body;
    if (!text?.trim()) return res.status(400).json({ error: 'Empty message' });

    const advocate = await Advocate.findById(req.user.id).select('name');
    const advocateName = advocate?.name || 'Advocate';

    // Save advocate message
    const userMsg = await HQChat.create({
      advocateId:   req.user.id,
      advocateName,
      role:         'advocate',
      text:         text.trim(),
    });

    // Detect money/fee topic
    const flagged = isMoneyRelated(text);

    let aiReply, flagReason = '';
    if (flagged) {
      flagReason = 'Fee/payment/money query — needs admin attention';
      aiReply = 'Thank you for your message. Matters related to fees, payments, and billing are outside the scope of AI assistance. I have flagged this for Agency HQ and they will respond to you shortly. Please do not make any payment decisions based on AI responses.';
    } else {
      // AI handles general support queries
      const systemPrompt = `You are the support assistant for Nexus Justice Agency HQ.
Help the advocate with their query about using the Nexus Justice platform.
Topics you can help with: portal features, technical issues, case management, AI tools, dialer setup.
Topics you must NOT handle: fee refunds, payment disputes, subscription pricing changes, commission payments.
For those, say it is not under your scope and HQ will respond.
Be concise and professional. Under 120 words.`;
      const result = await callAI(text, systemPrompt);
      aiReply = result.text;
    }

    // Save AI reply
    const aiMsg = await HQChat.create({
      advocateId:       req.user.id,
      advocateName,
      role:             'ai',
      text:             aiReply,
      flaggedForAdmin:  flagged,
      flagReason,
    });

    // If flagged — also flag the user message
    if (flagged) {
      await HQChat.findByIdAndUpdate(userMsg._id, { flaggedForAdmin: true, flagReason });
    }

    res.json({ ok: true, userMessage: userMsg, aiMessage: aiMsg, flagged });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ── ADMIN: get all advocates with unread / flagged chats ─────────────────────
app.get('/api/agency/hq-chat/overview', authMiddleware, async (req, res) => {
  if (!['agency', 'admin'].includes(req.user.role)) return res.status(403).json({ error: 'Forbidden' });
  try {
    // Group by advocateId — get latest message per advocate
    const summary = await HQChat.aggregate([
      { $sort: { createdAt: -1 } },
      { $group: {
          _id: '$advocateId',
          advocateName:    { $first: '$advocateName' },
          lastMessage:     { $first: '$text' },
          lastAt:          { $first: '$createdAt' },
          unreadCount:     { $sum: { $cond: [{ $and: [{ $eq: ['$role', 'advocate'] }, { $eq: ['$readByAdmin', false] }] }, 1, 0] } },
          flaggedCount:    { $sum: { $cond: ['$flaggedForAdmin', 1, 0] } },
        }
      },
      { $sort: { lastAt: -1 } },
    ]);
    res.json({ ok: true, chats: summary });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ── ADMIN: get full chat for one advocate ─────────────────────────────────────
app.get('/api/agency/hq-chat/:advocateId', authMiddleware, async (req, res) => {
  if (!['agency', 'admin'].includes(req.user.role)) return res.status(403).json({ error: 'Forbidden' });
  try {
    const msgs = await HQChat.find({ advocateId: req.params.advocateId }).sort({ createdAt: 1 });
    // Mark all advocate messages as read by admin
    await HQChat.updateMany({ advocateId: req.params.advocateId, role: 'advocate', readByAdmin: false }, { readByAdmin: true });
    res.json({ ok: true, messages: msgs });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ── ADMIN: reply to advocate ──────────────────────────────────────────────────
app.post('/api/agency/hq-chat/:advocateId/reply', authMiddleware, async (req, res) => {
  if (!['agency', 'admin'].includes(req.user.role)) return res.status(403).json({ error: 'Forbidden' });
  try {
    const { text } = req.body;
    // Find advocate name
    const advocate = await Advocate.findById(req.params.advocateId).select('name');
    const msg = await HQChat.create({
      advocateId:   req.params.advocateId,
      advocateName: advocate?.name || '',
      role:         'hq',
      text:         text.trim(),
      readByAdmin:  true,
    });
    // Push notification to advocate
    await Advocate.findByIdAndUpdate(req.params.advocateId, {
      $push: { notifications: { message: `HQ replied: ${text.slice(0, 80)}`, type: 'hq', read: false, createdAt: new Date() } }
    });
    res.json({ ok: true, message: msg });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ── ADMIN: get all flagged (important) messages ───────────────────────────────
app.get('/api/agency/hq-chat/flagged/all', authMiddleware, async (req, res) => {
  if (!['agency', 'admin'].includes(req.user.role)) return res.status(403).json({ error: 'Forbidden' });
  try {
    const msgs = await HQChat.find({ flaggedForAdmin: true, role: 'advocate' })
      .sort({ createdAt: -1 }).limit(200);
    res.json({ ok: true, messages: msgs });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ═════════════════════════════════════════════════════════════════════════════
// HQ NOTIFICATIONS — sent by admin to advocates
// ═════════════════════════════════════════════════════════════════════════════

// Advocate: get their HQ notifications
app.get('/api/hq-notifications', authMiddleware, async (req, res) => {
  try {
    const notifs = await HQNotif.find({
      $or: [{ advocateId: req.user.id }, { advocateId: '' }]
    }).sort({ sentAt: -1 }).limit(50);
    res.json({ ok: true, notifications: notifs });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Advocate: mark HQ notification as read
app.put('/api/hq-notifications/:id/read', authMiddleware, async (req, res) => {
  try {
    await HQNotif.findOneAndUpdate(
      { _id: req.params.id, $or: [{ advocateId: req.user.id }, { advocateId: '' }] },
      { read: true }
    );
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Admin: send HQ notification to one or all advocates
app.post('/api/agency/hq-notifications', authMiddleware, async (req, res) => {
  if (!['agency', 'admin'].includes(req.user.role)) return res.status(403).json({ error: 'Forbidden' });
  try {
    const { advocateId, advocateName, title, body, type, commissionAmount } = req.body;
    const notif = await HQNotif.create({
      advocateId:       advocateId || '',   // '' = broadcast to all
      advocateName:     advocateName || '',
      title, body,
      type:             type || 'general',
      commissionAmount: commissionAmount || 0,
    });
    res.json({ ok: true, notification: notif });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Admin: list sent HQ notifications
app.get('/api/agency/hq-notifications', authMiddleware, async (req, res) => {
  if (!['agency', 'admin'].includes(req.user.role)) return res.status(403).json({ error: 'Forbidden' });
  try {
    const notifs = await HQNotif.find().sort({ sentAt: -1 }).limit(100);
    res.json({ ok: true, notifications: notifs });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ─── CLIENTS / CASES ─────────────────────────────────────────────────────────

app.get('/api/clients', authMiddleware, async (req, res) => {
  try {
    const clients = await Client.find({ advocateId: req.user.id }).sort({ slNo: 1, createdAt: -1 });
    res.json({ ok: true, clients });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/clients', authMiddleware, async (req, res) => {
  try {
    // Auto-assign slNo as next number for this advocate
    const count = await Client.countDocuments({ advocateId: req.user.id });
    const client = await Client.create({
      ...req.body,
      advocateId: req.user.id,
      slNo: count + 1,
      updatedAt: new Date(),
    });
    res.json({ ok: true, client });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.put('/api/clients/:id', authMiddleware, async (req, res) => {
  try {
    const client = await Client.findOneAndUpdate(
      { _id: req.params.id, advocateId: req.user.id },
      { ...req.body, updatedAt: new Date() },
      { new: true }
    );
    if (!client) return res.status(404).json({ error: 'Client not found' });
    res.json({ ok: true, client });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.delete('/api/clients/:id', authMiddleware, async (req, res) => {
  try {
    await Client.deleteOne({ _id: req.params.id, advocateId: req.user.id });
    // Also delete associated documents
    await ClientDoc.deleteMany({ advocateId: req.user.id, clientId: req.params.id });
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Search clients
app.get('/api/clients/search', authMiddleware, async (req, res) => {
  try {
    const q = req.query.q || '';
    const regex = new RegExp(q, 'i');
    const clients = await Client.find({
      advocateId: req.user.id,
      $or: [{ name: regex }, { caseNumber: regex }, { courtName: regex }, { phone: regex }]
    }).sort({ updatedAt: -1 }).limit(20);
    res.json({ ok: true, clients });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ─── CLIENT DOCUMENTS ────────────────────────────────────────────────────────

app.get('/api/clients/:clientId/docs', authMiddleware, async (req, res) => {
  try {
    const docs = await ClientDoc.find({
      advocateId: req.user.id,
      clientId: req.params.clientId
    }).sort({ uploadedAt: -1 });
    res.json({ ok: true, docs });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/clients/:clientId/docs', authMiddleware, async (req, res) => {
  try {
    const { name, size, type, gdriveId, clientSlNo } = req.body;
    const doc = await ClientDoc.create({
      advocateId: req.user.id,
      clientId:   req.params.clientId,
      clientSlNo: clientSlNo || 0,
      name, size, type, gdriveId: gdriveId || '',
    });
    res.json({ ok: true, doc });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.delete('/api/clients/:clientId/docs/:docId', authMiddleware, async (req, res) => {
  try {
    await ClientDoc.deleteOne({ _id: req.params.docId, advocateId: req.user.id });
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ─── KNOWLEDGE BASE ──────────────────────────────────────────────────────────

app.get('/api/kb', authMiddleware, async (req, res) => {
  try {
    const docs = await KBDoc.find({ advocateId: req.user.id })
      .select('-fileData') // exclude large base64 from list
      .sort({ uploadedAt: -1 });
    res.json({ ok: true, docs });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/kb', authMiddleware, subscriptionGuard, async (req, res) => {
  try {
    const { category, name, size, pages, content, fileData } = req.body;
    const doc = await KBDoc.create({
      advocateId: req.user.id,
      category: category || 'general',
      name, size: size || '', pages: pages || 0,
      content: content || '',
      fileData: fileData || '',
    });
    res.json({ ok: true, doc: { ...doc.toObject(), fileData: undefined } });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.delete('/api/kb/:id', authMiddleware, async (req, res) => {
  try {
    await KBDoc.deleteOne({ _id: req.params.id, advocateId: req.user.id });
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ─── TEMPORARY INSTRUCTIONS ──────────────────────────────────────────────────

app.get('/api/instructions', authMiddleware, async (req, res) => {
  try {
    const instructions = await Instruction.find({ advocateId: req.user.id }).sort({ createdAt: -1 });
    res.json({ ok: true, instructions });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/instructions', authMiddleware, async (req, res) => {
  try {
    const instr = await Instruction.create({
      advocateId: req.user.id,
      text:   req.body.text,
      active: req.body.active !== false,
    });
    res.json({ ok: true, instruction: instr });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.put('/api/instructions/:id', authMiddleware, async (req, res) => {
  try {
    const instr = await Instruction.findOneAndUpdate(
      { _id: req.params.id, advocateId: req.user.id },
      { active: req.body.active, text: req.body.text },
      { new: true }
    );
    res.json({ ok: true, instruction: instr });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.delete('/api/instructions/:id', authMiddleware, async (req, res) => {
  try {
    await Instruction.deleteOne({ _id: req.params.id, advocateId: req.user.id });
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Bulk toggle all active/inactive
app.put('/api/instructions/bulk/toggle', authMiddleware, async (req, res) => {
  try {
    const { active } = req.body;
    await Instruction.updateMany({ advocateId: req.user.id }, { active });
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ─── CHAT HISTORY ─────────────────────────────────────────────────────────────

app.get('/api/chat/history', authMiddleware, async (req, res) => {
  try {
    const limit = Math.min(parseInt(req.query.limit) || 50, 200);
    const msgs = await ChatMsg.find({ advocateId: req.user.id })
      .sort({ createdAt: -1 }).limit(limit);
    res.json({ ok: true, messages: msgs.reverse() });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/chat/history', authMiddleware, async (req, res) => {
  try {
    const { role, text, model } = req.body;
    const msg = await ChatMsg.create({
      advocateId: req.user.id,
      role, text, model: model || '',
    });
    res.json({ ok: true, message: msg });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.delete('/api/chat/history', authMiddleware, async (req, res) => {
  try {
    await ChatMsg.deleteMany({ advocateId: req.user.id });
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ─── ADVOCATE DASHBOARD STATS ────────────────────────────────────────────────
// Single call to get all dashboard numbers

app.get('/api/advocate/dashboard', authMiddleware, async (req, res) => {
  try {
    const id = req.user.id;
    const [
      totalClients,
      activeClients,
      totalCalls,
      activeInstructions,
      upcomingHearings,
    ] = await Promise.all([
      Client.countDocuments({ advocateId: id }),
      Client.countDocuments({ advocateId: id, status: 'active' }),
      IncomingCall.countDocuments({ advocateId: id }),
      Instruction.countDocuments({ advocateId: id, active: true }),
      Client.find({
        advocateId: id,
        nextPostingDate: { $gte: new Date().toISOString().slice(0, 10) }
      }).sort({ nextPostingDate: 1 }).limit(5).select('name caseNumber courtName nextPostingDate purposeOfPosting'),
    ]);
    res.json({ ok: true, totalClients, activeClients, totalCalls, activeInstructions, upcomingHearings });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/health', (req, res) => res.json({
  status: 'ok', version: '5.0-ollama-ready', timestamp: new Date().toISOString(),
  aiProvider: process.env.OLLAMA_URL ? 'ollama' : 'google',
  ollamaUrl:  process.env.OLLAMA_URL  || null,
  ollamaModel: process.env.OLLAMA_MODEL || 'gemma3',
}));

// AI provider status — tests live connectivity to configured provider
app.get('/api/health/ai', authMiddleware, async (req, res) => {
  const results = {};

  // Test Ollama
  if (process.env.OLLAMA_URL) {
    try {
      const t0 = Date.now();
      await callOllama('Reply with exactly: OK', '', 8000);
      results.ollama = { status: 'ok', latencyMs: Date.now() - t0, url: process.env.OLLAMA_URL, model: process.env.OLLAMA_MODEL || 'gemma3' };
    } catch (e) {
      results.ollama = { status: 'error', error: e.message, url: process.env.OLLAMA_URL };
    }
  } else {
    results.ollama = { status: 'not_configured' };
  }

  // Test Sarvam-30B — primary cloud AI
  const sarvamKey = (process.env.SARVAM_API_KEY || '').replace(/\s/g, '');
  if (sarvamKey) {
    try {
      const t0 = Date.now();
      await callSarvamChat('Reply with exactly: OK', '', 8000);
      results.sarvam = { status: 'ok', latencyMs: Date.now() - t0, model: 'sarvam-30b' };
    } catch (e) {
      results.sarvam = { status: 'error', error: e.message, model: 'sarvam-30b' };
    }
  } else {
    results.sarvam = { status: 'not_configured' };
  }

  const activeProvider = process.env.OLLAMA_URL
    ? (results.ollama.status === 'ok' ? 'ollama' : 'sarvam-fallback')
    : 'sarvam-30b';

  res.json({ activeProvider, results, timestamp: new Date().toISOString() });
});

// ─── SSE: Real-time call push ─────────────────────────────────────────────────
const sseClients = new Map();

app.get('/api/calls/stream', authMiddleware, (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.flushHeaders();
  const advocateId = req.user.id;
  sseClients.set(advocateId, res);
  const hb = setInterval(() => res.write(': heartbeat\n\n'), 25000);
  req.on('close', () => { clearInterval(hb); sseClients.delete(advocateId); });
});

function pushCallEvent(advocateId, event, data) {
  const client = sseClients.get(String(advocateId));
  if (client) client.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

app.post('/api/webhook/call', async (req, res) => {
  const secret = process.env.WEBHOOK_SECRET || 'nexus_webhook_2026';
  const provided = req.query.key || req.headers['x-webhook-key'] || req.body.webhookKey;
  if (provided !== secret) return res.status(401).json({ error: 'Invalid webhook key' });
  try {
    const { advocateId, advocatePhone, caller = 'Unknown Caller', phone = '', status = 'incoming', duration = '', transcript = '' } = req.body;
    let advId = advocateId;
    if (!advId && advocatePhone) {
      const adv = await Advocate.findOne({ phone: advocatePhone });
      if (adv) advId = String(adv._id);
    }
    if (!advId) return res.status(400).json({ error: 'advocateId or advocatePhone required' });
    let call;
    if (status === 'incoming' || status === 'active') {
      call = await IncomingCall.create({ advocateId: advId, caller, phone, status, source: 'webhook' });
    } else {
      call = await IncomingCall.findOne({ advocateId: advId, phone, status: { $in: ['incoming', 'active'] } }).sort({ receivedAt: -1 });
      if (call) {
        call.status = status; call.duration = duration; call.endedAt = new Date();
        if (transcript) call.transcript = transcript;
        if (transcript && !call.summary) {
          try { const ai = await callAI(`Summarise this call in 1-2 sentences for an advocate:\n\n${transcript.slice(0, 1500)}`); call.summary = ai.text; } catch {}
        }
        await call.save();
      } else {
        call = await IncomingCall.create({ advocateId: advId, caller, phone, status, duration, transcript, source: 'webhook', endedAt: new Date() });
      }
    }
    pushCallEvent(advId, 'call', { ...call.toObject() });
    res.json({ ok: true, callId: call._id });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/calls', authMiddleware, async (req, res) => {
  const calls = await IncomingCall.find({ advocateId: req.user.id }).sort({ receivedAt: -1 }).limit(50);
  res.json({ ok: true, calls });
});

app.post('/api/calls', authMiddleware, async (req, res) => {
  const { caller, phone, duration, summary, status = 'ended' } = req.body;
  const call = await IncomingCall.create({ advocateId: req.user.id, caller, phone, duration, summary, status, source: 'manual', endedAt: new Date() });
  res.json({ ok: true, call });
});

app.post('/api/calls/:id/summarise', authMiddleware, subscriptionGuard, async (req, res) => {
  const call = await IncomingCall.findOne({ _id: req.params.id, advocateId: req.user.id });
  if (!call) return res.status(404).json({ error: 'Call not found' });
  const { transcript } = req.body;
  if (transcript) call.transcript = transcript;
  if (!call.transcript) return res.status(400).json({ error: 'No transcript to summarise' });
  const ai = await callAI(`Summarise this call in 1-2 sentences:\n\n${call.transcript.slice(0, 2000)}`);
  call.summary = ai.text;
  await call.save();
  res.json({ ok: true, summary: call.summary, call });
});

app.delete('/api/calls/:id', authMiddleware, async (req, res) => {
  await IncomingCall.deleteOne({ _id: req.params.id, advocateId: req.user.id });
  res.json({ ok: true });
});

// ─── Dialer Bridge API ────────────────────────────────────────────────────────
// Called by the auto-answer APK to get advocate context before AI responds
app.get('/api/dialer/context', authMiddleware, async (req, res) => {
  try {
    const advocate = await Advocate.findById(req.user.id)
      .select('name courtName district state subscriptionStatus subscriptionExpiry plan');
    if (!advocate) return res.status(404).json({ error: 'Advocate not found' });
    const isActive = advocate.subscriptionStatus === 'active' &&
      (!advocate.subscriptionExpiry || new Date() < new Date(advocate.subscriptionExpiry));
    res.json({
      ok: true,
      name: advocate.name,
      courtName: advocate.courtName || '',
      district: advocate.district || '',
      state: advocate.state || '',
      plan: advocate.plan || 'Starter',
      aiEnabled: isActive,
    });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Called by dialer APK: get a Gemma 3n AI response during the call
app.post('/api/dialer/ai-reply', authMiddleware, subscriptionGuard, async (req, res) => {
  try {
    const { callerText, advocateName, courtName } = req.body;
    if (!callerText) return res.status(400).json({ error: 'callerText required' });
    const systemPrompt = `You are the AI assistant for ${advocateName || 'an advocate'} at ${courtName || 'a court'} in India.
Answer the caller's query politely and professionally on the advocate's behalf.
Keep responses under 60 words — this will be spoken aloud via text-to-speech.
Do not ask for case details you don't have. Offer to take a message or schedule a callback if needed.`;
    // Gemma 3n is ideal here: fast response, free, runs server-side — no phone download
    const result = await callAI(callerText, systemPrompt);
    res.json({ ok: true, reply: result.text, model: result.model });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Called by dialer APK after call ends — saves transcript to MongoDB
app.post('/api/dialer/transcript', authMiddleware, subscriptionGuard, async (req, res) => {
  try {
    const { callerPhone, callerName, transcript, duration } = req.body;
    const call = await IncomingCall.create({
      advocateId: req.user.id,
      caller:     callerName  || 'Unknown',
      phone:      callerPhone || '',
      duration:   duration    || '',
      transcript: transcript  || '',
      status:     'ended',
      source:     'dialer-apk',
      endedAt:    new Date(),
    });
    // Auto-summarise with Gemma 3n
    if (transcript) {
      const ai = await callAI(`Summarise this call in 1–2 sentences:\n\n${transcript.slice(0, 2000)}`);
      call.summary = ai.text;
      await call.save();
    }
    res.json({ ok: true, callId: call._id, summary: call.summary });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ─── Nexus Dialer APK Download ───────────────────────────────────────────────
// Serve the Nexus Dialer APK from backend/public/nexus-dialer.apk
// Build the APK from nexus_dialer_apk/ and place it here before deploying.
const APK_PATH = path.join(__dirname, 'public', 'nexus-dialer.apk');
app.get('/nexus-dialer.apk', (req, res) => {
  if (!fs.existsSync(APK_PATH)) {
    return res.status(404).json({ error: 'APK not yet built. See nexus_dialer_apk/README.md' });
  }
  res.setHeader('Content-Type', 'application/vnd.android.package-archive');
  res.setHeader('Content-Disposition', 'attachment; filename="nexus-dialer.apk"');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.sendFile(APK_PATH);
});

// ─── Serve React Frontend ─────────────────────────────────────────────────────
const fs = require('fs');
const possibleDists = [
  path.join(__dirname, '..', 'dist'),     // flat structure: backend/../dist
  path.join(process.cwd(), 'dist'),       // Railway: /app/dist
  path.join(__dirname, 'frontend/dist'),  // old structure fallback
  '/app/frontend/dist',
  '/app/dist',
];
const DIST = possibleDists.find(p => fs.existsSync(path.join(p, 'index.html'))) || path.join(__dirname, 'frontend/dist');
console.log('Using DIST:', DIST);

app.use('/assets', express.static(path.join(DIST, 'assets'), { maxAge: '1y', immutable: true, etag: true }));
app.use(express.static(DIST, {
  etag: false, lastModified: false,
  setHeaders: (res, filePath) => {
    if (filePath.endsWith('index.html') || filePath.endsWith('manifest.json') || filePath.endsWith('sw.js')) {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0');
      res.setHeader('Pragma', 'no-cache'); res.setHeader('Expires', '0');
    }
  }
}));

app.get('*', (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0');
  res.setHeader('Pragma', 'no-cache'); res.setHeader('Expires', '0');
  res.sendFile(path.join(DIST, 'index.html'));
});

// ─── Subscription Expiry Cron Job (runs every 24h) ───────────────────────────
// Scans all advocates and:
//   1. Sends a warning notification at 7 days before expiry (once)
//   2. Sends a final warning at 1 day before expiry (once)
//   3. Marks subscriptionStatus = 'grace' when past expiry but inside grace window
//   4. Marks subscriptionStatus = 'expired' when grace period has also ended
//   5. Notifies all agency admins of newly-expired accounts
async function runSubscriptionCron() {
  try {
    const now  = new Date();
    const advocates = await Advocate.find({ role: 'advocate', status: 'active' })
      .select('name email plan subscriptionExpiry gracePeriodEnd subscriptionStatus notifications');

    for (const adv of advocates) {
      const expiry   = adv.subscriptionExpiry;
      const graceEnd = adv.gracePeriodEnd;
      if (!expiry) continue;

      const msToExpiry  = expiry - now;
      const daysToExpiry = Math.ceil(msToExpiry / (1000*60*60*24));

      // ── Expired and past grace → mark expired + notify agency ────────────
      if (now > graceEnd) {
        if (adv.subscriptionStatus !== 'expired') {
          adv.subscriptionStatus = 'expired';
          adv.notifications.push({
            message: `🔒 Your subscription has expired. Cloud AI features are now disabled. Contact Agency HQ to renew.`,
            type: 'subscription', read: false, createdAt: new Date(),
          });
          await adv.save();
          // Notify all agency admins
          await Advocate.updateMany({ role: 'agency' }, {
            $push: { notifications: {
              message: `⚠️ Advocate ${adv.name} (${adv.email}) subscription has EXPIRED — ${adv.plan} plan. Renewal needed.`,
              type: 'subscription', read: false, createdAt: new Date(),
            }}
          });
          console.log(`[Cron] Marked expired: ${adv.email}`);
        }
        continue;
      }

      // ── Past expiry but within grace window → mark grace ─────────────────
      if (now > expiry && adv.subscriptionStatus !== 'grace' && adv.subscriptionStatus !== 'expired') {
        const daysLeft = Math.ceil((graceEnd - now) / (1000*60*60*24));
        adv.subscriptionStatus = 'grace';
        adv.notifications.push({
          message: `⚠️ Your subscription expired. You have ${daysLeft} day${daysLeft!==1?'s':''} of grace period remaining. Contact Agency HQ to renew now.`,
          type: 'subscription', read: false, createdAt: new Date(),
        });
        await adv.save();
        await Advocate.updateMany({ role: 'agency' }, {
          $push: { notifications: {
            message: `⏳ Advocate ${adv.name} subscription expired — in grace period (${daysLeft}d left). ${adv.plan} plan.`,
            type: 'subscription', read: false, createdAt: new Date(),
          }}
        });
        console.log(`[Cron] Grace period started: ${adv.email} (${daysLeft}d left)`);
        continue;
      }

      // ── 1-day warning ─────────────────────────────────────────────────────
      if (daysToExpiry === 1) {
        const alreadyWarned = adv.notifications.some(n =>
          n.type === 'subscription' && n.message.includes('expires tomorrow') &&
          (now - new Date(n.createdAt)) < 2 * 24*60*60*1000
        );
        if (!alreadyWarned) {
          adv.notifications.push({
            message: `🚨 Your subscription expires TOMORROW! Contact Agency HQ immediately to avoid service interruption.`,
            type: 'subscription', read: false, createdAt: new Date(),
          });
          await adv.save();
          await Advocate.updateMany({ role: 'agency' }, {
            $push: { notifications: {
              message: `🚨 ${adv.name} subscription expires TOMORROW — ${adv.plan} plan. Collect payment urgently.`,
              type: 'subscription', read: false, createdAt: new Date(),
            }}
          });
          console.log(`[Cron] 1-day warning sent: ${adv.email}`);
        }
        continue;
      }

      // ── 7-day warning ─────────────────────────────────────────────────────
      if (daysToExpiry === 7) {
        const alreadyWarned = adv.notifications.some(n =>
          n.type === 'subscription' && n.message.includes('7 days') &&
          (now - new Date(n.createdAt)) < 2 * 24*60*60*1000
        );
        if (!alreadyWarned) {
          adv.notifications.push({
            message: `📅 Your ${adv.plan} plan subscription expires in 7 days. Contact Agency HQ to renew and avoid interruption.`,
            type: 'subscription', read: false, createdAt: new Date(),
          });
          await adv.save();
          await Advocate.updateMany({ role: 'agency' }, {
            $push: { notifications: {
              message: `📅 ${adv.name} (${adv.email}) subscription expires in 7 days — ${adv.plan} plan. Consider renewing.`,
              type: 'subscription', read: false, createdAt: new Date(),
            }}
          });
          console.log(`[Cron] 7-day warning sent: ${adv.email}`);
        }
      }
    }
    console.log(`[Cron] Subscription scan complete — ${advocates.length} advocates checked.`);
  } catch (e) {
    console.error('[Cron] Subscription cron error:', e.message);
  }
}

// Run once on startup (catches any that expired while server was down), then every 24h
function startSubscriptionCron() {
  runSubscriptionCron();
  setInterval(runSubscriptionCron, 24 * 60 * 60 * 1000);
}

// ─── Start ────────────────────────────────────────────────────────────────────
const PORT = process.env.PORT || 3001;
app.listen(PORT, '0.0.0.0', async () => {
  console.log(`Nexus Justice v4.0 Hybrid running on port ${PORT}`);
  await seedData();
  startSubscriptionCron();
});
