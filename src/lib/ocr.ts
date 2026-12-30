import type { Worker } from 'tesseract.js';
import type { Rect } from './crop';

const base = () => new URL(import.meta.env.BASE_URL + 'ocr', document.baseURI).href;
let worker: Promise<Worker> | null = null;

/** One worker for the whole visit. Starting a second one can exhaust memory on mid-range phones. */
export function getWorker() {
  worker ??= import('tesseract.js').then(({ createWorker, OEM }) =>
    createWorker('eng', OEM.LSTM_ONLY, { workerPath: base() + '/worker.min.js', corePath: base(), langPath: base(), gzip: true }),
  ).catch((e) => { worker = null; throw e; });
  return worker;
}

export type Source = HTMLVideoElement | HTMLImageElement;

/** Cuts the frame out of the picture. `ink` also turns it into evenly lit grey for reading. */
export function cut(src: Source, r: Rect, width: number, ink: boolean, degrees = 0): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.round(width);
  c.height = Math.max(1, Math.round((width * r.h) / r.w));
  const g = c.getContext('2d', { willReadFrequently: ink })!;
  g.imageSmoothingQuality = 'high';
  g.translate(c.width / 2, c.height / 2);
  g.rotate((degrees * Math.PI) / 180);
  g.drawImage(src, r.x, r.y, r.w, r.h, -c.width / 2, -c.height / 2, c.width, c.height);
  if (!ink) return c;
  const img = g.getImageData(0, 0, c.width, c.height), d = img.data;
  const W = c.width, H = c.height, grey = new Float32Array(W * H);
  for (let k = 0; k < grey.length; k++) grey[k] = d[k * 4]! * 0.3 + d[k * 4 + 1]! * 0.59 + d[k * 4 + 2]! * 0.11;
  // Divide each pixel by the brightness around it. Glare and dark edges flatten out and print stays dark.
  const sum = new Float64Array((W + 1) * (H + 1)), row = W + 1, R = Math.round(W * 0.02);
  for (let y = 0; y < H; y++)
    for (let x = 0, line = 0; x < W; x++) {
      line += grey[y * W + x]!;
      sum[(y + 1) * row + x + 1] = sum[y * row + x + 1]! + line;
    }
  for (let y = 0; y < H; y++) {
    const y0 = Math.max(0, y - R) * row, y1 = Math.min(H, y + R + 1) * row;
    for (let x = 0; x < W; x++) {
      const x0 = Math.max(0, x - R), x1 = Math.min(W, x + R + 1);
      const mean = (sum[y1 + x1]! - sum[y0 + x1]! - sum[y1 + x0]! + sum[y0 + x0]!) / (((y1 - y0) / row) * (x1 - x0));
      const k = (y * W + x) * 4;
      d[k] = d[k + 1] = d[k + 2] = (grey[y * W + x]! / (mean + 1) - 0.35) * 380;
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}

/** Frees the pixel memory right away instead of waiting for garbage collection. */
export const wipe = (c: HTMLCanvasElement) => { c.width = c.height = 0; };

export async function readText(c: HTMLCanvasElement) {
  const w = await getWorker();
  await w.setParameters({ tessedit_pageseg_mode: '11' as never });
  return (await w.recognize(c, { rotateAuto: true })).data.text;
}

export async function readBarcode(c: HTMLCanvasElement): Promise<string | null> {
  const { Html5Qrcode } = await import('html5-qrcode');
  const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/png'));
  if (!blob) return null;
  const host = document.createElement('div');
  host.id = 'barcode-host';
  host.style.display = 'none';
  document.body.append(host);
  try {
    const reader = new Html5Qrcode(host.id);
    try { return await reader.scanFile(new File([blob], 'scan.png', { type: 'image/png' }), false); }
    finally { reader.clear(); }
  } catch { return null; } finally { host.remove(); }
}
