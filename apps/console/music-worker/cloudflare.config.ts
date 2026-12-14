import { bindings, defineConfig, triggers } from 'cf/config';
import * as entrypoint from '../worker/music-entry.ts' with { type: 'cf-worker' };

export default defineConfig(({ mode }) => ({
  worker: {
    name: mode === 'production' ? 'yunyue-music-delivery' : 'yunyue-music-delivery-staging',
    domains: mode === 'production' ? ['audio.yunyuesama.cn'] : [],
    // Reuse the reader's TLS connection. Only the signed stream path goes to this Worker.
    triggers: mode === 'production'
      ? [triggers.fetch({ pattern: 'https://yunyuesama.cn/public/music/stream*', zone: 'yunyuesama.cn' })]
      : [],
    compatibilityDate: '2026-11-03',
    // The quota database is in APAC; Kugou media also originates in China.
    placement: { region: 'aws:ap-east-1' },
    entrypoint,
    env: {
      DB: bindings.d1({ name: mode === 'production' ? 'yunyue-console' : 'yunyue-console-staging', ...(process.env.D1_DATABASE_ID ? { id: process.env.D1_DATABASE_ID } : {}) }),
      MUSIC_DELIVERY_KEY: bindings.secret(),
      MUSIC_DELIVERY_BUDGET_BYTES: bindings.text(process.env.MUSIC_DELIVERY_BUDGET_BYTES || '0'),
      SITE_URL: bindings.text('https://yunyuesama.cn'),
    },
    observability: { enabled: true, redactQueryString: true, logs: { enabled: true }, traces: { enabled: true, headSamplingRate: 0.01 } },
  },
}));
