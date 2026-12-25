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
      // A Vercel-only path mismatch can replace the SSR tree while all assets still return 200.
      const errors = [];
      const recordError = error => errors.push(error.message.match(/Minified React error #\d+/)?.[0] || error.name);
      page.on('pageerror', recordError);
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
      const response = await page.goto(endpoint.href, { waitUntil: 'domcontentloaded' });
      const initialQuote = await page.evaluate(html => {
        const doc = new DOMParser().parseFromString(html, 'text/html');
        return !!doc.querySelector('.study-index .restored-character-quote') &&
          doc.querySelectorAll('.restored-character-quote').length === 1;
      }, await response.text());
      await page.locator('.study-hero picture > img').waitFor();
      await page.evaluate(() =>
        Promise.race([document.fonts.ready, new Promise((done) => setTimeout(done, 5000))]),
      );
      // Theme portraits start at idle after window.load. CDP reports their
      // transferred bytes only on loadingFinished, which may trail the sample.
      await page.waitForLoadState('load');
      await page.waitForTimeout(2600);
      const pending = () => [...requests.values()].filter((r) => !r.complete && !r.failure).length;
      const pendingAtSample = pending();
      const deadline = Date.now() + 5000;
      while (pending() && Date.now() < deadline) await page.waitForTimeout(100);
      const measured = await page.evaluate(() => {
        const first = document.querySelector('.study-lead h3')?.getBoundingClientRect();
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
      // Cloudflare inserts a versioned analytics script on the production domain.
      // Count its bytes separately and tolerate only one copy of that exact asset.
      const beacon = endpoint.origin === 'https://yunyuesama.cn' && rows.find((r) =>
        r.origin === 'https://static.cloudflareinsights.com' && r.kind === 'Script' &&
        /^\/beacon\.min\.js\/v[0-9a-f]{32,64}$/.test(r.path),
      );
      const entry = {
        viewport: viewport.width,
        cache,
        initialQuote,
        pageErrors: errors.join(', '),
        ...measured,
        requests: rows.length,
        cached: rows.filter((r) => r.cached).length,
        pendingAtSample,
        pending: pending(),
        firstPartyKiB: Number((firstPartyBytes / 1024).toFixed(1)),
        thirdPartyKiB: Number(((buckets.external || 0) / 1024).toFixed(1)),
        cloudflareScriptKiB: beacon ? Number((beacon.bytes / 1024).toFixed(1)) : 0,
        thirdPartyRequests: rows.filter((r) => r.origin !== endpoint.origin).length,
        unexpectedThirdPartyRequests: rows.filter(r =>
          r.origin !== endpoint.origin && r.origin !== 'https://v1.hitokoto.cn' && r !== beacon,
        ).length,
        failed: rows.filter((r) => r.failure || r.status >= 400).length,
        speculativeOrMedia: unexpected.length,
        bytesByType: buckets,
      };
      summary.push(entry);
      page.off('pageerror', recordError);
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
    !sample.initialQuote ||
    sample.pageErrors ||
    sample.failed ||
    sample.pending ||
    sample.speculativeOrMedia ||
    sample.unexpectedThirdPartyRequests
  ) {
    console.error(
      `首页 ${sample.viewport}px ${sample.cache} 超出验收范围（同源 ${limitKiB} KiB，禁止媒体下载和导航预取，第三方只允许导航一言及正式域的单次 Cloudflare 统计脚本）。详见 homepage.json。`,
    );
    process.exitCode = 1;
  }
}
