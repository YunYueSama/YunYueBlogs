// SPDX-License-Identifier: AGPL-3.0-only
// WebGPU adapter for Folia-rust v0.1.4, 2026-12-14. See ../index.html.
// A single pipeline, never an audio context. All pixels come from the caller's bitmap.
const mix = (a, b, t) => a + (b - a) * t;
const bg = [0.064, 0.102, 0.154, 1];
const white = [0.97, 0.98, 0.96, 1];

// Adapted from monet_background.rs. The lattice closes at the 240 second seam.
function driftTrack() {
  function noise(t, count, seed) {
    function hash(i) {
      const x = Math.sin((i % count) * 127.1 + seed * 311.7) * 43758.5453;
      return x - Math.floor(x);
    }
    const i = Math.floor(t), f = t - i;
    return mix(hash(i), hash(i + 1), f * f * (3 - 2 * f));
  }
  const curves = [12.9898, 78.233, 39.425].map(seed => {
    const raw = Array.from({length: 157}, (_, i) => {
      const t = 76 * i / 156;
      return (noise(t, 76, seed) * .68 + noise(t * 2, 152, seed + 17.31) * .32) * 2 - 1;
    });
    const peak = Math.max(...raw.map(Math.abs));
    return raw.map(v => v / peak);
  });
  return seconds => {
    const u = seconds % 240 / 240 * 156, i = Math.floor(u);
    const [x, y, z] = curves.map(v => mix(v[i], v[i + 1], u - i));
    return [x * .017, y * .017, 1.044 + .0175 * (z + 1) / 2, .74];
  };
}

function sample(image, w, h) {
  const brush = new OffscreenCanvas(w, h).getContext('2d', {willReadFrequently: true});
  brush.imageSmoothingQuality = 'high';
  brush.drawImage(image, 0, 0, w, h);
  return brush.getImageData(0, 0, w, h).data;
}

// image_background.rs maps luminance to three colours, then adds a directional wash.
function watercolor(p, w, h, accent) {
  const overlay = .74;
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) {
    const v = (.2126 * p[i] + .7152 * p[i+1] + .0722 * p[i+2]) / 255;
    const t = (x * w + y * h) / (w*w + h*h), left = t < .44, at = left ? t / .44 : (t - .44) / .56;
    const a = .16 + overlay * .58;
    const alpha = left ? mix(.08 + overlay * .62, a, at) : mix(a, .06 + overlay * .36, at);
    const r = Math.min(1, Math.hypot(x - w*.18, y - h*.34) / (w*.55));
    for (let c = 0; c < 3; c++) {
      const b = bg[c], m = white[c], k = accent[c];
      const wash = v <= .55 ? mix(b, k, v/.55) : mix(k, m, (v-.55)/.45);
      let value = mix(mix(v, p[i+c]/255, 1.05), wash, .34);
      value = mix(value, left ? mix(k,b,at) : mix(b,m,at), alpha);
      value = mix(value, mix(k,b,r), overlay * .42 * (1-r));
      p[i+c] = 255 * mix(value, b, (.18 + overlay*.38) * Math.max(0, (x/w-.45)/.55));
    }
  }
}

// Uniform indices follow nomand.rs, HalftoneDots. The noise bindings are unused by this entry point.
function dots(size, ratio, accent, aspect) {
  const p = new Float32Array(72 * 4);
  p.set(size);
  p.set(accent, 11*4);
  p.set(bg, 12*4);
  p.set(white, 13*4);
  for (const [i, value] of [[1,ratio],[2,.5],[3,.5],[6,2],[7,1],[14,aspect],[15,1],[18,1],
    [21,.5],[36,.12],[37,.06],[38,.4],[50,1.25],[51,.5],[52,1],[71,1]]) p[i*4] = value;
  return p;
}

export async function createPoster(canvas, mode, image) {
  const latent = mode === 'latent', print = mode === 'nomand';
  const file = print ? 'halftone-dots' : mode;
  const [adapter, shader] = await Promise.all([
    navigator.gpu.requestAdapter({powerPreference: 'low-power'}),
    fetch('./' + file + '.wgsl').then(res => {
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
  const module = device.createShaderModule({code:shader, label:mode});
  const compiled = device.createRenderPipelineAsync({
    layout:'auto', vertex:{module,entryPoint:'vs'},
    fragment:{module,entryPoint:latent ? 'fragment' : print ? 'main' : 'fs',targets:[{format}]},
  });
  const colors = sample(image, 3, 2);
  const mesh = Array.from({length:6}, (_, n) => [...colors.slice(n*4,n*4+3)].map(v=>v/255).concat(1));
  const accent = mesh.reduce((a,b) => Math.max(...a.slice(0,3)) > Math.max(...b.slice(0,3)) ? a : b)
    .map((v,i) => mix(v, white[i], .21));
  const drift = mode === 'monet' && driftTrack();
  const w = Math.min(480, image.width), h = Math.max(1, Math.round(w * image.height / image.width));
  const buffer = device.createBuffer({
    size:latent ? 224 : print ? 1152 : 96, usage:GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  });
  const entries = [{binding:0, resource:{buffer}}];
  if (!latent) {
    const pixels = sample(image, w, h);
    if (!print) watercolor(pixels, w, h, accent);
    const poster = device.createTexture({size:[w,h],format:'rgba8unorm',
      usage:GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST});
    device.queue.writeTexture({texture:poster}, pixels, {bytesPerRow:w * 4}, [w,h]);
    entries.push({binding:1, resource:poster.createView()},
      {binding:2, resource:device.createSampler({magFilter:'linear',minFilter:'linear'})});
  }
  const pipeline = await compiled;
  const group = device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries});
  let busy = false;
  return (time, ratio) => {
    // Do not enqueue frames faster than the GPU can complete them.
    if (busy) return false;
    const size = [canvas.width, canvas.height];
    const uniforms = latent ?
      new Float32Array([...size, ratio, time*.3, time*.1,.8,.1,2.5,.55,1,1,.18,1.025,1.015,1.04,.94,
        0,0,0,0,...bg,...accent,...bg,...mesh.flat()]) :
      print ? dots(size, ratio, accent, w/h) :
      new Float32Array([...size,w,h,...drift(time),...bg,...white,...accent,0,0,0,1]);
    device.queue.writeBuffer(buffer, 0, uniforms);
    const encoder = device.createCommandEncoder();
    const pass = encoder.beginRenderPass({colorAttachments:[{
      view:ctx.getCurrentTexture().createView(), clearValue:[0,0,0,1], loadOp:'clear', storeOp:'store',
    }]});
    pass.setPipeline(pipeline);
    pass.setBindGroup(0,group);
    pass.draw(print ? 6 : 3);
    pass.end();
    device.queue.submit([encoder.finish()]);
    busy = true;
    device.queue.onSubmittedWorkDone().then(() => { busy = false; });
  };
}
