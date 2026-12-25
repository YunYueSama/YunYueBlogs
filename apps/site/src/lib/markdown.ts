import { imageProps } from './image-variants';
import type { Element, Root, RootContent } from 'hast';
import { toText } from 'hast-util-to-text';
import { defaultUrlTransform } from 'react-markdown';
import { unified, type Plugin } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import remarkRehype from 'remark-rehype';
import rehypeKatex from 'rehype-katex';
import rehypeSlug from 'rehype-slug';
import rehypeStringify from 'rehype-stringify';
import { bundledLanguages, codeToHast, type BundledLanguage } from 'shiki';

export type Heading = { id: string; text: string; depth: number };
const aliases: Record<string, string> = {
  js: 'javascript',
  jsx: 'jsx',
  ts: 'typescript',
  py: 'python',
  sh: 'bash',
  shell: 'bash',
  yml: 'yaml',
  md: 'markdown',
  ps1: 'powershell',
  'c++': 'cpp',
  cs: 'csharp',
};
const element = (
  tagName: string,
  properties: Element['properties'],
  children: Element['children'],
): Element => ({
  type: 'element',
  tagName,
  properties,
  children,
});
const literal = (value: string) => ({ type: 'text' as const, value });

// The editor serializes these same transforms to HTML. Opaque HTML in Markdown is never executed.
export function markdownTransforms(headings: Heading[], title?: string) {
  const decorate: Plugin<[], Root> = () => async (tree) => {
    // The heading in the article header already owns this title. Keep any other H1.
    if (title) {
      const index = tree.children.findIndex(node => node.type === 'element' && /^h[1-6]$/.test(node.tagName));
      const first = tree.children[index];
      if (first?.type === 'element' && first.tagName === 'h1' && toText(first).trim() === title.trim())
        tree.children.splice(index, 1);
    }
    async function visit(node: RootContent, insideLink = false): Promise<RootContent> {
      if (node.type !== 'element') return node;
      if (node.tagName === 'a' && typeof node.properties.href === 'string')
        node.properties.href = defaultUrlTransform(node.properties.href);
      if (node.tagName === 'img' && typeof node.properties.src === 'string') {
        const source = defaultUrlTransform(node.properties.src);
        const variants = imageProps(source, 960, '(max-width:767px) 92vw, 720px');
        node.properties.src = variants.src;
        if (variants.srcSet) {
          node.properties.srcSet = variants.srcSet;
          node.properties.sizes = variants.sizes;
          node.properties.dataOriginalSrc = source;
        }
        node.properties.loading = 'lazy';
        node.properties.dataOriginalSrc = source;
        if (insideLink) return node;
        return element('button', {type:'button',className:['reader-image'],dataImageOpen:true,ariaLabel:'查看图片：'+String(node.properties.alt || '文章配图')}, [node]);
      }
      if (/^h[1-4]$/.test(node.tagName) && node.properties.id) {
        headings.push({
          id: String(node.properties.id),
          text: toText(node),
          depth: Number(node.tagName.slice(1)),
        });
      }
      const code = node.tagName === 'pre' ? node.children[0] : null;
      if (code?.type === 'element' && code.tagName === 'code') {
        const name =
          (Array.isArray(code.properties.className) ? code.properties.className : [])
            .map(String)
            .find((value) => value.startsWith('language-'))
            ?.slice(9) ?? '';
        const language = aliases[name] || name;
        const lang = Object.hasOwn(bundledLanguages, language) ? (language as BundledLanguage) : 'text';
        const source = code.children
          .map((child) => (child.type === 'text' ? child.value : toText(child)))
          .join('')
          .replace(/\n$/, '');
        const result = await codeToHast(source, {
          lang,
          themes: { light: 'github-light', dark: 'github-dark' },
          defaultColor: false,
        });
        const pre = result.children.find(
          (item): item is Element => item.type === 'element' && item.tagName === 'pre',
        );
        if (pre)
          return element('figure', { className: ['source-code'] }, [
            element('figcaption', {}, [
              element('span', {}, [literal(name || '纯文本')]),
              element('button', { type: 'button', 'data-copy-code': true, 'aria-label': '复制代码' }, [
                literal('复制代码'),
              ]),
            ]),
            pre,
          ]);
      }
      // Traverse in document order so the table of contents keeps the author's sequence.
      for (let i = 0; i < node.children.length; i++)
        node.children[i] = (await visit(node.children[i], insideLink || node.tagName === 'a')) as Element['children'][number];
      return node;
    }
    for (let i = 0; i < tree.children.length; i++) tree.children[i] = await visit(tree.children[i]);
  };
  return [rehypeKatex, rehypeSlug, decorate] as const;
}

export async function prepareMarkdown(source: string, title?: string) {
  const headings: Heading[] = [];
  let processor = unified().use(remarkParse).use(remarkGfm).use(remarkMath).use(remarkRehype);
  for (const transform of markdownTransforms(headings, title)) processor = processor.use(transform);
  const document = processor.use(rehypeStringify);
  const tree = await document.run(document.parse(source));
  const serialize = (children: RootContent[]) => document.stringify({ type: 'root', children });
  return { headings, children: tree.children, serialize };
}

export async function renderMarkdown(source: string) {
  const { headings, children, serialize } = await prepareMarkdown(source);
  return { headings, html: serialize(children) };
}
