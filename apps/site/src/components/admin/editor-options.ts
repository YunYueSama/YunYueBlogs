import { prisma } from '@/lib/prisma';
export async function editorOptions() {
  const [series, tags, categories] = await Promise.all([
    prisma.post.groupBy({
      by: ['seriesName'],
      _max: { seriesOrder: true },
      where: { seriesName: { not: null } },
    }),
    prisma.tag.findMany({ select: { name: true }, orderBy: { name: 'asc' } }),
    prisma.category.findMany({ select: { name: true } }),
  ]);
  return {
    series: series.flatMap((s) =>
      s.seriesName ? [{ name: s.seriesName, next: (s._max.seriesOrder || 0) + 1 }] : [],
    ),
    tags: tags.map((t) => t.name),
    categories: categories.map((c) => c.name),
  };
}
