export const libraryNames = {
  kg: '酷狗音乐',
  wy: '网易云音乐',
  tx: 'QQ 音乐',
  kw: '酷我音乐',
  mg: '咪咕音乐',
} as const;
export type Library = keyof typeof libraryNames;
export class SourceVersionError extends Error {
  constructor() {
    super('音源服务已停止支持此脚本版本，请导入新版文件后重试。');
    this.name = 'SourceVersionError';
  }
}
export const libraryChannels = {
  kg: 'kugou', wy: 'netease', tx: 'qq', kw: 'kuwo', mg: 'migu',
} as const;

export function isLibrary(value: string): value is Library {
  return Object.hasOwn(libraryNames, value);
}

export function librariesFor(source: string, platforms = '') {
  const available = platforms.split(',');
  return Object.keys(libraryNames).filter(isLibrary).filter(key =>
    source === 'xinghai' || (source === 'kugou' ? key === 'kg' : available.includes(key)),
  );
}

export function libraryMediaHost(library: string, host: string) {
  switch (library) {
    case 'kg': return host.endsWith('.kugou.com');
    case 'wy': return host.endsWith('.music.126.net');
    case 'tx': return host.endsWith('.qqmusic.qq.com') || host === 'wx.music.tc.qq.com';
    case 'kw': return host.endsWith('.kuwo.cn');
    case 'mg': return host.endsWith('.migu.cn');
    default: return false;
  }
}
