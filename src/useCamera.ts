import { useCallback, useEffect, useRef, useState } from 'react';

export type CameraState = 'starting' | 'live' | 'denied' | 'missing';
type Caps = MediaTrackCapabilities & { torch?: boolean; zoom?: { min: number; max: number } };

/** Rear camera that is fully released when the screen closes or the app goes to the background. */
export function useCamera() {
  const video = useRef<HTMLVideoElement>(null);
  const track = useRef<MediaStreamTrack | null>(null);
  const [state, setState] = useState<CameraState>('starting');
  const [caps, setCaps] = useState<Caps>({});
  const [torch, setTorchOn] = useState(false);
  const [zoom, setZoomValue] = useState(1);
  const [attempt, setAttempt] = useState(0);
  const opticalZoom = !!caps.zoom && caps.zoom.max >= 3 && caps.zoom.min <= 1;

  useEffect(() => {
    let run = 0;
    const stop = () => {
      run++;
      // Stop the track itself: on unmount React has already cleared the video ref.
      track.current?.stop();
      track.current = null;
      if (video.current) video.current.srcObject = null;
    };
    const start = async () => {
      const mine = ++run;
      setState('starting'); setTorchOn(false); setZoomValue(1);
      try {
        if (!navigator.mediaDevices?.getUserMedia) return setState('missing');
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        });
        // The screen may have closed while the permission prompt was open.
        if (mine !== run || !video.current) return stream.getTracks().forEach((t) => t.stop());
        const t = stream.getVideoTracks()[0]!;
        track.current = t;
        t.onended = () => { if (mine === run) setState('missing'); };
        setCaps((t.getCapabilities?.() ?? {}) as Caps);
        video.current.srcObject = stream;
        await video.current.play();
        if (mine === run) setState('live');
      } catch (e) {
        if (mine === run) setState((e as Error).name === 'NotAllowedError' ? 'denied' : 'missing');
      }
    };
    const visibility = () => (document.hidden ? stop() : void start());
    if (!document.hidden) void start();
    document.addEventListener('visibilitychange', visibility);
    return () => { document.removeEventListener('visibilitychange', visibility); stop(); };
  }, [attempt]);

  const apply = (c: object) => track.current?.applyConstraints({ advanced: [c as MediaTrackConstraintSet] }) ?? Promise.resolve();
  const setTorch = (on: boolean) => { apply({ torch: on }).then(() => setTorchOn(on), () => {}); };
  const setZoom = (z: number) => { setZoomValue(z); if (opticalZoom) apply({ zoom: z }).catch(() => {}); };
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { video, state, retry, torch, setTorch, hasTorch: !!caps.torch, zoom, setZoom, digitalZoom: opticalZoom ? 1 : zoom };
}
