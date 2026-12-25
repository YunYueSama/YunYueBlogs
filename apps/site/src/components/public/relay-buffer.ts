// The Worker reserves the requested range against its traffic budget. Native
// preload=none still requests bytes=0- (the whole song) once play is pressed.
const firstRange = 512 * 1024;
const followingRange = 1536 * 1024;
// At 320 kbps the two small ranges last ~13 s each. A short listen costs
// at most 1 MiB before ~12 s, with extra headroom once listening continues.
const previewBytes = 2 * firstRange;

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
  function bufferedAhead() {
    const ranges = audio.buffered;
    return ranges.length ? ranges.end(ranges.length - 1) - audio.currentTime : 0;
  }
  async function refill() {
    if (!buffer || signal.aborted || pending || audio.paused || (total && next >= total)) return;
    const refillSeconds = next <= firstRange ? 10 : next <= previewBytes ? 14 : 22;
    if (bufferedAhead() > refillSeconds) return;
    pending = true;
    const boundary = next < firstRange ? firstRange : next < previewBytes ? previewBytes : next + followingRange;
    let end = total ? Math.min(boundary, total) : boundary;
    const data = new Uint8Array(end - next);
    let used = 0, sent = 0;
    try {
      // A connection can remain open while no bytes arrive. Time the silence,
      // not the whole transfer, and keep partial MP3 frames across one retry.
      for (let attempt = 0; next + used < end; attempt++) {
        const from = next + used;
        const connection = new AbortController();
        const opened = performance.now();
        let timer: ReturnType<typeof setTimeout> | undefined;
        const watchdog = () => {
          clearTimeout(timer);
          if (!attempt && !next && !sent) {
            // A cold connection can still be delivering its first 64 KiB at
            // 3 s. Allow 1.2 s from recent progress, with a hard 4.5 s cap.
            const elapsed = performance.now() - opened;
            const remaining = Math.min(4500 - elapsed, Math.max(3000 - elapsed, 1200));
            timer = setTimeout(() => connection.abort(), remaining);
            return;
          }
          // 64 KiB is only 1.64 s at 320 kbps. Retrying after a fixed 1.8 s
          // guarantees an underrun if the first packet is the last one received.
          const ahead = bufferedAhead();
          const budget = Math.max(450, Math.min(ahead * 400, (ahead - 2.5) * 1000));
          const wait = attempt ? 8000 : Math.min(8000, budget);
          timer = setTimeout(() => connection.abort(), wait);
        };
        watchdog();
        try {
          const response = await fetch(url, {
            headers: { Range: 'bytes=' + from + '-' + (end - 1) },
            mode: 'same-origin', referrerPolicy: 'no-referrer', priority: 'high',
            signal: AbortSignal.any([signal, connection.signal]),
          });
          if (signal.aborted) return;
          if (response.status >= 400 && response.status < 500) {
            fail(response.status === 429 ? '当前播放额度不足，请稍后再试。' : '播放地址已失效，请刷新音源。');
            return;
          }
          if (response.status >= 500) throw new Error('Relay unavailable');
          const range = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(response.headers.get('content-range') || '');
          if (!response.body || response.status !== 206 || !range || Number(range[1]) !== from ||
              (total && Number(range[3]) !== total) || Number(range[2]) !== Math.min(end, Number(range[3])) - 1) {
            void response.body?.cancel();
            resumeNative();
            return;
          }
          total = Number(range[3]);
          end = Number(range[2]) + 1;
          const reader = response.body.getReader();
          while (next + used < end) {
            const { value, done } = await reader.read();
            if (signal.aborted) return;
            if (done) throw new Error('Incomplete relay range');
            data.set(value, used);
            used += value.length;
            // 64 KiB gives the first frame ~1.6 s of runway. Feed smaller
            // batches when low, even when the next packet is delayed.
            const ahead = bufferedAhead();
            const batch = !next && !sent ? 65536 : ahead < 2 ? 4096 : ahead < 4 ? 16384 : 65536;
            if (used - sent >= batch) {
              await append(data.subarray(sent, used));
              sent = used;
              watchdog();
            } else if (!attempt && !next && !sent) watchdog();
          }
        } catch (error) {
          if (signal.aborted) return;
          if (audio.error || buffer.updating) throw error;
          connection.abort();
          if (audio.paused) {
            next += sent;
            return;
          }
          if (attempt) {
            fail('音频传输中断，请点播放重试或切换歌曲。');
            return;
          }
        } finally {
          clearTimeout(timer);
        }
      }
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
