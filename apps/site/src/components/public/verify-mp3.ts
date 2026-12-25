const sampleSize = 4096;
const rates = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const frequencies = [44100, 48000, 32000];

async function readSample(response: Response, start: number, knownSize?: number) {
  const range = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(response.headers.get('content-range') || '');
  const size = Number(range?.[3]);
  const length = Math.min(sampleSize, size - start);
  const reported = response.headers.get('content-length');
  if (response.status !== 206 || !response.body || !Number.isSafeInteger(size) || length <= 0 ||
      (knownSize !== undefined && size !== knownSize) || Number(range?.[1]) !== start ||
      Number(range?.[2]) !== start + length - 1 || (reported !== null && Number(reported) !== length)) {
    await response.body?.cancel();
    throw Error('source_media_unavailable');
  }
  const reader = response.body.getReader();
  const bytes = new Uint8Array(length);
  let used = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        if (used !== length) throw Error('source_media_unavailable');
        return { bytes, size };
      }
      if (used + value.length > length) throw Error('source_media_unavailable');
      bytes.set(value, used);
      used += value.length;
    }
  } finally { await reader.cancel(); }
}

// MPEG-1 Layer III can pad each frame independently. The next sync word must
// occur at the byte predicted by this header, at the same rate and frequency.
function framePair(bytes: Uint8Array, expected: number) {
  const header = (at: number) => at + 4 <= bytes.length &&
    bytes[at] === 255 && (bytes[at + 1] & 254) === 250;
  for (let i = 0; i + 4 <= bytes.length; i++) {
    if (!header(i)) continue;
    const flags = bytes[i + 2];
    const frequency = frequencies[(flags >> 2) & 3];
    if (!frequency || rates[flags >> 4] !== expected) return false;
    const next = i + Math.floor(144000 * expected / frequency) + ((flags >> 1) & 1);
    return header(next) && (bytes[next + 2] & 0xfc) === (flags & 0xfc);
  }
  return false;
}

export type LowerTier = { bitrate: 128 | 192; size: number };

export async function verifyFullMp3(
  url: URL, durationMs: number, load: typeof fetch, signal: AbortSignal,
  tier?: LowerTier,
) {
  const request = (start: number) => load(url, {
    headers: { Range: `bytes=${start}-${start + sampleSize - 1}`, 'Accept-Encoding': 'identity' },
    cache: 'no-store', redirect: 'error', signal,
  });
  const response = await request(0);
  if (tier && response.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'audio/mpeg') {
    await response.body?.cancel();
    throw Error('source_media_unavailable');
  }
  const { bytes, size } = await readSample(response, 0, tier?.size);
  const expected = tier?.bitrate ?? 320;
  let offset = 0;
  if (bytes[0] === 73 && bytes[1] === 68 && bytes[2] === 51) {
    // ID3v2 tag lengths use four seven-bit bytes, excluding header and v2.4 footer.
    if (bytes.length < 10 || bytes.subarray(6, 10).some(byte => byte >= 128))
      throw Error('source_media_unavailable');
    const footer = bytes[3] === 4 && (bytes[5] & 16) ? 10 : 0;
    offset = 10 + footer + ((bytes[6] << 21) | (bytes[7] << 14) | (bytes[8] << 7) | bytes[9]);
    if (offset > 1_000_000 || offset >= size) throw Error('source_media_unavailable');
  }
  const tolerance = expected === 320 ? Math.max(2000, durationMs * .02) : 1500;
  if (!Number.isFinite(durationMs) || durationMs <= 0 || Math.abs((size - offset) * 8 / expected - durationMs) > tolerance)
    throw Error('source_quality_unavailable');
  // Only large tags can leave less than one padded frame plus the next header.
  const needed = Math.floor(144000 * expected / 32000) + 5;
  const audio = offset && bytes.length - offset < needed
    ? (await readSample(await request(offset), offset, size)).bytes : bytes.subarray(offset);
  if (!framePair(audio, expected)) throw Error('source_quality_unavailable');
}
