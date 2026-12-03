import { legacyMedia } from '@/lib/legacy-reader';

export function GET(request: Request) {
  return legacyMedia(request, '/api/bangumi/cover');
}
