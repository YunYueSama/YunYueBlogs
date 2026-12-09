'use client';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { backgroundDefaults, type MusicBackground, type BackgroundTuning } from './music-appearance';

// Six averaged cover regions survive cross-origin artwork: draw only, never read pixels back.
function LatentMesh({ cover }: { cover: string }) {
  const colors = useRef<HTMLCanvasElement>(null);
  const echo = useRef<HTMLCanvasElement>(null);
  const texture = useRef<HTMLCanvasElement>(null);
  const art = useRef<HTMLImageElement>(null);
  const sample = () => {
    const img = art.current;
    if (!img?.naturalWidth) return;
    // Both drifting fields reuse six cover samples; no palette requests or frame-by-frame sampling.
    for (const canvas of [colors.current, echo.current]) {
      const ctx = canvas?.getContext('2d');
      if (!ctx) continue;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, 3, 2);
    }
  };
  useEffect(sample, [cover]);
  useEffect(() => {
    const ctx = texture.current?.getContext('2d');
    if (!ctx) return;
    const pattern = [0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5];
    const paint = () => {
      const canvas = ctx.canvas;
      const width = Math.max(1, Math.min(512, Math.round(canvas.clientWidth / 2.5)));
      const height = Math.max(1, Math.min(320, Math.round(canvas.clientHeight / 2.5)));
      canvas.width = width;
      canvas.height = height;
      const image = ctx.createImageData(width,height);
      for (let y=0; y<image.height; y++) for (let x=0; x<image.width; x++) {
        const wave = Math.sin(x*.025 + y*.037 + 2*Math.sin(y*.045) + Math.cos(x*.034));
        const tone = .15 / Math.max(.15, Math.abs(wave));
        const ink = tone > (pattern[(y%4)*4+x%4]+.5)/16 ? 255 : 0;
        const at = (y*image.width+x)*4;
        image.data[at]=image.data[at+1]=image.data[at+2]=ink;
        image.data[at+3]=255;
      }
      ctx.putImageData(image,0,0);
    };
    const resize = new ResizeObserver(paint);
    resize.observe(ctx.canvas);
    return () => resize.disconnect();
  }, []);
  return <><canvas ref={colors} width={3} height={2} className="latent-mesh"/>
    <canvas ref={echo} width={3} height={2} className="latent-mesh latent-echo"/>
    <canvas ref={texture} width={256} height={144} className="latent-dither"/>
    {cover && <img key={cover} ref={art} hidden src={cover} alt="" decoding="async" referrerPolicy="no-referrer" onLoad={sample}/>}</>;
}

function WatercolorFilter() {
  return <svg width="0" height="0" aria-hidden="true" className="monet-filter"><defs>
    <filter id="music-watercolor" colorInterpolationFilters="sRGB">
      <feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  .2126 .7152 .0722 0 0" result="luma"/>
      <feComponentTransfer in="luma" result="midtone"><feFuncA type="linear" slope={1/.55}/></feComponentTransfer>
      <feComponentTransfer in="luma" result="highlight"><feFuncA type="linear" slope={1/.45} intercept={-.55/.45}/></feComponentTransfer>
      <feFlood floodColor="var(--monet-shadow)" result="shadow"/>
      <feFlood floodColor="var(--accent)"/><feComposite in2="midtone" operator="in" result="tint"/>
      <feFlood floodColor="var(--monet-light)"/><feComposite in2="highlight" operator="in" result="light"/>
      <feMerge><feMergeNode in="shadow"/><feMergeNode in="tint"/><feMergeNode in="light"/></feMerge>
      <feComposite in2="SourceGraphic" operator="arithmetic" k2=".34" k3=".66"/>
    </filter></defs></svg>;
}

export function MusicBackdrop({ mode, cover, playing, tuning = backgroundDefaults[mode] }: { mode: MusicBackground; cover: string; playing: boolean; tuning?: BackgroundTuning }) {
  const root = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  useEffect(() => {
    setPreviewing(true);
    const timer = setTimeout(() => setPreviewing(false), 2400);
    return () => clearTimeout(timer);
  }, [mode]);
  useEffect(() => {
    let intersecting = false;
    const update = () => setVisible(intersecting && !document.hidden);
    const observer = new IntersectionObserver(([entry]) => { intersecting = entry.isIntersecting; update(); });
    if (root.current) observer.observe(root.current);
    document.addEventListener('visibilitychange', update);
    return () => { observer.disconnect(); document.removeEventListener('visibilitychange', update); };
  }, []);
  return <div ref={root} className="music-backdrop" data-background={mode} data-moving={(playing || previewing) && visible} style={{'--background-alpha':tuning.opacity,'--background-blur':tuning.blur+'px'} as CSSProperties} aria-hidden="true">
    {mode === 'latent' && <LatentMesh key={cover} cover={cover}/>}
    {mode === 'monet' && <WatercolorFilter/>}
    {cover && (mode === 'monet' || mode === 'nomand') && <img src={cover} alt="" decoding="async" referrerPolicy="no-referrer"/>}
    <div className="backdrop-field"/><div className="backdrop-texture"/><div className="backdrop-wash"/>
  </div>;
}
