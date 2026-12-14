'use client';

import { useEffect, useRef, type RefObject } from 'react';
import type { MusicBackground } from './music-appearance';

type SurfaceProps = {
  instance: RefObject<Worker | null>;
  mode: MusicBackground | 'nebbia';
  image: HTMLImageElement | null;
  seed: string;
  running: boolean;
  onReady: (ready: boolean) => void;
};

// A transferred canvas cannot be transferred again, even after a Strict Mode remount.
// The worker owns only this surface and an optional copy of the decoded cover.
export function FoliaSurface({ instance, mode, image, seed, running, onReady }: SurfaceProps) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const parent = host.current!;
    const canvas = document.createElement('canvas');
    if (!canvas.transferControlToOffscreen || !window.Worker) return;
    if (image && !('gpu' in navigator)) return;
    let disposed = false;
    let observer: ResizeObserver | undefined;
    let worker: Worker | undefined;
    const dispose = () => {
      disposed = true;
      observer?.disconnect();
      worker?.terminate();
      instance.current = null;
      canvas.remove();
      onReady(false);
    };
    const start = async () => {
      // The first paint may have already used our fallback. Do not transfer a
      // tainted bitmap from an image host that disallows anonymous access.
      worker = new Worker(mode === 'latent' ? '/folia/v2/backdrop.js' : '/folia/v1/backdrop.js', { type: 'module' });
      instance.current = worker;
      worker.onerror = dispose;
      worker.onmessage = ({ data }) => {
        if (disposed) return;
        if (data.failed) return dispose();
        if (data.ready) onReady(true);
      };
      const bitmap = image ? await createImageBitmap(image) : undefined;
      if (disposed) return bitmap?.close();
      const surface = canvas.transferControlToOffscreen();
      parent.appendChild(canvas);
      worker.postMessage({ mode, seed, surface, bitmap }, bitmap ? [surface, bitmap] : [surface]);
      observer = new ResizeObserver(([entry]) => {
        const { width: w, height: h } = entry.contentRect;
        if (!w || !h) return;
        const ratio = Math.min(1, Math.sqrt((1280 * 720) / (w * h)));
        const width = Math.max(1, Math.round(w * ratio));
        const height = Math.max(1, Math.round(h * ratio));
        worker?.postMessage({ size: { width, height, ratio } });
      });
      observer.observe(parent);
    };
    void start().catch(() => { if (!disposed) dispose(); });
    return dispose;
  }, [mode, image, seed, onReady, instance]);
  useEffect(() => {
    instance.current?.postMessage({ running: running && mode !== 'nomand' });
  }, [running, mode, image, seed, instance]);

  return <div className="folia-surface" ref={host} />;
}
