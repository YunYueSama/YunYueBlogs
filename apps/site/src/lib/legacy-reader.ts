import { publishedMusicOrigin } from '@/components/public/legacy-music';

// Older Astro tabs still fetch this JSON from their original same-origin URLs.
// Forward only the public query, never the reader's session headers.
export async function legacyJson(request: Request, path: string) {
  const target = new URL(path, publishedMusicOrigin);
  target.search = new URL(request.url).search;
  try {
    const response = await fetch(target, {
      cache: 'no-store',
      redirect: 'error',
      headers: { accept: 'application/json' },
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(35000)]),
    });
    return new Response(response.body, {
      status: response.status,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': response.headers.get('cache-control') || 'no-store',
        ...(response.headers.has('age') ? { Age: response.headers.get('age')! } : {}),
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch {
    return Response.json(
      { error: '原站数据暂时无法读取。' },
      {
        status: 502,
        headers: { 'Cache-Control': 'no-store' },
      },
    );
  }
}

export function legacyMedia(request: Request, path: string) {
  const target = new URL(path, publishedMusicOrigin);
  target.search = new URL(request.url).search;
  return Response.redirect(target, 307);
}
