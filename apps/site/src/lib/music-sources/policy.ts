import { unstable_cache } from 'next/cache';
import { prisma } from '../prisma';

export function playbackPolicy(settings: { musicProvider: string; musicAccountFallback: boolean } | null) {
  const configured = settings?.musicProvider || 'deployment';
  const provider = configured === 'deployment'
    ? process.env.MUSIC_PLAYBACK_PROVIDER === 'xinghai' ? 'xinghai' : 'account'
    : configured;
  // The deployment preset has no checkbox. Saving it clears the manual flag,
  // so both pinned and unpinned tracks must inherit the deployment policy.
  const fallback = Boolean(process.env.KUGOU_MUSIC_COOKIE_JSON) &&
    (configured === 'deployment' ||
      ((provider === 'xinghai' || provider === 'file') && settings?.musicAccountFallback === true));
  return { configured, provider, fallback };
}

const database = new URL(process.env.DATABASE_URL || 'file:local');
const scope = [
  database.hostname,
  database.pathname,
  database.searchParams.get('schema') || 'public',
].join('/');
export const musicPolicy = unstable_cache(
  () =>
    prisma.siteSetting.findUnique({
      where: { id: 'default' },
      select: {
        musicProvider: true,
        musicAccountFallback: true,
        musicScriptId: true,
        musicQuality: true,
        musicSourceUrl: true,
      },
    }),
  ['music-source-policy-v1', scope],
  { tags: ['music-source-policy'], revalidate: 60 },
);
