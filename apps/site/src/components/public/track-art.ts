import type { PublicTrack } from './music-types';

export function coverImage(track: Pick<PublicTrack, 'coverUrl'> | undefined, size: 96 | 256 | 480 = 480) {
  let src = '';
  if (
    track?.coverUrl &&
    !/^\/images\/home-hero(?:-mobile)?\.(?:webp|avif)$/.test(track.coverUrl)
  ) {
    src = track.coverUrl;
    if (/^https:\/\/p[1-4]\.music\.126\.net\//i.test(src)) {
      const url = new URL(src);
      if (!url.search || [...url.searchParams.keys()].every((key) => key === 'param')) {
        url.search = 'imageView&thumbnail=' + size + 'y' + size + '&type=webp&quality=77';
      }
      src = url.href;
    } else if (/^https:\/\/imge\.kugou\.com\//i.test(src)) {
      src = src.replace(/\/stdmusic\/\d+\//, size === 96 ? '/stdmusic/100/' : '/stdmusic/400/');
    } else if (size === 96 && !/^\/(?!\/)/.test(src)) {
      return '';
    }
  }
  return src;
}
