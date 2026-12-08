import { requireAdmin } from '@/lib/auth';
import { PostEditor } from '@/components/admin/PostEditor';
import '@/styles/content.css';
import 'katex/dist/katex.min.css';
import { blankPost } from '@/components/admin/PostFields';
import { editorOptions } from '@/components/admin/editor-options';
export default async function NewPost() {
  await requireAdmin();
  return <PostEditor options={await editorOptions()} id={null} fields={blankPost} version="" />;
}
