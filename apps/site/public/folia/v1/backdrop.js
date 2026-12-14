// SPDX-License-Identifier: AGPL-3.0-only
// Standalone OffscreenCanvas scene worker, 2026-12-14. See ../index.html.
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

async function start({surface,mode,bitmap,seed}) {
  canvas = surface;
  period = 1000 / (mode === 'latent' || mode === 'monet' ? 16 : 24);
  try {
    switch (mode) {
      case 'nebbia': paint = await (await import('./field.js')).createRain(canvas); break;
      case 'common': paint = (await import('./field.js')).createShapes(canvas,seed); break;
      case 'sora': paint = (await import('./sora.js')).createStars(canvas); break;
      default: paint = await (await import('./poster.js')).createPoster(canvas,mode,bitmap);
    }
    render();
  } finally {
    bitmap?.close();
  }
}
self.onmessage = ({data}) => {
  if (data.surface) {
    start(data).catch(() => postMessage({failed:true}));
    return;
  }
  if (data.size) dimensions = data.size;
  if (data.running !== undefined) running = data.running;
  render();
};
