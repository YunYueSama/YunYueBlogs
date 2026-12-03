import { sitemapXml } from '@/lib/site-discovery';

export const dynamic = 'force-static';

export function GET() {
  return sitemapXml('sitemapindex', ['/sitemap-0.xml']);
}
