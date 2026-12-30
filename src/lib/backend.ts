export type Rarity = 'COMMON' | 'UNCOMMON' | 'RARE' | 'MYTHIC';
export type ScanResult = {
  scanId: string; itemId: string; title?: string; rarity: Rarity; xp: number; questXp: number;
  preview: boolean; locked: boolean; min: number | null; max: number | null;
};
export type Theme = 'SYSTEM_CYAN' | 'SHADOW_MONARCH';
export type Redeemed = { outcome: 'OK' | 'BAD_KEY' | 'TOO_MANY_TRIES' | 'ALREADY_PRO'; status: Status };
export type Status = {
  code: string; name: string; level: number; rank: string; xp: number; levelStart: number; levelEnd: number;
  isPro: boolean; previewUsed: boolean; theme: Theme; /** Photo AI calls left: 5 in total on the free plan, 15 a day with Pro. */ aiLeft: number;
  quests: { id: 'first' | 'digicam' | 'three'; xp: number; done: boolean }[];
  recent: ScanResult[];
};
export type Card = {
  id: string; scanId: string; title: string; rarity: Rarity; min: number | null; max: number | null;
  buy: number; sold: number | null; image: string;
  /** Came from the one free Pro preview, so its listing is free too. */
  preview: boolean;
};
export interface Backend {
  demo: boolean;
  /** Calls back with whether someone is signed in, now and on every change. */
  onSession(cb: (signedIn: boolean) => void): () => void;
  signIn(): Promise<void>;
  signOut(): Promise<void>;
  status(): Promise<Status>;
  /** Asks the photo AI. Null when it is unavailable, so the phone carries on with text alone. */
  identify(jpeg: string): Promise<{ itemId: string | null; name: string } | null>;
  record(scanId: string, itemId: string): Promise<{ result: ScanResult; status: Status }>;
  cards(): Promise<Card[]>;
  /** Safe to repeat: one scan makes one card. */
  saveCard(scanId: string, photo: Blob, buy: number): Promise<void>;
  updateCard(card: Card, next: { buy: number; sold: number | null }): Promise<void>;
  deleteCard(card: Card): Promise<void>;
  redeem(key: string): Promise<Redeemed>;
  setTheme(theme: Theme): Promise<Status>;
}

export class LimitError extends Error {}

// Without Supabase keys the build contains the demo instead, and the other way round.
export const loadBackend = (): Promise<Backend> =>
  import.meta.env.VITE_SUPABASE_URL
    ? import('./supabase').then((m) => m.backend)
    : import('./demo').then((m) => m.backend);
