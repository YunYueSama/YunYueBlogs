'use client';
import { createContext, useContext, useState } from 'react';
import { useUnsavedNavigation } from './useUnsavedNavigation';
import { StudioForm, Save } from './Form';
import type { FormAction } from './fields';
import { StudioImage } from './StudioImage';
import { MediaPicker } from './MediaPicker';
import { themes } from '../public/ThemeSwitcher';

const SiteChanged = createContext<(() => void) | undefined>(undefined);
export function SiteForm({ action, children }: { action: FormAction; children: React.ReactNode }) {
  const [dirty, setDirty] = useState(false);
  useUnsavedNavigation(dirty);
  function changed() {
    setDirty(true);
  }
  return (
    <SiteChanged.Provider value={changed}>
      <StudioForm action={action} onChange={changed} onSaved={() => setDirty(false)}>
        {children}
        <div className="site-save">
          <Save>保存站点设置</Save>
          {dirty && <small>有未保存的修改</small>}
        </div>
      </StudioForm>
    </SiteChanged.Provider>
  );
}

export function DefaultTheme({ value }: { value: string }) {
  return (
    <fieldset className="studio-wide">
      <legend>默认主题</legend>
      <small>首次访问时使用。读者已经选择的主题会保留。</small>
      <div className="theme-cards">
        {themes.map((t) => (
          <label
            key={t.id}
            style={{
              color: t.swatches[1],
              background:
                'linear-gradient(125deg,' +
                t.swatches[0] +
                ' 45%, color-mix(in srgb,' +
                t.swatches[2] +
                ' 16%,' +
                t.swatches[0] +
                '))',
            }}
          >
            <input type="radio" name="defaultTheme" value={t.id} defaultChecked={value === t.id} />
            <span>
              {t.name}
              <small>{t.label}</small>
            </span>
            <span aria-hidden="true">
              {t.swatches.map((color) => (
                <i key={color} style={{ background: color }} />
              ))}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
export function ImageChoice({
  name,
  label,
  initial,
  required = false,
  music = false,
  onChange,
}: {
  name: string;
  label: string;
  initial: string;
  required?: boolean;
  music?: boolean;
  onChange?: () => void;
}) {
  const siteChanged = useContext(SiteChanged);
  const [url, setUrl] = useState(initial);
  function change(value: string) {
    setUrl(value);
    onChange?.();
    siteChanged?.();
  }
  return (
    <div className="image-choice">
      {url && (
        <StudioImage
          url={url}
          music={music}
          alt={label + '预览'}
          fallback={<small>暂时无法预览，请检查图片地址。</small>}
        />
      )}
      <strong>{label}</strong>
      <div className="studio-actions">
        <MediaPicker label={'选择' + label} onSelect={change} />
        {url && !required && (
          <button type="button" onClick={() => change('')}>
            移除
          </button>
        )}
      </div>
      <details>
        <summary>使用图片地址</summary>
        <label>
          {label}
          <input value={url} name={name} aria-required={required} onChange={(e) => change(e.target.value)} />
        </label>
      </details>
    </div>
  );
}
export function Quotes({ initial }: { initial: string[] }) {
  const siteChanged = useContext(SiteChanged);
  const [items, setItems] = useState(initial),
    [text, setText] = useState('');
  function add() {
    if (text.trim()) {
      siteChanged?.();
      setItems([...items, text.trim()]);
      setText('');
    }
  }
  return (
    <div className="studio-wide site-quotes">
      <h2>一言备用语录</h2>
      <small>在线一言不可用时，导航栏每天从这里选一句。</small>
      <input type="hidden" name="quotes" value={items.join('\n')} />
      {items.map((q, i) => (
        <div key={i} className="studio-row">
          <span>{q}</span>
          <button
            type="button"
            aria-label={'移除语录 ' + q}
            onClick={() => {
              siteChanged?.();
              setItems(items.filter((_, n) => n !== i));
            }}
          >
            ×
          </button>
        </div>
      ))}
      <label>
        <span className="studio-visually-hidden">添加语录</span>
        <input
          placeholder="输入语录后按回车添加"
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
