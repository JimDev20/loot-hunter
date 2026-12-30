// Pro, listings, themes and the guild, in the built demo app. No camera, about 20 seconds.
import { chromium } from 'playwright-core';
import { execSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { preview } from 'vite';
import assert from 'node:assert/strict';
const out = 'tests/out/pro'; mkdirSync(out, { recursive: true });
execSync(`npx vite build --outDir ${out}/site --emptyOutDir --logLevel error`, { env: { ...process.env, VITE_SUPABASE_URL: '', VITE_SUPABASE_ANON_KEY: '' }, stdio: 'inherit' });
const server = await preview({ build: { outDir: `${out}/site` }, preview: { port: 0, host: '127.0.0.1' }, logLevel: 'error' });
const url = `http://127.0.0.1:${server.httpServer.address().port}/`;
const browser = await chromium.launch({ channel: 'msedge' });
const ctx = await browser.newContext({ viewport: { width: 360, height: 720 }, deviceScaleFactor: 2, permissions: ['clipboard-read', 'clipboard-write'] });
const p = await ctx.newPage(), problems = [];
p.on('pageerror', (e) => problems.push(e.message));
p.on('console', (m) => { if (m.type() === 'error') problems.push(m.text().slice(0, 200)); });
const shot = async (n) => { await p.waitForTimeout(350); await p.screenshot({ path: `${out}/${n}.png` }); };
const btn = (name) => p.getByRole('button', { name, exact: true });
const fits = async (n) => assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), n + ' is wider than the phone');
try {
  await p.goto(url);
  const img = 'data:image/png;base64,' + readFileSync('tests/fixtures/digicam.png').toString('base64');
  await p.evaluate((image) => {
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila' }).format(new Date());
    const r = (scanId, itemId, rarity, open) => ({ scanId, itemId, rarity, xp: 1, questXp: 0, preview: open, locked: !open, min: open ? 3200 : null, max: open ? 4800 : null });
    localStorage.setItem('loot-hunter-demo', JSON.stringify({ xp: 220, day, previewUsed: true, today: ['canon-ixus', 'gba-sp', 'lego', 'lego', 'lego'], recent: [r('b', 'gba-sp', 'MYTHIC', false), r('a', 'canon-ixus', 'RARE', true)] }));
    const c = (id, title, rarity, open) => ({ id, scanId: id, title, rarity, min: open ? 3200 : null, max: open ? 4800 : null, buy: 350, sold: null, preview: open, image });
    localStorage.setItem('loot-hunter-demo-cards', JSON.stringify([c('b', 'Game Boy Advance SP', 'MYTHIC', false), c('a', 'Canon IXUS', 'RARE', true)]));
  }, img);
  await p.reload();
  await btn('Vault').click();
  await p.getByRole('button', { name: /Canon IXUS/ }).click();
  const link = await p.getByRole('link', { name: 'eBay sold' }).getAttribute('href');
  assert.equal(link, 'https://www.ebay.com/sch/i.html?LH_Sold=1&LH_Complete=1&_nkw=Canon%20IXUS');
  await shot('1-card'); await fits('card');
  await btn('Write a listing').click();
  await p.getByLabel('Powers on').check();
  await p.getByLabel('Anything else buyers should know').fill('Small scratch on the back');
  await shot('2-listing');
  await btn('Copy listing').click(); await btn('Copied').waitFor();
  const text = await p.evaluate(() => navigator.clipboard.readText());
  for (const t of ['Price: ₱4,000', 'Checked and OK:\n- Powers on', 'Not confirmed, please ask:\n- Takes and saves photos', 'Small scratch', '#canonixus #digicam']) assert.ok(text.replace(/\r/g, '').includes(t), t + '\n' + text);
  await p.keyboard.press('Escape');
  console.log('ok  free preview card makes a listing');

  await p.getByRole('button', { name: /Game Boy Advance SP/ }).click();
  await btn('Write a listing with Pro').click();
  await p.getByRole('heading', { name: 'Hunt without limits' }).waitFor(); await shot('3-upgrade'); await fits('upgrade');
  await p.getByLabel('Verify soul key').fill('SRANK-AAAAAA-AAAAAA'); await btn('Unlock Pro').click();
  await p.getByText('That key is not valid').waitFor();
  await p.getByLabel('Verify soul key').fill('demo-key'); await btn('Unlock Pro').click();
  await p.getByRole('heading', { name: 'System awakening' }).waitFor(); await p.waitForTimeout(1300); await shot('4-awakening');
  await btn('Shadow Monarch').click();
  await p.waitForFunction(() => document.documentElement.dataset.theme === 'SHADOW_MONARCH');
  await shot('5-awakening-monarch');
  await btn('Start hunting').click(); await shot('6-vault-pro');
  await p.getByRole('button', { name: /Game Boy Advance SP/ }).click();
  await p.getByText('Estimated ₱4,000 to ₱8,000').waitFor(); await btn('Write a listing').waitFor();
  await btn('Close').click();
  console.log('ok  a key unlocks Pro, opens old prices and the theme');

  await p.reload(); await p.getByText('15 AI scans left today').waitFor();
  assert.equal(await p.evaluate(() => document.documentElement.dataset.theme), 'SHADOW_MONARCH');
  assert.equal(await btn('Unlock Pro').count(), 0); await shot('7-status-pro');
  await btn('System cyan').click(); await p.waitForFunction(() => document.documentElement.dataset.theme === 'SYSTEM_CYAN');
  console.log('ok  Pro and theme stay after a reload');

  await btn('Guild').click(); await shot('8-manual'); await fits('manual');
  await btn('Bounties').click(); await p.getByText('No collector requests right now').waitFor();
  await btn('Gear').click(); await p.getByRole('link', { name: 'Multi-card reader on Shopee' }).waitFor(); await shot('9-gear'); await fits('gear');
  await p.route('**/bounties.json', (r) => r.fulfill({ json: [{ item: 'Sony PSP Go', budget: '₱5,000', by: 'Test', url: 'https://example.com/a' }, { item: 'Bad', by: 'x', url: 'javascript:alert(1)' }] }));
  await btn('Bounties').click(); await p.getByRole('link', { name: 'Message Test' }).waitFor(); await shot('10-bounties');
  assert.equal(await p.getByText('Bad').count(), 0, 'only https links are shown');
  console.log('ok  guild: manual, bounties, gear');
  assert.deepEqual(problems, []);
  console.log('all passed');
} catch (e) { await shot('failure'); console.log(problems); throw e; }
finally { await browser.close(); await server.close(); }
