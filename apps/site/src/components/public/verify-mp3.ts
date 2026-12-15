async function readSample(response: Response) {
  const reader = response.body?.getReader();
  if (!reader) throw Error('source_media_unavailable');
  const sample = new Uint8Array(4096);
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return sample.subarray(0, length);
      // A CDN can omit Content-Length or ignore the requested range size.
      if (length + value.length > sample.length) throw Error('source_media_unavailable');
      sample.set(value, length);
      length += value.length;
    }
  } finally { await reader.cancel(); }
}

export type LowerTier = { bitrate: 128 | 192; size: number };

export async function verifyFullMp3(
  url: URL, durationMs: number, load: typeof fetch, signal: AbortSignal,
  tier?: LowerTier,
) {
  // One small range verifies the actual MP3 tier and full recording, rather than
  // trusting the provider's quality label. No audio body is relayed to readers.
  const response = await load(url, { headers: { Range: 'bytes=0-4095', 'Accept-Encoding': 'identity' },
    cache: 'no-store', redirect: 'error', signal });
  const size = Number(/^bytes 0-\d+\/(\d+)$/.exec(response.headers.get('content-range') || '')?.[1]);
  if (response.status !== 206 || !(size > 0) || Number(response.headers.get('content-length')) > 4096 ||
      (tier && (size !== tier.size ||
        response.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'audio/mpeg'))) {
    await response.body?.cancel(); throw Error('source_media_unavailable');
  }
  let bytes = await readSample(response);
  let offset = 0;
  if (bytes[0] === 73 && bytes[1] === 68 && bytes[2] === 51) {
    offset = 10 + ((bytes[6] & 127) << 21 | (bytes[7] & 127) << 14 | (bytes[8] & 127) << 7 | bytes[9] & 127);
    if (offset > 1_000_000 || offset >= size) throw Error('source_media_unavailable');
    if (offset >= bytes.length - 4) {
      const tail = await load(url, { headers: { Range: `bytes=${offset}-${offset + 4095}` }, cache: 'no-store', redirect: 'error', signal });
      if (tail.status !== 206 || Number(tail.headers.get('content-length')) > 4096 ||
          tail.headers.get('content-range') !== `bytes ${offset}-${Math.min(offset + 4095, size - 1)}/${size}`) {
        await tail.body?.cancel(); throw Error('source_media_unavailable');
      }
      bytes = await readSample(tail);
    } else bytes = bytes.subarray(offset);
  }
  const rates = [0,32,40,48,56,64,80,96,112,128,160,192,224,256,320];
  let bitrate = 0;
  for (let i = 0; i < bytes.length - 4; i++) {
    if (bytes[i] === 255 && (bytes[i + 1] & 254) === 250) { bitrate = rates[bytes[i + 2] >> 4]; break; }
  }
  const expected = tier?.bitrate ?? 320;
  const tolerance = expected === 320 ? Math.max(2000, durationMs * .02) : 1500;
  if (bitrate !== expected || Math.abs((size - offset) * 8 / expected - durationMs) > tolerance)
    throw Error('source_quality_unavailable');
}
