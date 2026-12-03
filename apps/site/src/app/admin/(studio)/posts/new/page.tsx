import { requireAdmin } from '@/lib/auth';
import { PostEditor } from '@/components/admin/PostEditor';
import '@/styles/content.css';
import 'katex/dist/katex.min.css';
import { blankPost } from '@/components/admin/PostFields';
export default async function NewPost() {
  await requireAdmin();
  return <PostEditor id={null} fields={blankPost} version="" />;
}
