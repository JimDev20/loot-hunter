import test from 'node:test';
import assert from 'node:assert/strict';
import { identify, parseAnswer } from '../supabase/functions/identify/handler.ts';
import { items } from '../supabase/functions/identify/items.ts';

const env = { supabaseUrl: 'http://db', anonKey: 'anon', accountId: 'acc', token: 'secret' };
const post = (body: unknown, headers: Record<string, string> = { authorization: 'Bearer user' }) => new Request('http://fn', { method: 'POST', headers, body: JSON.stringify(body) });
const run = async (claim: Response, ai: () => Response, body: unknown = { image: 'QUJD' }) => {
  const calls: { url: string; init: any }[] = [];
  const res = await identify(post(body), env, items, (async (url: string, init: any) => { calls.push({ url, init }); return url.includes('claim') ? claim : ai(); }) as never);
  return { status: res.status, body: await res.json(), calls };
};
const says = (content: string) => () => Response.json({ success: true, result: { choices: [{ message: { content } }] } });

test('returns a known item and keeps the key on the server', async () => {
  const r = await run(Response.json(true), says('```json\n{"id":"gba-sp","name":"Nintendo Game Boy Advance SP","sure":true}\n```'));
  assert.deepEqual([r.status, r.body], [200, { itemId: 'gba-sp', name: 'Nintendo Game Boy Advance SP' }]);
  assert.equal(r.calls[0]!.init.headers.authorization, 'Bearer user');
  assert.equal(r.calls[1]!.init.headers.authorization, 'Bearer secret');
  assert.ok(!JSON.stringify(r.body).includes('secret'));
});
test('unsure or invented items are not accepted', () => {
  assert.deepEqual(parseAnswer('{"id":"gba-sp","name":"Handheld","sure":false}', items), { itemId: null, name: 'Handheld' });
  assert.deepEqual(parseAnswer('{"id":"rolex","name":"Watch","sure":true}', items), { itemId: null, name: 'Watch' });
  assert.equal(parseAnswer('I cannot tell', items), null);
});
test('limits and bad input never reach the AI', async () => {
  let r = await run(Response.json(false), says('{}'));
  assert.deepEqual([r.status, r.calls.length], [429, 1]);
  r = await run(new Response('', { status: 401 }), says('{}'));
  assert.deepEqual([r.status, r.calls.length], [401, 1]);
  r = await run(Response.json(true), says('{}'), { image: 'https://evil.test/x.jpg' });
  assert.deepEqual([r.status, r.calls.length], [400, 0]);
  assert.equal((await identify(post({ image: 'QUJD' }, {}), env, items)).status, 401);
});
test('an AI outage is reported so the phone can carry on alone', async () => {
  assert.equal((await run(Response.json(true), () => new Response('quota', { status: 429 }))).status, 503);
});
test('only an answer that names something is counted', async () => {
  const counted = async (ai: () => Response) => (await run(Response.json(true), ai)).calls.some((c) => c.url.endsWith('/count_ai_answer'));
  assert.equal(await counted(says('{"id":null,"name":"Rice cooker","sure":false}')), true);
  assert.equal(await counted(says('{"id":null,"name":"","sure":false}')), false);
  assert.equal(await counted(says('no idea')), false);
  assert.equal(await counted(() => new Response('', { status: 500 })), false);
});
