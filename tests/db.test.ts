import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const A = '00000000-0000-4000-8000-00000000000a', B = '00000000-0000-4000-8000-00000000000b';
const uuid = (n: number) => `10000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const db = new PGlite();
await db.exec(`create role anon; create role authenticated; create schema auth;
  create table auth.users (id uuid primary key, raw_user_meta_data jsonb);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  grant usage on schema auth, public to anon, authenticated;
  insert into auth.users values ('${A}', '{"full_name":"Test A"}'), ('${B}', '{}');`);
await db.exec(readFileSync('supabase/migrations/001_slice1.sql', 'utf8'));
await db.exec(readFileSync('supabase/migrations/002_ai.sql', 'utf8'));
await db.exec(`create schema storage; grant usage on schema storage to authenticated;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (bucket_id text, name text); alter table storage.objects enable row level security;
  grant select, insert, delete on storage.objects to authenticated;`);
await db.exec(readFileSync('supabase/migrations/003_vault.sql', 'utf8'));
await db.exec(readFileSync('supabase/migrations/004_pro.sql', 'utf8'));
await db.exec(readFileSync('supabase/migrations/005_catalog.sql', 'utf8'));
await db.exec(readFileSync('supabase/migrations/006_ai_count.sql', 'utf8'));
await db.exec(readFileSync('supabase/seed.sql', 'utf8'));
await db.exec(`insert into public.loot_items (id, loot_class, title, rarity) values ('q1234567', 'RETRO TECH', 'Test Phone 9', 'UNCOMMON')`);
const as = (id: string, role = 'authenticated') => db.exec(`reset role; set test.uid = '${id}'; set role ${role};`);
const admin = (sql: string) => db.exec(`reset role; ${sql}; set role authenticated;`);
const status = async () => (await db.query<any>('select public.hunter_status() s')).rows[0].s;
const scan = async (n: number, item: string) => (await db.query<any>('select public.record_scan($1,$2) r', [uuid(n), item])).rows[0].r;

test('scan rules', async () => {
  await as(A);
  let s = await status();
  assert.match(s.code, /^HNT-[A-Z2-9]{4}$/);
  assert.deepEqual([s.name, s.level, s.rank, s.aiLeft], ['Test A', 1, 'E-RANK', 5]);

  let r = await scan(1, 'canon-ixus');
  assert.deepEqual([r.result.preview, r.result.min, r.result.xp, r.result.questXp], [true, 3200, 120, 100]);
  assert.deepEqual([r.status.aiLeft, r.status.xp, r.status.level], [5, 220, 2], 'a list scan uses no AI');

  r = await scan(1, 'canon-ixus');
  assert.equal(r.status.xp, 220, 'a repeated scan_uuid counts once');

  await assert.rejects(scan(2, 'nope'), /UNKNOWN_ITEM/);

  r = await scan(3, 'gba-sp');
  assert.deepEqual([r.result.locked, r.result.min, r.result.max], [true, null, null], 'the preview works once');
  r = await scan(4, 'lego');
  assert.deepEqual([r.result.locked, r.result.questXp], [false, 60]);
  assert.equal((await scan(5, 'lego')).result.xp, 0, 'same item gives XP once a day');
  for (let i = 200; i < 220; i++) await scan(i, 'lego');

  r = await scan(6, 'q1234567');
  assert.deepEqual([r.result.title, r.result.locked, r.result.min, r.result.rarity], ['Test Phone 9', false, null, 'UNCOMMON'], 'no price is shown as no price, not as a locked one');

  const many = (await admin(`select id from public.loot_items where value_min is not null order by id desc limit 30`))[1]!.rows.map((x: any) => x.id);
  const xp: number[] = [];
  await as(A);
  for (const [i, id] of many.entries()) xp.push((await scan(100 + i, id)).result.xp);
  assert.equal(xp.at(-1), 0, '20 items a day give XP');
  await admin(`insert into public.scan_log (scan_uuid, user_id, item_id, scan_date, result) select gen_random_uuid(), '${A}', 'lego', p.last_scan_date, '{}' from public.hunter_profiles p, generate_series(1, 300) where p.id = '${A}'`);
  await as(A);
  await assert.rejects(scan(7, 'lego'), /DAILY_LIMIT/, 'a script is stopped');

  await admin(`update public.hunter_profiles set last_scan_date = last_scan_date - 1 where id = '${A}'; update public.scan_log set scan_date = scan_date - 1`);
  s = await status();
  assert.equal(s.quests[0].done, false, 'quests start again on a new Manila day');

  await admin(`update public.hunter_profiles set is_pro = true, scans_today = 99 where id = '${A}'`);
  r = await scan(8, 'gba-sp');
  assert.deepEqual([r.status.aiLeft, r.result.min], [15, 4000]);
});

test('levels and ranks', async () => {
  await db.exec('reset role');
  const l = await db.query<any>(`select x, private.level_for(x) l, private.rank_for(private.level_for(x)) r from unnest(array[0,99,100,299,300,999,1000,10499,10500,177000]) x`);
  assert.deepEqual(l.rows.map((r) => [r.l, r.r[0]]), [[1,'E'],[1,'E'],[2,'E'],[2,'E'],[3,'E'],[4,'E'],[5,'D'],[14,'D'],[15,'C'],[60,'S']]);
});

test('browsers cannot cheat', async () => {
  await as(B);
  assert.equal((await status()).name, 'Hunter');
  assert.equal((await db.query('select * from public.hunter_profiles')).rows.length, 1);
  assert.equal((await db.query('select * from public.scan_log')).rows.length, 0);
  await assert.rejects(scan(1, 'lego'), /BAD_SCAN/);
  for (const sql of ['update public.hunter_profiles set is_pro = true', 'select * from public.loot_items',
    `insert into public.scan_log values ('${uuid(9)}','${B}','lego',now(),'{}')`, 'select private.touch_profile()'])
    await assert.rejects(db.query(sql), /permission denied/, sql);
  await as('', 'anon');
  await assert.rejects(status(), /permission denied/);
});

test('photo AI allowance', async () => {
  const claim = async () => (await db.query<any>('select public.claim_ai_call() ok')).rows[0].ok;
  await as(B);
  const answered = () => db.query('select public.count_ai_answer()');
  assert.deepEqual([await claim(), (await status()).aiLeft], [true, 5], 'a failed AI call is not counted');
  for (let i = 0; i < 5; i++) { assert.equal(await claim(), true); await answered(); }
  assert.equal(await claim(), false, '5 in total on the free plan');
  await admin(`update public.ai_usage set day = day - 1; update public.hunter_profiles set last_scan_date = last_scan_date - 1`);
  await as(B);
  assert.deepEqual([await claim(), (await status()).aiLeft], [false, 0], 'the free ones do not come back the next day');
  await assert.rejects(db.query('update public.hunter_profiles set ai_free_used = 0'), /permission denied/);
  await as(A); // Pro
  for (let i = 0; i < 15; i++) assert.equal(await claim(), true);
  assert.deepEqual([await claim(), (await status()).aiLeft], [false, 0], '15 a day with Pro');
  await admin(`update public.ai_usage set calls = 0; insert into public.ai_usage values ((now() at time zone 'UTC')::date, '${B}', 300)`);
  await as(A);
  assert.equal(await claim(), false, '300 a day for everyone');
  await assert.rejects(db.query('update public.ai_usage set calls = 0'), /permission denied/);
});

test('trophy cards', async () => {
  const save = async (n: number, buy: number) => (await db.query<any>('select * from public.save_card($1,$2)', [uuid(n), buy])).rows[0];
  const put = (path: string) => db.query(`insert into storage.objects values ('trophy-cards', $1)`, [path]);
  await as(A);
  await put(`${A}/${uuid(1)}.jpg`);
  await assert.rejects(put(`${A}/random.jpg`), /row-level security/, 'photos need a scan');
  const card = await save(1, 350);
  assert.deepEqual([card.item_title, card.rarity, card.est_value_min, card.image_url], ['Canon IXUS', 'RARE', 3200, `${A}/${uuid(1)}.jpg`]);
  assert.equal((await save(1, 400)).id, card.id, 'a retry does not make a second card');
  assert.equal((await save(3, 10)).est_value_min, null, 'a hidden price stays hidden on the card');
  await db.query('update public.trophy_cards set sold_price = 3500 where id = $1', [card.id]);
  await assert.rejects(db.query(`update public.trophy_cards set rarity = 'MYTHIC'`), /permission denied/);
  await assert.rejects(db.query('update public.trophy_cards set buy_price = -1'), /check constraint/);

  await as(B);
  assert.equal((await db.query('select * from public.trophy_cards')).rows.length, 0);
  assert.equal((await db.query('select * from storage.objects')).rows.length, 0);
  assert.equal((await db.query('delete from public.trophy_cards')).affectedRows, 0);
  await assert.rejects(save(1, 5), /BAD_SCAN/);
  await assert.rejects(put(`${B}/${uuid(1)}.jpg`), /row-level security/);
  await as(A);
  assert.equal((await db.query('delete from public.trophy_cards where id = $1', [card.id])).affectedRows, 1);
});

test('Pro keys', async () => {
  await db.exec('reset role');
  const keys = (await db.query<any>('select k from private.make_keys(3) k')).rows.map((r) => r.k);
  for (const k of keys) assert.match(k, /^SRANK-[A-HJKMNP-Z2-9]{6}-[A-HJKMNP-Z2-9]{6}$/);
  assert.equal(new Set(keys).size, 3);
  const redeem = async (k: string) => (await db.query<any>('select public.redeem_activation_key($1) r', [k])).rows[0].r;
  const C = '00000000-0000-4000-8000-00000000000c';
  await admin(`insert into auth.users values ('${C}', '{}'), ('00000000-0000-4000-8000-00000000000d', '{}')`);
  await as(C);
  await scan(20, 'canon-ixus'); await scan(21, 'gba-sp');
  for (const n of [20, 21]) await db.query('select public.save_card($1, 5)', [uuid(n)]);
  const cards = () => db.query<any>('select item_title, est_value_min, preview from public.trophy_cards order by item_title').then((r) => r.rows);
  assert.deepEqual((await cards()).map((c) => [c.est_value_min, c.preview]), [[3200, true], [null, false]]);
  await assert.rejects(db.query(`select public.set_theme('SHADOW_MONARCH')`), /PRO_ONLY/);
  assert.equal((await redeem('SRANK-AAAAAA-AAAAAA')).outcome, 'BAD_KEY');
  let r = await redeem(` ${keys[0].toLowerCase()} `);
  assert.deepEqual([r.outcome, r.status.isPro, r.status.aiLeft], ['OK', true, 15]);
  assert.equal((await cards())[1].est_value_min, 4000, 'earlier finds open up');
  assert.ok((await status()).recent.every((x: any) => !x.locked));
  assert.equal((await redeem(keys[1])).outcome, 'ALREADY_PRO', 'a second key is not wasted');
  assert.equal((await db.query<any>(`select public.set_theme('SHADOW_MONARCH') s`)).rows[0].s.theme, 'SHADOW_MONARCH');
  await assert.rejects(db.query(`select public.set_theme('X')`), /known_theme/);
  for (const sql of ['select * from public.activation_keys', 'update public.key_tries set tries = 0', 'select private.make_keys(1)'])
    await assert.rejects(db.query(sql), /permission denied/, sql);

  await as('00000000-0000-4000-8000-00000000000d');
  assert.equal((await redeem(keys[0])).outcome, 'BAD_KEY', 'a key works once');
  for (let i = 0; i < 9; i++) await redeem('guess');
  assert.equal((await redeem(keys[1])).outcome, 'TOO_MANY_TRIES', 'guessing stops after 10 a day');
  await as('', 'anon');
  await assert.rejects(redeem(keys[1]), /permission denied/);
});
