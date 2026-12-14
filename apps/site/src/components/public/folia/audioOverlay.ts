// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 chthollyphile and Folia contributors.
// AudioOverlay.tsx, folia-major 72aba91d. 2026-12-15: sample a copy of
// already playing same-origin audio. Never route the player through Web Audio.
const BAR_COUNT = 72;
const MIN_RAW_SPECTRUM_BIN = 6;

const sampleRawSpectrumProfile = (rawSpectrum: Uint8Array, normalizedIndex: number) => {
    if (rawSpectrum.length <= MIN_RAW_SPECTRUM_BIN) {
        return 0;
    }

    const clampedIndex = Math.max(0, Math.min(1, normalizedIndex));
    const usableBinCount = Math.max(1, rawSpectrum.length - MIN_RAW_SPECTRUM_BIN);
    const mappedIndex = Math.expm1(clampedIndex * Math.log(usableBinCount + 1));
    const centerIndex = MIN_RAW_SPECTRUM_BIN + mappedIndex;
    const edgeSoftness = 1 - Math.abs(clampedIndex - 0.5) * 2;
    const windowRadius = Math.max(1, Math.round(5 - edgeSoftness * 3));
    const start = Math.max(MIN_RAW_SPECTRUM_BIN, Math.floor(centerIndex - windowRadius));
    const end = Math.min(rawSpectrum.length - 1, Math.ceil(centerIndex + windowRadius));

    let weightedSum = 0;
    let weightTotal = 0;
    for (let index = start; index <= end; index += 1) {
        const distance = Math.abs(index - centerIndex);
        const weight = Math.max(0.1, 1 - distance / (windowRadius + 1));
        weightedSum += rawSpectrum[index] * weight;
        weightTotal += weight;
    }

    const averaged = weightTotal > 0 ? weightedSum / weightTotal : 0;

    // Dynamic noise floor based on frequency (higher noise subtraction for lower frequencies)
    const noiseFloor = 16 + (1 - clampedIndex) * 12;
    const normalized = Math.max(0, Math.min(1, (averaged - noiseFloor) / (255 - noiseFloor)));

    // Power compression to suppress quiet/humming baseline and increase visual peaks (contrast)
    const power = 1.8 + (1 - clampedIndex) * 0.4;
    const processed = Math.pow(normalized, power);

    const lowFrequencyCompensation = 0.52 + clampedIndex * 0.62;
    const presenceLift = 0.92 + Math.sqrt(clampedIndex) * 0.14;
    return Math.max(0, Math.min(1, processed * lowFrequencyCompensation * presenceLift));
};

function paintBars(canvas: HTMLCanvasElement) {
    const context = canvas.getContext('2d')!;
    const {width, height} = canvas;
    const gradient = context.createLinearGradient(0, 0, width, 0);
    gradient.addColorStop(0, '#f6fbffb8');
    gradient.addColorStop(.5, '#f6fbfff0');
    gradient.addColorStop(1, '#f6fbffb8');
    context.fillStyle = gradient;
    return (rawSpectrum: Uint8Array, energy: number) => {
        context.clearRect(0, 0, width, height);
        const gap = width / BAR_COUNT;
        const phase = performance.now() * 0.006;
        for (let index = 0; index < BAR_COUNT; index += 1) {
            const spectrumIndex = index / (BAR_COUNT - 1);
            const band = sampleRawSpectrumProfile(rawSpectrum, spectrumIndex);
            const pulse = Math.sin(index * 0.45 + phase) * 0.5 + 0.5;

            const envelope = Math.sin(spectrumIndex * Math.PI);
            const barHeight = height * (0.02 + (energy * 0.04 + band * 0.82 + pulse * 0.02) * envelope);
            const x = index * gap + gap * 0.14;
            context.fillRect(x, height - barHeight, Math.max(1.35, gap * 0.34), barHeight);
        }
    };
}

type CapturableAudio = HTMLAudioElement & { captureStream?: () => MediaStream };
export function observeSpectrum(canvas: HTMLCanvasElement | null, send?: (bands: number[]) => void) {
  const audio = document.querySelector<CapturableAudio>('audio[data-yunyue-audio]');
  // Remote CDNs can play without granting Web Audio access. Do not change
  // crossOrigin or retry the request just to draw a spectrum.
  if (!audio?.captureStream || audio.paused || !audio.currentSrc ||
      new URL(audio.currentSrc).origin !== location.origin || !window.AudioContext) return;
  const stream = audio.captureStream();
  const tracks = stream.getAudioTracks();
  if (!tracks.length) return;
  let context: AudioContext | undefined;
  let timer: number | undefined;
  const stop = () => {
    window.clearInterval(timer);
    tracks.forEach(track => track.stop());
    void context?.close();
    if (canvas) canvas.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height);
  };
  try {
    context = new AudioContext({latencyHint: 'playback'});
    const analyser = context.createAnalyser();
    analyser.fftSize = 1024;
    const data = new Uint8Array(analyser.frequencyBinCount);
    const binHz = context.sampleRate / analyser.fftSize;
    const edges = [40, 160, 480, 1500, 4500, 12000].map(hz => Math.round(hz / binHz));
    const source = context.createMediaStreamSource(stream);
    source.connect(analyser);
    const draw = canvas && paintBars(canvas);
    // The same five bands feed the shader and bars. No raw audio leaves this module.
    timer = window.setInterval(() => {
      analyser.getByteFrequencyData(data);
      const bands = [];
      for (let i = 1; i < edges.length; i++) {
        const from = edges[i - 1], to = Math.min(edges[i], data.length);
        let total = 0;
        for (let j = from; j < to; j++) total += data[j];
        bands.push(total / Math.max(1, to - from));
      }
      const power = (bands[0] + bands[1] + bands[2] + bands[3] + bands[4]) / 5;
      send?.([...bands, power]);
      if (power > 0) draw?.(data, Math.max(.08, power / 255));
      else if (canvas) canvas.getContext('2d')!.clearRect(0, 0, canvas.width, canvas.height);
    }, 1000 / 20);
    return stop;
  } catch (error) {
    stop();
    throw error;
  }
}
