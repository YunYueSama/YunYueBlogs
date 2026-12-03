import { CodeCopy } from './CodeCopy';
import { MarkdownAsync } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import { markdownTransforms } from '@/lib/markdown';
import 'katex/dist/katex.min.css';
import '@/styles/content.css';

export async function Markdown({ source }: { source: string }) {
  const content = await MarkdownAsync({
    children: source,
    skipHtml: true,
    remarkPlugins: [remarkGfm, remarkMath],
    rehypePlugins: [...markdownTransforms([])],
  });
  return (
    <CodeCopy>
      <div className="prose reader-prose">{content}</div>
    </CodeCopy>
  );
}
