// Attacks the live project as a stranger who only has the public key. Changes nothing when the rules hold.
// Run: node --env-file=.env.local tests/live-security.mjs
const url = process.env.VITE_SUPABASE_URL, key = process.env.VITE_SUPABASE_ANON_KEY;
const id = '00000000-0000-4000-8000-000000000001';
const call = async (method, path, body, type = 'application/json') => {
  const r = await fetch(url + path, { method, headers: { apikey: key, 'content-type': type, prefer: 'return=representation' }, body: body && (typeof body === 'string' ? body : JSON.stringify(body)) });
  return [r.status, (await r.text()).slice(0, 160)];
};
let bad = 0;
const blocked = async (name, ...a) => {
  const [status, text] = await call(...a);
  const ok = status >= 400 && status < 500;
  if (!ok) bad++;
  console.log(ok ? 'blocked' : 'OPEN   ', status, name, ok ? '' : text);
};
for (const t of ['hunter_profiles', 'loot_items', 'scan_log', 'trophy_cards', 'ai_usage', 'activation_keys', 'key_tries']) {
  await blocked(`read ${t}`, 'GET', `/rest/v1/${t}?select=*`);
  await blocked(`delete ${t}`, 'DELETE', `/rest/v1/${t}?created_at=neq.2000-01-01`);
}
await blocked('make myself Pro', 'PATCH', `/rest/v1/hunter_profiles?id=eq.${id}`, { is_pro: true });
await blocked('add a fake item', 'POST', '/rest/v1/loot_items', { id: 'x', loot_class: 'TOYS', title: 'x', rarity: 'COMMON', value_min: 1, value_max: 2 });
await blocked('scan without login', 'POST', '/rest/v1/rpc/record_scan', { p_scan_uuid: id, p_item_id: 'lego' });
await blocked('status without login', 'POST', '/rest/v1/rpc/hunter_status', {});
await blocked('use the AI allowance', 'POST', '/rest/v1/rpc/claim_ai_call', {});
await blocked('save a card', 'POST', '/rest/v1/rpc/save_card', { p_scan_uuid: id, p_buy_price: 1 });
await blocked('redeem a key without login', 'POST', '/rest/v1/rpc/redeem_activation_key', { p_key: 'x' });
await blocked('add my own Pro key', 'POST', '/rest/v1/activation_keys', { key_code: 'X' });
await blocked('make Pro keys', 'POST', '/rest/v1/rpc/make_keys', { p_count: 1 });
await blocked('change the theme without login', 'POST', '/rest/v1/rpc/set_theme', { p_theme: 'SYSTEM_CYAN' });
await blocked('call a private function', 'POST', '/rest/v1/rpc/touch_profile', {});
await blocked('upload a photo', 'POST', `/storage/v1/object/trophy-cards/${id}/${id}.jpg`, 'x', 'image/jpeg');
await blocked('open a photo publicly', 'GET', `/storage/v1/object/public/trophy-cards/${id}/${id}.jpg`);
await blocked('list all users', 'GET', '/auth/v1/admin/users');
const s = await (await fetch(url + '/auth/v1/settings', { headers: { apikey: key } })).json();
console.log('sign-in:', JSON.stringify({ email: s.external.email, phone: s.external.phone, anonymous: s.external.anonymous_users, google: s.external.google, signupsClosed: s.disable_signup }));
if (s.external.email || s.external.phone || s.external.anonymous_users) { bad++; console.log('OPEN    accounts can be made without Google'); }
console.log(bad ? `${bad} problem(s)` : 'all blocked');
process.exit(bad ? 1 : 0);
