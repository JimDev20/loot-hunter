import { useEffect, useRef, useState } from 'react';
import { compress } from './lib/compress';
import { PesoField, readPeso } from './VaultScreen';
import { PriceLinks } from './Listing';
import type { Backend, ScanResult } from './lib/backend';
import type { Match } from './lib/match';
import { num, RARITY } from './StatusScreen';
import { Btn } from './App';

/** Rough rate for the dollar figure only. Every stored price is in pesos. */
const PESOS_PER_DOLLAR = 58;
const usd = (php: number) => '$' + num(Math.round(php / PESOS_PER_DOLLAR));

export function Appraisal({ match, photo, result: r, levelUp, backend, goPro, onClose, onKept }: {
  backend: Backend; goPro: () => void; onKept: () => void; match: Match; photo: string; result: ScanResult; levelUp: number | null; onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = box.current!; if (!d.open) d.showModal(); d.querySelector<HTMLElement>('#find')?.focus(); }, []);
  const [paid, setPaid] = useState('');
  const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle');
  const keep = async () => {
    setState('busy');
    try { await backend.saveCard(r.scanId, await compress(photo), readPeso(paid) ?? 0); onKept(); } catch { setState('failed'); }
  };
  const [label, color] = RARITY[r.rarity];
  const xp = r.xp + r.questXp;
  return (
    <dialog ref={box} onClose={onClose} aria-labelledby="find" className="m-auto h-full max-h-none w-full max-w-[480px] overflow-y-auto bg-void text-ink backdrop:bg-void">
      <div className="flex min-h-full flex-col">
        <img src={photo} alt="Your scan" className="h-[190px] w-full object-cover" />
        <div className="relative -mt-9 px-[18px]"><div className="cut opens" style={{ '--k': '22px', '--edge': 'var(--color-cyan)' } as React.CSSProperties}><div className="p-5">
          <div className="flex justify-between text-lg"><span className="font-semibold" style={{ color }}>{label} find</span><span className="font-mono text-cyan">+{num(xp)} XP</span></div>
          <h1 id="find" tabIndex={-1} className="mt-1 text-[32px] leading-[1.1] font-semibold">{match.item.title}</h1>
          <p className="mt-1 text-mute">{match.item.note}</p>
          <p className="mt-5 text-mute">Estimated resale price</p>
          {r.locked
            ? <div className="mt-1 text-lg"><p>Hidden on the free plan. Your one free price preview is used.</p><button type="button" onClick={goPro} className="py-1.5 text-cyan underline underline-offset-4">Unlock Pro</button></div>
            : r.min === null ? <p className="mt-1 text-lg">We have no price for this model yet. Look at sold prices below.</p>
            : <p className="text-[34px] leading-tight font-semibold">₱{num(r.min)} to ₱{num(r.max!)}</p>}
          {r.min !== null && <p className="text-mute">About {usd(r.min!)} to {usd(r.max!)}</p>}
          {r.preview && <p className="mt-1 text-[15px]">This was your one free price preview. Keep the card and its listing is free too.</p>}
          <div className="mt-5"><PriceLinks title={match.item.title} /></div>
          <dl className="mt-5 space-y-2 border-t border-[#1d2d45] pt-4">
            <div className="flex justify-between gap-4"><dt className="text-mute">{match.by === 'ai' ? 'Seen by photo AI' : match.by === 'barcode' ? 'Barcode' : 'Text read'}</dt><dd className="text-right font-mono text-[15px] break-all">{match.read}</dd></div>
            {r.questXp > 0 && <div className="flex justify-between"><dt className="text-mute">Quest reward, included</dt><dd className="font-mono text-[15px]">+{r.questXp} XP</dd></div>}
            {match.item.byAge && <div className="text-mute">The rarity is a guess from its age and brand, not from sales.</div>}
            {r.xp === 0 && <div className="text-mute">No XP this time. Each item counts once a day, up to 20 items.</div>}
            {levelUp && <div className="flex justify-between text-cyan"><dt>Level up</dt><dd>Level {levelUp}</dd></div>}
          </dl>
        </div></div>
        <p className="my-4 text-[15px] text-mute">Condition, model and demand change the price. Check current listings before you buy.</p></div>
        <form className="sticky bottom-0 mt-auto space-y-3 border-t border-line bg-void px-[18px] pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))]" onSubmit={(e) => { e.preventDefault(); void keep(); }}>
          <PesoField label="Shop price" value={paid} onChange={setPaid} hint="Optional" />
          {state === 'failed' && <p role="alert">The card did not save. Check your connection and try again.</p>}
          <Btn type="submit" disabled={state === 'busy'}>{state === 'busy' ? 'Saving' : 'Keep as trophy card'}</Btn>
          <button type="button" disabled={state === 'busy'} onClick={() => box.current!.close()} className="w-full py-1.5">Discard and retake</button>
        </form>
      </div>
    </dialog>
  );
}
