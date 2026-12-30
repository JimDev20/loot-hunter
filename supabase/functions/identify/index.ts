import { identify } from './handler.ts';
import { items } from './items.ts';

const get = (k: string) => Deno.env.get(k) ?? '';
Deno.serve((req) => identify(req, {
  supabaseUrl: get('SUPABASE_URL'), anonKey: get('SUPABASE_ANON_KEY'),
  accountId: get('CLOUDFLARE_ACCOUNT_ID'), token: get('CLOUDFLARE_AI_TOKEN'),
}, items));
