import { useEffect, useRef, useState } from 'react';
import type { Backend, Status, Theme } from './lib/backend';
import { GCASH_QR, KOFI_SHOP_URL, PRO_PRICE, SUPPORT_URL } from './config';
import { Btn } from './App';

const PERKS = ['15 photo AI scans every day, for items not on our list', 'Prices for every uncommon, rare and mythic find, earlier ones too', 'A ready-to-paste listing for any card', 'Shadow Monarch colours and holographic borders on mythic cards'];
const WRONG = {
  BAD_KEY: 'That key is not valid or was already used. Check each letter and try again.',
  TOO_MANY_TRIES: 'Too many tries today. You can try again after midnight.',
  ALREADY_PRO: 'You already have Pro. This key was not used.',
};

export function Upgrade({ status, backend, onStatus, onClose }: { status: Status; backend: Backend; onStatus: (s: Status) => void; onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null);
  const [key, setKey] = useState('');
  const [state, setState] = useState<'idle' | 'busy' | 'awake'>('idle');
  const [problem, setProblem] = useState('');
  useEffect(() => { const d = box.current!; if (!d.open) d.showModal(); }, []);
  useEffect(() => { box.current?.querySelector<HTMLElement>('h1')?.focus(); }, [state === 'awake']);

  const redeem = async () => {
    setState('busy'); setProblem('');
    try {
      const { outcome, status: next } = await backend.redeem(key);
      onStatus(next);
      if (outcome === 'OK') return setState('awake');
      setProblem(WRONG[outcome]);
    } catch { setProblem('The key could not be checked. Check your connection and try again. Your key is safe.'); }
    setState('idle');
  };
  const close = () => box.current!.close();

  return <dialog ref={box} onClose={onClose} aria-labelledby="pro" className="m-auto h-full max-h-none w-full max-w-[480px] overflow-y-auto bg-void text-ink backdrop:bg-void">
    {state === 'awake'
      ? <div className="awaken flex min-h-full flex-col justify-center px-6 py-10">
          <div aria-hidden className="awaken-mark mx-auto mb-8 text-[230px] leading-[.8] font-bold text-cyan">S</div>
          <h1 id="pro" tabIndex={-1} className="text-center text-[38px] leading-tight font-semibold">System awakening</h1>
          <p className="mt-3 mb-8 text-center text-lg text-[#c3d0dc]">Pro is unlocked on this account for good. Your hidden prices are open now.</p>
          <ThemePicker status={status} backend={backend} onStatus={onStatus} />
          <div className="mt-6"><Btn onClick={close}>Start hunting</Btn></div>
        </div>
      : <div className="space-y-6 px-[18px] pt-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
          <header><h1 id="pro" tabIndex={-1} className="text-[34px] leading-tight font-semibold">Hunt without limits</h1>
            <p className="mt-1 text-lg text-mute">{PRO_PRICE} once. No monthly fee.</p></header>
          <ul className="border-b border-line">{PERKS.map((p) => <li key={p} className="border-t border-line py-3 text-lg leading-snug">{p}</li>)}</ul>

          <section className="space-y-3"><h2 className="text-[19px] font-semibold">Get a key</h2>
            {KOFI_SHOP_URL && <a href={KOFI_SHOP_URL} target="_blank" rel="noopener noreferrer" className="cut btn text-center"><span>Buy a key on Ko-fi</span></a>}
            {GCASH_QR && <div className="space-y-3"><p>Or pay {PRO_PRICE} with GCash. Send the receipt with your Hunter ID <strong className="font-mono">{status.code}</strong>, and the key is sent back by hand.</p>
              <img src={import.meta.env.BASE_URL + GCASH_QR} alt="GCash QR code" className="mx-auto w-56 bg-white p-2" /></div>}
            {SUPPORT_URL && <a href={SUPPORT_URL} target="_blank" rel="noopener noreferrer" className="block py-1.5 underline underline-offset-4">Message us for help</a>}
            {!KOFI_SHOP_URL && !GCASH_QR && <p className="text-[#c3d0dc]">Keys are not on sale yet. If you were given one, enter it below.</p>}
          </section>

          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void redeem(); }}>
            <label className="block"><span className="text-[19px] font-semibold">Verify soul key</span>
              <input value={key} maxLength={30} autoCapitalize="characters" autoComplete="off" spellCheck={false} placeholder="SRANK-XXXXXX-XXXXXX" onChange={(e) => { setKey(e.target.value); setProblem(''); }}
                className="mt-2 w-full border border-[#3a5674] bg-void px-3 py-3 font-mono text-lg uppercase placeholder:text-[#7488a0]" /></label>
            {problem && <p role="alert">{problem}</p>}
            <Btn type="submit" disabled={state === 'busy' || key.trim().length < 6}>{state === 'busy' ? 'Checking the key' : 'Unlock Pro'}</Btn>
          </form>
          <button type="button" onClick={close} className="w-full py-1.5">Not now</button>
        </div>}
  </dialog>;
}

export function ThemePicker({ status, backend, onStatus }: { status: Status; backend: Backend; onStatus: (s: Status) => void }) {
  const [failed, setFailed] = useState(false);
  const pick = (t: Theme) => { setFailed(false); backend.setTheme(t).then(onStatus, () => setFailed(true)); };
  return <div role="group" aria-label="Colours"><div className="grid grid-cols-2 gap-2">
    {([['SYSTEM_CYAN', 'System cyan', '#00E5FF', '#00B4CC'], ['SHADOW_MONARCH', 'Shadow Monarch', '#FF5470', '#8B5CF6']] as const).map(([id, name, a, b]) =>
      <button key={id} type="button" aria-pressed={status.theme === id} onClick={() => pick(id)} className={`flex items-center gap-2.5 border px-3 py-3 text-left text-[15px] ${status.theme === id ? 'border-cyan' : 'border-[#3a5674]'}`}>
        <i aria-hidden className="size-5 shrink-0" style={{ background: `linear-gradient(135deg, ${a} 50%, ${b} 50%)` }} />{name}</button>)}</div>
    {failed && <p role="alert" className="mt-2">The colours did not change. Check your connection.</p>}</div>;
}
