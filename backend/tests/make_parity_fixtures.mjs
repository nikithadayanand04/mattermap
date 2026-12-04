// Records what the JavaScript engine (src/algo) outputs, so the C++ core can be checked against it.
//   node backend/tests/make_parity_fixtures.mjs
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const src = join(here, '..', '..', 'src');
const M = await import(join(src, 'algo', 'material.js'));
const G = await import(join(src, 'algo', 'generate.js'));
const C = await import(join(src, 'data', 'catalogs.js'));

const EDGE = [
  '', '   ', 'pipe', 'SS PIPE 304 2 INCH', 'Stainless Steel Pipe, Grade 304, 50mm', 'PIPE, SS304, DIA 50 MM',
  'STAINLES STEAL PIPE 316 2"', 'GATE VALVE CS 2" 150#', 'VALVE GATE CS DN50 CLASS 300', 'BALL BRG 6205 2RS', 'bearing 6205',
  'BRG BALL 6205 ZZ', 'HEX BOLT M16X80 GR 8.8', 'BOLT HEX M16 X 80 CLASS 10.9', 'BLT HEX M16*80 8.8', 'ELBOW 90 SS304 1 INCH',
  'ELBOW 90DEG STAINLESS 316 25MM', 'ELB SS304 90DEG DN25', 'GI PIPE 1/2 INCH MEDIUM', 'PIPE GALVANISED 15 MM', 'GI PIPE 15 NB',
  'SS PIPE 316L 1-1/2" SCH 10', 'PIPE SS 304L DIA 40MM SCH10', 'CS PIPE A106 4" SCH 80', 'PIPE, CARBON STEEL, A53, DN 100, SCH 160',
  'PIPE CS 3/4 INCH SCH STD', 'pipe cs 20mm sch xs', 'FLG WN SS 316 DN80', 'Weld Neck Flange Stainless 316 80 MM', 'flange so cs a105 4 in 300 lb',
  'GSKT SPIRAL SS316 DN100', 'valve globe alloy p11 nps 3', 'Bolts hex m20x100 12.9', 'BUTTERFLY VALVE 8 INCHES CL150', 'pipe 2.5 inch ss 321',
  'TUBE SS 316L 12.7MM', 'random text with no meaning', 'PIPE SCH PIPE', 'valve 1.25" gate cs class 600', 'ELBOW 45 CS 6 INCH SCH 40',
  // fasteners, fittings and plate (demo_catalog.csv style)
  'Hex Bolt M10 x 50 SS 304 DIN 933', 'BOLT HEX HEAD M10X50 STAINLESS STEEL A2 ISO 4017', 'Hexagon screw M12x60 class 8.8 galvanised',
  'Hex Bolt M12 x 60 Grade 8.8 Zinc Plated', 'Hex Nut M10 SS 316', 'NUT HEX M10 STAINLESS A4-70', 'Socket Head Cap Screw M8 x 25 Alloy Steel',
  'Allen cap screw M8x25 12.9 black oxide', 'Flat Washer M10 SS 304', 'WASHER PLAIN M10 STAINLESS 304', 'SPRING WASHER M12 GI',
  'ELBOW 90D LR DN50 SCH40 CS A234 WPB BUTT WELD', 'Tee Equal 4 inch SCH 80 SS 316L', 'TEE EQUAL DN100 SCH80 A403 WP316L',
  'Reducer Concentric 6 x 4 inch SCH 40 CS', 'REDUCER CONC DN150 x DN100 SCH40 A234 WPB', 'REDUCER ECC 4" X 3" SS 304', 'reducer 6 x 4 cs',
  'REDUCER ECCENTRIC 100 X 80 MM SCH 10', 'Flange Weld Neck 3 inch 150# RF CS', 'WN FLANGE DN80 CLASS 150 RF A105', 'FLANGE SLIP ON 2" 150#',
  'Plate 10 mm x 1250 x 2500 SS 304', 'SHEET STAINLESS 304 10MM THK 1250X2500', 'MS PLATE 6MM THICK IS2062 GR E250 1500x6000',
  'Sheet 2 mm SS 316 2B Finish', 'STAINLESS STEEL 316L SHEET 2.0MM 2B', 'PLATE CS 1/4" E350', 'BEND 3D 90 DEG CS 2"', 'nut m16 8.8',
];
const inputs = [...new Set([...EDGE, ...C.CATALOG_A.items, ...C.CATALOG_B.items, ...C.CATALOG_C.items, ...G.generateCatalog(220, 5)])];

const parse = inputs.map((raw) => {
  const p = M.parseMaterial(raw);
  const s = M.standardize(p);
  return { raw, attrs: p.attrs, tokens: p.tokens, canonical: p.canonical, corrections: p.corrections, steps: p.steps, code: s.code, description: s.description };
});

const pool = inputs.slice(0, 80);
const pairs = [];
for (let i = 0; i < pool.length; i++)
  for (let j = 0; j < pool.length; j++) {
    if (i === j || (i * 7 + j * 3) % 5) continue; // deterministic ~20% sample, both orders
    const r = M.compareMaterials(pool[i], pool[j]);
    pairs.push({ a: pool[i], b: pool[j], verdict: r.verdict, reason: r.reason, score: r.score, direction: r.direction, dist: r.align.dist, shared: r.shingle.shared });
  }

writeFileSync(join(here, 'fixtures', 'parity.json'), JSON.stringify({ parse, pairs }, null, 0));
console.log(`wrote ${parse.length} parse cases and ${pairs.length} comparison cases`);

// ---- store-level reference: requirement checks and duplicate clusters on the sample inventory ----
globalThis.localStorage = { getItem: () => null, setItem() {} };
const S = await import(join(src, 'store.js'));
const I = await import(join(src, 'data', 'inventory.js'));
const inv = I.buildSampleInventory();
const QUERIES = ['2 inch SS 304 pipe sch 40', 'gate valve carbon steel 50mm', 'flange ss 316 3 inch', 'bearing 6205', 'hex bolt M16x80 8.8', 'stainles steal pipe 316 2"', 'elbow 90 ss 304 1 inch', 'gi pipe 15mm', 'pipe', 'valve'];
const ids = (l) => l.map((r) => r.item.id);
const checks = QUERIES.map((q) => {
  const r = S.checkRequirement(q, inv);
  return { q, code: r.std.code, compared: r.compared, exact: ids(r.exact), subs: ids(r.subs), lower: ids(r.lower), lookalike: ids(r.lookalike), review: ids(r.review) };
});
const d = S.analyzeDuplicates(inv);
const dups = { uniques: d.uniques, comps: d.comps, sortComps: d.sortComps, clusters: d.clusters.map((c) => ({ key: c.key, value: c.value, code: c.std.code, confident: c.confident, minScore: c.minScore, weakest: c.weakest })) };
writeFileSync(join(here, 'fixtures', 'store.json'), JSON.stringify({ checks, dups }));
console.log(`wrote ${checks.length} store checks and ${dups.clusters.length} clusters`);
