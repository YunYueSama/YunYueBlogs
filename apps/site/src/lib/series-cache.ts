import { createHash } from 'node:crypto';

// Vercel sends cache tags in a comma-separated HTTP header. Series names may
// contain Chinese characters or commas and can exceed the tag limit if escaped.
export function seriesTag(name: string) {
  return 'series:' + createHash('sha256').update(name).digest('hex');
}
