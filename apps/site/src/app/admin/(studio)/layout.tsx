import { usableImage } from '@/components/content/data';
import { imageVariant } from '@/lib/image-variants';
import { requireAdmin } from '@/lib/auth';
import { AdminShell } from '@/components/admin/AdminShell';

import { prisma } from '@/lib/prisma';
export default async function AuthenticatedLayout({ children }: { children: React.ReactNode }) {
  const user = await requireAdmin();
  const recent = await prisma.post.findMany({
    select: { id: true, title: true },
    orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
    take: 8,
  });
  return (
    <AdminShell
      name={user.nickname || '站长'}
      avatar={usableImage(user.avatar) ? imageVariant(user.avatar, 96) : '/images/yunyue-avatar.webp'}
      recent={recent}
    >
      {children}
    </AdminShell>
  );
}
