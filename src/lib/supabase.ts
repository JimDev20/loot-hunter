import { createClient } from '@supabase/supabase-js';
import { LimitError, type Backend, type Card, type Redeemed, type ScanResult, type Status } from './backend';

const db = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY, { auth: { flowType: 'pkce' } });

async function rpc<T>(name: string, args?: Record<string, string>): Promise<T> {
  const { data, error } = await db.rpc(name, args).abortSignal(AbortSignal.timeout(5000));
  if (error) throw error.message.includes('DAILY_LIMIT') ? new LimitError() : new Error(error.message);
  return data as T;
}

const photos = () => db.storage.from('trophy-cards');
const check = (error: { message: string } | null) => { if (error) throw new Error(error.message); };

export const backend: Backend = {
  demo: false,
  onSession(cb) {
    const { data } = db.auth.onAuthStateChange((_e, session) => cb(!!session));
    return () => data.subscription.unsubscribe();
  },
  async signIn() {
    const { error } = await db.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + location.pathname } });
    if (error) throw error;
  },
  async signOut() { await db.auth.signOut(); },
  status: () => rpc<Status>('hunter_status'),
  async identify(jpeg) {
    const { data, error } = await db.functions.invoke('identify', { body: { image: jpeg.split(',')[1] }, signal: AbortSignal.timeout(15000) });
    return error ? null : data;
  },
  record: (scanId, itemId) => rpc<{ result: ScanResult; status: Status }>('record_scan', { p_scan_uuid: scanId, p_item_id: itemId }),
  redeem: (key) => rpc<Redeemed>('redeem_activation_key', { p_key: key }),
  setTheme: (theme) => rpc<Status>('set_theme', { p_theme: theme }),
  async cards() {
    const { data, error } = await db.from('trophy_cards').select('*').order('created_at', { ascending: false }).limit(500);
    check(error);
    if (!data?.length) return [];
    const signed = await photos().createSignedUrls(data.map((c) => c.image_url), 3600);
    return data.map((c, i): Card => ({
      id: c.id, scanId: c.scan_uuid, title: c.item_title, rarity: c.rarity, min: c.est_value_min, max: c.est_value_max,
      buy: c.buy_price, sold: c.sold_price, image: signed.data?.[i]?.signedUrl ?? '', preview: c.preview,
    }));
  },
  async saveCard(scanId, photo, buy) {
    const { data } = await db.auth.getSession();
    const up = await photos().upload(`${data.session?.user.id}/${scanId}.jpg`, photo, { contentType: 'image/jpeg' });
    // On a retry the photo may already be there.
    if (up.error && !/exists|duplicate/i.test(up.error.message)) throw up.error;
    check((await db.rpc('save_card', { p_scan_uuid: scanId, p_buy_price: buy })).error);
  },
  async updateCard(card, next) {
    check((await db.from('trophy_cards').update({ buy_price: next.buy, sold_price: next.sold }).eq('id', card.id)).error);
  },
  async deleteCard(card) {
    const { data } = await db.auth.getSession();
    // Photo first: if this fails the card is still there to try again.
    check((await photos().remove([`${data.session?.user.id}/${card.scanId}.jpg`])).error);
    check((await db.from('trophy_cards').delete().eq('id', card.id)).error);
  },
};
