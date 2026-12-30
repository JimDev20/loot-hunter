import type { LootClass } from './match';

const shop = (base: string) => (q: string) => base + encodeURIComponent(q);
export const PRICE_CHECKS: [string, (q: string) => string][] = [
  ['Carousell', shop('https://www.carousell.ph/search/')],
  ['eBay sold', shop('https://www.ebay.com/sch/i.html?LH_Sold=1&LH_Complete=1&_nkw=')],
  ['Facebook', shop('https://www.facebook.com/marketplace/search/?query=')],
];
export const GEAR_SHOPS: [string, (q: string) => string][] = [
  ['Shopee', shop('https://shopee.ph/search?keyword=')],
  ['Lazada', shop('https://www.lazada.com.ph/catalog/?q=')],
];

export const CHECKS: Record<LootClass, string[]> = {
  DIGICAMS: ['Powers on', 'Takes and saves photos', 'Flash works', 'Screen has no cracks', 'Lens is clear', 'Battery and charger included'],
  'RETRO TECH': ['Powers on', 'Buttons work', 'Sound works', 'Screen has no cracks', 'Battery contacts are clean', 'Charger or cable included'],
  APPAREL: ['No holes or tears', 'No stains', 'Zippers and buttons work', 'Tags are readable', 'Washed'],
  TOYS: ['Complete parts', 'No cracks or breaks', 'Paint and print are clean', 'Original box included'],
  BOOKS: ['Complete pages or disc', 'No writing inside', 'Spine or case is intact', 'No water damage'],
  HOME: ['No chips or cracks', 'No rust or stains', 'Works as it should', 'Complete parts', 'Maker mark is readable'],
};
const TAGS: Record<LootClass, string> = {
  DIGICAMS: '#digicam #y2kcamera #digicamph', 'RETRO TECH': '#retrotech #retrogaming #y2k', APPAREL: '#vintage #ukayfinds #thriftph',
  TOYS: '#toycollectorph #collectibles #vintagetoys', BOOKS: '#booksph #collectibles #preloved',
  HOME: '#vintagehome #preloved #thriftph',
};

/** The text to paste in a marketplace. Anything not ticked is told to the buyer, so the listing stays honest. */
export function listing(o: { title: string; note: string; cls: LootClass; price: number | null; ok: string[]; extra: string }): string {
  const open = CHECKS[o.cls].filter((c) => !o.ok.includes(c));
  const own = '#' + o.title.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g, '');
  return [
    o.title, o.note, '',
    ...(o.price ? [`Price: ₱${o.price.toLocaleString('en-US')}`, ''] : []),
    'Secondhand. Please check the photos.',
    ...(o.ok.length ? ['', 'Checked and OK:', ...CHECKS[o.cls].filter((c) => o.ok.includes(c)).map((c) => `- ${c}`)] : []),
    ...(open.length ? ['', 'Not confirmed, please ask:', ...open.map((c) => `- ${c}`)] : []),
    ...(o.extra.trim() ? ['', o.extra.trim()] : []),
    '', `${own} ${TAGS[o.cls]}`,
  ].join('\n');
}
