'use server';
import { requireAdmin } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import type { CollectionKind } from './content';

/** Full records are fetched by an opened editor, not embedded in every list row. */
export async function collectionRecord(kind: CollectionKind, id: string) {
  await requireAdmin();
  switch (kind) {
    case 'journal': return prisma.journalEntry.findUniqueOrThrow({ where: { id } });
    case 'projects': return prisma.project.findUniqueOrThrow({ where: { id } });
    case 'albums': return prisma.album.findUniqueOrThrow({ where: { id } });
    case 'photos': return prisma.photo.findUniqueOrThrow({ where: { id } });
    case 'friends': return prisma.friendLink.findUniqueOrThrow({ where: { id } });
    default: throw new Error('请从音乐工作区编辑曲目。');
  }
}
