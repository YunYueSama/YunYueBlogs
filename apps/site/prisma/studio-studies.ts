// Original listening exercises keep the lyric and playback UI usable without an upstream account.
// They are deliberately credited separately from the published songs in the original playlist.
const songs = [
  {
    title: '云月谣 · 书房练习曲',
    lines: ['窓に月', '雲はゆく', '灯がともる'],
    zh: ['窗边一轮月', '流云慢慢走', '书房灯亮起'],
    latin: ['Mado ni tsuki', 'Kumo wa yuku', 'Hi ga tomoru'],
  },
  {
    title: '雨后的纸页',
    lines: ['朝の雨', '紙の音', '風になる'],
    zh: ['清晨的雨', '翻纸的声音', '化作微风'],
    latin: ['Asa no ame', 'Kami no oto', 'Kaze ni naru'],
  },
  {
    title: '山间来信',
    lines: ['山の道', '鳥の声', 'また明日'],
    zh: ['山间小路', '鸟的歌声', '明天再见'],
    latin: ['Yama no michi', 'Tori no koe', 'Mata ashita'],
  },
];
const lrc = (lines: string[]) => lines.map((text, i) => `[00:0${i * 3}.00]${text}`).join('\n');
export const studioStudies = songs.map((song, i) => ({
  id: `studio-study-${i + 1}`,
  title: song.title,
  artist: '云月创作间 · 原创器乐小样',
  album: '书房练习曲',
  coverUrl: '/images/home-hero-mobile.webp',
  audioUrl: `/studio-audio/study-${i + 1}.wav`,
  lrcText: lrc(song.lines),
  translationText: lrc(song.zh),
  romajiText: lrc(song.latin),
}));
