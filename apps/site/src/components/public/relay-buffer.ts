// The Worker reserves the requested range against its traffic budget. Native
// preload=none still requests bytes=0- (the whole song) once play is pressed.
const firstRange = 512 * 1024;
const followingRange = 1536 * 1024;
const refillSeconds = 7;

export function bufferRelay(
  audio: HTMLAudioElement,
  url: string,
  durationMs: number,
  resumeNative: () => void,
  fail: (message: string) => void,
) {
  const media = new MediaSource();
  const blob = URL.createObjectURL(media);
  const lifetime = new AbortController();
  const { signal } = lifetime;
  let buffer: SourceBuffer;
  let next = 0;
  let total = 0;
  let pending = false;
  const close = () => {
    lifetime.abort();
    URL.revokeObjectURL(blob);
  };
  function append(bytes: Uint8Array<ArrayBuffer>) {
    return new Promise<void>((resolve, reject) => {
      const finish = () => {
        buffer.removeEventListener('updateend', finish);
        signal.removeEventListener('abort', finish);
        if (signal.aborted || audio.error) reject();
        else resolve();
      };
      buffer.appendBuffer(bytes);
      buffer.addEventListener('updateend', finish);
      signal.addEventListener('abort', finish);
    });
  }
  function bufferedEnd() {
    const ranges = audio.buffered;
    return ranges.length ? ranges.end(ranges.length - 1) : 0;
  }
  async function refill() {
    if (!buffer || signal.aborted || pending || audio.paused || (total && next >= total)) return;
    if (bufferedEnd() - audio.currentTime > refillSeconds) return;
    pending = true;
    const last = next ? Math.min(next + followingRange, total) - 1 : firstRange - 1;
    try {
      const response = await fetch(url, {
        headers: { Range: 'bytes=' + next + '-' + last },
        // A credentialless fetch opens a separate connection in Chromium. This
        // path stays on the reader origin. The Worker forwards only Range.
        mode: 'same-origin', referrerPolicy: 'no-referrer', priority: 'high',
        // A full refill spans ~39 seconds of 320 kbps audio, even at playback speed.
        signal: AbortSignal.any([signal, AbortSignal.timeout(next ? 55000 : 22000)]),
      });
      if (signal.aborted) return;
      // A denied or exhausted ticket must not turn into another full-song request.
      if (response.status >= 400 && response.status < 500) {
        fail(response.status === 429 ? '当前播放额度不足，请稍后再试。' : '播放地址已失效，请刷新音源。');
        return;
      }
      const range = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(response.headers.get('content-range') || '');
      if (!response.body || response.status !== 206 || !range || Number(range[1]) !== next ||
          (total && Number(range[3]) !== total) || Number(range[2]) !== Math.min(last, Number(range[3]) - 1)) {
        void response.body?.cancel();
        resumeNative();
        return;
      }
      total = Number(range[3]);
      const end = Number(range[2]) + 1;
      const reader = response.body.getReader();
      // Append during transfer so the decoder need not wait for the full first range.
      const data = new Uint8Array(end - next);
      let used = 0, sent = 0;
      while (!signal.aborted) {
        const { value, done } = await reader.read();
        if (signal.aborted) return;
        if (done) break;
        data.set(value, used);
        used += value.length;
        // 16 KiB buys only 0.4 s at 320 kbps. Start with ~1.6 s in hand,
        // then feed small chunks promptly if a later transfer falls behind.
        const starting = next === 0 && sent === 0;
        const batch = !starting && bufferedEnd() - audio.currentTime < 2 ? 16384 : 65536;
        if (used - sent >= batch) {
          await append(data.subarray(sent, used));
          sent = used;
        }
      }
      if (used !== data.length) throw new Error('Incomplete relay range');
      if (sent < used) await append(data.subarray(sent, used));
      next = end;
      if (next === total) media.endOfStream();
    } catch {
      if (!signal.aborted) resumeNative();
      return;
    } finally {
      pending = false;
    }
    // On a slow connection the previous range may finish after the buffer ran low.
    void refill();
  }
  media.addEventListener('sourceopen', () => {
    URL.revokeObjectURL(blob);
    try {
      buffer = media.addSourceBuffer('audio/mpeg');
      media.duration = durationMs / 1000;
      void refill();
    } catch {
      resumeNative();
    }
  }, { once: true, signal });
  audio.addEventListener('play', refill, { signal });
  audio.addEventListener('timeupdate', refill, { signal });
  audio.addEventListener('seeking', () => {
    // Native range seeking understands MP3 frames and tags. Never download
    // all the missing ranges when the reader jumps to a later lyric.
    const ranges = audio.buffered;
    for (let i = 0; i < ranges.length; i++)
      if (ranges.start(i) <= audio.currentTime && audio.currentTime < ranges.end(i)) return;
    resumeNative();
  }, { signal });
  audio.src = blob;
  return close;
}
