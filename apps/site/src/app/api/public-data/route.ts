import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
export const dynamic = 'force-static';
export const revalidate = 1800;
export async function GET() {
  const [site, articles, journal, projects, albums, tracks, bangumi] = await Promise.all([
    prisma.siteSetting.findUnique({
      where: { id: 'default' },
      select: {
        siteName: true,
        subtitle: true,
        desktopHeroImg: true,
        mobileHeroImg: true,
        defaultTheme: true,
        icpBeian: true,
        bangumiLastSyncedAt: true,
      },
    }),
    prisma.post.count({ where: { published: true } }),
    prisma.journalEntry.count({ where: { published: true } }),
    prisma.project.count(),
    prisma.album.count(),
    prisma.track.findMany({
      where: { active: true },
      orderBy: [{ order: 'asc' }, { id: 'asc' }],
      select: { id: true, title: true, artist: true, album: true, coverUrl: true, quality: true },
    }),
    prisma.bangumiItem.count(),
  ]);
  return NextResponse.json({
    site,
    tracks,
    counts: { articles, journal, projects, albums, tracks: tracks.length, bangumi },
  });
}
