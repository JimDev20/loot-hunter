import { useCallback, useEffect, useRef, useState } from 'react';
import type { Backend, Card } from './lib/backend';
import { num, RARITY } from './StatusScreen';
import { Btn } from './App';
import { ListingMaker, PriceLinks } from './Listing';

const peso = (n: number) => (n < 0 ? '-₱' : '₱') + num(Math.abs(n));

export function VaultScreen({ backend, isPro, goPro, openRadar }: { backend: Backend; isPro: boolean; goPro: () => void; openRadar: () => void }) {
  const [cards, setCards] = useState<Card[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState<Card | null>(null);
  const load = useCallback(() => { setFailed(false); backend.cards().then(setCards, () => setFailed(true)); }, [backend]);
  useEffect(load, [load]);

  const spent = (cards ?? []).reduce((a, c) => a + c.buy, 0);
  const sold = (cards ?? []).reduce((a, c) => a + (c.sold ?? 0), 0);
  return (
    <div className="h-full overflow-y-auto px-[18px] pt-5 pb-6">
      <header className="flex items-baseline justify-between"><h1 className="text-[26px] font-semibold">Trophy vault</h1>
        {!!cards?.length && <span className="text-mute">{cards.length} card{cards.length === 1 ? '' : 's'}</span>}</header>
      {failed && <div className="mt-6 space-y-4"><p>Your cards did not load. Check your connection.</p><Btn quiet onClick={load}>Try again</Btn></div>}
      {!failed && !cards && <p className="mt-6 text-mute">Loading your cards</p>}
      {cards?.length === 0 && <div className="mt-6 space-y-5"><p className="text-lg text-[#c3d0dc]">Finds you keep are stored here, with what you paid and what you sold them for.</p><Btn onClick={openRadar}>Open radar</Btn></div>}
      {!!cards?.length && <>
        <section className="mt-3 mb-5"><p className="text-mute">Profit so far</p>
          <p className="text-[50px] leading-[1.05] font-bold">{peso(sold - spent)}</p>
          <p className="mt-1.5 flex gap-5"><span><span className="text-mute">Spent</span> {peso(spent)}</span><span><span className="text-mute">Sold</span> {peso(sold)}</span></p></section>
        <ul className="grid grid-cols-2 gap-3">{cards.map((c) => {
          const [label, color] = RARITY[c.rarity];
          return <li key={c.id} className="flex"><button onClick={() => setOpen(c)} className="cut flex w-full text-left focus-visible:brightness-150" style={{ '--edge': isPro && c.rarity === 'MYTHIC' ? 'var(--holo)' : color } as React.CSSProperties}><span className="flex w-full flex-col">
            <img src={c.image} alt="" loading="lazy" className="h-[124px] w-full bg-[#14203a] object-cover" />
            <span className="flex flex-1 flex-col px-3 pt-2 pb-3">
              <span className="text-sm" style={{ color }}>{label}</span><span className="leading-tight font-semibold">{c.title}</span>
              <span className="mt-auto flex justify-between pt-2 text-sm"><span className="text-mute">Paid</span><span className="font-mono">{peso(c.buy)}</span></span>
              <span className="mt-1 flex justify-between text-sm"><span className="text-mute">Sold</span><span className="font-mono">{c.sold === null ? 'Not yet' : peso(c.sold)}</span></span>
            </span></span></button></li>;
        })}</ul></>}
      {open && <Editor card={open} canList={isPro || open.preview} goPro={goPro} backend={backend} onClose={() => setOpen(null)}
        onChange={(next) => { setCards((all) => all!.flatMap((c) => (c.id !== open.id ? [c] : next ? [next] : []))); setOpen(null); }} />}
    </div>
  );
}

/** Whole pesos, or null when empty. */
export const readPeso = (s: string) => (s.trim() === '' ? null : Math.min(10_000_000, Math.round(Number(s.replace(/[^\d.]/g, '')) || 0)));

export function PesoField({ label, value, onChange, hint }: { label: string; value: string; onChange: (v: string) => void; hint?: string }) {
  return <label className="block"><span className="text-mute">{label}</span>
    <span className="mt-1 flex items-center border border-[#3a5674] bg-void px-3 focus-within:border-cyan"><span className="text-lg text-mute">₱</span>
      <input inputMode="numeric" value={value} placeholder={hint} maxLength={10} onChange={(e) => onChange(e.target.value)} className="w-full bg-transparent px-2 py-2.5 font-mono text-lg outline-none placeholder:text-[#7488a0]" /></span></label>;
}

function Editor({ card, canList, goPro, backend, onClose, onChange }: { card: Card; canList: boolean; goPro: () => void; backend: Backend; onClose: () => void; onChange: (c: Card | null) => void }) {
  const box = useRef<HTMLDialogElement>(null);
  const [buy, setBuy] = useState(String(card.buy));
  const [sold, setSold] = useState(card.sold === null ? '' : String(card.sold));
  const [state, setState] = useState<'idle' | 'busy' | 'confirm' | 'failed'>('idle');
  useEffect(() => { const d = box.current!; if (!d.open) d.showModal(); d.querySelector<HTMLElement>('#card')?.focus(); }, []);
  const [writing, setWriting] = useState(false);
  useEffect(() => { box.current?.querySelector<HTMLElement>('#card')?.focus(); }, [writing]);
  const run = async (job: () => Promise<Card | null>) => {
    setState('busy');
    try { onChange(await job()); } catch { setState('failed'); }
  };
  const save = () => run(async () => {
    const next = { buy: readPeso(buy) ?? 0, sold: readPeso(sold) };
    await backend.updateCard(card, next);
    return { ...card, ...next };
  });
  return (
    <dialog ref={box} onClose={onClose} aria-labelledby="card" className="m-auto w-[calc(100%-36px)] max-w-[420px] overflow-y-auto bg-transparent text-ink backdrop:bg-void/85">
      <div className="cut opens" style={{ '--k': '20px', '--edge': RARITY[card.rarity][1] } as React.CSSProperties}>{writing ? <ListingMaker card={card} onBack={() => setWriting(false)} /> : <form className="space-y-4 p-5" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <div><h2 id="card" tabIndex={-1} className="text-2xl leading-tight font-semibold">{card.title}</h2>
          <p className="mt-1 text-mute">{card.min === null ? 'Estimated price hidden on the free plan' : `Estimated ₱${num(card.min)} to ₱${num(card.max!)}`}</p></div>
        <PriceLinks title={card.title} />
        <Btn quiet onClick={() => (canList ? setWriting(true) : goPro())}>{canList ? 'Write a listing' : 'Write a listing with Pro'}</Btn>
        <PesoField label="What you paid" value={buy} onChange={setBuy} />
        <PesoField label="What it sold for" value={sold} onChange={setSold} hint="Not sold yet" />
        {state === 'failed' && <p role="alert">That did not save. Check your connection and try again.</p>}
        {state === 'confirm'
          ? <div className="space-y-3"><p>Delete this card and its photo? This cannot be undone.</p>
              <Btn onClick={() => void run(async () => { await backend.deleteCard(card); return null; })}>Delete card</Btn><Btn quiet onClick={() => setState('idle')}>Keep it</Btn></div>
          : <><Btn type="submit" disabled={state === 'busy'}>Save</Btn>
              <div className="flex justify-between"><button type="button" className="py-1.5 text-mute" disabled={state === 'busy'} onClick={() => setState('confirm')}>Delete</button><button type="button" className="py-1.5" onClick={() => box.current!.close()}>Close</button></div></>}
      </form>}</div>
    </dialog>
  );
}
