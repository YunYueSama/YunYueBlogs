'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { imageVariant } from '@/lib/image-variants';
import { coverImage } from '../public/track-art';

export function StudioImage({
  url,
  music,
  alt,
  fallback,
  position,
}: {
  url: string;
  music?: boolean;
  position?: string;
  alt: string;
  fallback: ReactNode;
}) {
  const src = imageVariant((music && coverImage({ coverUrl: url }, 96)) || url, 96);
  const img = useRef<HTMLImageElement>(null);
  const [failed, setFailed] = useState('');
  useEffect(() => {
    // An unavailable remote cover can fail before the client attaches its error handler.
    if (img.current?.complete && !img.current.naturalWidth) setFailed(src);
  }, [src]);
  return src && failed !== src ? (
    <img
      key={src}
      ref={img}
      src={src}
      style={position ? { objectPosition: position } : undefined}
      alt={alt}
      width={96}
      height={96}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(src)}
    />
  ) : (
    fallback
  );
}
