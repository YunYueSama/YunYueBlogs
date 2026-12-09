export type ActionState = { ok: boolean; message: string };
export type FormAction = (state: ActionState, data: FormData) => Promise<ActionState>;
export const emptyState: ActionState = { ok: false, message: '' };
export class FormError extends Error {}
export function field(form: FormData, key: string, max = 500, required = false) {
  const value = form.get(key);
  if (typeof value !== 'string') {
    if (required) throw new FormError('请填写所有必填项。');
    return '';
  }
  const text = value.trim();
  if ((required && !text) || text.length > max)
    throw new FormError('内容为空或超过长度限制，请检查后保存。');
  return text;
}
export function integer(form: FormData, key: string, min = 0, max = 999999) {
  const n = Number(field(form, key) || 0);
  if (!Number.isSafeInteger(n) || n < min || n > max)
    throw new FormError(`数值应为 ${min} 至 ${max} 的整数。`);
  return n;
}
export function rawText(form: FormData, key: string, max: number, required = false) {
  const value = form.get(key);
  if (typeof value !== 'string' || value.length > max || (required && !value.trim()))
    throw new FormError('正文为空或超过长度限制，请检查后保存。');
  return value;
}
export function address(value: string, { external = false }: { external?: boolean } = {}) {
  if (!value) return '';
  if (!external && /^\/(?!\/)/.test(value) && !/[\\\s\u0000-\u001f]/.test(value)) return value;
  try {
    const u = new URL(value);
    if (u.protocol === 'https:' && !u.username && !u.password) return u.href;
  } catch {}
  throw new FormError('链接需填写有效的 HTTPS 地址或允许的站内路径。');
}
export function slugField(form: FormData, key: string) {
  const value = field(form, key, 250, true);
  if (!/^[\p{L}\p{N}._~-]+$/u.test(value) || value === '.' || value === '..')
    throw new FormError('地址标识只允许文字、数字、连字符、点或下划线。');
  return value;
}
export function knownError(error: unknown) {
  if (error instanceof FormError) return error.message;
  if (error && typeof error === 'object' && 'code' in error) {
    if (error.code === 'P2002') return '名称或地址标识已存在，请调整后重试。';
    if (error.code === 'P2025' || error.code === 'P2003') return '关联内容已变更。请刷新后再试。';
    if (error.code === 'P2034') return '内容正在被其他操作更新，本次未保存，请刷新核对后重试。';
  }
  throw error;
}
