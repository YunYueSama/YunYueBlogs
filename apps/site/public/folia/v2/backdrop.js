// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 chthollyphile and Folia contributors.
// folia-major 72aba91d LatentBackground.tsx, Folia-rust 0.1.4 latent.rs.
// 2026-12-15: keep the v1 WGSL, use the browser's decoded sleeve and live bands.
import {extractRepresentativeColorsFromPixels} from './colorPalette.js';

const PAUSED_SPEED_SCALE = 0.12;
const normalizeAudio = (value) => Math.min(1, Math.max(0, value / 255));
const clampShaderSpeed = (value) => Math.min(2, Math.max(0, value));
const clampAudioAmount = (value) => Math.min(1, Math.max(0, value));
const easeTowards = (current, target, amount) => (current + (target - current) * amount);
export const resolveLatentBroadbandEnergy = (bass, lowMid, mid, vocal, treble) => {
    const broadbandEnergy = (normalizeAudio(bass) * 0.22
        + normalizeAudio(lowMid) * 0.18
        + normalizeAudio(mid) * 0.22
        + normalizeAudio(vocal) * 0.28
        + normalizeAudio(treble) * 0.1);
    return Math.pow(broadbandEnergy, 0.55);
};
// Accents broadband energy rises so shader speed lands on musical onsets instead of following loudness alone.
export const resolveLatentOnsetPulse = (currentEnergy, previousEnergy, previousPulse) => Math.max(previousPulse * 0.84, clampAudioAmount((currentEnergy - previousEnergy) * 7));
export const resolveLatentBeatSpeedTarget = (broadbandEnergy, onsetPulse) => clampAudioAmount(broadbandEnergy * 0.42 + onsetPulse * 0.85);
export const resolveLatentAudioSpeedTarget = (broadbandEnergy, onsetPulse, enhancedBeatResponse) => enhancedBeatResponse
    ? resolveLatentBeatSpeedTarget(broadbandEnergy, onsetPulse)
    : clampAudioAmount(broadbandEnergy);
export const resolveLatentShaderSpeed = (baseSpeed, audioSpeed, audioAmount, paused) => clampShaderSpeed(paused
    ? baseSpeed * PAUSED_SPEED_SCALE
    : easeTowards(baseSpeed, audioSpeed, audioAmount));
export const resolveLatentShaderColors = (coverColors, theme, colorSource) => {
    const primary = coverColors[0] ?? theme.secondaryColor;
    if (colorSource === 'cover-only') {
        const secondary = coverColors[1] ?? primary;
        const tertiary = coverColors[2] ?? secondary;
        const quaternary = coverColors[3] ?? primary;
        const quinary = coverColors[4] ?? secondary;
        const senary = coverColors[5] ?? tertiary;
        return {
            ditheringBack: tertiary,
            ditheringFront: primary,
            mesh: [primary, secondary, tertiary, quaternary, quinary, senary],
        };
    }
    const secondary = coverColors[1] ?? theme.primaryColor;
    const tertiary = coverColors[2] ?? primary;
    const quaternary = coverColors[3] ?? secondary;
    return {
        ditheringBack: theme.backgroundColor,
        ditheringFront: primary,
        mesh: [primary, secondary, tertiary, quaternary, theme.backgroundColor, theme.accentColor],
    };
};

const theme = {backgroundColor:'#0c1b32', primaryColor:'#f6fbff', secondaryColor:'#c8d9eb', accentColor:'#b0efe8'};
let levels = [0, 0, 0, 0, 0, 0];
function rgba(hex) {
  return [1, 3, 5].map(offset => parseInt(hex.slice(offset, offset + 2), 16) / 255).concat(1);
}

async function createLatent(canvas, image) {
  const brush = new OffscreenCanvas(50, 50).getContext('2d', {willReadFrequently:true});
  brush.imageSmoothingQuality = 'high';
  brush.drawImage(image, 0, 0, 50, 50);
  const palette = extractRepresentativeColorsFromPixels(brush.getImageData(0, 0, 50, 50).data, 6);
  const colors = resolveLatentShaderColors(palette, theme, 'cover-theme');
  const [adapter, shader] = await Promise.all([
    navigator.gpu.requestAdapter({powerPreference: 'low-power'}),
    fetch('../v1/latent.wgsl').then(res => {
      if (!res.ok) throw Error('Missing shader');
      return res.text();
    }),
  ]);
  if (!adapter) throw Error('WebGPU unavailable');
  const device = await adapter.requestDevice();
  device.lost.then(() => postMessage({failed:true}));
  device.onuncapturederror = () => postMessage({failed:true});
  const ctx = canvas.getContext('webgpu');
  const format = navigator.gpu.getPreferredCanvasFormat();
  ctx.configure({device, format, alphaMode: 'opaque'});
  const module = device.createShaderModule({code:shader, label:'latent'});
  const compiled = device.createRenderPipelineAsync({
    layout:'auto', vertex:{module,entryPoint:'vs'},
    fragment:{module,entryPoint:'fragment',targets:[{format}]},
  });

  const buffer = device.createBuffer({size:224, usage:GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST});
  const pipeline = await compiled;
  const group = device.createBindGroup({layout:pipeline.getBindGroupLayout(0), entries:[{binding:0, resource:{buffer}}]});
  const uniforms = new Float32Array(56);
  uniforms.set([colors.ditheringBack, colors.ditheringFront, theme.backgroundColor, ...colors.mesh].flatMap(rgba), 20);
  let busy = false, previous = 0, energy = 0, onset = 0, speed = 0, bass = 0, power = 0, mid = 0;
  let meshTime = 0, ditherTime = 0;
  return (time, ratio) => {
    if (busy) return false;
    const dt = time - previous;
    previous = time;
    const broadband = resolveLatentBroadbandEnergy(...levels);
    onset = resolveLatentOnsetPulse(broadband, energy, onset);
    energy = broadband;
    const target = resolveLatentAudioSpeedTarget(energy, onset, true);
    speed = easeTowards(speed, target, target > speed ? .42 : .14);
    power = easeTowards(power, normalizeAudio(levels[5]), .12);
    bass = easeTowards(bass, normalizeAudio(levels[0]), .16);
    mid = easeTowards(mid, normalizeAudio(Math.max(levels[2], levels[3])), .13);
    meshTime += dt * resolveLatentShaderSpeed(.3, 2, speed, false);
    ditherTime += dt * resolveLatentShaderSpeed(.1, 1.2, speed, false);
    uniforms.set([canvas.width, canvas.height, ratio, meshTime, ditherTime,
      .8 + power * .62, .1 + mid * .38, Math.max(.5, 2.5 - bass * 2.5 * .34),
      Math.min(1, .55 + bass * .25), 1, 1, .35, 1.025 + power * .018,
      1.015 + bass * .025, 1.04 + mid * .34, .94 + power * .16]);
    device.queue.writeBuffer(buffer, 0, uniforms);
    const encoder = device.createCommandEncoder();
    const pass = encoder.beginRenderPass({colorAttachments:[{
      view:ctx.getCurrentTexture().createView(), clearValue:[0,0,0,1], loadOp:'clear', storeOp:'store',
    }]});
    pass.setPipeline(pipeline);
    pass.setBindGroup(0,group);
    pass.draw(3);
    pass.end();
    device.queue.submit([encoder.finish()]);
    busy = true;
    device.queue.onSubmittedWorkDone().then(() => { busy = false; });
  };
}

let paint, canvas, dimensions, running, timer, last, time = 0, ready = false;
let period;
function render() {
  clearTimeout(timer);
  if (!paint || !dimensions) return;
  const {width,height,ratio} = dimensions;
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const now = performance.now();
  if (running && last) time += Math.min(.15,(now-last)/1000);
  last = running ? now : 0;
  const drawn = paint(time,ratio);
  if (!ready && drawn !== false) {
    ready = true;
    postMessage({ready:true});
  }
  if (running || drawn === false) timer = setTimeout(render,period);
}

async function start({surface,bitmap}) {
  canvas = surface;
  period = 1000 / 16;
  try {
    paint = await createLatent(canvas, bitmap);
    render();
  } finally {
    bitmap?.close();
  }
}
self.onmessage = ({data}) => {
  if (data.bands) { levels = data.bands; return; }
  if (data.surface) {
    start(data).catch(() => postMessage({failed:true}));
    return;
  }
  if (data.size) dimensions = data.size;
  if (data.running !== undefined) running = data.running;
  render();
};
