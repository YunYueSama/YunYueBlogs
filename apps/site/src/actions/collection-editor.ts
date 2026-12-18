'use server';
import { requireAdmin } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

/** Long journal bodies are loaded only when their editor opens. */
export async function journalRecord(id: string) {
  await requireAdmin();
  return prisma.journalEntry.findUniqueOrThrow({ where: { id } });
}
