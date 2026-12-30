import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { canon, indexCatalog, matchBarcode, matchCatalog, matchText } from '../src/lib/match.ts';
import { cropRect } from '../src/lib/crop.ts';
import { isInAppBrowser } from '../src/lib/env.ts';

const loot = JSON.parse(readFileSync('data/loot.json', 'utf8'));
const id = (t: string, cls?: string) => matchText(t, loot, cls)?.item.id ?? null;

test('100+ items over 5 classes, prices in order', () => {
  assert.ok(loot.length > 100);
  assert.equal(new Set(loot.map((i: any) => i.cls)).size, 5);
  for (const i of loot) assert.ok(i.min < i.max, i.id);
});
test('every code finds its own item', () => {
  for (const i of loot) for (const c of i.codes) assert.equal(id(`xx\n${c.replace('*', '70')}\nyy`), i.id, c);
});
test('reads through OCR mistakes', () => {
  assert.equal(canon('AGB-001'), canon('A6B-OOI'.replace('6', 'G')));
  for (const [t, want] of [
    ['Canon\nIXU5 7O\nDIGITAL CAMERA', 'canon-ixus'], ['DSC-T7O 8.1 MEGA PIXELS', 'sony-dsc-t'], ['SONY DSC-W55', 'sony-dsc-w'],
    ['MODEL NO. AGB-OO1', 'gba'], ['MODEL AGS-101', 'gba-sp'], ['WALKMRN', 'sony-walkman'], ['CARHARIT', 'carhartt'],
    ["LEVI'S\n501\nW32 L34", 'levis-501'], ['Stüssy', 'stussy'], ['SLPM-86115', 'ps-disc'], ['XUS 70', 'canon-ixus'], ['PSP-3001', 'sony-psp'], ['Model A1238', 'ipod-classic'], ["LEVI'S\n512", 'levis-512'], ['CARHARTT\nJ97 BLK', 'carhartt-detroit'], ['ARC’TERYX', 'arcteryx'], ['NEW NINTENDO 3DS XL', 'new-3ds'], ['MODEL NO. CTR-001', 'nintendo-3ds'], ['HOT WHEELS TREASURE HUNT', 'hot-wheels-th'], ['CASIO F-91W', 'casio-vintage'], ['Canon PowerShot G9', 'canon-powershot-g'], ['MAGIC: THE GATHERING', 'mtg-card'], ['THE ADVENTURES OF TINTIN', 'tintin-asterix'],
  ] as const) assert.equal(id(t), want, t);
  assert.equal(matchText('IXUS 70', loot)?.read, 'IXUS 70');
});
test('no false finds', () => {
  for (const t of ['', '501', 'ROOM 501 EXIT', 'MADE IN CHINA', 'DIGITAL CAMERA 7.1 MEGA PIXELS', 'Model A1239', 'AGS-201', 'SALE 50% OFF', 'POKEMON', 'WALKING MAN', 'XUS', 'US 70', 'TSHIRT 100% COTTON', 'SIZE 512', 'ONE SIZE', 'MADE IN JAPAN', 'NINTENDO', 'SONY', 'CANON', 'XL 100% POLYESTER', 'SERIAL NO 505517'])
    assert.equal(id(t), null, t);
});
test('category filter', () => {
  assert.equal(id('IXUS 70', 'APPAREL'), null);
  assert.equal(id('IXUS 70', 'DIGICAMS'), 'canon-ixus');
});
test('barcodes', () => {
  assert.equal(matchBarcode('9789711234567', loot)?.item.id, 'filipiniana');
  assert.equal(matchBarcode('9784088725093', loot)?.item.id, 'manga-jp');
  assert.equal(matchBarcode('9780140328721', loot), null);
});
test('crop follows cover fit and zoom', () => {
  const c = cropRect({ w: 1920, h: 1080 }, { w: 400, h: 800 }, { x: 0, y: 0, w: 400, h: 800 }, 1);
  assert.deepEqual(c, { x: 690, y: 0, w: 540, h: 1080 });
  const z = cropRect({ w: 1920, h: 1080 }, { w: 400, h: 800 }, { x: 100, y: 300, w: 200, h: 200 }, 2);
  assert.deepEqual([Math.round(z.x + z.w / 2), Math.round(z.y + z.h / 2), z.w, z.h], [960, 540, 135, 135]);
});
test('in-app browsers', () => {
  assert.ok(isInAppBrowser('Mozilla/5.0 (Linux; Android 14) [FB_IAB/Orca-Android;FBAV/450.0]'));
  assert.ok(isInAppBrowser('Mozilla/5.0 (iPhone) Instagram 300.0'));
  assert.ok(!isInAppBrowser('Mozilla/5.0 (Linux; Android 14) Chrome/140.0 Mobile Safari/537.36'));
});

const names = indexCatalog(JSON.parse(readFileSync('src/data/catalog.json', 'utf8')));
test('catalogue finds exact models', () => {
  assert.ok(names.size > 55000);
  for (const [t, want] of [['NOKIA\n3310', 'Nokia 3310'], ['CASIO\nEX-Z750', 'Casio Exilim EX-Z750'], ['SONY\nMODEL NO. DCR-DVD115E', 'Sony DCR-DVD115E'], ['KENZO\nPARIS', 'Kenzo'],
    ['HYSTERIC GLAMOUR\nMADE IN JAPAN', 'Hysteric Glamour'], ['GAP\nM', 'Gap'], ['NEXT UK 12', 'Next'], ['METALLICA', 'Metallica'], ['ERASERHEADS', 'Eraserheads'], ['PS3\nUNCHARTED 2 AMONG THIEVES', 'Uncharted 2: Among Thieves'], ['REPUBLIKA NG PILIPINAS', 'Republika ng Pilipinas'], ['CANON\nAE-1', 'Canon AE-1'], ['K2\nL', 'K2'], ['SO-EN\nMADE IN THE PHILIPPINES', 'So-En'], ['PLAINS & PRINTS', 'Plains & Prints'], ['BEAN POLE\nKOREA', 'Bean Pole'], ['LOWRYS FARM', 'Lowrys Farm'], ['GUESS\nW32 L34', 'Guess'], ['NORITAKE\nIVORY CHINA\nJAPAN', 'Noritake'], ['SEIKO 5\nAUTOMATIC', 'Seiko 5'], ['Naruto Vol. 3\nVIZ', 'Naruto'],
    ['GAME BOY ADVANCE\nGOLDEN SUN', 'Golden Sun'], ['Nintendo\nTETRIS', 'Tetris'], ['CASIO fx-99IES PLUS', 'Casio fx-991ES PLUS']] as const) assert.equal(matchCatalog(t, names)?.item.title, want, t);
  assert.equal(matchCatalog('Tetris', names, 'ALL', true)?.item.title, 'Tetris', 'the AI names a game without its box');
  assert.equal(matchCatalog('NOKIA 3310', names, 'APPAREL'), null, 'category filter');
});
test('catalogue makes no false finds', () => {
  for (const t of ['', '3310', 'TETRIS', 'GOLDEN SUN', 'MADE IN CHINA', '100% COTTON\nMADE IN BANGLADESH\nXL', 'DIGITAL CAMERA 7.1 MEGA PIXELS', 'ZOOM LENS 3X', 'SONY', 'NOKIA', 'SALE 50% OFF', 'SERIAL NO 505517', 'MODEL A1239', 'TURNOVER', 'NARUTO', 'LOOKING FOR THE NEXT BIG SUPREME IDEA TO GUESS', 'THE PROJECT', 'HAND WASH ONLY COOL IRON', 'GOOD VIBES ONLY', 'NEW YORK', 'GREATEST HITS', 'SIDE A', 'SHELL COTTON\nLINING POLYESTER', 'MERRY CHRISTMAS', 'LIVE LAUGH LOVE', 'DRY CLEAN ONLY', 'QUEEN SIZE BED SHEET', 'XL\nX-LARGE', 'STAINLESS STEEL\nJAPAN', 'KEEP AWAY FROM FIRE'])
    assert.equal(matchCatalog(t, names)?.item.title ?? null, null, t);
});
