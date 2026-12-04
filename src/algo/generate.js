// Synthetic catalog generator + scalability benchmark (naive vs blocking vs hash index)
import { parseMaterial, compareMaterials } from './material.js';
import { mergeSort } from './structures.js';
import { rollingHashes } from './strings.js';

const TYPES = ['PIPE', 'VALVE', 'FLANGE', 'ELBOW', 'GASKET'];
const MATS = [['SS', 'STAINLESS STEEL', 'STAINLESS'], ['CS', 'CARBON STEEL', 'CARBON'], ['GI', 'GALVANISED', 'GALVANIZED']];
const GRADES = { SS: ['304', '316', '304L', '316L'], CS: ['A106', 'A105', 'A53'], GI: [''] };
const INCH = [0.5, 1, 1.5, 2, 3, 4, 6, 8];
const DN = { 0.5: 15, 1: 25, 1.5: 40, 2: 50, 3: 80, 4: 100, 6: 150, 8: 200 };
const ABBR = { PIPE: ['PIPE', 'PIP'], VALVE: ['VALVE', 'VLV'], FLANGE: ['FLANGE', 'FLG'], ELBOW: ['ELBOW', 'ELB'], GASKET: ['GASKET', 'GSKT'] };

export function makeRng(seed = 42) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

export function generateCatalog(n, seed = 42) {
  const r = makeRng(seed);
  const pick = (a) => a[Math.floor(r() * a.length)];
  const out = [];
  for (let i = 0; i < n; i++) {
    const t = pick(TYPES), m = pick(MATS), g = pick(GRADES[m[0]]), inch = pick(INCH);
    const style = Math.floor(r() * 4);
    const size = r() < 0.5 ? `${inch}"` : style % 2 ? `DN${DN[inch]}` : `${DN[inch]}MM`;
    let s;
    if (style === 0) s = `${m[0]} ${pick(ABBR[t])} ${g} ${size}`;
    else if (style === 1) s = `${t}, ${m[1]}, ${g ? `GR ${g}` : ''}, ${size}`;
    else if (style === 2) s = `${pick(ABBR[t])} ${m[2]} ${g} DIA ${size}`;
    else s = `${m[1]} ${t} ${g} ${size}`;
    out.push(s.replace(/\s+/g, ' '));
  }
  return out;
}

function blockKey(p) {
  return `${p.attrs.type || '?'}|${p.attrs.sizeMm || 0}`;
}

/** Strategy 1: naive all-pairs. O(n²) comparisons */
export function naiveAllPairs(parsed) {
  let comps = 0;
  const matches = [];
  for (let i = 0; i < parsed.length; i++)
    for (let j = i + 1; j < parsed.length; j++) {
      comps++;
      const r = compareMaterials(parsed[i], parsed[j]);
      if (r.verdict === 'IDENTICAL') matches.push([i, j]);
    }
  return { comps, matches };
}

/** Strategy 2: sort by blocking key (merge sort), compare only inside blocks. O(n log n + Σ b²) */
export function sortedBlocking(parsed) {
  const counter = { c: 0 };
  const idx = mergeSort(parsed.map((_, i) => i), (a, b) => (blockKey(parsed[a]) < blockKey(parsed[b]) ? -1 : blockKey(parsed[a]) > blockKey(parsed[b]) ? 1 : 0), counter);
  let comps = 0;
  const matches = [];
  let start = 0;
  for (let k = 1; k <= idx.length; k++) {
    if (k === idx.length || blockKey(parsed[idx[k]]) !== blockKey(parsed[idx[start]])) {
      for (let i = start; i < k; i++)
        for (let j = i + 1; j < k; j++) {
          comps++;
          const r = compareMaterials(parsed[idx[i]], parsed[idx[j]]);
          if (r.verdict === 'IDENTICAL') matches.push([idx[i], idx[j]]);
        }
      start = k;
    }
  }
  return { comps, matches, sortComps: counter.c };
}

/** Strategy 3: Rabin–Karp hash index — exact canonical fingerprint buckets. ~O(n) */
export function hashIndex(parsed) {
  const buckets = new Map();
  let comps = 0;
  const matches = [];
  parsed.forEach((p, i) => {
    const hs = rollingHashes(p.canonicalText, Math.max(1, p.canonicalText.length));
    const h = hs.length ? hs[0].hash : 0;
    if (!buckets.has(h)) buckets.set(h, []);
    const b = buckets.get(h);
    for (const j of b) {
      comps++;
      if (parsed[j].canonicalText === p.canonicalText) matches.push([j, i]);
    }
    b.push(i);
  });
  return { comps, matches, buckets: buckets.size };
}

export function runBenchmark(sizes, seed = 7) {
  const rows = [];
  for (const n of sizes) {
    const cat = generateCatalog(n, seed + n);
    const t0 = performance.now();
    const parsed = cat.map(parseMaterial);
    const tParse = performance.now() - t0;
    const row = { n, tParse };
    if (n <= 800) {
      const t1 = performance.now();
      const a = naiveAllPairs(parsed);
      row.naive = { ms: performance.now() - t1, comps: a.comps, found: a.matches.length };
    }
    const t2 = performance.now();
    const b = sortedBlocking(parsed);
    row.block = { ms: performance.now() - t2, comps: b.comps, found: b.matches.length, sortComps: b.sortComps };
    const t3 = performance.now();
    const c = hashIndex(parsed);
    row.hash = { ms: performance.now() - t3, comps: c.comps, found: c.matches.length };
    rows.push(row);
  }
  return rows;
}
