const MAX_BYTES = 3 * 1024 * 1024;
export async function GET(request: Request) {
  const input = new URL(request.url).searchParams.get('path') || '';
  const path = /^\/(?:r\/\d+\/)?(pic\/cover\/[lmsg]\/[a-f0-9]{2}\/[a-f0-9]{2}\/[\w-]+\.(?:jpe?g|png|webp))$/i.exec(input)?.[1];
  if (!path) return new Response(null, { status: 400 });
  try {
    const response = await fetch(`https://lain.bgm.tv/r/400/${path}`, {
      headers: { Referer: 'https://bangumi.tv/', 'User-Agent': 'YunYueBlog/2.0 (https://github.com/YunYueSama/YunYueBlog)' },
      redirect: 'error', cache: 'no-store', signal: AbortSignal.any([request.signal, AbortSignal.timeout(8000)]),
    });
    const type = response.headers.get('content-type')?.split(';')[0];
    if (!response.ok || !type || !['image/jpeg', 'image/png', 'image/webp'].includes(type)) throw new Error('invalid_cover');
    if (Number(response.headers.get('content-length')) > MAX_BYTES) throw new Error('cover_too_large');
    const reader = response.body?.getReader();
    if (!reader) throw new Error('empty_cover');
    const chunks: Uint8Array[] = [];
    let length = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        length += value.length;
        if (length > MAX_BYTES) throw new Error('cover_too_large');
        chunks.push(value);
      }
    } finally { await reader.cancel(); }
    if (!length) throw new Error('empty_cover');
    const body = new Uint8Array(length);
    let offset = 0;
    for (const chunk of chunks) { body.set(chunk, offset); offset += chunk.length; }
    return new Response(body, { headers: {
      'Content-Type': type, 'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=2592000',
    } });
  } catch {
    return new Response(null, { status: 502, headers: { 'Cache-Control': 'no-store' } });
  }
}
