import { saveItem, removeItem, type CollectionKind } from '@/actions/content';
import { ThemeSelect } from '@/components/ThemeSelect';
import { StudioForm, Save } from './Form';

import { RepoImport } from './RepoImport';
type Option = readonly [string, string];
export type ItemField = {
  key: string;
  label: string;
  type?: 'text' | 'number' | 'multiline' | 'check' | 'select';
  required?: boolean;
  options?: readonly Option[];
  hint?: string;
  default?: string | number | boolean;
};
type Item = { id?: string; [key: string]: unknown };
export function textField(key: string, label: string, required = false): ItemField {
  return { key, label, required };
}
export function lines(key: string, label: string, required = false): ItemField {
  return { key, label, type: 'multiline', required };
}
export function check(key: string, label: string, initial = false): ItemField {
  return { key, label, type: 'check', default: initial };
}
export const orderField: ItemField = {
  key: 'order',
  label: '排序（小数值优先）',
  type: 'number',
  default: 0,
};
export const qualityOptions: readonly Option[] = [
  ['standard', '标准'],
  ['high', '极高'],
  ['lossless', '无损'],
];
export function ItemForm({
  kind,
  fields,
  item = {},
}: {
  kind: CollectionKind;
  fields: ItemField[];
  item?: Item;
}) {
  return (
    <div className="studio-stack">
      <StudioForm action={saveItem.bind(null, kind)}>
        <input type="hidden" name="id" value={item.id || ''} />
        <div className={'studio-field-grid ' + (kind === 'music' ? 'studio-music-fields' : '')}>
          {fields.map((f) => {
            const raw = item[f.key] ?? f.default ?? '',
              value = String(raw);
            if (f.type === 'check')
              return (
                <label className="studio-check" key={f.key}>
                  <input type="checkbox" name={f.key} defaultChecked={Boolean(raw)} />
                  {f.label}
                </label>
              );
            return (
              <label
                key={f.key}
                className={
                  f.type === 'multiline' ? (kind === 'music' ? 'studio-lyric-field' : 'studio-wide') : ''
                }
              >
                {f.label}
                {f.type === 'select' ? (
                  <ThemeSelect
                    label={f.label}
                    name={f.key}
                    defaultValue={value}
                    required={f.required}
                    options={f.options ?? []}
                  />
                ) : f.type === 'multiline' ? (
                  <textarea
                    name={f.key}
                    defaultValue={value}
                    required={f.required}
                    rows={f.key === 'content' ? 8 : 4}
                  />
                ) : (
                  <input
                    name={f.key}
                    defaultValue={value}
                    required={f.required}
                    type={f.type === 'number' ? 'number' : 'text'}
                    min={f.type === 'number' ? 0 : undefined}
                  />
                )}
                {f.hint && <small>{f.hint}</small>}
              </label>
            );
          })}
        </div>
        {kind === 'projects' && <RepoImport />}
        <Save>{item.id ? '保存修改' : '添加'}</Save>
      </StudioForm>
      {item.id && (
        <StudioForm
          action={removeItem.bind(null, kind)}
          confirm="此条记录将从数据库和公开页面中移除，无法恢复。确定删除？"
        >
          <input type="hidden" name="id" value={item.id} />
          <Save danger>删除此项</Save>
        </StudioForm>
      )}
    </div>
  );
}
export function RecordDetails({
  title,
  note,
  children,
}: {
  title: string;
  note?: string;
  children: React.ReactNode;
}) {
  return (
    <details className="studio-record">
      <summary>
        <strong>{title}</strong>
        <span>{note}</span>
      </summary>
      <div>{children}</div>
    </details>
  );
}
export function unpack(raw: string, separator: string) {
  try {
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value) ? value.filter((x) => typeof x === 'string').join(separator) : '';
  } catch {
    return '';
  }
}
