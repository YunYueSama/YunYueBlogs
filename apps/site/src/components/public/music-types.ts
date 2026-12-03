export type Quality = 'standard' | 'high' | 'lossless';
export const qualityLabels: Record<Quality, string> = {
  standard: '标准',
  high: '极高',
  lossless: '无损',
};
export const isQuality = (value: unknown): value is Quality =>
  value === 'standard' || value === 'high' || value === 'lossless';
export type PublicTrack = {
  id: string;
  title: string;
  artist: string;
  album: string;
  coverUrl: string;
  quality: Quality;
  adjustable: boolean;
  legacyKey?: string;
  originalPlayback?: string;
  originalQuality?: '320k' | 'lossless';
  durationMs?: number;
};
export type LyricSet = { original: string; translation: string; romaji: string; offsetMs?: number };
export const emptyLyrics: LyricSet = { original: '', translation: '', romaji: '' };
