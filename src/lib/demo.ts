// Demo mode: the same rules as supabase/migrations/001_slice1.sql, kept on this device.
import loot from '../../data/loot.json';
import { LimitError, type Backend, type Card, type Rarity, type ScanResult, type Status } from './backend';

const KEY = 'loot-hunter-demo';
type Save = { xp: number; day: string; previewUsed: boolean; today: string[]; recent: ScanResult[] };
const manilaDay = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila' }).format(new Date());
const XP: Record<Rarity, number> = { COMMON: 40, UNCOMMON: 70, RARE: 120, MYTHIC: 250 };

function load(): Save {
  let s: Save = { xp: 0, day: manilaDay(), previewUsed: false, today: [], recent: [] };
  try { s = { ...s, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { /* start fresh */ }
  if (s.day !== manilaDay()) { s.day = manilaDay(); s.today = []; }
  return s;
}
const find = (id: string) => loot.find((i) => i.id === id);
const hasCam = (s: Save) => s.today.some((id) => find(id)?.cls === 'DIGICAMS');

function view(s: Save): Status {
  const level = Math.floor((1 + Math.sqrt(1 + s.xp / 12.5)) / 2);
  const rank = level >= 60 ? 'S' : level >= 40 ? 'A' : level >= 25 ? 'B' : level >= 15 ? 'C' : level >= 5 ? 'D' : 'E';
  return {
    code: 'HNT-DEMO', name: 'Demo hunter', level, rank: rank + '-RANK', xp: s.xp,
    levelStart: 50 * level * (level - 1), levelEnd: 50 * level * (level + 1),
    isPro: false, previewUsed: s.previewUsed, scansLeft: Math.max(0, 5 - s.today.length),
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
    store([{ id: scanId, scanId, title: find(r.itemId)!.title, rarity: r.rarity, min: r.min, max: r.max, buy, sold: null, image }, ...cards().filter((c) => c.id !== scanId)]);
  },
  async updateCard(card, next) { store(cards().map((c) => (c.id === card.id ? { ...c, ...next } : c))); },
  async deleteCard(card) { store(cards().filter((c) => c.id !== card.id)); },
  async identify() { return null; },
  async record(scanId, itemId) {
    const s = load();
    const old = s.recent.find((r) => r.scanId === scanId);
    if (old) return { result: old, status: view(s) };
    if (s.today.length >= 5) throw new LimitError();
    const item = find(itemId)!, rarity = item.rarity as Rarity;
    const preview = !s.previewUsed && (rarity === 'RARE' || rarity === 'MYTHIC');
    const open = preview || rarity === 'COMMON';
    const result: ScanResult = {
      scanId, itemId, rarity, preview, locked: !open,
      xp: s.today.includes(itemId) ? 0 : XP[rarity],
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
