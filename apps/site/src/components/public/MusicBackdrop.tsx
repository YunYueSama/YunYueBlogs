'use client';

import { useEffect, useRef, useState, useLayoutEffect, type CSSProperties } from 'react';
import { FoliaSurface } from './FoliaSurface';
import { backgroundDefaults, staticMusicMedia, type MusicBackground, type BackgroundTuning } from './music-appearance';

type Scene = MusicBackground | 'nebbia' | 'still';
const bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

// On machines without WebGPU the veil can cover 57,600 pixels. Tabulate one
// cycle once per surface, keeping the original grain resolution and frame rate.
function latentGrain() {
  const scale = 4096 / (2 * Math.PI);
  const drift = new Float32Array(4096);
  const level = new Float32Array(4096);
  for (let i = 0; i < drift.length; i++) {
    const wave = Math.sin(i / scale);
    drift[i] = 2.5 * wave * scale;
    level[i] = 16 * .14 / Math.max(.14, Math.abs(wave)) - .5;
  }
  return (grain: ImageData, time: number) => {
    const { width, height, data } = grain;
    for (let y = 0; y < height; y++) {
      const twist = (1.6 * Math.sin(time * .34 + y * .045) + time * .3) * scale;
      const phase = (time * .18 - y * .04) * scale;
      for (let x = 0; x < width; x++) {
        const shift = drift[Math.round(x * (.023 * scale) + phase) & 4095];
        const threshold = level[Math.round(x * (.038 * scale) + twist + shift) & 4095];
        const ink = threshold > bayer[(y & 3) * 4 + (x & 3)] ? 255 : 0;
        const k = (y * width + x) * 4;
        data[k] = data[k + 1] = data[k + 2] = ink;
        data[k + 3] = 255;
      }
    }
  };
}

// Each track keeps its composition when the panel is resized or revisited.
function points(seed: string, count: number) {
  let state = 373;
  for (const ch of seed) state = (Math.imul(state, 31) + ch.charCodeAt(0)) >>> 0;
  const next = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
  return Array.from({ length: count }, () => ({
    x: next(),
    y: next(),
    r: next(),
    v: next(),
    p: next() * 6.28,
  }));
}

// Keep the artwork drawable even when its CDN does not grant pixel readback.
// A soft disc is cached for each of six regions, then moved on a small surface.
function palette(img: HTMLImageElement | null) {
  const sample = document.createElement('canvas');
  sample.width = 3;
  sample.height = 2;
  const source = sample.getContext('2d')!;
  if (img?.naturalWidth) {
    source.imageSmoothingQuality = 'high';
    source.drawImage(img, 0, 0, 3, 2);
  }
  return ['#467295', '#714780', '#6ca0a3', '#344272', '#854e67', '#2c595c'].map((color, i) => {
    const disc = document.createElement('canvas');
    disc.width = disc.height = 96;
    const brush = disc.getContext('2d')!;
    brush.fillStyle = color;
    brush.fillRect(0, 0, 96, 96);
    brush.imageSmoothingEnabled = false;
    brush.drawImage(sample, i % 3, Math.floor(i / 3), 1, 1, 0, 0, 96, 96);
    brush.globalCompositeOperation = 'destination-in';
    const falloff = brush.createRadialGradient(48, 48, 0, 48, 48, 48);
    falloff.addColorStop(0, '#fff');
    falloff.addColorStop(0.48, '#ffffffa6');
    falloff.addColorStop(1, '#fff0');
    brush.fillStyle = falloff;
    brush.fillRect(0, 0, 96, 96);
    return disc;
  });
}

// Reuse one refracted bead instead of calculating a new gradient per drop and frame.
function rainBead() {
  const sprite = document.createElement('canvas');
  sprite.width = 32;
  sprite.height = 40;
  const pen = sprite.getContext('2d')!;
  const reflection = pen.createRadialGradient(20, 28, 1, 16, 20, 18);
  reflection.addColorStop(0, '#fffadc');
  reflection.addColorStop(0.2, '#fff2c494');
  reflection.addColorStop(0.47, '#24222d4a');
  reflection.addColorStop(0.87, '#12121ca1');
  reflection.addColorStop(1, '#f0f0ff66');
  pen.fillStyle = reflection;
  pen.beginPath();
  pen.ellipse(16, 20, 14, 18, 0, 0, 2 * Math.PI);
  pen.fill();
  return sprite;
}

function Field({
  kind,
  seed,
  image,
  moving,
}: {
  kind: Exclude<Scene, 'monet' | 'still'>;
  seed: string;
  image: HTMLImageElement | null;
  moving: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const texture = useRef<HTMLCanvasElement>(null);
  const elapsed = useRef(0);
  const play = useRef<(run: boolean) => void>(() => {});
  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const noise = texture.current?.getContext('2d');
    const paintGrain = noise && latentGrain();
    const colors = kind === 'latent' ? palette(image) : [];
    const bead = kind === 'nebbia' ? rainBead() : null;
    const dots = points(seed, kind === 'sora' ? 150 : kind === 'common' ? 35 : 175);
    let w = 0,
      h = 0,
      frame = 0,
      previous = 0,
      active = false;
    const period = 1000 / (kind === 'latent' ? 16 : 24);
    // The threshold pattern moves independently of the softer colour field.
    let grain: ImageData | undefined;
    const draw = (time: number) => {
      ctx.clearRect(0, 0, w, h);
      if (kind === 'latent') {
        colors.forEach((disc, i) => {
          const a = i * 1.047 + time * 0.14;
          const x = 0.5 + 0.44 * Math.cos(a + 0.5 * Math.sin(time * 0.31 + i));
          const y = 0.5 + 0.43 * Math.sin(a * 2.1 + 0.4 * Math.cos(time * 0.24 + i));
          ctx.drawImage(disc, (x - 0.66) * w, (y - 0.8) * h, 1.32 * w, 1.6 * h);
        });
        if (!noise || !grain || !paintGrain) return;
        paintGrain(grain, time);
        noise.putImageData(grain, 0, 0);
      } else if (kind === 'nomand') {
        const tile = document.createElement('canvas');
        tile.width = tile.height = 12;
        const g = tile.getContext('2d')!;
        bayer.forEach((n, i) => {
          const value = 16 * n + 8;
          g.fillStyle = 'rgb(' + value + ',' + value + ',' + value + ')';
          g.fillRect((i % 4) * 3, Math.floor(i / 4) * 3, 3, 3);
        });
        ctx.fillStyle = ctx.createPattern(tile, 'repeat')!;
        ctx.fillRect(0, 0, w, h);
      } else {
        dots.forEach(({ x, y, r, v, p }, i) => {
          ctx.save();
          if (kind === 'sora') {
            const cx = ((x + time * (0.008 + 0.024 * v)) % 1) * w;
            const cy = (y + 0.005 * Math.sin(time * 0.3 + p)) * h;
            ctx.fillStyle = i % 3 ? '#f9fbff' : '#b1d8ff';
            ctx.globalAlpha = 0.56 + 0.42 * Math.sin(p + time * (1 + v * 2.5));
            ctx.beginPath();
            ctx.arc(cx, cy, 0.55 + 1.38 * r * r, 0, 6.29);
            ctx.fill();
          } else if (kind === 'common') {
            const phase = p + (time * 6.28) / (30 + 30 * v);
            ctx.translate(x * w + 26 * Math.sin(phase), y * h + 32 * Math.cos(phase));
            ctx.rotate(phase * (i % 2 ? 1 : -1));
            const s = i < 15 ? 20 + r * 50 : 1 + r * 2;
            ctx.fillStyle = ctx.strokeStyle = i % 2 ? '#b5fff5' : '#d9cdff';
            ctx.lineWidth = 1.6;
            ctx.globalAlpha = 0.11 + r * 0.1;
            ctx.beginPath();
            if (i >= 15 || i % 4 === 0) ctx.arc(0, 0, s, 0, 6.29);
            else {
              const sides = 3 + (i % 4);
              for (let n = 0; n < sides; n++)
                ctx.lineTo(s * Math.cos((n * 6.283) / sides), s * Math.sin((n * 6.283) / sides));
              ctx.closePath();
            }
            if (i >= 15 || i % 3 === 0) ctx.fill();
            else ctx.stroke();
          } else if (bead) {
            const speed = Math.max(0, v - 0.72) ** 2;
            const cy = ((y + time * speed) % 1) * h;
            const cx = x * w + Math.sin(cy * 0.045 + p) * 1.4;
            const radius = (1.4 + r * r * 4 + speed * 88) * Math.min(1, w / 650);
            ctx.globalAlpha = 0.36 + 0.56 * r;
            if (speed > 0.018) {
              ctx.fillStyle = '#27252e38';
              ctx.fillRect(cx - 0.7, cy - speed * 900, 1.4, speed * 900);
            }
            ctx.drawImage(bead, cx - radius, cy - radius * 1.25, radius * 2, radius * 2.5);
          }
          ctx.restore();
        });
      }
    };
    const animate = (stamp: number) => {
      if (!previous || stamp - previous >= period - 1) {
        if (previous) elapsed.current += Math.min(0.15, (stamp - previous) / 1000);
        previous = stamp;
        draw(elapsed.current);
      }
      frame = requestAnimationFrame(animate);
    };
    const sync = () => {
      cancelAnimationFrame(frame);
      previous = 0;
      if (active && kind !== 'nomand') frame = requestAnimationFrame(animate);
    };
    play.current = (run) => {
      active = run;
      sync();
    };
    const resize = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (!width || !height) return;
      const scale = Math.min(
        1,
        (kind === 'latent' ? 240 : 1280) / width,
        (kind === 'latent' ? 144 : 800) / height,
      );
      w = canvas.width = Math.max(1, Math.round(width * scale));
      h = canvas.height = Math.max(1, Math.round(height * scale));
      if (noise) {
        noise.canvas.width = Math.min(320, Math.ceil(width / 4));
        noise.canvas.height = Math.min(180, Math.ceil(height / 4));
        grain = noise.createImageData(noise.canvas.width, noise.canvas.height);
      }
      draw(elapsed.current);
    });
    resize.observe(canvas);
    return () => {
      resize.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [kind, seed, image]);
  useEffect(() => {
    play.current(moving);
  }, [moving, kind, seed, image]);
  return (
    <>
      <canvas ref={ref} className={kind === 'latent' ? 'latent-mesh' : 'scene-field'} />
      {kind === 'latent' && <canvas ref={texture} className="latent-mesh latent-dither" />}
    </>
  );
}

function WatercolorFilter() {
  return (
    <svg width="0" height="0" aria-hidden="true" className="monet-filter">
      <defs>
        <filter id="music-watercolor" colorInterpolationFilters="sRGB">
          <feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  .2126 .7152 .0722 0 0" result="luma" />
          <feComponentTransfer in="luma" result="midtone">
            <feFuncA type="linear" slope={1 / 0.55} />
          </feComponentTransfer>
          <feComponentTransfer in="luma" result="highlight">
            <feFuncA type="linear" slope={1 / 0.45} intercept={-0.55 / 0.45} />
          </feComponentTransfer>
          <feFlood floodColor="var(--monet-shadow)" result="shadow" />
          <feFlood floodColor="var(--accent)" />
          <feComposite in2="midtone" operator="in" result="tint" />
          <feFlood floodColor="var(--monet-light)" />
          <feComposite in2="highlight" operator="in" result="light" />
          <feMerge>
            <feMergeNode in="shadow" />
            <feMergeNode in="tint" />
            <feMergeNode in="light" />
          </feMerge>
          <feComposite in2="SourceGraphic" operator="arithmetic" k2=".34" k3=".66" />
        </filter>
      </defs>
    </svg>
  );
}

export function MusicBackdrop({
  source,
  mode,
  playing,
  spectrum,
  scene = mode,
  tuning = backgroundDefaults[mode],
  seed,
}: {
  source: HTMLImageElement | null;
  mode: MusicBackground;
  playing: boolean;
  spectrum: boolean;
  scene?: Scene;
  tuning?: BackgroundTuning;
  seed: string;
}) {
  const root = useRef<HTMLDivElement>(null);
  const engine = useRef<Worker | null>(null);
  const bars = useRef<HTMLCanvasElement>(null);
  const fallback = useRef<HTMLCanvasElement>(null);
  const [visible, setVisible] = useState(false);
  const [rendered, setRendered] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [roomForBars, setRoomForBars] = useState(false);
  useEffect(() => {
    const preferences = matchMedia(staticMusicMedia);
    const sync = () => setEnabled(!preferences.matches && !(navigator as Navigator & {
      connection?: { saveData?: boolean };
    }).connection?.saveData);
    sync();
    preferences.addEventListener('change', sync);
    return () => preferences.removeEventListener('change', sync);
  }, []);
  useEffect(() => {
    const wide = matchMedia('(min-width: 1001px) and (min-height: 541px)');
    const update = () => setRoomForBars(wide.matches);
    update();
    wide.addEventListener('change', update);
    return () => wide.removeEventListener('change', update);
  }, []);
  const showBars = spectrum && enabled && roomForBars;
  const [preview, setPreview] = useState(false);
  useEffect(() => {
    setPreview(true);
    const timer = setTimeout(() => setPreview(false), 2400);
    return () => clearTimeout(timer);
  }, [scene]);
  useEffect(() => {
    let intersecting = false;
    const update = () => setVisible(intersecting && !document.hidden);
    const observer = new IntersectionObserver(([entry]) => {
      intersecting = entry.isIntersecting;
      update();
    });
    observer.observe(root.current!);
    document.addEventListener('visibilitychange', update);
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', update);
    };
  }, []);
  const moving = enabled && visible && (playing || preview) && scene !== 'still';
  const reactive = scene === 'latent' && rendered;
  useEffect(() => {
    if (!playing || !visible || !enabled || (!reactive && !showBars)) return;
    let closed = false;
    let stop: (() => void) | undefined;
    void import('./folia/audioOverlay').then(({observeSpectrum}) => {
      if (closed) return;
      stop = observeSpectrum(bars.current, reactive ? bands => engine.current?.postMessage({bands}) : undefined);
    }).catch(() => {
      // A restricted captureStream or an unavailable chunk leaves the time-driven scene intact.
    });
    return () => {
      closed = true;
      stop?.();
      if (reactive) engine.current?.postMessage({bands: [0, 0, 0, 0, 0, 0]});
    };
  }, [playing, enabled, visible, reactive, showBars, seed]);
  const needsCover = scene === 'latent' || scene === 'monet' || scene === 'nomand';
  const readable = source && (source.crossOrigin === 'anonymous' || source.getAttribute('src')?.startsWith('/'));
  // Display-only images can still be drawn into a canvas as long as no pixels are read back.
  const poster = !rendered && (scene === 'monet' || scene === 'nomand') && source;
  useLayoutEffect(() => {
    const canvas = fallback.current;
    if (!poster || !canvas) return;
    const ratio = Math.min(1, 480 / Math.max(poster.naturalWidth, poster.naturalHeight));
    canvas.width = Math.max(1, Math.round(poster.naturalWidth * ratio));
    canvas.height = Math.max(1, Math.round(poster.naturalHeight * ratio));
    canvas.getContext('2d')?.drawImage(poster, 0, 0, canvas.width, canvas.height);
  }, [poster]);

  return (
    <div
      ref={root}
      className="music-backdrop"
      data-background={mode}
      data-scene={scene}
      data-renderer={rendered ? 'folia' : 'fallback'}
      data-moving={moving}
      style={
        { '--background-alpha': tuning.opacity, '--background-blur': tuning.blur + 'px' } as CSSProperties
      }
      aria-hidden="true"
    >
      {scene === 'monet' && <WatercolorFilter />}
      {scene === 'nomand' && (
        <svg width="0" height="0">
          <defs>
            <filter id="music-inkscreen" colorInterpolationFilters="sRGB">
              <feColorMatrix type="saturate" values="0" />
              <feComponentTransfer>
                <feFuncR type="discrete" tableValues="0.025 .16 .45 .88" />
                <feFuncG type="discrete" tableValues="0.07 .31 .62 .94" />
                <feFuncB type="discrete" tableValues="0.15 .44 .68 .88" />
              </feComponentTransfer>
            </filter>
          </defs>
        </svg>
      )}
      <div className="backdrop-field">
        {scene === 'nebbia' && (
          <>
            <div className="street-lights" />
            <canvas className="mist-glass" />
          </>
        )}
        <div className="backdrop-texture">
          {poster && <canvas ref={fallback} className="fallback-poster" />}
          {!rendered && scene !== 'monet' && scene !== 'still' && (
            <Field
              key={scene}
              kind={scene}
              seed={seed}
              image={scene === 'latent' ? source : null}
              moving={moving}
            />
          )}
        </div>
        {enabled && scene !== 'still' && (!needsCover || readable) && (
          <FoliaSurface
            instance={engine}
            key={scene + ':' + seed}
            mode={scene}
            seed={seed}
            image={needsCover ? source : null}
            running={moving}
            onReady={setRendered}
          />
        )}
      </div>
      <div className="backdrop-wash" />
      {showBars && <canvas ref={bars} className="monet-spectrum" width={338} height={40} />}
    </div>
  );
}
