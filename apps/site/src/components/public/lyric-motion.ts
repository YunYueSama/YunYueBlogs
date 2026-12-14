import { useEffect, useRef, useState } from 'react';
import type { LyricStyle } from './music-appearance';

type Curve = { start: number; duration: number; values: Float32Array };
type Rail = {
  scroll: string;
  scale: string;
  tones: { alpha: number; blur: number; scale: number }[];
};
type Cue = {
  id: number;
  groups?: number;
  growth?: number;
  rest?: number;
  pulses?: Curve[];
  lifts?: Curve[];
  orbit?: Curve;
  light?: {
    duration: number;
    frames: { alpha: number; blur: number; scale: number }[];
  };
};
type Timing = {
  words: { start: number; end: number }[];
  timings: { start: number; duration: number }[];
};

export function sampleCurve(curve: Curve, seconds: number) {
  const { start, duration, values } = curve;
  const last = values.length - 1;
  const index = last * Math.min(1, Math.max(0, (seconds - start) / duration));
  const i = Math.floor(index);
  return i === last ? values[last] : values[i] + (values[i+1] - values[i]) * (index - i);
}

// One message per line, never per frame. Only numeric timing data crosses the boundary.
export function useLyricMotion(
  style: LyricStyle, index: number, start: number, end: number,
  timing: Timing, motion: boolean, timed: boolean,
) {
  const worker = useRef<Worker | null>(null);
  const sequence = useRef(0);
  const [result, setResult] = useState<{ timing: Timing; cue: Cue }>();
  const [rail, setRail] = useState<Rail>();
  const enabled = motion && style !== 'nebbia' && style !== 'still';
  useEffect(() => {
    if (!enabled || !window.Worker) return;
    let instance: Worker;
    try {
      instance = new Worker('/folia/v1/score.js', { type: 'module' });
    } catch {
      // CSP or a restricted WebView may disable workers. The base line still follows audio.
      return;
    }
    worker.current = instance;
    instance.onerror = () => {
      instance.terminate();
      worker.current = null;
    };
    return () => {
      instance.terminate();
      worker.current = null;
    };
  }, [enabled]);
  useEffect(() => {
    const instance = worker.current;
    if (!instance) return;
    const id = ++sequence.current;
    instance.onmessage = ({data}: MessageEvent<Cue & Partial<Rail>>) => {
      // A seek can pass several lines before the first calculation returns.
      if (data.id !== id) return;
      if (data.tones && data.scale && data.scroll)
        setRail(previous => previous ?? { tones: data.tones!, scale: data.scale!, scroll: data.scroll! });
      setResult({timing, cue:data});
    };
    instance.postMessage({
      id, style, index, start, end, timed,
      length: timing.timings.length,
      words: timing.words.map(({start, end}) => ({start, end})),
      marks: timed && (style === 'claddagh' || style === 'tilt') ? timing.timings : [],
    });
    return () => { instance.onmessage = null; };
  }, [enabled, timing, style, index, start, end, timed]);
  return {
    cue: enabled && timing === result?.timing ? result.cue : undefined,
    rail: enabled && style === 'monet' ? rail : undefined,
  };
}
