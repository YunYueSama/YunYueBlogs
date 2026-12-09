import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { mediaDirectory } from '@/components/admin/media-storage';
export const runtime = 'nodejs';
export async function GET(_request: Request, { params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  if (!/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}(?:\.v2(?:\.thumb)?)?\.webp$/.test(name))
    return new Response(null, { status: 404 });
  try {
    const dir = mediaDirectory();
    if (!dir) return new Response(null, { status: 404 });
    const bytes = await readFile(join(dir, name));
    return new Response(new Uint8Array(bytes), {
      headers: {
        'Content-Type': 'image/webp',
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'public, max-age=31536000, immutable',
      },
    });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return new Response(null, { status: 404 });
    throw error;
  }
}
