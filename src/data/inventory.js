// Sample inventory: three fictional plants, each describing stock its own way.
// Quantities and prices are illustrative sample data, not real figures.
import { CATALOG_A, CATALOG_B, CATALOG_C } from './catalogs.js';
import { generateCatalog, makeRng } from '../algo/generate.js';
import { parseMaterial } from '../algo/material.js';

export const PLANTS = [
  { id: 'ALP', name: 'Alpha Refinery' },
  { id: 'BET', name: 'Beta Power Station' },
  { id: 'GAM', name: 'Gamma Steel Works' },
];

/** Rough illustrative unit price in INR from parsed attributes */
export function estimatePrice(desc) {
  const a = parseMaterial(desc).attrs;
  const size = a.sizeMm || 50;
  const mat = a.material === 'SS' ? 3.2 : a.material === 'AS' ? 2.4 : a.material === 'GI' ? 1.1 : 1;
  const base = { PIPE: 14 * size, VALVE: 2400 + 140 * size, FLANGE: 600 + 30 * size, ELBOW: 120 + 9 * size, GASKET: 90 + 4 * size, BEARING: 850, BOLT: 65 }[a.type] || 500;
  return Math.round((base * mat) / 10) * 10;
}

export function buildSampleInventory() {
  const r = makeRng(2026);
  const items = [];
  const push = (desc, plant) => {
    const a = parseMaterial(desc).attrs;
    items.push({
      id: `${plant}-${String(10000 + items.length * 7 + Math.floor(r() * 7)).padStart(5, '0')}`,
      desc,
      plant,
      qty: r() < 0.12 ? 0 : Math.ceil(r() * (a.type === 'BOLT' || a.type === 'GASKET' ? 400 : a.type === 'PIPE' ? 120 : 40)),
      unit: a.type === 'PIPE' ? 'M' : 'EA',
      price: estimatePrice(desc),
    });
  };
  [CATALOG_A, CATALOG_B, CATALOG_C].forEach((c, i) => c.items.forEach((d) => push(d, PLANTS[i].id)));
  generateCatalog(160, 99).forEach((d, i) => push(d, PLANTS[Math.floor(r() * 3) % 3].id));
  return items;
}
