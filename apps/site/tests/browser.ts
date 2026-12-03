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
    await use(context);
  },
});
export { expect };
