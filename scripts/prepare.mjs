// Copies the OCR engine into public/ocr, and derives three files from data/loot.json:
// the public list shipped to browsers (no rarity or prices), the list for the photo AI, and the database seed.
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { rarityByAge } from '../src/lib/age.ts';
process.chdir(new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
mkdirSync('public/ocr', { recursive: true });
mkdirSync('src/data', { recursive: true });
const nm = 'node_modules/';
cpSync(nm + 'tesseract.js/dist/worker.min.js', 'public/ocr/worker.min.js');
for (const v of ['', '-simd', '-relaxedsimd'])
  cpSync(`${nm}tesseract.js-core/tesseract-core${v}-lstm.wasm.js`, `public/ocr/tesseract-core${v}-lstm.wasm.js`);
cpSync(nm + '@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz', 'public/ocr/eng.traineddata.gz');

const loot = JSON.parse(readFileSync('data/loot.json', 'utf8'));
// Catch typing mistakes before they reach the app.
const seen = new Set();
for (const i of loot) {
  const bad = !/^[a-z0-9-]+$/.test(i.id ?? '') ? 'id must be lowercase letters, numbers and dashes'
    : seen.has(i.id) ? 'this id is used twice'
    : !['DIGICAMS', 'RETRO TECH', 'APPAREL', 'TOYS', 'BOOKS', 'HOME'].includes(i.cls) ? 'unknown cls'
    : !['COMMON', 'UNCOMMON', 'RARE', 'MYTHIC'].includes(i.rarity) ? 'unknown rarity'
    : !(Number.isInteger(i.min) && Number.isInteger(i.max) && 0 < i.min && i.min < i.max) ? 'min and max must be whole pesos, min lower than max'
    : !i.title || !i.note || !Array.isArray(i.codes) ? 'title, note and codes are required' : '';
  if (bad) { console.error(`data/loot.json, item "${i.id}": ${bad}`); process.exit(1); }
  seen.add(i.id);
}
writeFileSync('src/data/loot.public.json', JSON.stringify(loot.map(({ rarity, min, max, ...pub }) => pub)));
writeFileSync('supabase/functions/identify/items.ts', `// Generated from data/loot.json by scripts/prepare.mjs. Do not edit by hand.
export const items = ${JSON.stringify(loot.map(({ id, title, note, cls }) => ({ id, title, note, cls })), null, 1)};
`);
const q = (s) => `'${String(s).replace(/'/g, "''")}'`;
writeFileSync('supabase/seed.sql', `-- Generated from data/loot.json by scripts/prepare.mjs. Do not edit by hand.
insert into public.loot_items (id, loot_class, title, rarity, value_min, value_max) values
${loot.map((i) => `  (${[i.id, i.cls, i.title, i.rarity].map(q).join(', ')}, ${i.min}, ${i.max})`).join(',\n')}
on conflict (id) do update set loot_class = excluded.loot_class, title = excluded.title,
  rarity = excluded.rarity, value_min = excluded.value_min, value_max = excluded.value_max;
`);

// Names from Wikidata and data/brands.txt, without prices. scripts/catalog.py makes this file.
const CLASSES = ['DIGICAMS', 'RETRO TECH', 'APPAREL', 'TOYS', 'BOOKS', 'HOME'];
const rows = JSON.parse(readFileSync('src/data/catalog.json', 'utf8'));
for (const [id, c, title, note] of rows)
  if (!/^(q\d+|h-[a-z0-9-]+)$/.test(id) || seen.has(id) || !CLASSES[c] || !title || !note) { console.error('src/data/catalog.json, bad line', id); process.exit(1); }
  else seen.add(id);
writeFileSync('supabase/seed-catalog.sql', `-- Generated from src/data/catalog.json by scripts/prepare.mjs. Do not edit by hand.
insert into public.loot_items (id, loot_class, title, rarity) values
${rows.map(([id, c, title, note]) => `(${[id, CLASSES[c], title, rarityByAge(note)].map(q).join(',')})`).join(',\n')}
on conflict (id) do update set loot_class = excluded.loot_class, title = excluded.title, rarity = excluded.rarity;
`);
