// Demo mode: the same rules as supabase/migrations/001_slice1.sql, kept on this device.
import short from '../../data/loot.json';
import { rarityByAge } from './age';
import type { CatalogRow } from './match';
import { LimitError, type Backend, type Card, type Rarity, type ScanResult, type Status, type Theme } from './backend';

const KEY = 'loot-hunter-demo';
type Save = { xp: number; day: string; previewUsed: boolean; today: string[]; recent: ScanResult[]; pro?: boolean; theme?: Theme };
const manilaDay = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila' }).format(new Date());
const XP: Record<Rarity, number> = { COMMON: 40, UNCOMMON: 70, RARE: 120, MYTHIC: 250 };

function load(): Save {
  let s: Save = { xp: 0, day: manilaDay(), previewUsed: false, today: [], recent: [] };
  try { s = { ...s, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { /* start fresh */ }
  if (s.day !== manilaDay()) { s.day = manilaDay(); s.today = []; }
  return s;
}
type Item = { id: string; cls: string; title: string; rarity: string; min: number | null; max: number | null };
let loot: Item[] = short;
const find = (id: string) => loot.find((i) => i.id === id);
const CLASSES = ['DIGICAMS', 'RETRO TECH', 'APPAREL', 'TOYS', 'BOOKS', 'HOME'];
/** Adds the catalogue the first time one of its items is needed. */
async function known(id: string) {
  if (find(id)) return find(id)!;
  const rows = (await import('../data/catalog.json')).default as CatalogRow[];
  loot = [...short, ...rows.map(([i, c, title, note]) => ({ id: i, cls: CLASSES[c]!, title, rarity: rarityByAge(note), min: null, max: null }))];
  return find(id)!;
}
const hasCam = (s: Save) => s.today.some((id) => find(id)?.cls === 'DIGICAMS');

function view(s: Save): Status {
  const level = Math.floor((1 + Math.sqrt(1 + s.xp / 12.5)) / 2);
  const rank = level >= 60 ? 'S' : level >= 40 ? 'A' : level >= 25 ? 'B' : level >= 15 ? 'C' : level >= 5 ? 'D' : 'E';
  return {
    code: 'HNT-DEMO', name: 'Demo hunter', level, rank: rank + '-RANK', xp: s.xp,
    levelStart: 50 * level * (level - 1), levelEnd: 50 * level * (level + 1),
    isPro: !!s.pro, previewUsed: s.previewUsed, theme: s.theme ?? 'SYSTEM_CYAN', aiLeft: s.pro ? 15 : 5,
    quests: [
      { id: 'first', xp: 20, done: s.today.length >= 1 },
      { id: 'digicam', xp: 80, done: hasCam(s) },
      { id: 'three', xp: 60, done: s.today.length >= 3 },
    ],
    recent: s.recent,
  };
}

const VAULT = KEY + '-cards';
const cards = (): Card[] => { try { return JSON.parse(localStorage.getItem(VAULT) ?? '[]'); } catch { return []; } };
const store = (all: Card[]) => localStorage.setItem(VAULT, JSON.stringify(all));

export const backend: Backend = {
  demo: true,
  onSession(cb) { cb(true); return () => {}; },
  async signIn() {},
  async signOut() {},
  async status() { return view(load()); },
  async cards() { return cards(); },
  async saveCard(scanId, photo, buy) {
    const r = load().recent.find((x) => x.scanId === scanId)!;
    const image = await new Promise<string>((ok, no) => { const f = new FileReader(); f.onload = () => ok(f.result as string); f.onerror = no; f.readAsDataURL(photo); });
    store([{ id: scanId, scanId, title: r.title!, rarity: r.rarity, min: r.min, max: r.max, buy, sold: null, image, preview: r.preview }, ...cards().filter((c) => c.id !== scanId)]);
  },
  async updateCard(card, next) { store(cards().map((c) => (c.id === card.id ? { ...c, ...next } : c))); },
  async deleteCard(card) { store(cards().filter((c) => c.id !== card.id)); },
  async identify() { return null; },
  // The demo has no real keys. This one shows what Pro looks like on this device only.
  async redeem(key) {
    const s = load();
    if (s.pro) return { outcome: 'ALREADY_PRO', status: view(s) };
    if (key.trim().toUpperCase() !== 'DEMO-KEY') return { outcome: 'BAD_KEY', status: view(s) };
    s.pro = true;
    s.recent = s.recent.map((r) => (!r.locked ? r : { ...r, locked: false, min: find(r.itemId)!.min, max: find(r.itemId)!.max }));
    localStorage.setItem(KEY, JSON.stringify(s));
    store(cards().map((c) => { const i = short.find((x) => x.title === c.title); return i ? { ...c, min: i.min, max: i.max } : c; }));
    return { outcome: 'OK', status: view(s) };
  },
  async setTheme(theme) { const s = load(); s.theme = theme; localStorage.setItem(KEY, JSON.stringify(s)); return view(s); },
  async record(scanId, itemId) {
    const s = load();
    const old = s.recent.find((r) => r.scanId === scanId);
    if (old) return { result: old, status: view(s) };
    if (s.today.length >= 300) throw new LimitError();
    const item = await known(itemId), rarity = item.rarity as Rarity;
    const preview = item.min !== null && !s.pro && !s.previewUsed && (rarity === 'RARE' || rarity === 'MYTHIC');
    const open = item.min === null || s.pro || preview || rarity === 'COMMON';
    const result: ScanResult = {
      scanId, itemId, title: item.title, rarity, preview, locked: !open,
      xp: s.today.includes(itemId) || new Set(s.today).size >= 20 ? 0 : XP[rarity],
      questXp: (s.today.length === 0 ? 20 : 0) + (s.today.length === 2 ? 60 : 0) + (!hasCam(s) && item.cls === 'DIGICAMS' ? 80 : 0),
      min: open ? item.min : null, max: open ? item.max : null,
    };
    s.xp += result.xp + result.questXp;
    s.previewUsed ||= preview;
    s.today.push(itemId);
    s.recent = [result, ...s.recent].slice(0, 5);
    localStorage.setItem(KEY, JSON.stringify(s));
    return { result, status: view(s) };
  },
};
