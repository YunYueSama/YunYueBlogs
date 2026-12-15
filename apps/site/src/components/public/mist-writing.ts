import { mistFullStrokeUrl, mistLoadTimeout, mistScript, mistStrokeUrl } from './music-appearance';
import type { LyricLine } from './lyrics';

// AnimCJK medians distributed with Folia 0.1.4, under public/nebbia/ARPHICPL.TXT.
// Index the packed data once; only build paths for the current lyric.
type PenPoint = { x: number; y: number; length: number };
type Stroke = { path: PenPoint[]; length: number };
type Ink = { strokes: Stroke[]; length: number };
type Lookup = (character: string) => Ink | undefined;
type Dictionary = { index: Map<number, number>; lookup: Lookup };
const pending = new Map<string, Promise<Dictionary>>();
const glassCache = new WeakMap<HTMLCanvasElement, HTMLCanvasElement>();

function dictionary(url: string) {
  let request = pending.get(url);
  if (!request) {
    request = loadMedians(url).catch(error => {
      pending.delete(url);
      throw error;
    });
    pending.set(url, request);
  }
  return request;
}

async function loadMedians(url: string): Promise<Dictionary> {
  const early = url === mistStrokeUrl ? window.yunyueMistStrokes : undefined;
  if (early) delete window.yunyueMistStrokes;
  const response = early ? new Response(await early) :
    await fetch(url, { cache: 'force-cache', signal: AbortSignal.timeout?.(mistLoadTimeout) });
  if (!response.ok || !response.body) throw Error('Missing stroke data');
  const compressed = response.body.pipeThrough(new DecompressionStream('gzip'));
  const data = new DataView(await new Response(compressed).arrayBuffer());
  if (data.getUint32(0) !== 0x4e425354 || data.getUint32(4, true) !== 1) throw Error('Invalid NBST');
  const index = new Map<number, number>();
  let offset = 12;
  const count = data.getUint32(8, true);
  for (let i = 0; i < count; i++) {
    index.set(data.getUint32(offset, true), offset + 4);
    const strokes = data.getUint16(offset + 4, true);
    offset += 6;
    for (let j = 0; j < strokes; j++) offset += 2 + data.getUint16(offset, true) * 4;
  }
  const lookup: Lookup = (character) => {
    let at = index.get(character.codePointAt(0)!);
    if (at === undefined) return;
    const strokes: Stroke[] = [];
    const n = data.getUint16(at, true);
    at += 2;
    let length = 0;
    for (let i = 0; i < n; i++) {
      const path: PenPoint[] = [];
      const points = data.getUint16(at, true);
      at += 2;
      let distance = 0;
      for (let k = 0; k < points; k++) {
        const x = data.getInt16(at, true) / 1024;
        const y = data.getInt16(at + 2, true) / 1024;
        at += 4;
        const last = path.at(-1);
        if (last) distance += Math.hypot(x - last.x, y - last.y);
        path.push({ x, y, length: distance });
      }
      if (distance) strokes.push({ path, length: distance });
      length += distance;
    }
    if (strokes.length) return { strokes, length };
  };
  return { index, lookup };
}

// A soft street reflection is painted once per resize. The sharper view below
// the glass is exposed by removing successive sections of each stroke.
function fog(width: number, height: number) {
  const glass = document.createElement('canvas');
  glass.width = width;
  glass.height = height;
  const brush = glass.getContext('2d')!;
  brush.scale(width, height);
  const base = brush.createLinearGradient(0, 0, 0, 1);
  base.addColorStop(0, '#26262c');
  base.addColorStop(0.28, '#898994');
  base.addColorStop(0.54, '#a4a3af');
  base.addColorStop(0.78, '#81818c');
  base.addColorStop(1, '#242528');
  brush.fillStyle = base;
  brush.fillRect(0, 0, 1, 1);
  const pool = (x: number, y: number, w: number, h: number, color: string) => {
    brush.save();
    brush.translate(x, y);
    brush.scale(w, h);
    const gradient = brush.createRadialGradient(0, 0, 0, 0, 0, 1);
    gradient.addColorStop(0, color);
    gradient.addColorStop(1, color.slice(0, 7) + '00');
    brush.fillStyle = gradient;
    brush.fillRect(-1, -1, 2, 2);
    brush.restore();
  };
  for (let i = 0; i < 12; i++) pool(i * 0.094, 0.52, 0.042, 0.36, '#23212944');
  // Tall verses put the opening characters against the dark upper edge.
  pool(0.5, 0.28, 0.42, 0.23, '#e2e3fa79');
  pool(0.42, 0.53, 0.41, 0.36, '#d5d3e5b5');
  pool(0.47, 0.61, 0.15, 0.26, '#c9c8ff');
  pool(0.46, 0.62, 0.078, 0.15, '#ffffff');
  pool(0.14, 0.54, 0.13, 0.26, '#fcffdd');
  pool(0.85, 0.48, 0.085, 0.22, '#efc990b8');
  pool(0.37, 0.34, 0.063, 0.09, '#efc38ddd');
  pool(0.02, 0.34, 0.09, 0.12, '#f6ce9de3');
  return glass;
}

// Limit the last segment by arc length, leaving a small bead at the moving tip.
function write(ctx: CanvasRenderingContext2D, ink: Ink, progress: number, size: number) {
  const movingTip = progress < 1 && size > 28;
  const gap = Math.min(0.045, 0.22 / ink.strokes.length);
  const span = 1 - (ink.strokes.length - 1) * gap;
  // Keep the counters in dense glyphs open. Pixel density should affect only
  // the minimum raster width, never the relative weight of a character.
  const thickness = Math.max(1.35 / size, 0.074 * Math.min(1, Math.sqrt(5 / ink.strokes.length)));
  ctx.lineWidth = thickness;
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.beginPath();
  let x = 0,
    y = 0;
  for (const { path, length } of ink.strokes) {
    if (progress <= 0) break;
    const duration = (length / ink.length) * span;
    const t = Math.min(1, progress / duration);
    const limit = length * t * (0.4 + 0.6 * t * (3 - t * 2));
    ctx.moveTo(path[0].x, path[0].y);
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1],
        b = path[i];
      const u = Math.min(1, (limit - a.length) / Math.max(0.00001, b.length - a.length));
      x = a.x + (b.x - a.x) * u;
      y = a.y + (b.y - a.y) * u;
      if (i < path.length - 1 && u === 1) {
        const next = path[i + 1];
        // Round the bend without jumping ahead of the fingertip.
        const step = Math.min(0.45, (limit - b.length) / Math.max(0.00001, next.length - b.length));
        ctx.quadraticCurveTo(x, y, x + (next.x - x) * step, y + (next.y - y) * step);
      } else ctx.lineTo(x, y);
      if (limit <= b.length) break;
    }
    progress -= duration + gap;
  }
  ctx.stroke();
  if (movingTip) {
    ctx.globalCompositeOperation = 'source-over';
    const bead = ctx.createRadialGradient(x + 0.011, y + 0.018, 0.002, x, y, thickness * 0.67);
    bead.addColorStop(0, '#fffff0dc');
    bead.addColorStop(0.36, '#b5afaa60');
    bead.addColorStop(1, '#14131c80');
    ctx.fillStyle = bead;
    ctx.beginPath();
    ctx.arc(x, y, thickness * 0.65, 0, Math.PI * 2);
    ctx.fill();
  }
}

export type MistWriter = (root: HTMLElement, characters: string[], signal: AbortSignal) =>
  ((cursor: number) => void) | undefined;

// Resolve the shared dictionary before mounting a verse. Each subsequent line
// can then draw at the live media position in the very first layout pass.
export async function prepareMistWriter(lines: LyricLine[]): Promise<MistWriter> {
  let lookup: Lookup | undefined;
  if (lines.some(line => mistScript.test(line.text))) {
    const compact = await dictionary(mistStrokeUrl);
    lookup = compact.lookup;
    const missing = lines.some(line => Array.from(line.text).some(
      ch => mistScript.test(ch) && !compact.index.has(ch.codePointAt(0)!),
    ));
    if (missing) {
      // A new song may need a glyph outside the compact set. On a slow or
      // offline connection retain its other strokes and draw missing glyphs locally.
      lookup = (await dictionary(mistFullStrokeUrl).catch(() => compact)).lookup;
    }
  }
  return (root, characters, signal) => mistWriter(root, characters, signal, lookup);
}

function mistWriter(root: HTMLElement, characters: string[], signal: AbortSignal, lookup?: Lookup) {
  const canvas = root.closest('.music-page-stage')?.querySelector<HTMLCanvasElement>('.mist-glass');
  const ctx = canvas?.getContext('2d');
  if (!canvas || !ctx) return;
  const nodes = [...root.querySelectorAll<HTMLElement>('[data-character]')];
  const glyphs = characters.map((ch) => lookup?.(ch));
  let glass: HTMLCanvasElement;
  let boxes: { left: number; top: number; size: number; fontSize: number; angle: number }[] = [];
  let last = -1;
  let target = 0;
  const paint = (cursor: number) => {
    target = cursor;
    if (cursor === last || !boxes.length) return;
    // Reverse seeks and layout changes reset the mask. Forward frames redraw
    // only the active character, using a fixed-size portion of the cached fog.
    if (last < 0 || cursor < last) {
      ctx.drawImage(glass, 0, 0);
      last = 0;
    }
    for (let i = Math.floor(last); i < cursor; i++) {
      const { left, top, size, fontSize, angle } = boxes[i];
      const ink = glyphs[i];
      const amount = Math.min(1, cursor - i);
      if (ink && last > i) {
        const x = Math.round(left - size * 0.54),
          y = Math.round(top - size * 0.54);
        const side = Math.ceil(size * 1.08);
        ctx.drawImage(glass, x, y, side, side, x, y, side, side);
      }
      ctx.save();
      ctx.translate(left, top);
      ctx.rotate(angle);
      ctx.globalCompositeOperation = 'destination-out';
      if (ink) {
        ctx.scale(size, size);
        ctx.translate(-0.5, -0.5);
        write(ctx, ink, amount, size);
      } else {
        // A narrow Latin letter needs the same cap height as the rest of its word.
        ctx.font = '600 ' + fontSize + 'px "Segoe Print", "Bradley Hand", KaiTi, "Yu Gothic", serif';
        ctx.textBaseline = 'middle';
        ctx.textAlign = 'center';
        // Erase a fraction of the remaining fog without repainting a neighboring letter.
        const cleared = Math.max(0, last - i);
        ctx.globalAlpha = (amount - cleared) / (1 - cleared);
        ctx.fillText(characters[i], 0, 0, size);
      }
      ctx.restore();
    }
    last = cursor;
  };
  const measure = () => {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const scale = Math.min(devicePixelRatio, 1.75, 1920 / rect.width, 1280 / rect.height);
    const width = Math.round(rect.width * scale),
      height = Math.round(rect.height * scale);
    const previous = glassCache.get(canvas);
    if (previous?.width === width && previous.height === height) {
      glass = previous;
    } else {
      canvas.width = width;
      canvas.height = height;
      glass = fog(width, height);
      glassCache.set(canvas, glass);
    }
    boxes = nodes.map((node, i) => {
      const r = node.getBoundingClientRect();
      return {
        left: (r.x + r.width / 2 - rect.x) * scale,
        top: (r.y + r.height / 2 - rect.y) * scale,
        size: Math.max(1, Math.min(r.width, r.height) * scale * 0.93),
        fontSize: r.height * scale * 0.82,
        angle: 0.055 * Math.sin(i * 3.8 + 1),
      };
    });
    last = -1;
    paint(target);
    canvas.dataset.ready = '';
    root.dataset.mistReady = '';
  };
  const resize = new ResizeObserver(measure);
  resize.observe(canvas);
  resize.observe(root);
  document.fonts.addEventListener('loadingdone', measure, { signal });
  signal.addEventListener(
    'abort',
    () => {
      resize.disconnect();
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      delete canvas.dataset.ready;
      delete root.dataset.mistReady;
    },
    { once: true },
  );
  measure();
  return paint;
}
