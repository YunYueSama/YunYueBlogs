export const lyricStyles = [
  ['classic', '流光', '单句逐词浮现'], ['partita', '云阶', '错落分行'],
  ['still', '静止', '安静的三句'], ['tilt', '倾诉', '倾斜排字'],
  ['claddagh', '回环', '环绕文字'], ['cadenza', '心象', '词语散落'],
  ['nebbia', '雾笺', '雾面显字'], ['lumiere', '绘光', '光束与诗行'],
  ['monet', '莫奈', '封面与诗笺'],
] as const;
export type LyricStyle = typeof lyricStyles[number][0];
export const musicBackgrounds = [
  ['common', '通用'], ['monet', '莫奈'], ['nomand', '漫游'], ['latent', '隐现'], ['sora', '空'],
] as const;
export type MusicBackground = typeof musicBackgrounds[number][0];
export type BackgroundTuning = { opacity: number; blur: number };
export const backgroundDefaults: Record<MusicBackground, BackgroundTuning> = {
  common: { opacity: .24, blur: 28 }, monet: { opacity: .36, blur: 14 },
  nomand: { opacity: .28, blur: 40 }, latent: { opacity: .18, blur: 56 }, sora: { opacity: .22, blur: 48 },
};
export function boundedBackground(value: Partial<BackgroundTuning>, mode: MusicBackground): BackgroundTuning {
  return { opacity: typeof value.opacity === 'number' && Number.isFinite(value.opacity) ? Math.max(.1,Math.min(.6,value.opacity)) : backgroundDefaults[mode].opacity,
    blur: typeof value.blur === 'number' && Number.isFinite(value.blur) ? Math.max(4,Math.min(64,value.blur)) : backgroundDefaults[mode].blur };
}
