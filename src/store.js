// Store: inventory, clean-up decisions and check history.
// When the MATTERMAP server is reachable (same origin /api), it is the source of truth and the
// C++ core does the matching. Otherwise everything runs in the browser and persists in localStorage.
import { useEffect, useRef, useState } from 'react';
import { parseMaterial, compareMaterials, standardize } from './algo/material.js';
import { UnionFind, mergeSort } from './algo/structures.js';
import { buildSampleInventory } from './data/inventory.js';

const KEY = { inv: 'mm.inventory.v1', dec: 'mm.decisions.v1', hist: 'mm.history.v1', src: 'mm.source.v1' };
const API = (import.meta.env && import.meta.env.VITE_API_URL) || '';

function load(k, fallback) {
  try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : fallback; } catch { return fallback; }
}
function save(k, v) {
  if (state.mode === 'server') return; // the server persists everything
  try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage unavailable: keep in memory */ }
}

const state = {
  mode: 'local', // 'local' | 'server'
  inventory: load(KEY.inv, null) || buildSampleInventory(),
  source: load(KEY.src, 'sample'),
  decisions: load(KEY.dec, {}),
  history: load(KEY.hist, []),
  version: 0, // bumps whenever the inventory changes
  error: null,
};
const subs = new Set();
const emit = () => subs.forEach((f) => f({ ...state }));

export function useStore() {
  const [s, set] = useState({ ...state });
  useEffect(() => { subs.add(set); return () => subs.delete(set); }, []);
  return s;
}

// ---- server connection ----
async function api(path, opts = {}) {
  const res = await fetch(API + path, {
    ...opts,
    headers: opts.body && !(opts.body instanceof FormData) ? { 'Content-Type': 'application/json', ...(opts.headers || {}) } : opts.headers,
  });
  if (!res.ok) {
    let msg = `${res.status}`;
    try { msg = (await res.json()).detail || msg; } catch { /* not JSON */ }
    throw new Error(typeof msg === 'string' ? msg : JSON.stringify(msg));
  }
  return res.headers.get('content-type')?.includes('json') ? res.json() : res.text();
}

async function refreshFromServer() {
  const [inv, dec, hist] = await Promise.all([api('/api/inventory'), api('/api/decisions'), api('/api/history')]);
  state.inventory = inv.items; state.source = inv.source; state.decisions = dec; state.history = hist;
  state.version++; analysisCache = null;
  emit();
}

export const ready = (async () => {
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 2000);
    const h = await fetch(API + '/api/health', { signal: ctl.signal }).then((r) => (r.ok ? r.json() : null));
    clearTimeout(t);
    if (h && h.engine) {
      state.mode = 'server';
      state.engine = h.engine;
      await refreshFromServer();
    }
  } catch { /* no server: stay in browser mode */ }
})();

const fail = (e) => { state.error = e.message; emit(); setTimeout(() => { state.error = null; emit(); }, 4000); throw e; };
const local = (fn) => { fn(); state.version++; analysisCache = null; emit(); };

export const actions = {
  async setInventory(items, source = 'upload') {
    if (state.mode === 'server') {
      await api('/api/inventory', { method: 'PUT', body: JSON.stringify({ items, source }) }).catch(fail);
      return refreshFromServer();
    }
    local(() => {
      state.inventory = items; state.source = source; state.decisions = {};
      save(KEY.inv, items); save(KEY.src, source); save(KEY.dec, {});
    });
  },
  async addItem(item) {
    if (state.mode === 'server') {
      await api('/api/inventory/items', { method: 'POST', body: JSON.stringify(item) }).catch(fail);
      return refreshFromServer();
    }
    local(() => { state.inventory = [item, ...state.inventory]; save(KEY.inv, state.inventory); });
  },
  async removeItem(id) {
    if (state.mode === 'server') {
      await api(`/api/inventory/items/${encodeURIComponent(id)}`, { method: 'DELETE' }).catch(fail);
      return refreshFromServer();
    }
    local(() => { state.inventory = state.inventory.filter((x) => x.id !== id); save(KEY.inv, state.inventory); });
  },
  async resetSample() {
    if (state.mode === 'server') {
      await api('/api/inventory/reset-sample', { method: 'POST' }).catch(fail);
      return refreshFromServer();
    }
    return actions.setInventory(buildSampleInventory(), 'sample');
  },
  async decide(key, value) {
    state.decisions = { ...state.decisions, [key]: value };
    if (value === undefined) delete state.decisions[key];
    emit();
    if (state.mode === 'server') await api(`/api/decisions/${encodeURIComponent(key)}`, { method: 'PUT', body: JSON.stringify({ decision: value ?? null }) }).catch(fail);
    else save(KEY.dec, state.decisions);
  },
  // one request / one write for many groups (used by "Merge all confident groups" and its undo)
  async decideMany(keys, value) {
    const next = { ...state.decisions };
    for (const k of keys) { if (value === undefined) delete next[k]; else next[k] = value; }
    state.decisions = next;
    emit();
    if (state.mode === 'server') await api('/api/decisions/bulk', { method: 'POST', body: JSON.stringify({ keys, decision: value ?? null }) }).catch(fail);
    else save(KEY.dec, state.decisions);
  },
  async logCheck(entry) {
    if (state.mode === 'server') {
      await api('/api/check', { method: 'POST', body: JSON.stringify({ query: entry.q, log: true }) }).catch(() => {});
      state.history = await api('/api/history').catch(() => state.history);
      return emit();
    }
    state.history = [entry, ...state.history.filter((h) => h.q !== entry.q)].slice(0, 12);
    save(KEY.hist, state.history); emit();
  },
  async clearHistory() {
    state.history = []; emit();
    if (state.mode === 'server') await api('/api/history', { method: 'DELETE' }).catch(fail);
    else save(KEY.hist, []);
  },
  mappingCsvUrl: () => (state.mode === 'server' ? API + '/api/export/mapping.csv' : null),
};

/** Live requirement check: server (C++) when connected, in-browser otherwise. */
export function useCheck(query, inventory) {
  const q = query.trim();
  const { mode } = useStore();
  const [remote, setRemote] = useState(null);
  const seq = useRef(0);
  useEffect(() => {
    if (mode !== 'server' || q.length < 3) { setRemote(null); return undefined; }
    const my = ++seq.current;
    const t = setTimeout(() => {
      api('/api/check', { method: 'POST', body: JSON.stringify({ query: q }) })
        .then((r) => { if (my === seq.current) setRemote({ q, r }); })
        .catch(() => { if (my === seq.current) setRemote({ q, r: checkRequirement(q, inventory) }); });
    }, 120);
    return () => clearTimeout(t);
  }, [q, mode, inventory]);
  if (q.length < 3) return null;
  if (mode === 'server') return remote ? remote.r : null;
  return checkRequirement(q, inventory);
}

/** Duplicate clusters: server (C++) when connected, in-browser otherwise. */
export function useDuplicates() {
  const { mode, version, inventory } = useStore();
  const [remote, setRemote] = useState(null);
  useEffect(() => {
    if (mode !== 'server') return;
    let live = true;
    api('/api/duplicates').then((r) => { if (live) setRemote({ version, r }); }).catch(() => {});
    return () => { live = false; };
  }, [mode, version]);
  if (mode === 'server' && remote && remote.version === version) return remote.r;
  return analyzeDuplicates(inventory);
}

// ---- parse cache ----
const cache = new Map();
export function parsed(desc) {
  let p = cache.get(desc);
  if (!p) { p = parseMaterial(desc); cache.set(desc, p); }
  return p;
}

// ---- real-time requirement check ----
export function checkRequirement(query, inventory) {
  const q = parseMaterial(query);
  const t0 = performance.now();
  const exact = [], subs = [], lower = [], lookalike = [], review = [];
  let compared = 0;
  for (const it of inventory) {
    const p = parsed(it.desc);
    if (q.attrs.type && p.attrs.type && p.attrs.type !== q.attrs.type) continue; // block on type
    compared++;
    const r = compareMaterials(q, p);
    const row = { item: it, r, p };
    if (r.verdict === 'IDENTICAL') exact.push(row);
    else if (r.verdict === 'SUBSTITUTE') (r.direction === 'BforA' ? subs : lower).push(row);
    else if (r.verdict === 'REVIEW' && r.score > 0.4) review.push(row);
    else if (r.verdict === 'DIFFERENT' && q.attrs.sizeMm && p.attrs.sizeMm === q.attrs.sizeMm && r.score > 0.3) lookalike.push(row);
  }
  const by = (a, b) => b.item.qty - a.item.qty || b.r.score - a.r.score;
  [exact, subs, lower, review].forEach((l) => l.sort(by));
  lookalike.sort((a, b) => b.r.score - a.r.score);
  return { q, std: standardize(q), exact, subs, lower, lookalike: lookalike.slice(0, 6), review: review.slice(0, 6), compared, ms: performance.now() - t0 };
}

// ---- duplicate analysis (sorted blocking + union–find) ----
// A group is "confident" when EVERY pair inside it is identical with a high score.
// Union–find can chain A~B and B~C without A and C ever being compared, so this re-checks all pairs.
export const CONFIDENT_SCORE = 0.8;
function groupConfidence(g, P) {
  let weakest = null;
  for (let x = 0; x < g.length; x++)
    for (let y = x + 1; y < g.length; y++) {
      const r = compareMaterials(P[g[x]], P[g[y]]);
      const bad = r.verdict !== 'IDENTICAL';
      if (!weakest || (bad && !weakest.bad) || (bad === weakest.bad && r.score < weakest.score))
        weakest = { a: x, b: y, score: r.score, verdict: r.verdict, bad };
    }
  return { confident: !weakest.bad && weakest.score >= CONFIDENT_SCORE, minScore: weakest.score, weakest: { a: weakest.a, b: weakest.b, verdict: weakest.verdict } };
}
let analysisCache = null;
export function analyzeDuplicates(inventory) {
  if (analysisCache && analysisCache.inv === inventory) return analysisCache.res;
  const P = inventory.map((it) => parsed(it.desc));
  const key = (i) => `${P[i].attrs.type || '~'}|${String(P[i].attrs.sizeMm || 0).padStart(5, '0')}`;
  const sortCounter = { c: 0 };
  const order = mergeSort(inventory.map((_, i) => i), (a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0), sortCounter);
  const uf = new UnionFind(inventory.length);
  let comps = 0;
  for (let s = 0, k = 1; k <= order.length; k++) {
    if (k === order.length || key(order[k]) !== key(order[s])) {
      for (let i = s; i < k; i++)
        for (let j = i + 1; j < k; j++) {
          comps++;
          if (compareMaterials(P[order[i]], P[order[j]]).verdict === 'IDENTICAL') uf.union(order[i], order[j]);
        }
      s = k;
    }
  }
  const clusters = uf.groups().filter((g) => g.length > 1).map((g) => {
    const members = g.map((i) => inventory[i]);
    const best = g.reduce((a, b) => (Object.keys(P[b].attrs).length > Object.keys(P[a].attrs).length ? b : a), g[0]);
    const std = standardize(P[best]);
    const value = members.reduce((s, m) => s + m.qty * m.price, 0);
    const plants = [...new Set(members.map((m) => m.plant))];
    return { key: std.code + '|' + members.map((m) => m.id).sort().join(','), std, members, value, plants, qty: members.reduce((s, m) => s + m.qty, 0), ...groupConfidence(g, P) };
  });
  clusters.sort((a, b) => b.value - a.value);
  const uniques = uf.groups().length;
  const res = { clusters, uniques, comps, naive: (inventory.length * (inventory.length - 1)) / 2, sortComps: sortCounter.c };
  analysisCache = { inv: inventory, res };
  return res;
}

// ---- CSV ----
export function parseCSV(text) {
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',' || c === '\t' || c === ';') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim()));
}

const DESC_STRONG = /desc|short.?text|long.?text|specification|item.?name/i;
const DESC_WEAK = /material|name/i;
const IDLIKE = /code|\bid\b|number|\bno\b|sku/i;
const COLS = {
  desc: /desc|material|item.?name|short.?text|specification|name/i,
  qty: /qty|quant|stock|on.?hand|balance/i,
  price: /price|rate|cost|value/i,
  plant: /plant|location|store|site|warehouse|unit/i,
  id: /code|id|number|no\b|sku|part/i,
  unit: /uom|unit.?of|^unit$/i,
};

/** Turn CSV/plain-text into inventory items, auto-detecting columns */
export function importText(text) {
  const rows = parseCSV(text.trim());
  if (!rows.length) return { items: [], mapping: null };
  const head = rows[0].map((h) => h.trim());
  // prefer an explicit description column; "Material…" only counts when it is not a code/number column
  let descCol = head.findIndex((h) => DESC_STRONG.test(h));
  if (descCol < 0) descCol = head.findIndex((h) => DESC_WEAK.test(h) && !IDLIKE.test(h));
  const hasHeader = descCol >= 0 && rows.length > 1;
  const map = {};
  if (hasHeader) {
    map.desc = descCol;
    const taken = new Set([descCol]);
    for (const k of ['qty', 'price', 'unit', 'plant', 'id']) {
      const idx = head.findIndex((h, i) => !taken.has(i) && COLS[k].test(h));
      if (idx >= 0) { map[k] = idx; taken.add(idx); }
    }
  } else map.desc = 0;
  const body = hasHeader ? rows.slice(1) : rows;
  const num = (v) => { const n = parseFloat(String(v ?? '').replace(/[^\d.-]/g, '')); return Number.isFinite(n) ? n : 0; };
  const items = body.map((r, i) => ({
    id: (map.id !== undefined && r[map.id]?.trim()) || `ITEM-${String(i + 1).padStart(5, '0')}`,
    desc: (r[map.desc] || '').trim(),
    qty: map.qty !== undefined ? num(r[map.qty]) : 0,
    price: map.price !== undefined ? num(r[map.price]) : 0,
    unit: (map.unit !== undefined && r[map.unit]?.trim()) || 'EA',
    plant: (map.plant !== undefined && r[map.plant]?.trim()) || 'MAIN',
  })).filter((x) => x.desc);
  return { items, mapping: { hasHeader, columns: Object.fromEntries(Object.entries(map).map(([k, v]) => [k, head[v] ?? `column ${v + 1}`])) } };
}

export function toCSV(rows) {
  return rows.map((r) => r.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
}

export const inr = (n) => '₹' + Math.round(n).toLocaleString('en-IN');
export const inrShort = (n) => n >= 1e7 ? `₹${(n / 1e7).toFixed(2)} Cr` : n >= 1e5 ? `₹${(n / 1e5).toFixed(1)} L` : inr(n);
