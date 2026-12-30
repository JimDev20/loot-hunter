import { useEffect, useRef, useState } from 'react';
import { LimitError, type Backend, type ScanResult, type Status } from './lib/backend';
import { cropRect, type Rect } from './lib/crop';
import { indexCatalog, matchBarcode, matchCatalog, matchText, type Catalog, type CatalogRow, type LootClass, type Match } from './lib/match';
import { cut, getWorker, readBarcode, readText, wipe, type Source } from './lib/ocr';
import lootData from './data/loot.public.json';
import type { LootItem } from './lib/match';
import { useCamera } from './useCamera';
import { Appraisal } from './Appraisal';
import { Btn } from './App';
import { aiText } from './StatusScreen';

const loot = lootData as LootItem[];
let catalog: Promise<Catalog> | undefined;
/** Large, so it loads after the camera opens. Without it the short list still works. */
const loadCatalog = () => (catalog ??= import('./data/catalog.json').then((m) => indexCatalog(m.default as CatalogRow[]))
  .catch((e) => { catalog = undefined; throw e; }));
const FILTERS: [('ALL' | LootClass), string][] = [['ALL', 'All'], ['DIGICAMS', 'Digicams'], ['RETRO TECH', 'Retro tech'], ['APPAREL', 'Apparel'], ['TOYS', 'Toys and cards'], ['BOOKS', 'Books, music and games'], ['HOME', 'Home and tools']];
const STEPS = ['Cropping the frame', 'Reading the item', 'Appraising rarity'];
const aiCount = (n: number) => `${n} left`;

type Phase =
  | { at: 'aim' }
  | { at: 'working'; step: number; ai?: boolean }
  | { at: 'nomatch'; read: string; photo: string }
  | { at: 'aimiss'; name: string; answered: boolean }
  | { at: 'failed' }
  | { at: 'limit' }
  | { at: 'weak'; scanId: string; match: Match; photo: string }
  | { at: 'done'; match: Match; photo: string; result: ScanResult; levelUp: number | null };

export function RadarScreen({ status, backend, onStatus, goPro, openVault }: { status: Status; backend: Backend; goPro: () => void; onStatus: (s: Status) => void; openVault: () => void }) {
  const cam = useCamera();
  const view = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const busy = useRef(false);
  const [filter, setFilter] = useState<(typeof FILTERS)[number][0]>('ALL');
  const [phase, setPhase] = useState<Phase>({ at: 'aim' });
  const [useAi, setUseAi] = useState(false);
  const outOfAi = useAi && status.aiLeft === 0;

  // Load the reader early so the first capture does not wait for it.
  useEffect(() => { getWorker().catch(() => {}); loadCatalog().catch(() => {}); }, []);

  /** The list camera never calls the AI. The AI camera reads once first, so an item on the list costs nothing. */
  async function scan(src: Source, r: Rect) {
    if (busy.current || outOfAi) return;
    busy.current = true;
    const canvases: HTMLCanvasElement[] = [];
    const keep = (c: HTMLCanvasElement) => (canvases.push(c), c);
    try {
      setPhase({ at: 'working', step: 0 });
      const ink = keep(cut(src, r, 1200, true));
      const photo = keep(cut(src, r, 768, false)).toDataURL('image/jpeg', 0.8);
      setPhase({ at: 'working', step: 1 });
      const names = await loadCatalog().catch(() => null);
      let match: Match | null = null, maybe: Match | null = null, read = '';
      const code = await readBarcode(ink);
      if (code) match = matchBarcode(code, loot, filter);
      for (const tilt of useAi ? [0] : [0, 8, -8, 16, -16]) { // handheld shots are rarely level
        if (match) break;
        const text = await readText(tilt ? keep(cut(src, r, 1200, true, tilt)) : ink);
        const listed = matchText(text, loot, filter);
        const found = listed?.sure || !names ? listed : matchCatalog(text, names, filter) ?? listed;
        read ||= text.replace(/\s+/g, ' ').trim().slice(0, 60);
        if (found?.sure) match = found;
        else maybe ??= found;
      }
      if (match) return await finish(match, photo);
      if (useAi) return await askAi(photo);
      if (maybe) return await finish(maybe, photo);
      setPhase({ at: 'nomatch', read: read || code || '', photo });
    } catch {
      setPhase({ at: 'failed' });
    } finally {
      canvases.forEach(wipe);
      busy.current = false;
    }
  }

  const finish = (match: Match, photo: string) => {
    setPhase({ at: 'working', step: 2 });
    return record(crypto.randomUUID(), match, photo);
  };

  async function askAi(photo: string) {
    setPhase({ at: 'working', step: 1, ai: true });
    const seen = await backend.identify(photo).catch(() => null);
    const item = loot.find((i) => i.id === seen?.itemId);
    const names = !item && seen?.name ? await loadCatalog().catch(() => null) : null;
    const other = names && matchCatalog(seen!.name, names, 'ALL', true);
    const match: Match | null = item ? { item, read: seen!.name, sure: true, by: 'ai' } : other ? { ...other, by: 'ai' } : null;
    if (match) return finish(match, photo);
    backend.status().then(onStatus, () => {});
    setPhase({ at: 'aimiss', name: seen?.name ?? '', answered: !!seen });
  }

  /** From the "no match" note: the same picture, now with the AI, because the hunter chose it. */
  function tryAi(photo: string) {
    if (busy.current) return;
    busy.current = true;
    setUseAi(true);
    askAi(photo).catch(() => setPhase({ at: 'failed' })).finally(() => { busy.current = false; });
  }

  /** A retry sends the same scanId, so the server never counts it twice. */
  async function record(scanId: string, match: Match, photo: string) {
    try {
      const { result, status: next } = await backend.record(scanId, match.item.id);
      setPhase({ at: 'done', match, photo, result, levelUp: next.level > status.level ? next.level : null });
      onStatus(next);
    } catch (e) {
      if (e instanceof LimitError) setPhase({ at: 'limit' });
      else setPhase({ at: 'weak', scanId, match, photo });
    }
  }

  function capture() {
    const v = cam.video.current, box = view.current?.getBoundingClientRect(), f = frame.current?.getBoundingClientRect();
    if (!v?.videoWidth || !box || !f) return;
    v.pause();
    void scan(v, cropRect({ w: v.videoWidth, h: v.videoHeight }, { w: box.width, h: box.height },
      { x: f.x - box.x, y: f.y - box.y, w: f.width, h: f.height }, cam.digitalZoom));
  }

  function fromPhoto(file: File | undefined) {
    if (!file) return;
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => scan(img, { x: 0, y: 0, w: img.naturalWidth, h: img.naturalHeight }).finally(() => URL.revokeObjectURL(url));
    img.onerror = () => { URL.revokeObjectURL(url); setPhase({ at: 'failed' }); };
    img.src = url;
  }

  function reset() {
    setPhase({ at: 'aim' });
    if (cam.video.current?.srcObject) cam.video.current.play().catch(() => {});
  }

  const live = cam.state === 'live';
  const working = phase.at === 'working';
  return (
    <div className="flex h-full flex-col">
      <div ref={view} className="relative min-h-0 flex-1 overflow-hidden bg-[#0a101b]">
        <video ref={cam.video} playsInline muted className="absolute inset-0 h-full w-full object-cover" style={{ transform: `scale(${cam.digitalZoom})` }} />
        <div className="absolute inset-0 bg-gradient-to-b from-void/85 to-transparent to-30%" />

        <div className="relative z-10 pt-4">
          <div className="flex items-baseline justify-between px-[18px]"><h1 className="text-[26px] font-semibold">Hunter radar</h1><p>{useAi ? aiText(status.aiLeft) : 'Unlimited scans'}</p></div>
          <div role="group" aria-label="Category" className="mt-3 flex gap-2 overflow-x-auto px-[18px] pb-2 [scrollbar-width:none]">
            {FILTERS.map(([id, label]) => (
              <button key={id} aria-pressed={filter === id} disabled={working} onClick={() => setFilter(id)}
                className={`shrink-0 border px-3 py-2 text-[15px] ${filter === id ? 'border-cyan bg-cyan font-semibold text-[#04141a]' : 'border-[#38506d] bg-panel/90'}`}>{label}</button>
            ))}
          </div>
        </div>

        {live && <>
          <div ref={frame} className="absolute inset-x-6 top-[34%] h-[36%] max-h-[250px] shadow-[0_0_0_900px_#060a1259]">
            {['left-0 top-0 border-l-[3px] border-t-[3px]', 'right-0 top-0 border-r-[3px] border-t-[3px]', 'left-0 bottom-0 border-l-[3px] border-b-[3px]', 'right-0 bottom-0 border-r-[3px] border-b-[3px]']
              .map((c) => <i key={c} className={`absolute size-10 border-cyan ${c}`} />)}
          </div>
          {phase.at === 'aim' && <div className="absolute inset-x-6 bottom-4 text-center">{outOfAi
            ? <><p>{status.isPro ? 'Your AI scans for today are used.' : 'Your 5 free AI scans are used. Pro gives 15 a day.'}</p>{!status.isPro && <button onClick={goPro} className="py-1.5 text-cyan underline underline-offset-4">Unlock Pro</button>}</>
            : <p>{useAi ? 'Show the whole item. The AI looks at your photo.' : 'Fill the frame with the model name, tag or barcode'}</p>}</div>}
        </>}
        {!live && phase.at === 'aim' && <div className="absolute inset-x-6 top-[34%] space-y-4 text-center">
          {cam.state === 'starting' ? <p>Starting the camera</p> : <>
            <p>{cam.state === 'denied' ? 'Camera access is off. Allow it in your browser settings, or use a photo instead.' : 'No camera found. You can use a photo instead.'}</p>
            <Btn quiet onClick={cam.retry}>Try the camera again</Btn></>}
        </div>}

        <div aria-live="polite" className="absolute inset-x-[18px] bottom-4 z-20">
          {working && <div className="cut opens"><div className="p-4">
            <p className="mb-3 text-lg font-semibold">{phase.ai ? 'The AI is looking at your photo' : STEPS[phase.step]}</p>
            <div className="grid grid-cols-3 gap-1.5">{STEPS.map((s, i) => <i key={s} className={`h-2 ${i <= phase.step ? 'bg-cyan' : 'bg-[#1b2a41]'}`} />)}</div>
          </div></div>}
          {phase.at === 'nomatch' && (status.aiLeft > 0
            ? <Notice title="Not on our list" action={`Ask the AI, ${aiCount(status.aiLeft)}`} onAction={() => tryAi(phase.photo)} cancel={reset} cancelText="Try again without AI">
                <Read text={phase.read} />The AI can look at this photo and uses one AI scan if it finds a name. Or move closer to the model name and try again.</Notice>
            : <Notice title="Not on our list" action="Try again" onAction={reset}><Read text={phase.read} />Move closer to the model name and hold still.</Notice>)}
          {phase.at === 'aimiss' && <Notice title={phase.answered ? 'No match found' : 'The AI did not answer'} action="Try again" onAction={reset}>
            {phase.name ? `This looks like ${phase.name}, which is not on our list yet.` : phase.answered ? 'The AI could not tell what this is. No AI scan was used. Try more light and show the whole item.' : 'It may be busy or the connection is weak. List scans still work.'}</Notice>}
          {phase.at === 'failed' && <Notice title="The scan did not finish" action="Try again" onAction={reset}>Something went wrong while reading the picture.</Notice>}
          {phase.at === 'limit' && <Notice title="That is a lot of scans" action="Close" onAction={reset}>This account reached 300 scans today. You can scan again after midnight, Manila time.</Notice>}
          {phase.at === 'weak' && <Notice title="Weak signal" action="Send it again" onAction={() => {
            if (busy.current) return;
            busy.current = true;
            setPhase({ at: 'working', step: 2 });
            void record(phase.scanId, phase.match, phase.photo).finally(() => { busy.current = false; });
          }} cancel={reset}>The item was read as {phase.match.item.title}, but the appraisal did not load.</Notice>}
        </div>
      </div>

      <div role="group" aria-label="Camera" className="mx-[18px] mt-3 grid shrink-0 grid-cols-2 border border-line">
        {([[false, 'List scan', 'Unlimited'], [true, 'AI camera', aiCount(status.aiLeft)]] as const).map(([ai, name, note]) => (
          <button key={name} aria-pressed={useAi === ai} disabled={working} onClick={() => { setUseAi(ai); if (phase.at !== 'aim') reset(); }}
            className={`flex items-baseline justify-center gap-2 px-1 py-2.5 ${useAi === ai ? 'bg-cyan text-[#04141a]' : ''}`}><span className="font-semibold">{name}</span><span className={`text-sm ${useAi === ai ? '' : 'text-mute'}`}>{note}</span></button>))}
      </div>

      <div className="grid h-[118px] shrink-0 grid-cols-[1fr_84px_1fr] items-center gap-3 px-[18px] text-center">
        {live && cam.hasTorch
          ? <button aria-pressed={cam.torch} onClick={() => cam.setTorch(!cam.torch)} className={`justify-self-center p-2 text-[15px] ${cam.torch ? 'text-cyan' : ''}`}>
              <svg viewBox="0 0 24 24" className="mx-auto mb-1 size-6 fill-none stroke-current" strokeWidth="1.6" aria-hidden><path d="M7 3h10v4l-3 4v10h-4V11L7 7zM7 7h10" /></svg>{cam.torch ? 'Light on' : 'Light off'}</button>
          : <label className={`justify-self-center p-2 text-[15px] focus-within:outline-2 ${working || outOfAi ? 'pointer-events-none opacity-50' : 'cursor-pointer'}`}>
              <svg viewBox="0 0 24 24" className="mx-auto mb-1 size-6 fill-none stroke-current" strokeWidth="1.6" aria-hidden><path d="M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 5" /></svg>Use a photo
              <input type="file" accept="image/*" className="sr-only" disabled={working || outOfAi} onChange={(e) => { fromPhoto(e.target.files?.[0]); e.target.value = ''; }} /></label>}
        <button aria-label={useAi ? 'Capture for the AI' : 'Capture and appraise'} onClick={capture} disabled={!live || phase.at !== 'aim' || outOfAi}
          className="size-[84px] rounded-full border-[3px] border-cyan p-1.5 disabled:border-[#2b3f59] disabled:opacity-50 [&:active>i]:scale-90"><i className="flex size-full items-center justify-center rounded-full bg-[#eaf6fa] text-2xl font-bold text-[#04141a] not-italic transition-transform">{useAi && 'AI'}</i></button>
        <label className={live ? '' : 'invisible'}><span className="font-mono text-lg">{cam.zoom.toFixed(1)}x</span>
          <input type="range" min="1" max="3" step="0.1" value={cam.zoom} disabled={working} aria-label="Zoom" onChange={(e) => cam.setZoom(+e.target.value)} /></label>
      </div>

      {phase.at === 'done' && <Appraisal {...phase} result={status.recent.find((r) => r.scanId === phase.result.scanId) ?? phase.result} backend={backend} goPro={goPro} onClose={reset} onKept={openVault} />}
    </div>
  );
}

const Read = ({ text }: { text: string }) => (text ? <>It read <span className="font-mono text-sm break-words">{text}</span>. </> : <>It could not read any text. </>);

function Notice({ title, children, action, onAction, cancel, cancelText = 'Discard' }: { title: string; children: React.ReactNode; action: string; onAction: () => void; cancel?: () => void; cancelText?: string }) {
  return <div className="cut opens" style={{ '--edge': '#4a6280' } as React.CSSProperties}><div className="space-y-3 p-4">
    <h2 className="text-xl font-semibold">{title}</h2><p className="text-[#c3d0dc]">{children}</p>
    <Btn onClick={onAction}>{action}</Btn>{cancel && <button onClick={cancel} className="w-full py-1.5">{cancelText}</button>}
  </div></div>;
}
