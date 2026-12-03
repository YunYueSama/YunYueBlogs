import { cache } from 'react';
import { prisma } from './prisma';
import { usesOriginalMusic } from '@/components/public/original-catalog';

// Shared by metadata, shell and home within one server render. Keep admin-only source configuration out of this DTO.
export const getPublicSettings = cache(() =>
  prisma.siteSetting.findUnique({
    where: { id: 'default' },
    select: {
      siteName: true,
      subtitle: true,
      defaultTheme: true,
      quotesJson: true,
      icpBeian: true,
      musicQuality: true,
      musicSourceUrl: true,
      desktopHeroImg: true,
      mobileHeroImg: true,
    },
  }).then(row => {
    if (!row) return null;
    const { musicSourceUrl, ...settings } = row;
    return { ...settings, usesOriginalMusic: usesOriginalMusic(musicSourceUrl) };
  }),
);
