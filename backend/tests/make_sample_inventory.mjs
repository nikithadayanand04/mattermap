// Exports the website's sample inventory so the server seeds itself with identical data.
//   node backend/tests/make_sample_inventory.mjs
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const { buildSampleInventory, PLANTS } = await import(join(here, '..', '..', 'src', 'data', 'inventory.js'));
const items = buildSampleInventory();
writeFileSync(join(here, '..', 'app', 'sample_inventory.json'), JSON.stringify({ plants: PLANTS, items }, null, 1));
console.log(`wrote ${items.length} sample items`);
