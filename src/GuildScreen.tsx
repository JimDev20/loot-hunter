import { useEffect, useState } from 'react';
import gear from './data/gear.json';
import { GEAR_SHOPS } from './lib/listing';

type Bounty = { item: string; budget?: string; note?: string; by: string; url: string };
const TABS = [['manual', 'Field manual'], ['bounties', 'Bounties'], ['gear', 'Gear']] as const;
const MANUAL: [string, string[]][] = [
  ['Scan it right', ['Fill the frame with the model name, neck tag or barcode. Hold still until the picture freezes.', 'In a dark shop, turn the light on. For small print, zoom to 2x and step back a little.', 'If nothing matches, try the back or the bottom of the item.']],
  ['Before you pay', ['Open the price links on the result and look at sold prices, not asking prices.', 'Take away repairs, shipping and selling fees. What is left is your profit.', 'Test it in the shop: batteries in, power on, every button. Open zippers and look at the seams.']],
  ['Where the names hide', ['Cameras: the front, the lens ring and the sticker underneath.', 'Players and handhelds: the back cover, such as AGB-001 or A1019.', 'Clothes: the neck tag, the care label and the waist stamp.', 'Toys: under the foot or on the back. Books and games: the barcode and the first pages.']],
  ['Sell without trouble', ['Say every defect. Honest photos bring fewer returns.', 'Meet in a public place, and count the payment before handing the item over.', 'Do not sell fakes. If you are not sure it is original, do not list it as original.']],
  ['Ranks', ['Common finds give 40 XP, uncommon 70, rare 120 and mythic 250. The same item counts once a day.', 'D-Rank starts at level 5, C at 15, B at 25, A at 40 and S at 60.', 'Up to 20 different items a day give XP. Scans of items on our list are unlimited.', 'The AI camera is for items that are not on our list. You choose when to use it. Free hunters get 5 AI scans in total, Pro gets 15 a day.']],
];
const link = 'border border-[#3a5674] px-4 py-2 text-[15px]';

export function GuildScreen() {
  const [tab, setTab] = useState<(typeof TABS)[number][0]>('manual');
  return <div className="h-full overflow-y-auto px-[18px] pt-5 pb-6">
    <h1 className="text-[26px] font-semibold">Guild</h1>
    <div role="group" aria-label="Guild sections" className="mt-3 mb-5 grid grid-cols-3 border border-line">
      {TABS.map(([id, name]) => <button key={id} aria-pressed={tab === id} onClick={() => setTab(id)} className={`px-1 py-2.5 text-[15px] ${tab === id ? 'bg-cyan font-semibold text-[#04141a]' : ''}`}>{name}</button>)}</div>
    {tab === 'manual' && MANUAL.map(([title, lines], n) => <details key={title} open={n === 0} className="border-t border-line py-3">
      <summary className="text-[19px] font-semibold">{title}</summary>{lines.map((l) => <p key={l} className="mt-2.5 text-[#c3d0dc]">{l}</p>)}</details>)}
    {tab === 'bounties' && <Bounties />}
    {tab === 'gear' && <><p className="mb-4 text-[#c3d0dc]">Tools that help you test, clean and ship finds. The links open a plain search in each shop.</p>
      <ul>{gear.map((g) => <li key={g.name} className="border-t border-line py-4"><h2 className="text-lg leading-tight font-semibold">{g.name}</h2><p className="mt-1 mb-3 text-mute">{g.why}</p>
        <div className="flex gap-2">{GEAR_SHOPS.map(([name, url]) => <a key={name} href={url(g.search)} target="_blank" rel="noopener noreferrer" aria-label={`${g.name} on ${name}`} className={link}>{name}</a>)}</div></li>)}</ul></>}
  </div>;
}

function Bounties() {
  const [list, setList] = useState<Bounty[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    fetch(import.meta.env.BASE_URL + 'bounties.json').then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((all: Bounty[]) => setList(all.filter((b) => b.item && /^https:\/\//.test(b.url))), () => setFailed(true));
  }, []);
  if (failed) return <p>The bounties did not load. Check your connection.</p>;
  if (!list) return <p className="text-mute">Loading bounties</p>;
  if (!list.length) return <p className="text-lg text-[#c3d0dc]">No collector requests right now. When someone is looking for an item, it shows up here with a link to them.</p>;
  return <><p className="mb-4 text-[#c3d0dc]">You deal with the buyer directly. Loot Hunter does not hold money or check buyers.</p>
    <ul>{list.map((b) => <li key={b.item + b.url} className="border-t border-line py-4"><h2 className="text-lg leading-tight font-semibold">{b.item}</h2>
      {b.budget && <p className="mt-1 font-mono text-[15px]">{b.budget}</p>}{b.note && <p className="mt-1 text-mute">{b.note}</p>}
      <a href={b.url} target="_blank" rel="noopener noreferrer" className={`mt-3 inline-block ${link}`}>Message {b.by}</a></li>)}</ul></>;
}
