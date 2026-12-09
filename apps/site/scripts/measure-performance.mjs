import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const endpoint = new URL(process.argv[2] || 'http://127.0.0.1:3000');
const directory = resolve('.cache/performance');
await mkdir(directory, { recursive: true });
const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome' });
const summary = [];
try {
  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 390, height: 844 },
  ]) {
    const mobile = viewport.width < 768;
    const context = await browser.newContext({ viewport, deviceScaleFactor: 1, isMobile: mobile, hasTouch: mobile });
    await context.addInitScript(() => {
      window.siteVitals = { lcp: null, cls: 0 };
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) window.siteVitals.lcp = Math.round(entry.startTime);
      }).observe({ type: 'largest-contentful-paint', buffered: true });
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries())
          if (!entry.hadRecentInput) window.siteVitals.cls += entry.value;
      }).observe({ type: 'layout-shift', buffered: true });
    });
    const page = await context.newPage();
    for (const cache of ['cold', 'warm']) {
      const cdp = await context.newCDPSession(page);
      await cdp.send('Network.enable');
      const requests = new Map();
      cdp.on('Network.requestWillBeSent', (e) => {
        const url = new URL(e.request.url);
        if (/^https?:$/.test(url.protocol))
          requests.set(e.requestId, {
            origin: url.origin,
            path: url.pathname,
            rsc: url.searchParams.has('_rsc'),
            kind: e.type,
            bytes: 0,
          });
      });
      cdp.on('Network.responseReceived', (e) => {
        const r = requests.get(e.requestId);
        if (r) {
          r.kind = e.type;
          r.status = e.response.status;
          r.cached = e.response.fromDiskCache || e.response.fromPrefetchCache;
        }
      });
      cdp.on('Network.loadingFinished', (e) => {
        const r = requests.get(e.requestId);
        if (r) {
          r.bytes += e.encodedDataLength;
          r.complete = true;
        }
      });
      cdp.on('Network.loadingFailed', (e) => {
        const r = requests.get(e.requestId);
        if (r && !e.canceled) r.failure = e.errorText;
      });
      await page.goto(endpoint.href, { waitUntil: 'domcontentloaded' });
      await page.locator('.study-hero picture > img').waitFor();
      await page.evaluate(() =>
        Promise.race([document.fonts.ready, new Promise((done) => setTimeout(done, 5000))]),
      );
      await page.waitForTimeout(2600);
      const measured = await page.evaluate(() => {
        const first = document.querySelector('.cluster-lead h3')?.getBoundingClientRect();
        const n = performance.getEntriesByType('navigation')[0];
        return {
          lcpMs: window.siteVitals.lcp,
          cls: Number(window.siteVitals.cls.toFixed(4)),
          ttfbMs: Math.round(n.responseStart - n.requestStart),
          articleTitleTop: Math.round(first?.top || 0),
          hero: document.querySelector('.study-hero picture > img')?.currentSrc?.split('/').pop(),
        };
      });
      const rows = [...requests.values()];
      const unexpected = rows.filter(
        (r) => r.rsc || r.kind === 'Media' || /^\/api\/(music|music-comments|chat)(\/|$)/.test(r.path),
      );
      const buckets = {};
      for (const r of rows) {
        const key = r.origin === endpoint.origin ? r.kind : 'external';
        buckets[key] = (buckets[key] || 0) + r.bytes;
      }
      const firstPartyBytes = rows
        .filter((r) => r.origin === endpoint.origin)
        .reduce((sum, r) => sum + r.bytes, 0);
      const entry = {
        viewport: viewport.width,
        cache,
        ...measured,
        requests: rows.length,
        cached: rows.filter((r) => r.cached).length,
        pending: rows.filter((r) => !r.complete && !r.failure).length,
        firstPartyKiB: Number((firstPartyBytes / 1024).toFixed(1)),
        thirdPartyKiB: Number(((buckets.external || 0) / 1024).toFixed(1)),
        thirdPartyRequests: rows.filter((r) => r.origin !== endpoint.origin).length,
        unexpectedThirdPartyRequests: rows.filter(r => r.origin !== endpoint.origin && r.origin !== 'https://v1.hitokoto.cn').length,
        failed: rows.filter((r) => r.failure || r.status >= 400).length,
        speculativeOrMedia: unexpected.length,
        bytesByType: buckets,
      };
      summary.push(entry);
      if (cache === 'cold')
        await page.screenshot({ path: resolve(directory, 'home-' + viewport.width + '.png') });
      await cdp.detach();
    }
    await page.close();
    await context.close();
  }
} finally {
  await browser.close();
}
await writeFile(resolve(directory, 'homepage.json'), JSON.stringify(summary, null, 2));
console.table(summary.map(({ bytesByType, ...rest }) => rest));
// Regression budgets for the imported public homepage. New content can be measured with the same command.
for (const sample of summary) {
  const limitKiB = sample.cache === 'warm' ? 32 : sample.viewport < 768 ? 512 : 600;
  if (
    sample.firstPartyKiB > limitKiB ||
    sample.failed ||
    sample.pending ||
    sample.speculativeOrMedia ||
    sample.unexpectedThirdPartyRequests
  ) {
    console.error(
      `首页 ${sample.viewport}px ${sample.cache} 超出验收范围（同源 ${limitKiB} KiB，无媒体下载或导航预取；第三方仅允许导航一言）；详见 homepage.json。`,
    );
    process.exitCode = 1;
  }
}
