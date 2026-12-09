export const qualityOptions = [
  ['standard', '标准'], ['high', '极高'], ['lossless', '无损'],
] as const;

export function unpack(raw: string, separator: string) {
  try {
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value) ? value.filter(item => typeof item === 'string').join(separator) : '';
  } catch { return ''; }
}
