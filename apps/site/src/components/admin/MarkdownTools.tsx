'use client';
import {
  Bold,
  Heading2,
  Italic,
  Strikethrough,
  ListOrdered,
  Minus,
  Code2,
  Quote,
  MessageSquareText,
  Link2,
  List,
} from 'lucide-react';
import { MediaPicker } from './MediaPicker';

export function formatShortcut(event: React.KeyboardEvent, insert: (prefix:string, suffix:string)=>void) {
  if (event.nativeEvent.isComposing || !(event.ctrlKey || event.metaKey) || event.altKey) return;
  const key = event.key.toLowerCase();
  if (key !== 'b' && key !== 'i') return;
  event.preventDefault();
  const marker = key === 'b' ? '**' : '*';
  insert(marker, marker);
}

/** Shared writing controls for articles and long journal entries. */
export function MarkdownTools({
  insert,
  disabled = false,
}: {
  insert: (prefix: string, suffix?: string) => void;
  disabled?: boolean;
}) {
  return (
    <div className="studio-actions md-tools" role="group" aria-label="正文格式">
      {(
        [
          ['标题', '## ', '', Heading2],
          ['加粗', '**', '**', Bold],
          ['斜体', '*', '*', Italic],
          ['删除线', '~~', '~~', Strikethrough],
          ['链接', '[', '](https://)', Link2],
          ['代码块', '~~~\n', '\n~~~', Code2],
          ['引用', '> ', '', Quote],
          ['列表', '- ', '', List],
          ['有序列表', '1. ', '', ListOrdered],
          ['分隔线', '\n---\n', '', Minus],
          ['提示', '> [!NOTE]\n> ', '', MessageSquareText],
        ] as const
      ).map(([label, prefix, suffix, Icon]) => (
        <button
          key={label}
          type="button"
          aria-label={label}
          title={label === '加粗' ? '加粗 (Ctrl / ⌘ + B)' : label === '斜体' ? '斜体 (Ctrl / ⌘ + I)' : label}
          disabled={disabled}
          onClick={() => insert(prefix, suffix)}
        >
          <Icon size={17} />
        </button>
      ))}
      <MediaPicker label="插图" disabled={disabled} onSelect={(url) => insert('![](' + url + ')')} />
    </div>
  );
}
