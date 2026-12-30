import type { Rarity } from './backend';

/** Catalogue items have no sales data, so their rarity follows from the note: the year, or a label collectors look for. */
export function rarityByAge(note: string): Rarity {
  const year = Number(/\b(19|20)\d\d\b/.exec(note)?.[0]);
  if (note.startsWith('Highly sought')) return 'RARE';
  if (/^(Designer|Sought)/.test(note)) return 'UNCOMMON';
  return !year || year > 2012 ? 'COMMON' : year < 1990 ? 'RARE' : 'UNCOMMON';
}
