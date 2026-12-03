const origin = new URL(process.env.NEXT_PUBLIC_SITE_URL || 'https://yunyuesama.cn').origin;

export const publicUrl = (path: string) => new URL(path, origin).href;

export function sitemapXml(root: 'sitemapindex' | 'urlset', paths: string[]) {
  const entry = root === 'sitemapindex' ? 'sitemap' : 'url';
  const items = paths.map((path) => {
    const loc = publicUrl(path).replace(/&/g, '&amp;').replace(/</g, '&lt;');
    return '<' + entry + '><loc>' + loc + '</loc></' + entry + '>';
  });
  return new Response(
    '<?xml version="1.0" encoding="UTF-8"?><' +
      root +
      ' xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
      items.join('') +
      '</' +
      root +
      '>',
    { headers: { 'Content-Type': 'application/xml; charset=utf-8' } },
  );
}
