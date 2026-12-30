import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { loadBackend, type Backend, type Status } from './lib/backend';
import { isInAppBrowser } from './lib/env';
import { StatusScreen } from './StatusScreen';
import { RadarScreen } from './RadarScreen';
import { VaultScreen } from './VaultScreen';
import { GuildScreen } from './GuildScreen';
import { Upgrade } from './Upgrade';

type Tab = 'status' | 'radar' | 'vault' | 'guild';
const ICONS: Record<Tab, ReactNode> = {
  status: <path d="M12 3l8 4v6c0 4-4 7-8 8-4-1-8-4-8-8V7z" />,
  radar: <><path d="M3 8V3h5M16 3h5v5M21 16v5h-5M8 21H3v-5" /><circle cx="12" cy="12" r="3.5" /></>,
  vault: <path d="M4 4h7v9H4zM13 4h7v9h-7zM4 17h16M4 21h16" />,
  guild: <path d="M5 21V3h14l-3 5 3 5H5" />,
};
const LABEL: Record<Tab, string> = { status: 'Status', radar: 'Radar', vault: 'Vault', guild: 'Guild' };

export function App() {
  return isInAppBrowser(navigator.userAgent) ? <InAppGate /> : <Game />;
}

function Game() {
  const [backend, setBackend] = useState<Backend | null>(null);
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [status, setStatus] = useState<Status | null>(null);
  const [error, setError] = useState(false);
  const [tab, setTab] = useState<Tab>('status');
  const [upgrading, setUpgrading] = useState(false);
  const goPro = useCallback(() => setUpgrading(true), []);
  const theme = status?.theme;
  useEffect(() => { document.documentElement.dataset.theme = theme ?? ''; }, [theme]);

  useEffect(() => { loadBackend().then(setBackend, () => setError(true)); }, []);
  useEffect(() => backend?.onSession(setSignedIn), [backend]);
  const refresh = useCallback(() => {
    if (!backend) return location.reload();
    setError(false);
    backend.status().then(setStatus, () => setError(true));
  }, [backend]);
  useEffect(() => {
    if (!signedIn) return setStatus(null);
    refresh();
    // Coming back after midnight shows the new daily quests.
    const back = () => { if (!document.hidden) refresh(); };
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, [signedIn, refresh]);

  if (error && !status) return <Center title="No connection"><p>Loot Hunter needs the internet to load your status.</p><Btn onClick={refresh}>Try again</Btn></Center>;
  if (backend && signedIn === false) return <SignIn backend={backend} />;
  if (!backend || !status) return <Center title="Loading your status" />;

  return (
    <div className="mx-auto flex h-full max-w-[480px] flex-col">
      {backend.demo && <p className="bg-[#14203a] px-4 pt-[max(.4rem,env(safe-area-inset-top))] pb-1.5 text-center text-sm">Demo mode. Progress stays on this device.</p>}
      <main className="relative min-h-0 flex-1">
        {tab === 'status'
          ? <StatusScreen status={status} backend={backend} onStatus={setStatus} goPro={goPro} openRadar={() => setTab('radar')} />
          : tab === 'radar'
            ? <RadarScreen status={status} backend={backend} onStatus={setStatus} goPro={goPro} openVault={() => setTab('vault')} />
            : tab === 'vault'
              ? <VaultScreen key={String(status.isPro)} isPro={status.isPro} goPro={goPro} backend={backend} openRadar={() => setTab('radar')} />
              : <GuildScreen />}
      </main>
      <nav aria-label="Main" className="grid grid-cols-4 border-t border-line bg-[#080e19] pb-[env(safe-area-inset-bottom)]">
        {(['status', 'radar', 'vault', 'guild'] as const).map((t) => (
          <button key={t} onClick={() => setTab(t)} aria-current={tab === t ? 'page' : undefined}
            className={`flex flex-col items-center gap-1 py-2.5 text-sm ${tab === t ? 'text-cyan' : 'text-mute'}`}>
            <svg viewBox="0 0 24 24" className="size-6 fill-none stroke-current" strokeWidth="1.7" aria-hidden>{ICONS[t]}</svg>{LABEL[t]}
          </button>
        ))}
      </nav>
      {upgrading && <Upgrade status={status} backend={backend} onStatus={setStatus} onClose={() => setUpgrading(false)} />}
    </div>
  );
}

export function Btn({ quiet, children, ...p }: { quiet?: boolean; children: ReactNode } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" {...p} className={`cut btn ${quiet ? 'btn-quiet' : ''}`}><span>{children}</span></button>;
}

function Center({ title, children }: { title: string; children?: ReactNode }) {
  return <main className="mx-auto flex min-h-full max-w-[400px] flex-col justify-center gap-5 px-6 py-10 text-lg text-[#c3d0dc]">
    <h1 className="text-3xl leading-tight font-semibold text-ink">{title}</h1>{children}</main>;
}

function SignIn({ backend }: { backend: Backend }) {
  const [failed, setFailed] = useState(false);
  return <Center title="Loot Hunter">
    <p>Scan secondhand finds, see what they resell for, and rank up as a hunter.</p>
    <Btn onClick={() => backend.signIn().catch(() => setFailed(true))}>Continue with Google</Btn>
    {failed && <p role="alert">Google sign-in did not open. Check your connection and try again.</p>}
    <p className="text-base text-mute">Scans of items on our list are free and unlimited, and you get 5 photo AI scans to try. List scans stay on your phone. Only when you choose the AI camera does your photo go to an AI service, and it is not kept there. Only finds you keep are saved, and only you can see them.</p>
    <a href="privacy.html" className="text-base underline underline-offset-4">Privacy policy</a>
  </Center>;
}

function InAppGate() {
  const [copied, setCopied] = useState<boolean | null>(null);
  const copy = () => navigator.clipboard.writeText(location.href).then(() => setCopied(true), () => setCopied(false));
  return <Center title="Open this in Chrome or Safari">
    <p>The browser inside this app blocks the camera, so the radar cannot start here. Copy the link and paste it in your phone's browser.</p>
    <Btn onClick={copy}>{copied ? 'Link copied' : 'Copy link'}</Btn>
    {copied === false && <p role="alert">Copying is blocked here. Press and hold this link: <span className="font-mono text-base break-all select-all">{location.href}</span></p>}
  </Center>;
}
