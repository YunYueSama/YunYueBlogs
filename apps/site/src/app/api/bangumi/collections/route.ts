import { legacyJson } from '@/lib/legacy-reader';

export function GET(request: Request) {
  return legacyJson(request, '/api/bangumi/collections');
}
