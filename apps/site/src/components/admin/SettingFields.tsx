'use client';
import { useState } from 'react';
import { ThemeSelect } from '../ThemeSelect';
export function ImageChoice({
  name,
  label,
  initial,
  files,
  required = false,
}: {
  name: string;
  label: string;
  initial: string;
  files: { filename: string; url: string }[];
  required?: boolean;
}) {
  const [url, setUrl] = useState(initial),
    [msg, setMsg] = useState('');
  return (
    <div className="image-choice">
      {url && <img src={url} loading="lazy" alt={label + '预览'} />}
      <label>
        {label}
        <input value={url} name={name} required={required} onChange={(e) => setUrl(e.target.value)} />
      </label>
      <ThemeSelect
        label={'选择' + label}
        value={url}
        onValueChange={setUrl}
        options={[['', '从素材库选择'], ...files.map((f) => [f.url, f.filename] as [string, string])]}
      />
      <label>
        上传图片
        <input
          type="file"
          accept="image/*"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            const fd = new FormData();
            fd.set('file', f);
            setMsg('上传中…');
            try {
              const res = await fetch('/api/upload', { method: 'POST', body: fd });
              const d = await res.json();
              if (!res.ok) throw Error(d.error);
              setUrl(d.url);
              setMsg('已上传，保存后生效。');
            } catch {
              setMsg('上传失败，请重试。');
            }
          }}
        />
      </label>
      <small role="status">{msg}</small>
    </div>
  );
}
export function Quotes({ initial }: { initial: string[] }) {
  const [items, setItems] = useState(initial),
    [text, setText] = useState('');
  function add() {
    if (text.trim()) {
      setItems([...items, text.trim()]);
      setText('');
    }
  }
  return (
    <div className="studio-wide">
      <input type="hidden" name="quotes" value={items.join('\n')} />
      {items.map((q, i) => (
        <div key={i} className="studio-row">
          <span>{q}</span>
          <button
            type="button"
            aria-label={'移除语录 ' + q}
            onClick={() => setItems(items.filter((_, n) => n !== i))}
          >
            ×
          </button>
        </div>
      ))}
      <label>
        添加语录
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
              e.preventDefault();
              add();
            }
          }}
        />
      </label>
      <button type="button" onClick={add}>
        添加语录
      </button>
    </div>
  );
}
