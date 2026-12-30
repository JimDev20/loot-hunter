import type { Backend, Rarity, Status } from './lib/backend';
import loot from './data/loot.public.json';
import { Btn } from './App';
import { ThemePicker } from './Upgrade';

const QUEST = { first: 'Scan one item', digicam: 'Scan a digicam', three: 'Scan three items' };
export const RARITY: Record<Rarity, [string, string]> = {
  COMMON: ['Common', 'var(--color-common)'], UNCOMMON: ['Uncommon', 'var(--color-uncommon)'],
  RARE: ['Rare', 'var(--color-rare)'], MYTHIC: ['Mythic', 'var(--color-mythic)'],
};
export const num = (n: number) => n.toLocaleString('en-US');
export const scansText = (n: number | null) => (n === null ? 'Unlimited scans' : `${n} scan${n === 1 ? '' : 's'} left`);

export function StatusScreen({ status: s, backend, onStatus, goPro, openRadar }: { status: Status; backend: Backend; onStatus: (s: Status) => void; goPro: () => void; openRadar: () => void }) {
  const letter = s.rank[0];
  const part = (s.xp - s.levelStart) / (s.levelEnd - s.levelStart);
  return (
    <div className="h-full overflow-y-auto px-[18px] pt-5 pb-6">
      <header className="mb-4 flex items-baseline justify-between gap-4">
        <h1 className="truncate text-[26px] font-semibold">{s.name}</h1>
        <span className="font-mono text-sm text-mute">{s.code}</span>
      </header>

      <section className="cut" style={{ '--k': '20px', '--edge': 'color-mix(in srgb, var(--color-cyan) 78%, black)' } as React.CSSProperties}><div className="p-4">
        <div className="grid grid-cols-[124px_1fr] items-center gap-4">
          <div aria-hidden className="text-center text-[168px] leading-[.86] font-bold text-cyan">{letter}</div>
          <div><p className="text-2xl font-semibold">{letter}-Rank hunter</p>{s.isPro && <p className="text-lg text-cyan">Pro</p>}<p className="text-lg text-mute">Level {s.level}</p></div>
        </div>
        <div className="mt-5 mb-2 h-2 bg-[#17243a]" role="progressbar" aria-label="Progress to next level" aria-valuenow={Math.round(part * 100)} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-full bg-cyan transition-[width] duration-500" style={{ width: `${part * 100}%` }} />
        </div>
        <div className="flex justify-between font-mono text-sm"><span>{num(s.xp)} XP</span><span className="text-mute">{num(s.levelEnd)} for level {s.level + 1}</span></div>
      </div></section>

      <section className="my-5 flex items-center justify-between gap-4 px-0.5">
        <div><h2 className="text-lg leading-tight font-semibold">{scansText(s.scansLeft)}</h2>{s.scansLeft !== null && <p className="text-[15px] text-mute">Refills at midnight</p>}</div>
        {s.scansLeft !== null && <div className="flex gap-1.5" aria-hidden>{[0, 1, 2, 3, 4].map((i) => <i key={i} className={`h-3 w-7 -skew-x-[18deg] ${i < s.scansLeft! ? 'bg-cyan' : 'bg-[#1b2a41]'}`} />)}</div>}
      </section>

      <Btn onClick={openRadar}>Open radar</Btn>
      {!s.isPro && <button onClick={goPro} className="mt-2 w-full py-2 underline underline-offset-4">Unlock Pro</button>}

      <section className="cut mt-5"><div className="px-4 pt-4 pb-1">
        <h2 className="mb-3 text-[19px] font-semibold">Daily quests</h2>
        <ul>{s.quests.map((q) => (
          <li key={q.id} className="grid grid-cols-[22px_1fr_auto] items-center gap-3 border-t border-[#1a2940] py-3">
            {q.done
              ? <svg viewBox="0 0 20 20" className="size-5 fill-none stroke-cyan" strokeWidth="3" role="img" aria-label="Done"><path d="M2 10l6 6L18 4" /></svg>
              : <span className="size-5 border-[1.5px] border-[#4a6280]" role="img" aria-label="Not done" />}
            <span className={q.done ? 'text-mute' : ''}>{QUEST[q.id]}</span><span className="font-mono text-sm">+{q.xp} XP</span>
          </li>))}</ul>
      </div></section>

      {s.recent.length > 0 && <section className="mt-7">
        <h2 className="mb-2 text-[19px] font-semibold">Recent finds</h2>
        <ul>{s.recent.map((r) => {
          const [label, color] = RARITY[r.rarity];
          return <li key={r.scanId} className="flex items-baseline justify-between gap-3 border-t border-[#1a2940] py-3">
            <span>{loot.find((i) => i.id === r.itemId)?.title ?? r.itemId}</span><span className="text-[15px]" style={{ color }}>{label}</span></li>;
        })}</ul>
      </section>}

      {s.isPro && <section className="mt-7"><h2 className="mb-3 text-[19px] font-semibold">Colours</h2><ThemePicker status={s} backend={backend} onStatus={onStatus} /></section>}

      {!backend.demo && <button onClick={() => void backend.signOut()} className="mt-7 py-2 text-mute underline underline-offset-4">Sign out</button>}
    </div>
  );
}
