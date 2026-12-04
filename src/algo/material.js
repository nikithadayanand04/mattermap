// Material description normaliser, attribute extractor, comparator and standard-code generator
import { levenshtein, shingleSimilarity, alignTokens } from './strings.js';

const TYPE_MAP = {
  PIPE: 'PIPE', PIPES: 'PIPE', PIP: 'PIPE', TUBE: 'PIPE',
  VALVE: 'VALVE', VLV: 'VALVE', VALVES: 'VALVE',
  FLANGE: 'FLANGE', FLG: 'FLANGE', FLANGES: 'FLANGE',
  ELBOW: 'ELBOW', ELB: 'ELBOW', BEND: 'ELBOW',
  BEARING: 'BEARING', BRG: 'BEARING', BEARINGS: 'BEARING',
  BOLT: 'BOLT', BOLTS: 'BOLT', BLT: 'BOLT',
  GASKET: 'GASKET', GSKT: 'GASKET', GASKETS: 'GASKET',
  NUT: 'NUT', NUTS: 'NUT',
  WASHER: 'WASHER', WASHERS: 'WASHER',
  SCREW: 'SCREW', SCREWS: 'SCREW',
  TEE: 'TEE', TEES: 'TEE',
  REDUCER: 'REDUCER', REDUCERS: 'REDUCER',
  PLATE: 'PLATE', PLATES: 'PLATE', SHEET: 'PLATE', SHEETS: 'PLATE',
};
const TYPE_CODE = { PIPE: 'PIP', VALVE: 'VLV', FLANGE: 'FLG', ELBOW: 'ELB', BEARING: 'BRG', BOLT: 'BLT', GASKET: 'GSK', NUT: 'NUT', WASHER: 'WSH', SCREW: 'SCR', TEE: 'TEE', REDUCER: 'RED', PLATE: 'PLT' };

const MATERIAL_MAP = {
  SS: 'SS', STAINLESS: 'SS', INOX: 'SS',
  CS: 'CS', CARBON: 'CS', MS: 'CS', MILD: 'CS',
  GI: 'GI', GALVANIZED: 'GI', GALVANISED: 'GI', ZINC: 'GI',
  AS: 'AS', ALLOY: 'AS',
};
export const MATERIAL_NAME = { SS: 'STAINLESS STEEL', CS: 'CARBON STEEL', GI: 'GALVANIZED IRON', AS: 'ALLOY STEEL' };

const GRADE_MATERIAL = { '304': 'SS', '304L': 'SS', '316': 'SS', '316L': 'SS', '321': 'SS', '310': 'SS', A106: 'CS', A105: 'CS', A53: 'CS', A234: 'CS', E250: 'CS', E350: 'CS', P11: 'AS', P22: 'AS' };
// stainless fastener grades (ISO 3506): A2 is the 304 family, A4 the 316 family
const GRADE_ALIAS = { A2: '304', A4: '316' };
const GRADES = new Set([...Object.keys(GRADE_MATERIAL), '8.8', '10.9', '12.9']);

// "required grade" -> grades acceptable as a substitute (upgrade only)
const GRADE_SUBS = {
  // conservative: only upgrades in corrosion resistance at equal-or-better strength
  '304': ['316'],
  '304L': ['316L'],
  A53: ['A106'],
  '8.8': ['10.9', '12.9'],
  '10.9': ['12.9'],
};
const SCHEDULE_ORDER = ['5', '10', '20', '30', '40', 'STD', '60', '80', 'XS', '120', '160', 'XXS'];
const SCHEDULE_RANK = Object.fromEntries(SCHEDULE_ORDER.map((s, i) => [s, i]));
SCHEDULE_RANK.STD = SCHEDULE_RANK['40'];
SCHEDULE_RANK.XS = SCHEDULE_RANK['80'];

const SUBTYPES = {
  GATE: 'GATE', BALL: 'BALL', GLOBE: 'GLOBE', CHECK: 'CHECK', BUTTERFLY: 'BUTTERFLY',
  WN: 'WELD NECK', WELDNECK: 'WELD NECK', SO: 'SLIP ON', SLIPON: 'SLIP ON', BLIND: 'BLIND',
  SPIRAL: 'SPIRAL WOUND', HEX: 'HEX', SEAMLESS: 'SEAMLESS', SMLS: 'SEAMLESS', ERW: 'ERW',
  HEXAGON: 'HEX', SHCS: 'SOCKET CAP', FLAT: 'FLAT', PLAIN: 'FLAT', EQUAL: 'EQUAL',
  CONCENTRIC: 'CONCENTRIC', CONC: 'CONCENTRIC', ECCENTRIC: 'ECCENTRIC', ECC: 'ECCENTRIC',
};
const NOISE = new Set(['GR', 'GRADE', 'OF', 'AND', 'WITH', 'TYPE', 'B', 'WOUND', 'STEEL', 'IRON', 'DEG', 'DEGREE', 'NECK', 'WELD', 'ON', 'SLIP', 'X', 'DIA', 'DIAMETER', 'NOMINAL', 'BORE', 'SIZE', 'MEDIUM', 'HEAVY', 'LIGHT', 'HEAD', 'CAP', 'PLATED', 'THK', 'THICK', 'THICKNESS', 'WP']);

// inch (NPS) -> DN in mm
const NPS_TO_DN = { 0.25: 8, 0.375: 10, 0.5: 15, 0.75: 20, 1: 25, 1.25: 32, 1.5: 40, 2: 50, 2.5: 65, 3: 80, 4: 100, 5: 125, 6: 150, 8: 200, 10: 250, 12: 300, 14: 350, 16: 400, 18: 450, 20: 500, 24: 600 };
const DN_TO_NPS = Object.fromEntries(Object.entries(NPS_TO_DN).map(([k, v]) => [v, +k]));

const UNIT = { MM: 'MM', MILLIMETER: 'MM', MILLIMETRE: 'MM', IN: 'INCH', INCH: 'INCH', INCHES: 'INCH', INCHS: 'INCH', NB: 'MM' };

// vocabulary for spelling correction (DP edit distance)
const VOCAB = [...new Set([...Object.keys(TYPE_MAP), ...Object.keys(MATERIAL_MAP), ...Object.keys(SUBTYPES), ...Object.keys(UNIT), ...NOISE, 'SCHEDULE', 'CLASS', 'GALVANISED'])].filter((w) => w.length >= 4);

function correctSpelling(tok) {
  if (tok.length < 4 || /\d/.test(tok) || VOCAB.includes(tok)) return null;
  let best = null, bestD = Infinity;
  for (const w of VOCAB) {
    if (Math.abs(w.length - tok.length) > 2) continue;
    const d = levenshtein(tok, w);
    if (d < bestD) { bestD = d; best = w; }
  }
  const limit = tok.length >= 7 ? 2 : 1;
  return bestD <= limit ? best : null;
}

function npsToMm(n) {
  if (NPS_TO_DN[n] !== undefined) return NPS_TO_DN[n];
  return Math.round(n * 25.4);
}

/**
 * Parse a raw description into tokens + structured attributes.
 * Steps: pre-clean → regex rewriting → tokenize → split glued tokens → spell-correct → extract.
 */
export function parseMaterial(raw) {
  const steps = [];
  let s = ` ${String(raw || '').toUpperCase()} `;
  steps.push({ name: 'Uppercase', value: s.trim() });

  const attrs = {};
  // multi-word sub-types → one token
  s = s.replace(/\bWELD\s*NECK\b/g, ' WN ').replace(/\bSLIP\s*ON\b/g, ' SO ')
    .replace(/\b(?:SOCKET\s+HEAD\s+CAP|SOCKET\s+CAP|ALLEN(?:\s+CAP)?)\b/g, ' SHCS ');
  // bolts: M16X80
  s = s.replace(/\bM(\d{1,2})\s*[X×*]\s*(\d{2,4})\b/g, (_, d, l) => { attrs.thread = `M${d}`; attrs.length = +l; return ' '; });
  // thread size on its own: nut M10, washer M10
  if (!attrs.thread) s = s.replace(/\bM(\d{1,2})\b/, (_, d) => { attrs.thread = `M${d}`; return ' '; });
  // bearing designation 6205-2RS
  if (/\b(BRG|BEARING|BEARINGS)\b/.test(s)) {
    s = s.replace(/\b(\d{4,5})(?:[-\s]?(2RS|2Z|ZZ|RS|Z))?\b/, (_, n, suf) => { attrs.partNo = suf ? `${n}-${suf.replace('2Z', 'ZZ')}` : n; return ' '; });
  }
  // fractions: 1-1/2 → 1.5,  1/2 → 0.5
  s = s.replace(/(\d+)[-\s](\d+)\/(\d+)/g, (_, w, a, b) => String(+w + +a / +b));
  s = s.replace(/(\d+)\/(\d+)/g, (_, a, b) => String(+a / +b));
  // inch marks
  s = s.replace(/(\d+(?:\.\d+)?)\s*("|''|”|″)/g, '$1 INCH ');
  // reducer sizes: 6 x 4", DN150 x DN100 (unit after the second size applies to both)
  if (/\b(REDUCER|REDUCERS)\b/.test(s)) {
    s = s.replace(/\b(DN\s*)?(\d+(?:\.\d+)?)\s*(MM|INCH|IN|NB)?\s*[X×*]\s*(?:DN\s*)?(\d+(?:\.\d+)?)\s*(MM|INCH|IN|NB)?\b/, (m, dn, a, u1, b, u2) => {
      const u = u2 || u1;
      const inch = u === 'INCH' || u === 'IN';
      if (!inch && !u && !dn) return m;
      attrs.sizeMm = inch ? npsToMm(+a) : +a;
      if (inch) attrs.sizeInch = +a;
      attrs.size2Mm = inch ? npsToMm(+b) : +b;
      return ' ';
    });
  }
  // pressure class: 150#, 150 LB
  s = s.replace(/(\d+)\s*#/g, ' CLASS $1 ').replace(/(\d+)\s*LBS?\b/g, ' CLASS $1 ');
  // degrees
  s = s.replace(/(\d+)\s*(°|DEG(REE)?S?)\b/g, '$1 DEG ');
  steps.push({ name: 'Regex rewrite (fractions, inch marks, class, bolt & bearing codes)', value: s.replace(/\s+/g, ' ').trim() });

  // punctuation → space (keep decimal points inside numbers)
  s = s.replace(/(?<!\d)\.|\.(?!\d)/g, ' ').replace(/[,;:()[\]{}/\\_\-+]/g, ' ');
  let tokens = s.split(/\s+/).filter(Boolean);

  // split glued tokens: SS304, DN50, SCH40, 50MM, 2IN, 90DEG
  const split = [];
  for (const t of tokens) {
    let m;
    if ((m = t.match(/^(SS|CS|MS|GI|DN|NB|SCH|NPS|GR|CL|CLASS|WP)(\d.*)$/))) split.push(m[1], m[2]);
    else if ((m = t.match(/^(45|90|180)D$/))) split.push(m[1], 'DEG');
    else if ((m = t.match(/^(\d+(?:\.\d+)?)(MM|IN|INCH|INCHES|NB|DEG|M)$/))) split.push(m[1], m[2]);
    else split.push(t);
  }
  tokens = split;
  steps.push({ name: 'Tokenize & split glued tokens', value: tokens.join(' · ') });

  // spelling correction via edit distance
  const corrections = [];
  tokens = tokens.map((t) => {
    const c = correctSpelling(t);
    if (c) { corrections.push({ from: t, to: c }); return c; }
    return t;
  });
  if (corrections.length) steps.push({ name: 'Spell-correct (Levenshtein ≤ 2 vs vocabulary)', value: corrections.map((c) => `${c.from}→${c.to}`).join(', ') });

  // attribute extraction (single left-to-right scan)
  const used = new Set();
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i], nx = tokens[i + 1], nx2 = tokens[i + 2];
    const isNum = (x) => x !== undefined && /^\d+(\.\d+)?$/.test(x);
    if (TYPE_MAP[t] && !attrs.type) { attrs.type = TYPE_MAP[t]; used.add(i); continue; }
    if (MATERIAL_MAP[t] && !attrs.material) { attrs.material = MATERIAL_MAP[t]; used.add(i); continue; }
    if (SUBTYPES[t] && !attrs.subtype) { attrs.subtype = SUBTYPES[t]; used.add(i); continue; }
    if ((t === 'SCH' || t === 'SCHEDULE') && nx) { attrs.schedule = nx === 'STD' || nx === 'XS' || nx === 'XXS' ? nx : String(+nx); used.add(i); used.add(i + 1); i++; continue; }
    if ((t === 'CLASS' || t === 'CL') && isNum(nx)) {
      if (nx.includes('.')) attrs.grade = nx; else attrs.rating = +nx;
      used.add(i); used.add(i + 1); i++; continue;
    }
    if ((t === 'DN' || t === 'NB' || t === 'NPS') && isNum(nx)) {
      attrs.sizeMm = t === 'NPS' ? npsToMm(+nx) : +nx;
      used.add(i); used.add(i + 1); i++; continue;
    }
    if ((t === 'DIA' || t === 'DIAMETER') && isNum(nx)) {
      const u = UNIT[nx2] || 'MM';
      attrs.sizeMm = u === 'INCH' ? npsToMm(+nx) : +nx;
      used.add(i); used.add(i + 1); if (UNIT[nx2]) used.add(i + 2); i += UNIT[nx2] ? 2 : 1; continue;
    }
    if (isNum(t) && UNIT[nx] && attrs.sizeMm === undefined) {
      attrs.sizeMm = UNIT[nx] === 'INCH' ? npsToMm(+t) : +t;
      if (UNIT[nx] === 'INCH') attrs.sizeInch = +t;
      used.add(i); used.add(i + 1); i++; continue;
    }
    if (isNum(t) && nx === 'DEG') { attrs.angle = +t; used.add(i); used.add(i + 1); i++; continue; }
    if ((t === '90' || t === '45') && attrs.type === 'ELBOW' && !attrs.angle) { attrs.angle = +t; used.add(i); continue; }
    const g = GRADE_ALIAS[t] || t;
    if (GRADES.has(g) && !attrs.grade) { attrs.grade = g; used.add(i); if (nx === 'L' ) { attrs.grade += 'L'; used.add(i + 1); i++; } continue; }
    if (NOISE.has(t)) used.add(i);
  }
  // a hex-head screw (ISO 4017) is the fully threaded hex bolt (DIN 933)
  if (attrs.type === 'SCREW' && attrs.subtype === 'HEX') attrs.type = 'BOLT';
  // on plate and sheet the size in mm is the thickness, not a pipe size
  if (attrs.type === 'PLATE' && attrs.sizeMm !== undefined) {
    attrs.thk = attrs.sizeInch !== undefined ? Math.round(attrs.sizeInch * 25.4 * 10) / 10 : attrs.sizeMm;
    delete attrs.sizeMm;
    delete attrs.sizeInch;
  }
  if (attrs.grade && !attrs.material && GRADE_MATERIAL[attrs.grade]) {
    attrs.material = GRADE_MATERIAL[attrs.grade];
    attrs.materialInferred = true;
  }
  if (attrs.sizeMm && !attrs.sizeInch && DN_TO_NPS[attrs.sizeMm]) attrs.sizeInch = DN_TO_NPS[attrs.sizeMm];
  const leftovers = tokens.filter((_, i) => !used.has(i));

  // canonical token stream used for text similarity
  const canonical = canonicalTokens(attrs);
  steps.push({ name: 'Extract attributes', value: Object.entries(attrs).filter(([k]) => k !== 'materialInferred').map(([k, v]) => `${k}=${v}`).join(', ') || '—' });

  return { raw, tokens, attrs, leftovers, corrections, steps, canonical, canonicalText: canonical.join(' ') };
}

function canonicalTokens(a) {
  const t = [];
  if (a.type) t.push(a.type);
  if (a.subtype) t.push(...a.subtype.split(' '));
  if (a.material) t.push(...MATERIAL_NAME[a.material].split(' '));
  if (a.grade) t.push(a.grade);
  if (a.sizeMm) t.push(`DN${a.sizeMm}`);
  if (a.size2Mm) t.push(`DN${a.size2Mm}`);
  if (a.thk) t.push(`T${a.thk}`);
  if (a.schedule) t.push(`SCH${a.schedule}`);
  if (a.rating) t.push(`CL${a.rating}`);
  if (a.angle) t.push(`${a.angle}DEG`);
  if (a.thread) t.push(a.thread);
  if (a.length) t.push(`L${a.length}`);
  if (a.partNo) t.push(a.partNo);
  return t;
}

/** Standardised code + description for a parsed record */
export function standardize(p) {
  const a = p.attrs;
  const parts = [TYPE_CODE[a.type] || 'UNK'];
  if (a.subtype) parts.push(a.subtype.split(' ').map((w) => w[0]).join(''));
  if (a.material || a.grade) parts.push(`${a.material || ''}${a.grade ? a.grade.replace('.', '') : ''}`);
  if (a.sizeMm) parts.push(`DN${a.sizeMm}${a.size2Mm ? `X${a.size2Mm}` : ''}`);
  if (a.thk) parts.push(`T${a.thk}`);
  if (a.thread) parts.push(`${a.thread}${a.length ? `X${a.length}` : ''}`);
  if (a.partNo) parts.push(a.partNo);
  if (a.schedule) parts.push(`S${a.schedule}`);
  if (a.rating) parts.push(`C${a.rating}`);
  if (a.angle) parts.push(`${a.angle}D`);
  const desc = [a.type || 'UNKNOWN ITEM'];
  if (a.subtype) desc.push(a.subtype);
  if (a.angle) desc.push(`${a.angle} DEG`);
  if (a.material) desc.push(MATERIAL_NAME[a.material]);
  if (a.grade) desc.push(`GR ${a.grade}`);
  if (a.sizeMm) desc.push(`DN ${a.sizeMm}${a.sizeInch ? ` (${fmtInch(a.sizeInch)})` : ''}`);
  if (a.size2Mm) desc.push(`REDUCED TO DN ${a.size2Mm}`);
  if (a.thk) desc.push(`${a.thk} MM THICK`);
  if (a.thread) desc.push(a.length ? `${a.thread} x ${a.length} MM` : a.thread);
  if (a.partNo) desc.push(a.partNo);
  if (a.schedule) desc.push(`SCH ${a.schedule}`);
  if (a.rating) desc.push(`CLASS ${a.rating}`);
  return { code: parts.join('-'), description: desc.join(', ') };
}

function fmtInch(n) {
  const w = Math.floor(n), f = n - w;
  const frac = { 0.25: '1/4', 0.375: '3/8', 0.5: '1/2', 0.75: '3/4' }[f];
  return `${w ? w : ''}${w && frac ? '-' : ''}${frac || (w ? '' : n)}"`;
}

const ATTR_SPEC = [
  { key: 'type', label: 'Item type', w: 3, critical: true },
  { key: 'material', label: 'Material', w: 2, critical: true },
  { key: 'sizeMm', label: 'Size (DN mm)', w: 2.5, critical: true },
  { key: 'size2Mm', label: 'Reduced size (DN mm)', w: 2, critical: true },
  { key: 'thk', label: 'Thickness (mm)', w: 2.5, critical: true },
  { key: 'grade', label: 'Grade', w: 2 },
  { key: 'subtype', label: 'Sub-type', w: 1.5, critical: true },
  { key: 'schedule', label: 'Schedule', w: 1 },
  { key: 'rating', label: 'Pressure class', w: 1 },
  { key: 'angle', label: 'Angle', w: 1, critical: true },
  { key: 'thread', label: 'Thread', w: 2, critical: true },
  { key: 'length', label: 'Length', w: 1.5, critical: true },
  { key: 'partNo', label: 'Part number', w: 3, critical: true },
];

/** Compare a single attribute; returns status and substitution direction */
function compareAttr(key, va, vb) {
  if (va === undefined && vb === undefined) return null;
  if (va === undefined || vb === undefined) return { status: 'missing' };
  if (va === vb) return { status: 'equal' };
  if (key === 'partNo') {
    const [ba, sa] = String(va).split('-'), [bb, sb] = String(vb).split('-');
    if (ba === bb && (!sa || !sb)) return { status: 'missing' }; // same series, seal/suffix unspecified
    return { status: 'conflict' };
  }
  if (key === 'grade') {
    if ((GRADE_SUBS[va] || []).includes(vb)) return { status: 'sub', dir: 'BforA' };
    if ((GRADE_SUBS[vb] || []).includes(va)) return { status: 'sub', dir: 'AforB' };
    return { status: 'conflict' };
  }
  if (key === 'schedule' && SCHEDULE_RANK[va] !== undefined && SCHEDULE_RANK[vb] !== undefined) {
    if (SCHEDULE_RANK[va] === SCHEDULE_RANK[vb]) return { status: 'equal' };
    return { status: 'sub', dir: SCHEDULE_RANK[vb] > SCHEDULE_RANK[va] ? 'BforA' : 'AforB' };
  }
  if (key === 'rating') return { status: 'sub', dir: vb > va ? 'BforA' : 'AforB' };
  return { status: 'conflict' };
}

/**
 * Full pairwise comparison → verdict.
 * IDENTICAL | SUBSTITUTE | DIFFERENT | REVIEW
 */
export function compareMaterials(pa, pb) {
  if (typeof pa === 'string') pa = parseMaterial(pa);
  if (typeof pb === 'string') pb = parseMaterial(pb);
  const rows = [];
  let got = 0, possible = 0;
  let criticalConflict = false, conflict = false, missingCritical = 0;
  const dirs = new Set();
  for (const spec of ATTR_SPEC) {
    const va = pa.attrs[spec.key], vb = pb.attrs[spec.key];
    const r = compareAttr(spec.key, va, vb);
    if (!r) continue;
    possible += spec.w;
    if (r.status === 'equal') got += spec.w;
    else if (r.status === 'sub') { got += spec.w * 0.7; dirs.add(r.dir); }
    else if (r.status === 'missing') { got += spec.w * 0.35; if (spec.critical) missingCritical++; }
    else { conflict = true; if (spec.critical) criticalConflict = true; }
    rows.push({ ...spec, va, vb, ...r });
  }
  const attrScore = possible ? got / possible : 0;
  const sh = shingleSimilarity(pa.canonicalText.replace(/\s/g, ''), pb.canonicalText.replace(/\s/g, ''), 3);
  const al = alignTokens(pa.canonical, pb.canonical);
  const textScore = 0.5 * sh.score + 0.5 * al.similarity;
  let score = 0.7 * attrScore + 0.3 * textScore;

  let verdict, reason;
  if (criticalConflict) {
    verdict = 'DIFFERENT';
    const c = rows.find((r) => r.status === 'conflict' && r.critical);
    reason = `${c.label} differs (${c.va} vs ${c.vb}) — technically different items.`;
    score = Math.min(score, 0.45) * 0.8;
  } else if (conflict) {
    verdict = 'DIFFERENT';
    const c = rows.find((r) => r.status === 'conflict');
    reason = `${c.label} ${c.va} cannot replace ${c.vb} (or vice-versa) — not interchangeable.`;
    score = Math.min(score, 0.55);
  } else if (dirs.size === 2) {
    verdict = 'DIFFERENT';
    reason = 'Each item is better on a different attribute — neither can safely replace the other.';
    score = Math.min(score, 0.55);
  } else if (missingCritical > 0 || !pa.attrs.type || !pb.attrs.type) {
    verdict = 'REVIEW';
    const m = rows.filter((r) => r.status === 'missing').map((r) => r.label);
    reason = m.length ? `Insufficient data: ${m.join(', ')} missing on one side. Send to human review.` : 'Item type could not be identified.';
  } else if (dirs.size === 1) {
    verdict = 'SUBSTITUTE';
    const d = [...dirs][0];
    const subs = rows.filter((r) => r.status === 'sub').map((r) => `${r.label.toLowerCase()} ${d === 'BforA' ? `${r.vb} ≥ ${r.va}` : `${r.va} ≥ ${r.vb}`}`);
    reason = `${d === 'BforA' ? 'B can substitute for A' : 'A can substitute for B'} (${subs.join('; ')}), but not the other way round.`;
    score = Math.min(score, 0.86);
  } else {
    verdict = 'IDENTICAL';
    reason = 'All comparable attributes agree after normalisation.';
  }
  const direction = verdict === 'SUBSTITUTE' ? [...dirs][0] : null;
  return { verdict, reason, score, attrScore, textScore, rows, shingle: sh, align: al, a: pa, b: pb, direction };
}

export const VERDICT_META = {
  IDENTICAL: { label: 'Identical', color: 'var(--ok)', icon: '=' },
  SUBSTITUTE: { label: 'Acceptable substitute', color: 'var(--warn)', icon: '≈' },
  DIFFERENT: { label: 'Technically different', color: 'var(--bad)', icon: '≠' },
  REVIEW: { label: 'Needs review', color: 'var(--info)', icon: '?' },
};
