'use client';

import { useEffect, useRef, useState } from 'react';

type Props = { src: string; srcSet?: string; sizes?: string };

function useNearViewport(alwaysVisible = false) {
  const frame = useRef<HTMLSpanElement>(null);
  const [near, setNear] = useState(false);

  useEffect(() => {
    if (!frame.current || alwaysVisible) return;
    if (!('IntersectionObserver' in window)) {
      setNear(true);
      return;
    }
    // Native lazy loading can fetch several screens ahead, including the entire shelf page.
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setNear(true);
          observer.disconnect();
        }
      },
      { rootMargin: '180px 0px' },
    );
    observer.observe(frame.current);
    return () => observer.disconnect();
  }, [alwaysVisible]);

  return { frame, near };
}

export function DeferredAlbumImage(props: Props) {
  const { frame, near } = useNearViewport();

  return (
    <span className="album-image-slot" ref={frame}>
      {near && <img {...props} alt="" decoding="async" />}
      <noscript>
        <img {...props} alt="" loading="lazy" />
      </noscript>
    </span>
  );
}

// A responsive picture lets the browser load the first grid row during HTML parsing at every breakpoint.
// Other rows gain a real source only when the observer approaches them. The frame reserves its final ratio.
const transparentPixel = 'data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=';

export function ShelfImage({ src, index, position }: { src: string; index: number; position?: string }) {
  const firstAtEveryWidth = index < 2;
  const firstRowMedia =
    index === 2 ? '(min-width:375px)' : index === 3 ? '(min-width:768px)' : index < 6 ? '(min-width:1024px)' : '';
  const { frame, near } = useNearViewport(firstAtEveryWidth);
  const image = useRef<HTMLImageElement>(null);
  const [failed, setFailed] = useState(false);
  const cover = /^https:\/\/lain\.bgm\.tv\/r\/400(\/pic\/cover\/.+)$/.exec(src);
  const fallback = cover ? '/api/bangumi/cover?path=' + encodeURIComponent(cover[1]) : '';
  const source = failed && fallback ? fallback : src;
  useEffect(() => {
    const img = image.current;
    if (!img || !fallback || failed || (!firstAtEveryWidth && !near)) return;
    const recover = () => {
      if ((img.currentSrc === src || img.src === src) && !(img.complete && img.naturalWidth > 0)) setFailed(true);
    };
    if (img.complete) recover();
    const timer = window.setTimeout(recover, 4500);
    return () => window.clearTimeout(timer);
  }, [src, fallback, failed, firstAtEveryWidth, near]);
  const liveImage = {
    ref: image,
    fetchPriority: firstAtEveryWidth && position ? 'high' as const : undefined,
    style: position ? { objectPosition: position } : undefined,
    onError: () => { if (fallback) setFailed(true); },
  };
  const dimensions = {
    width: 200,
    height: 300,
    alt: '',
    decoding: 'async' as const,
    referrerPolicy: 'no-referrer' as const,
  };

  return (
    <span className="shelf-cover" ref={frame}>
      {src &&
        (firstAtEveryWidth ? (
          <img {...dimensions} {...liveImage} src={source} />
        ) : (
          <>
            {firstRowMedia ? (
              <picture>
                <source media={firstRowMedia} srcSet={source} />
                <img {...dimensions} {...liveImage} src={near ? source : transparentPixel} />
              </picture>
            ) : (
              near && <img {...dimensions} {...liveImage} src={source} />
            )}
            <noscript>
              <img {...dimensions} style={liveImage.style} src={fallback || src} loading="lazy" />
            </noscript>
          </>
        ))}
    </span>
  );
}
