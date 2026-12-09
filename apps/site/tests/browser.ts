import { test as base, expect } from '@playwright/test';

// Content can include external album art, project images and avatar URLs. Keep test runs local.
export const test = base.extend({
  context: async ({ context, baseURL }, use) => {
    const origin = new URL(baseURL!).origin;
    await context.route(/^https?:\/\//, (route) =>
      new URL(route.request().url()).origin === origin
        ? route.continue()
        : route.abort('blockedbyclient'),
    );
    // External cover failures otherwise start real server-side proxy requests, exhausting
    // localhost's HTTP/1 connection slots and queuing an unrelated pagination navigation.
    await context.route('**/api/bangumi/cover?*', route => route.fulfill({
      contentType: 'image/gif',
      body: Buffer.from('R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=', 'base64'),
    }));
    await use(context);
  },
});
export { expect };
