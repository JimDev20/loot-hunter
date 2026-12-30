import { wipe } from './ocr';

/** Trophy photo: 600 px wide JPEG at 70% quality, about 50 KB, and never over the bucket limit. */
export async function compress(photo: string): Promise<Blob> {
  const img = new Image();
  img.src = photo;
  await img.decode();
  const c = document.createElement('canvas');
  c.width = Math.min(600, img.naturalWidth);
  c.height = Math.round((c.width * img.naturalHeight) / img.naturalWidth);
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  try {
    for (const q of [0.7, 0.5, 0.3]) {
      const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/jpeg', q));
      if (blob && blob.size <= 90_000) return blob;
    }
    throw new Error('PHOTO_TOO_LARGE');
  } finally { wipe(c); }
}
