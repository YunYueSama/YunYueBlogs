'use client';
import { useState } from 'react';
import { MediaPicker } from './MediaPicker';
export function ImageChoice({
  name,
  label,
  initial,
  required = false,
  onChange,
}: {
  name: string;
  label: string;
  initial: string;
  required?: boolean;
  onChange?: () => void;
}) {
  const [url, setUrl] = useState(initial);
  function change(value: string) { setUrl(value); onChange?.(); }
  return (
    <div className="image-choice">
      {url && <img src={url} loading="lazy" alt={label + '预览'} />}
      <strong>{label}</strong>
      <div className="studio-actions"><MediaPicker label={'选择' + label} onSelect={change}/>{url && !required && <button type="button" onClick={()=>change('')}>移除</button>}</div>
      <details><summary>使用图片地址</summary><label>{label}<input value={url} name={name} aria-required={required} onChange={e=>change(e.target.value)}/></label></details>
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
