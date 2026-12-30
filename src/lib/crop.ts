export type Rect = { x: number; y: number; w: number; h: number };

/** Maps the on-screen frame to video pixels, for a video shown with object-fit: cover and a centred digital zoom. */
export function cropRect(video: { w: number; h: number }, view: { w: number; h: number }, frame: Rect, zoom: number): Rect {
  const s = Math.max(view.w / video.w, view.h / video.h) * zoom;
  const x = Math.max(0, video.w / 2 + (frame.x - view.w / 2) / s);
  const y = Math.max(0, video.h / 2 + (frame.y - view.h / 2) / s);
  return { x, y, w: Math.min(video.w - x, frame.w / s), h: Math.min(video.h - y, frame.h / s) };
}
