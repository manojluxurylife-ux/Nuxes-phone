// ─── usePlans.js ──────────────────────────────────────────────────────────────
// Shared hook for fetching live subscription plan data from the backend.
// Plans are created and priced by Agency HQ admins — nothing is hardcoded here.
//
// Usage:
//   const { plans, planMap, loading } = usePlans();
//   plans     → array of plan objects [{ _id, name, price, features, isActive, order }]
//   planMap   → { PlanName: priceINR }  e.g. { Starter: 499, Pro: 999 }
//   loading   → true while fetching
//
// Module-level cache: the fetch runs once per page load, subsequent calls
// reuse the same promise so you can safely call usePlans() in multiple components.
// ─────────────────────────────────────────────────────────────────────────────

import { useState, useEffect } from 'react';

// Fallback prices — used only if the API is unreachable (offline / server error)
const FALLBACK_PLANS = [
  { _id: 'starter', name: 'Starter', price: 499,  order: 1, isActive: true, description: 'Essential tools for new advocates',        features: ['AI Legal Consultant', 'Client Registry', 'Voice AI', 'Knowledge Base'] },
  { _id: 'pro',     name: 'Pro',     price: 999,  order: 2, isActive: true, description: 'Full suite for practising advocates',       features: ['Everything in Starter', 'Legal Drafting', 'Web Search', 'OCR', 'Translation'] },
  { _id: 'elite',   name: 'Elite',   price: 2499, order: 3, isActive: true, description: 'Maximum power for senior advocates',        features: ['Everything in Pro', 'Priority AI', 'Unlimited drafts', 'Advanced analytics'] },
];

// Module-level cache — shared across all hook instances in the same page load
let _cachedPlans = null;
let _fetchPromise = null;

async function fetchPlans() {
  if (_cachedPlans) return _cachedPlans;
  if (_fetchPromise) return _fetchPromise;

  _fetchPromise = fetch('/api/plans')
    .then(r => r.ok ? r.json() : Promise.reject(new Error('API error')))
    .then(data => {
      _cachedPlans = Array.isArray(data) && data.length > 0 ? data : FALLBACK_PLANS;
      _fetchPromise = null;
      return _cachedPlans;
    })
    .catch(() => {
      _fetchPromise = null;
      _cachedPlans = FALLBACK_PLANS;
      return FALLBACK_PLANS;
    });

  return _fetchPromise;
}

// Call this to force a refresh (e.g. after admin saves plan changes)
export function invalidatePlansCache() {
  _cachedPlans = null;
  _fetchPromise = null;
}

export function usePlans() {
  const [plans, setPlans]   = useState(_cachedPlans || FALLBACK_PLANS);
  const [loading, setLoading] = useState(!_cachedPlans);

  useEffect(() => {
    if (_cachedPlans) { setPlans(_cachedPlans); setLoading(false); return; }
    fetchPlans().then(p => { setPlans(p); setLoading(false); });
  }, []);

  const planMap = {};
  for (const p of plans) planMap[p.name] = p.price;

  return { plans, planMap, loading };
}

export default usePlans;
