import { unstable_cache } from 'next/cache';
import { prisma } from '../prisma';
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
