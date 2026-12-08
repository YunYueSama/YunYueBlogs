import { requireAdmin } from '@/lib/auth';
import { AdminShell } from '@/components/admin/AdminShell';

import { prisma } from '@/lib/prisma';
export default async function AuthenticatedLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  const recent = await prisma.post.findMany({
    select: { id: true, title: true },
    orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
    take: 8,
  });
  return <AdminShell recent={recent}>{children}</AdminShell>;
}
