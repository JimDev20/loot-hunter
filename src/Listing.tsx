import { useMemo, useState } from 'react';
import lootData from './data/loot.public.json';
import { CHECKS, listing, PRICE_CHECKS } from './lib/listing';
import type { LootClass, LootItem } from './lib/match';
import type { Card } from './lib/backend';
import { PesoField, readPeso } from './VaultScreen';
import { Btn } from './App';

const loot = lootData as LootItem[];

export function PriceLinks({ title }: { title: string }) {
  return <div><p className="text-mute">Check current prices</p>
    <div className="mt-1.5 grid grid-cols-3 gap-2">{PRICE_CHECKS.map(([name, url]) =>
      <a key={name} href={url(title)} target="_blank" rel="noopener noreferrer" className="border border-[#3a5674] px-1 py-2.5 text-center text-[15px]">{name}</a>)}</div></div>;
}

export function ListingMaker({ card, onBack }: { card: Card; onBack: () => void }) {
  const item = useMemo(() => loot.find((i) => i.title === card.title), [card.title]);
  const cls = (item?.cls ?? 'TOYS') as LootClass;
  const [price, setPrice] = useState(card.min === null ? '' : String(Math.round((card.min + card.max!) / 200) * 100));
  const [ok, setOk] = useState<string[]>([]);
  const [extra, setExtra] = useState('');
  const [copied, setCopied] = useState<boolean | null>(null);
  const text = listing({ title: card.title, note: item?.note ?? '', cls, price: readPeso(price), ok, extra });
  const edit = (f: () => void) => { f(); setCopied(null); };
  return <div className="space-y-4 p-5">
    <h2 id="card" tabIndex={-1} className="text-2xl leading-tight font-semibold">Write a listing</h2>
    <PesoField label="Your price" value={price} onChange={(v) => edit(() => setPrice(v))} />
    <fieldset><legend className="mb-1 text-mute">Tick only what you checked yourself</legend>
      {CHECKS[cls].map((c) => <label key={c} className="flex items-center gap-3 py-1.5">
        <input type="checkbox" checked={ok.includes(c)} className="size-5 accent-[var(--color-cyan)]" onChange={(e) => edit(() => setOk(e.target.checked ? [...ok, c] : ok.filter((x) => x !== c)))} />{c}</label>)}</fieldset>
    <label className="block"><span className="text-mute">Anything else buyers should know</span>
      <textarea value={extra} maxLength={400} rows={2} placeholder="Size, colour, defects, meet-up place" onChange={(e) => edit(() => setExtra(e.target.value))} className="mt-1 w-full border border-[#3a5674] bg-void px-3 py-2 placeholder:text-[#7488a0]" /></label>
    <pre aria-label="Listing text" className="max-h-56 overflow-y-auto border border-line bg-void p-3 font-sans text-[15px] whitespace-pre-wrap select-all">{text}</pre>
    {copied === false && <p role="alert">Copying is blocked here. Press and hold the text above to copy it.</p>}
    <Btn onClick={() => navigator.clipboard.writeText(text).then(() => setCopied(true), () => setCopied(false))}>{copied ? 'Copied' : 'Copy listing'}</Btn>
    <button type="button" className="w-full py-1.5" onClick={onBack}>Back to the card</button>
  </div>;
}
