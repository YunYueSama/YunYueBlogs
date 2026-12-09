'use client';
import { MediaPicker } from './MediaPicker';

/** Shared writing controls for articles and long journal entries. */
export function MarkdownTools({ insert, disabled = false }: {
  insert: (prefix: string, suffix?: string) => void; disabled?: boolean;
}) {
  return <div className="studio-actions md-tools" role="group" aria-label="正文格式">
    {[
      ['加粗', '**', '**'], ['标题', '## ', ''], ['代码块', '~~~\n', '\n~~~'],
      ['引用', '> ', ''], ['提示', '> [!NOTE]\n> ', ''],
    ].map(([label, prefix, suffix]) => <button key={label} type="button" disabled={disabled} onClick={() => insert(prefix, suffix)}>{label}</button>)}
    <MediaPicker label="插图" disabled={disabled} onSelect={url => insert('![](' + url + ')')}/>
  </div>;
}
