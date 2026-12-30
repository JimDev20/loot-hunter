// Drives the built app in Edge with a fake camera that shows tests/fixtures/digicam.png.
import { chromium } from 'playwright-core';
import { execSync } from 'node:child_process';
import { createReadStream, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import assert from 'node:assert/strict';
import path from 'node:path';

// --demo or --live runs one half, each in its own folder, so both can run at the same time.
const half = ['demo', 'live'].find((h) => process.argv.includes('--' + h));
const out = path.resolve('tests/out', half ?? '');
mkdirSync(out, { recursive: true });
const build = (dir, env = {}) => execSync(`npx vite build --outDir "${out}/${dir}" --emptyOutDir --logLevel error`, { env: { ...process.env, VITE_SUPABASE_URL: '', VITE_SUPABASE_ANON_KEY: '', ...env }, stdio: 'inherit' });
if (half !== 'live') build('demo/loot-hunter');
if (half !== 'demo') build('live/loot-hunter', { VITE_SUPABASE_URL: 'http://db.test', VITE_SUPABASE_ANON_KEY: 'anon' });

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.gz': 'application/gzip' };
const serve = (dir) => new Promise((ok) => {
  const s = createServer((req, res) => {
    let f = path.join(out, dir, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (existsSync(f) && statSync(f).isDirectory()) f = path.join(f, 'index.html');
    if (!existsSync(f)) return res.writeHead(404).end();
    res.writeHead(200, { 'content-type': types[path.extname(f)] ?? 'application/octet-stream' });
    createReadStream(f).pipe(res);
  }).listen(0, '127.0.0.1', () => ok([s, `http://127.0.0.1:${s.address().port}/loot-hunter/`]));
});
const [s1, demoUrl] = await serve('demo'), [s2, liveUrl] = await serve('live');

const prep = await chromium.launch({ channel: 'msedge' });
// A one-frame MJPEG file is a plain JPEG, which the fake camera loops.
const pg = await prep.newPage({ viewport: { width: 880, height: 1400 } });
await pg.setContent(`<body style="margin:0"><img src="data:image/png;base64,${readFileSync('tests/fixtures/digicam.png').toString('base64')}">`);
await pg.screenshot({ path: out + '/cam.jpg', type: 'jpeg', quality: 95 });
writeFileSync(out + '/cam.mjpeg', readFileSync(out + '/cam.jpg'));
await prep.close();

const browser = await chromium.launch({ channel: 'msedge', args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${out}/cam.mjpeg`] });
const phone = { viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, permissions: ['camera'] };
const problems = [], seenIds = [];
const open = async (ctx, url) => {
  const p = await ctx.newPage();
  p.on('pageerror', (e) => problems.push(e.message));
  p.on('response', (r) => { if (r.status() === 404) problems.push('404 ' + r.url()); });
  await p.addInitScript(() => {
    const g = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    window.__tracks = [];
    navigator.mediaDevices.getUserMedia = async (c) => { const s = await g(c); window.__tracks.push(...s.getTracks()); return s; };
  });
  await p.goto(url);
  return p;
};
const shot = (p, n) => p.screenshot({ path: `${out}/${n}.png` });
const step = async (name, fn) => { const t = Date.now(); await fn(); console.log(`ok  ${name} (${((Date.now() - t) / 1000).toFixed(1)} s)`); };

try {
  if (half !== 'live') {
  const ctx = await browser.newContext(phone);
  const p = await open(ctx, demoUrl);
  await step('status shows a new hunter with 5 AI scans', async () => { await p.getByText(/5 AI scans left/).waitFor(); await shot(p, '1-status'); });
  await step('camera scan reads IXUS 70 and shows the free preview', async () => {
    await p.getByRole('button', { name: 'Open radar' }).click();
    const shutter = p.getByRole('button', { name: 'Capture and appraise' });
    await p.waitForFunction(() => document.querySelector('video')?.videoWidth > 0);
    await p.waitForTimeout(800); await shot(p, '2-radar');
    await shutter.dblclick();
    await p.getByRole('heading', { name: 'Canon IXUS' }).waitFor({ timeout: 45000 });
    await p.waitForTimeout(400); await shot(p, '3-appraisal');
    await p.getByText('₱3,200 to ₱4,800').waitFor();
    await p.getByLabel('Shop price').fill('350');
    await p.getByRole('button', { name: 'Keep as trophy card' }).click();
    await p.getByText('Profit so far').waitFor();
    const size = await p.evaluate(() => JSON.parse(localStorage.getItem('loot-hunter-demo-cards'))[0].image.length * 0.75);
    assert.ok(size > 5000 && size < 90000, `photo is ${size} bytes`); console.log(`    card photo ${(size / 1000).toFixed(0)} KB`);
  });
  await step('vault records a sale and deletes a card', async () => {
    await p.getByRole('button', { name: /Canon IXUS/ }).click();
    await p.getByLabel('What it sold for').fill('3,500'); await p.waitForTimeout(400); await shot(p, '12-edit');
    await p.getByRole('button', { name: 'Save' }).click();
    await p.locator('dialog').waitFor({ state: 'detached' });
    await p.getByText('₱3,150').waitFor(); await shot(p, '13-vault');
    await p.reload(); await p.getByRole('button', { name: 'Vault', exact: true }).click();
    await p.getByRole('button', { name: /Canon IXUS/ }).click();
    await p.getByRole('button', { name: 'Delete', exact: true }).click(); await p.getByRole('button', { name: 'Delete card' }).click();
    await p.getByText('Finds you keep are stored here').waitFor(); await shot(p, '14-vault-empty');
    await p.getByRole('button', { name: 'Open radar' }).click();
    await p.waitForFunction(() => document.querySelector('video')?.videoWidth > 0);
    await p.getByText('Unlimited scans').waitFor();
  });
  await step('a second capture works with the same reader, price now locked', async () => {
    await p.getByRole('button', { name: 'Capture and appraise' }).click();
    await p.getByText('Hidden on the free plan').waitFor({ timeout: 30000 });
    await p.keyboard.press('Escape');
    await p.getByText('Unlimited scans').waitFor();
  });
  await step('leaving the radar stops every camera track', async () => {
    await p.getByRole('button', { name: 'Status', exact: true }).click();
    await p.getByText('Recent finds').waitFor(); await shot(p, '4-status-after');
    const st = await p.evaluate(() => window.__tracks.map((t) => t.readyState));
    assert.ok(st.length && st.every((x) => x === 'ended'), String(st));
  });
  await ctx.close();

  const noCam = await browser.newContext({ ...phone, viewport: { width: 360, height: 640 } });
  const q = await noCam.newPage();
  await q.addInitScript(() => { navigator.mediaDevices.getUserMedia = async () => { throw new DOMException('no', 'NotAllowedError'); }; });
  await q.goto(demoUrl);
  await step('camera blocked: photo fallback, no match costs nothing', async () => {
    await q.getByRole('button', { name: 'Open radar' }).click();
    await q.getByText('Camera access is off').waitFor(); await shot(q, '5-denied');
    await q.setInputFiles('input[type=file]', 'tests/fixtures/no-match.png');
    await q.getByText('Not on our list').waitFor({ timeout: 45000 }); await shot(q, '6-nomatch');
    await q.getByRole('button', { name: /^Try again/ }).click();
    await q.getByText('Unlimited scans').waitFor();
  });
  await noCam.close();

  const fb = await browser.newContext({ ...phone, userAgent: 'Mozilla/5.0 (Linux; Android 14) [FB_IAB/Orca-Android;FBAV/450.0;]' });
  const m = await fb.newPage(); await m.goto(demoUrl);
  await step('Messenger browser shows the copy link screen', async () => { await m.getByRole('button', { name: 'Copy link' }).waitFor(); await shot(m, '7-inapp'); });
  await fb.close();

  }
  if (half !== 'demo') {
  const live = await browser.newContext(phone);
  const seen = seenIds, aiCalls = [];
  let aiAnswer = { itemId: null, name: 'Zenobia Q77 watch' };
  const base = { code: 'HNT-TEST', name: 'Test', level: 1, rank: 'E-RANK', xp: 0, levelStart: 0, levelEnd: 100, isPro: false, previewUsed: false, aiLeft: 5, quests: [], recent: [] };
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
  await live.route('http://db.test/**', async (r) => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 200, headers: cors });
    if (r.request().url().endsWith('/identify')) { aiCalls.push(r.request().postDataJSON().image.length); return r.fulfill({ json: aiAnswer, headers: cors }); }
    if (r.request().url().endsWith('hunter_status')) return r.fulfill({ json: base, headers: cors });
    const id = r.request().postDataJSON().p_scan_uuid; seen.push(id);
    if (seen.length === 1) return; // never answers: 1-bar signal
    return r.fulfill({ headers: cors, json: { result: { scanId: id, itemId: 'canon-ixus', rarity: 'RARE', xp: 120, questXp: 0, preview: true, locked: false, min: 1, max: 2 }, status: { ...base, aiLeft: 5 } } });
  });
  let l = await open(live, liveUrl);
  await step('live build asks for Google sign-in', async () => { await l.getByRole('button', { name: 'Continue with Google' }).waitFor(); await shot(l, '8-signin'); });
  await step('weak signal: times out, retry sends the same scan id', async () => {
    const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const exp = Math.floor(Date.now() / 1000) + 9999;
    const session = { access_token: `${b64({ alg: 'HS256' })}.${b64({ sub: 'x', exp })}.x`, refresh_token: 'x', token_type: 'bearer', expires_in: 9999, expires_at: exp, user: { id: 'x' } };
    await l.evaluate((s) => localStorage.setItem('sb-db-auth-token', s), JSON.stringify(session));
    await l.reload();
    await l.getByRole('button', { name: 'Open radar' }).click();
    await l.waitForFunction(() => document.querySelector('video')?.videoWidth > 0);
    await l.getByRole('button', { name: 'Capture and appraise' }).click();
    await l.getByText('Weak signal').waitFor({ timeout: 15000 }); await shot(l, '9-weak');
    await l.getByRole('button', { name: 'Send it again' }).click();
    await l.getByRole('heading', { name: 'Canon IXUS' }).waitFor();
    assert.equal(seen.length, 2); assert.equal(seen[0], seen[1]);
    assert.equal(aiCalls.length, 0, 'an exact model number does not spend an AI call');
    await l.getByRole('button', { name: 'Discard and retake' }).click();
  });
  await step('the list camera never calls the AI by itself', async () => {
    await l.setInputFiles('input[type=file]', 'tests/fixtures/no-match.png');
    await l.getByText('Not on our list').waitFor({ timeout: 25000 }); await shot(l, '15-not-on-list');
    assert.equal(aiCalls.length, 0);
  });
  await step('photo AI names an item outside the list', async () => {
    await l.getByRole('button', { name: 'Ask the AI, 5 left' }).click();
    await l.getByText('This looks like Zenobia Q77 watch').waitFor({ timeout: 15000 }); await shot(l, '10-ai-unknown');
    assert.equal(seen.length, 2);
    await l.getByRole('button', { name: 'Try again' }).click(); await l.waitForTimeout(300); await shot(l, '16-ai-camera');
  });
  await step('photo AI recognises an item with no readable model', async () => {
    aiAnswer = { itemId: 'sony-walkman', name: 'Sony Walkman' };
    await l.setInputFiles('input[type=file]', 'tests/fixtures/no-match.png');
    await l.getByText('Seen by photo AI').waitFor({ timeout: 15000 }); await shot(l, '11-ai-found');
    assert.equal(aiCalls.length, 2); assert.ok(aiCalls.every((n) => n < 600000));
  });
  }
  assert.deepEqual(problems, []);
  console.log('all passed');
} catch (e) {
  for (const c of browser.contexts()) for (const p of c.pages()) { await shot(p, 'failure'); console.log('on screen:', (await p.locator('body').innerText()).slice(0, 600)); }
  console.log('scan ids:', seenIds, problems);
  throw e;
} finally { await browser.close(); s1.close(); s2.close(); }
