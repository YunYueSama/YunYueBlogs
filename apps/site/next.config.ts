import type { NextConfig } from 'next';

const config: NextConfig = {
  distDir: process.env.YUNYUE_TEST_DIST || '.next',
  poweredByHeader: false,
  serverExternalPackages: ['@prisma/client', 'sharp', 'shiki', 'kugoumusicapi', '@jitl/quickjs-singlefile-cjs-release-sync'],
  experimental: { cpus: 2 },
  async rewrites() {
    // Keep shared /bangumi links and filters while serving the default shelf from ISR.
    return { beforeFiles: ['q', 'status', 'page'].map(key => ({
      source: '/bangumi',
      has: [{ type: 'query' as const, key }],
      destination: '/bangumi/results',
    })), afterFiles: [], fallback: [] };
  },
  async headers() {
    const immutable = [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }];
    return [
      { source: '/shelf/:file([a-f0-9]{16}\\.webp)', headers: immutable },
      { source: '/type/:font([a-zA-Z0-9.-]+\\.[a-f0-9]{8,}\\.woff2)', headers: immutable },
      { source: '/fonts/:font([a-zA-Z0-9.-]+\\.[a-f0-9]{8,}\\.woff2)', headers: immutable },
      {
        source: '/images/:path*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=3600, s-maxage=86400' }],
      },
      // Content-addressed image names change when their bytes change.
      { source: '/images/optimized/:file([a-f0-9]{16}-[0-9]+\\.webp)', headers: immutable },
      { source: '/images/robin/:file([a-z0-9-]+-[a-f0-9]{8}\\.webp)', headers: immutable },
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
