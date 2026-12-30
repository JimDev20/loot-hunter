import Fuse from 'fuse.js';

export type LootClass = 'DIGICAMS' | 'RETRO TECH' | 'APPAREL' | 'TOYS' | 'BOOKS' | 'HOME';
export type LootItem = {
  id: string; cls: string; title: string; note: string;
  /** Printed text that identifies the item. A trailing * allows a model number after it. */
  codes: string[];
  /** Text that only counts when one of the context words is also visible. */
  weak?: [string, string[]][];
  barcodes?: string[];
  /** From the catalogue: rarity follows from the year, and there is no price. */
  byAge?: boolean;
};
/** `sure` means the exact code was read, not a similar word. `by` tells how the item was found. */
export type Match = { item: LootItem; read: string; sure: boolean; by: 'text' | 'barcode' | 'ai' };

/** OCR mixes these up, so both sides are compared after the same swap. */
export const canon = (s: string) =>
  s.toUpperCase().normalize('NFD').replace(/[^A-Z0-9]/g, '').replace(/0/g, 'O').replace(/1/g, 'I').replace(/5/g, 'S');

type Window = { raw: string; key: string };
const words = (text: string) =>
  text.toUpperCase().normalize('NFD').replace(/[\u0300-\u036f'’]/g, '').split(/[^A-Z0-9]+/).filter(Boolean);

const known = new Map<string, string>();
/** Codes never change while the app runs, so each is prepared once. */
const codeKey = (code: string) => known.get(code) ?? (known.set(code, canon(code)), known.get(code)!);

function windows(text: string): Window[] {
  const out = new Map<string, Window>();
  for (const line of text.split('\n')) {
    const w = words(line);
    for (let i = 0; i < w.length; i++)
      for (let n = 1; n <= 6 && i + n <= w.length; n++) {
        const part = w.slice(i, i + n);
        const raw = part.join(' ');
        if (!out.has(raw)) out.set(raw, { raw, key: canon(raw) });
      }
  }
  return [...out.values()];
}

const MODEL = /^(?=.*[0-9OIS])[0-9OIS]{1,5}[A-Z]{0,2}$/;

export function matchText(text: string, items: LootItem[], cls = 'ALL'): Match | null {
  const pool = cls === 'ALL' ? items : items.filter((i) => i.cls === cls);
  const wins = windows(text);
  let best: { m: Match; score: number } | null = null;
  const offer = (item: LootItem, read: string, score: number) => {
    if (!best || score > best.score) best = { m: { item, read, sure: score >= 20, by: 'text' }, score };
  };

  // 1. Exact text, longest code wins.
  for (const item of pool) {
    for (const code of item.codes) {
      const open = code.endsWith('*');
      const key = codeKey(code);
      for (const w of wins) {
        if (w.key === key && (!open || key.length >= 4)) offer(item, w.raw, key.length * 10);
        else if (open && w.key.startsWith(key) && MODEL.test(w.key.slice(key.length))) offer(item, w.raw, key.length * 10 + 5);
        // The first letter is often lost against the edge of the item: "XUS 70". Needs a clear model number.
        else if (open && key.length >= 4 && w.key.startsWith(key.slice(1)) && MODEL.test(w.key.slice(key.length - 1)) && /\d{2}/.test(w.raw)) offer(item, w.raw, key.length);
      }
    }
    for (const [word, context] of item.weak ?? []) {
      const hit = wins.find((w) => w.key === canon(word));
      const near = context.map(canon).filter((c) => wins.some((w) => w.key === c)).sort((a, b) => b.length - a.length)[0];
      if (hit && (!context.length || near)) offer(item, hit.raw, (canon(word).length + (near?.length ?? 0)) * 10);
    }
  }
  if (best) return (best as { m: Match }).m;

  // 2. Fuzzy text for long names. Codes with numbers are skipped: one wrong digit is another product.
  const byLength = new Map<number, { item: LootItem; key: string }[]>();
  for (const item of pool)
    for (const code of item.codes) {
      const key = codeKey(code);
      if (key.length < 7 || /[0-9*]/.test(code)) continue;
      // Listed under each length it may be misread as, so a word is only compared with names of its size.
      for (const n of [key.length - 1, key.length, key.length + 1]) byLength.set(n, [...(byLength.get(n) ?? []), { item, key }]);
    }
  const fuses = new Map<number, Fuse<{ item: LootItem; key: string }>>();
  for (const w of wins) {
    const n = w.key.length, names = byLength.get(n);
    // A real misreading still shares most letters. This skips the slow comparison for noise.
    const near = names?.some(({ key }) => [...new Set(key)].filter((ch) => w.key.includes(ch)).length >= new Set(key).size * 0.7);
    if (!names || !near) continue;
    if (!fuses.has(n)) fuses.set(n, new Fuse(names, { keys: ['key'], threshold: 0.25, distance: 20, includeScore: true }));
    for (const r of fuses.get(n)!.search(w.key, { limit: 1 })) offer(r.item.item, w.raw, 1 - (r.score ?? 1));
  }
  return best ? (best as { m: Match }).m : null;
}

export function matchBarcode(code: string, items: LootItem[], cls = 'ALL'): Match | null {
  const digits = code.replace(/\D/g, '');
  if (digits.length < 12) return null;
  const item = items.find((i) => (cls === 'ALL' || i.cls === cls) && i.barcodes?.some((p) => digits.startsWith(p)));
  return item ? { item, read: digits, sure: true, by: 'barcode' } : null;
}

/** One catalogue line: id, class number, name, note, and 1 when the name is an ordinary word such as "Guess". */
export type CatalogRow = [string, number, string, string, number?];
const CLASSES: LootClass[] = ['DIGICAMS', 'RETRO TECH', 'APPAREL', 'TOYS', 'BOOKS', 'HOME'];
type Entry = { row: CatalogRow; brand: string };
export type Catalog = { full: Map<string, Entry>; model: Map<string, Entry[]>; size: number };

/** Thousands of names, so they are looked up instead of compared one by one. */
export function indexCatalog(rows: CatalogRow[]): Catalog {
  const first = new Map<string, number>();
  for (const r of rows) { const b = words(r[2])[0] ?? ''; first.set(b, (first.get(b) ?? 0) + 1); }
  const full: Catalog['full'] = new Map(), model: Catalog['model'] = new Map();
  for (const row of rows) {
    const w = words(row[2]);
    const known = w.length > 1 && first.get(w[0]!)! >= 3 && row[1] < 2;
    const e = { row, brand: known ? canon(w[0]!) : '' };
    const key = canon(row[2]);
    if (!full.has(key)) full.set(key, e);
    // "Olympus Camedia C-2000" is often printed with the brand somewhere else.
    for (let i = 1; known && i < w.length; i++) {
      const rest = w.slice(i).join('');
      if (!/\d/.test(rest)) break;
      const k = canon(rest);
      if (k.length >= 3) model.set(k, [...(model.get(k) ?? []), e]);
    }
  }
  return { full, model, size: rows.length };
}

const BOOK_MARK = ['VOL', 'VOLUME', 'MANGA', 'COMIC', 'COMICS', 'SHONEN', 'SHONEN JUMP', 'SHOJO', 'VIZ', 'VIZ MEDIA', 'KODANSHA', 'TOKYOPOP', 'YEN PRESS', 'MARVEL', 'PLAYERS', 'BOARD GAME', 'AGES'].map(canon);
const GAME_MARK = ['NINTENDO', 'GAMEBOY', 'GAME BOY', 'SEGA', 'PLAYSTATION', 'PS2', 'PSP', 'DREAMCAST', 'GAMECUBE', 'UMD', 'WII', 'XBOX', 'XBOX 360', 'PS3', 'PS4', 'NINTENDO DS', 'ATARI', 'NEO GEO', 'ADVANCE', 'SONY COMPUTER ENTERTAINMENT'].map(canon);

/** Exact names only. A short model such as "C-300" counts only when its brand is readable too. */
export function matchCatalog(text: string, c: Catalog, cls = 'ALL', fromAi = false): Match | null {
  const wins = windows(text), seen = new Set(wins.map((w) => w.key));
  // "Choplifter" or "Golden Sun" may be printed on anything, so a short game title needs a console name beside it.
  const game = fromAi || GAME_MARK.some((m) => seen.has(m));
  const book = fromAi || BOOK_MARK.some((m) => seen.has(m));
  // An ordinary word counts only on a line of its own: "ONLY" is a brand, "HAND WASH ONLY" is not. Sizes such as "M" or "32" may follow.
  const alone = new Set(text.split('\n').flatMap((l) => { const w = words(l); return [w.join(' '), w.filter((x) => x.length > 1 && !/^(\d+|XL|XXL|UK|US|EU|EUR)$/.test(x)).join(' ')]; }));
  const tag = fromAi || words(text).filter((w) => w.length > 1).length <= 6; // little text: probably a brand tag
  const fits = ([, , title, note, ordinary]: CatalogRow, w: Window) => {
    if (ordinary) return tag && (fromAi || alone.has(w.raw)) && w.raw === words(title).join(' ');
    const mark = note.startsWith('Game for') ? game : /^(Manga|Comic book|Board game)$/.test(note) ? book : true;
    return mark || (w.key.length >= 16 && /\s\S+\s/.test(w.raw));
  };
  let best: { e: Entry; read: string; score: number } | null = null;
  const offer = (e: Entry, read: string, score: number) => {
    if ((cls === 'ALL' || CLASSES[e.row[1]] === cls) && (!best || score > best.score)) best = { e, read, score };
  };
  for (const w of wins) {
    const e = c.full.get(w.key);
    // S and 5 look alike to the reader: "PIXELS" is not a "Pixel 5".
    if (e && /\d/.test(w.raw) === /\d/.test(e.row[2]) && fits(e.row, w)) offer(e, w.raw, w.key.length + 1);
    const same = c.model.get(w.key) ?? [], [one, two] = same.filter((x) => seen.has(x.brand)), only = same.length === 1 ? same[0] : undefined;
    if (one && !two) offer(one, w.raw, w.key.length + one.brand.length);
    else if (only && w.key.length >= 7 && /[A-Z]{2}/.test(w.raw) && /\d{2}/.test(w.raw)) offer(only, w.raw, w.key.length);
  }
  if (!best) return null;
  const { e: { row }, read } = best as { e: Entry; read: string };
  return { item: { id: row[0], cls: CLASSES[row[1]]!, title: row[2], note: row[3], codes: [], byAge: true }, read, sure: true, by: 'text' };
}
