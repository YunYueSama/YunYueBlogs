import type { NextConfig } from 'next';

const config: NextConfig = {
  distDir: process.env.YUNYUE_TEST_DIST || '.next',
  poweredByHeader: false,
  serverExternalPackages: ['@prisma/client', 'sharp', 'shiki', 'kugoumusicapi', '@jitl/quickjs-singlefile-cjs-release-sync'],
  experimental: { cpus: 2 },
  async redirects() {
    return [{
      source: '/folia/index.html',
      destination: 'https://github.com/YunYueSama/YunYueBlogs/blob/main/apps/site/FOLIA-REFERENCE.md',
      permanent: false,
    }];
  },
  async rewrites() {
    const filters = {
      archive: ['q', 'tag', 'sort', 'month', 'page'],
      bangumi: ['q', 'status', 'page'],
      friends: ['q'],
      journal: ['type'],
      projects: ['q', 'tag'],
    };
    // Keep existing public links. Only filtered listings require a per-request render.
    return {
      beforeFiles: Object.entries(filters).flatMap(([route, keys]) => keys.map(key => ({
        source: '/' + route,
        has: [{ type: 'query' as const, key }],
        destination: '/' + route + '/results',
      }))),
      afterFiles: [],
      fallback: [],
    };
  },
  async headers() {
    const foliaSource = {
      key: 'Link',
      value: '<https://github.com/YunYueSama/YunYueBlogs/blob/main/apps/site/FOLIA-REFERENCE.md>; rel="source", </folia/LICENSE.txt>; rel="license"',
    };
    const immutable = [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }];
    return [
      { source: '/music', headers: [foliaSource] },
      {
        source: '/folia/:version(v1|v2)/:file',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=86400, s-maxage=604800' },
          foliaSource,
        ],
      },
      { source: '/nebbia/:file(nebbia-strokes\\.[a-f0-9]{8}\\.bin\\.gz)', headers: immutable },
      { source: '/shelf/:file([a-f0-9]{16}\\.webp)', headers: immutable },
      { source: '/shelf/:file([a-f0-9]{16}\\.avif)', headers: immutable },
      { source: '/type/:font([a-zA-Z0-9.-]+\\.[a-f0-9]{8,}\\.woff2)', headers: immutable },
      { source: '/fonts/:font([a-zA-Z0-9.-]+\\.[a-f0-9]{8,}\\.woff2)', headers: immutable },
      {
        source: '/images/:path*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=3600, s-maxage=86400' }],
      },
      // Content-addressed image names change when their bytes change.
      { source: '/images/optimized/:file([a-f0-9]{16}-[0-9]+\\.webp)', headers: immutable },
      { source: '/images/robin/:file([a-z0-9-]+-[a-f0-9]{8}\\.webp)', headers: immutable },
      { source: '/manor/:file([a-z0-9-]+-[a-f0-9]{8}\\.(?:avif|webp))', headers: immutable },
      { source: '/images/mahoyo/:file([a-z0-9-]+-[a-f0-9]{8}\\.webp)', headers: immutable },
      {
        source: '/brand/:path*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=3600, s-maxage=86400' }],
      },
      {
        source: '/studio-audio/:name*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=86400' }],
      },
    ];
  },
};

export default config;
