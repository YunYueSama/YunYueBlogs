export const mistStrokeUrl = '/nebbia/nebbia-strokes.4885b7b4.bin.gz';
export const mistFullStrokeUrl = '/nebbia/nebbia-strokes.22c48f31.bin.gz';
export const mistLoadTimeout = 12000;
export const mistScript = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;
export const mistStaticMedia = '(prefers-reduced-motion: reduce), (prefers-reduced-transparency: reduce), (forced-colors: active)';
export const lyricStyles = [
  ['classic', '流光', '单句逐词浮现'],
  ['partita', '云阶', '错落分行'],
  ['still', '静止', '安静的三句'],
  ['tilt', '倾诉', '倾斜排字'],
  ['claddagh', '回环', '环绕文字'],
  ['cadenza', '心象', '词语散落'],
  ['nebbia', '雾笺', '雾面显字'],
  ['lumiere', '绘光', '光束与诗行'],
  ['monet', '莫奈', '封面与诗笺'],
] as const;
export type LyricStyle = (typeof lyricStyles)[number][0];
export const musicBackgrounds = [
  ['common', '通用'],
  ['monet', '莫奈'],
  ['nomand', '漫游'],
  ['latent', '隐现'],
  ['sora', '空'],
] as const;
export type MusicBackground = (typeof musicBackgrounds)[number][0];
export type BackgroundTuning = { opacity: number; blur: number };
export const backgroundDefaults: Record<MusicBackground, BackgroundTuning> = {
  common: { opacity: 0.44, blur: 4 },
  monet: { opacity: 0.46, blur: 6 },
  nomand: { opacity: 0.41, blur: 4 },
  latent: { opacity: 0.25, blur: 24 },
  sora: { opacity: 0.48, blur: 4 },
};
export function boundedBackground(
  value: Partial<BackgroundTuning>,
  mode: MusicBackground,
): BackgroundTuning {
  return {
    opacity:
      typeof value.opacity === 'number' && Number.isFinite(value.opacity)
        ? Math.max(0.1, Math.min(0.6, value.opacity))
        : backgroundDefaults[mode].opacity,
    blur:
      typeof value.blur === 'number' && Number.isFinite(value.blur)
        ? Math.max(4, Math.min(64, value.blur))
        : backgroundDefaults[mode].blur,
  };
}
