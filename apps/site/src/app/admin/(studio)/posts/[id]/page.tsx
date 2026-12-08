import { requireAdmin } from '@/lib/auth';
import { notFound } from 'next/navigation';
import '@/styles/content.css';
import 'katex/dist/katex.min.css';
import { prisma } from '@/lib/prisma';
import { PostEditor } from '@/components/admin/PostEditor';
import { editorFields } from '@/components/admin/PostFields';
import { editorOptions } from '@/components/admin/editor-options';
export default async function EditPost({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params,
    post = await prisma.post.findUnique({ where: { id }, include: { tags: true, category: true } });
  if (!post) notFound();
  return (
    <PostEditor
      options={await editorOptions()}
      key={id}
      id={id}
      version={post.updatedAt.toISOString()}
      fields={editorFields(post)}
    />
  );
}
