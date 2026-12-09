import manifest from './generated-image-manifest.json';
const images = manifest as Record<string, Record<string, string>>;
export function imageVariant(source: string | null | undefined, width: number) {
  if (!source) return '';
  // Upload v2 creates both immutable siblings before registering the original.
  if (width <= 480 && /\/uploads\/[a-f0-9-]{36}\.v2\.webp$/.test(source)) return source.replace(/\.webp$/, '.thumb.webp');
  return images[source]?.[String(width)] || source;
}
export function imageProps(source: string, width: number, sizes: string) {
  const variants = images[source];
  return {
    src: imageVariant(source, width),
    srcSet: variants
      ? Object.entries(variants)
          .filter(([size]) => Number(size) >= 480)
          .map(([size, src]) => src + ' ' + size + 'w')
          .join(', ')
      : undefined,
    sizes: variants ? sizes : undefined,
  };
}
