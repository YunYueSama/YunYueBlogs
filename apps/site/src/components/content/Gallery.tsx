'use client';
import { imageVariant } from '@/lib/image-variants';
import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, ExternalLink, Minus, Plus, X } from 'lucide-react';
export type ImageItem = { url: string; caption: string; thumbnail?: string; preview?: string };
export function Gallery({
  images,
  label,
  compact = false,
  previewOnly = false,
  initialIndex = 0,
  onClose,
}: {
  images: ImageItem[];
  label: string;
  compact?: boolean;
  previewOnly?: boolean;
  initialIndex?: number;
  onClose?: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [opened, setOpened] = useState(previewOnly);
  const [index, setIndex] = useState(initialIndex),
    [zoom, setZoom] = useState(false);
  const [failed, setFailed] = useState(false);
  const pos = useRef<number | null>(null);
  const select = (next: number) => {
    setFailed(false);
    setIndex((next + images.length) % images.length);
    setZoom(false);
  };
  const show = (next: number) => {
    setOpened(true);
    select(next);
    dialog.current?.showModal();
  };
  const item = images[index];
  useEffect(()=>{if(previewOnly)dialog.current?.showModal();},[previewOnly]);
  useEffect(
    () => () => {
      dialog.current?.close();
    },
    [],
  );
  if (!item) return null;
  return (
    <>
      {!previewOnly && <div className={compact ? 'moment-gallery' : 'photo-grid'}>
        {images.map((image, i) => (
          <figure key={image.url + i}>
            <button
              aria-label={'预览' + (image.caption || label) + '，第' + (i + 1) + '张'}
              onClick={() => show(i)}
            >
              <img loading="lazy" alt={image.caption || label} src={image.thumbnail || imageVariant(image.url,480)} />
            </button>
            {!compact && image.caption && <figcaption>{image.caption}</figcaption>}
          </figure>
        ))}
      </div>}
      <dialog
        ref={dialog}
        className="image-lightbox"
        onClose={() => {setOpened(false);onClose?.();}}
        aria-label={label + ' · 大图预览'}
        onKeyDown={(event) => {
          if (event.key === 'ArrowRight') {
            event.preventDefault();
            select(index + 1);
          }
          if (event.key === 'ArrowLeft') {
            event.preventDefault();
            select(index - 1);
          }
        }}
      >
        <div className="lightbox-inner">
          <header>
            <span>
              {index + 1} / {images.length}
            </span>
            <div>
              <a href={item.url} target="_blank" rel="noreferrer" aria-label="查看原图">
                <ExternalLink />
              </a>
              <button aria-label={zoom ? '缩小' : '放大'} onClick={() => setZoom(!zoom)}>
                {zoom ? <Minus /> : <Plus />}
              </button>
              <button aria-label="关闭预览" onClick={() => dialog.current?.close()}>
                <X />
              </button>
            </div>
          </header>
          <div className="lightbox-stage">
            {images.length > 1 && (
              <button aria-label="上一张" onClick={() => select(index - 1)}>
                <ChevronLeft />
              </button>
            )}
            <div
              className="lightbox-canvas"
              data-zoom={zoom}
              onTouchStart={(event) => {
                pos.current = event.touches[0].clientX;
              }}
              onTouchEnd={(event) => {
                const start = pos.current;
                pos.current = null;
                if (!zoom && start != null && Math.abs(event.changedTouches[0].clientX - start) > 55)
                  select(index + (event.changedTouches[0].clientX < start ? 1 : -1));
              }}
            >
              {opened && (failed ?
                <button className="lightbox-retry" onClick={() => setFailed(false)}>图片加载失败，点击重试</button> :
                <img key={item.url} onError={() => setFailed(true)}
                  src={item.preview || item.url}
                  alt={item.caption || label}
                  onDoubleClick={() => setZoom(!zoom)}
                />
              )}
            </div>
            {images.length > 1 && (
              <button aria-label="下一张" onClick={() => select(index + 1)}>
                <ChevronRight />
              </button>
            )}
          </div>
          <footer>{item.caption || label}</footer>
        </div>
      </dialog>
    </>
  );
}
