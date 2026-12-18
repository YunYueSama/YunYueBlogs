import { chromium } from '@playwright/test';

// Opt-in only. Each selection consumes real provider quota and media bandwidth.
if (!process.argv[2]) throw Error('请指定要验收的站点，例如 npm run music:check -- https://example.org');
const url = new URL('/music', process.argv[2]);
const args = process.argv.slice(3);
const seconds = Number(args.find(arg => arg.startsWith('--seconds='))?.slice(10) ?? 1);
if (!Number.isInteger(seconds) || seconds < 1 || seconds > 600) throw Error('请将 --seconds 设为 1 至 600 秒。');
const positions = new Set(args.filter(arg => !arg.startsWith('--seconds=')).map(Number));
const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome' });
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  // Count bytes as they arrive. A cancelled preview may never finish loading.
  const network = await page.context().newCDPSession(page);
  const streams = new Map();
  const bytes = { relay: 0, direct: 0 };
  network.on('Network.responseReceived', ({ requestId, response, type }) => {
    const media = new URL(response.url);
    if (media.pathname === '/public/music/stream') streams.set(requestId, 'relay');
    else if (type === 'Media' && /^https?:$/.test(media.protocol)) streams.set(requestId, 'direct');
  });
  network.on('Network.dataReceived', ({ requestId, dataLength }) => {
    const delivery = streams.get(requestId);
    if (delivery) bytes[delivery] += dataLength;
  });
  await network.send('Network.enable');
  const sources = new Map();
  page.on('response', async response => {
    const path = new URL(response.url());
    if (path.origin !== url.origin || !path.pathname.startsWith('/api/music/') || path.searchParams.has('part')) return;
    const id = decodeURIComponent(path.pathname.slice('/api/music/'.length));
    // Never log the resolver response, signed media URL or query string.
    const row = { status: response.status(), source: response.headers()['x-music-source'],
      lookup: Math.round(response.request().timing().responseStart) };
    const data = await response.json().catch(() => null);
    // A cancelled spare lookup can receive headers but never deliver its body.
    if (!data && response.ok()) return;
    row.quality = data?.quality;
    if (data?.url || !sources.has(id)) sources.set(id, row);
  });
  await page.goto(url.href, { waitUntil: 'domcontentloaded' });
  const deck = page.getByRole('region', { name: '播放器' });
  await deck.getByRole('button', { name: '播放', exact: true }).waitFor();
  await deck.getByRole('tab', { name: '歌单' }).click();
  const cards = page.locator('.music-playlist-row .music-playlist-track');
  await cards.first().waitFor();
  const tracks = await cards.evaluateAll(nodes => nodes.map(node => ({
    id: node.closest('[data-track-id]').dataset.trackId, name: node.title,
  })));
  for (const n of positions) {
    if (!Number.isInteger(n) || !tracks[n - 1]) throw Error('请使用歌单中的序号，范围为 1 至 ' + tracks.length);
  }
  await page.evaluate(() => {
    const audio = document.querySelector('audio[data-yunyue-audio]');
    audio.muted = true;
    document.addEventListener('click', event => {
      const track = event.target.closest('.music-playlist-track')?.closest('[data-track-id]');
      if (track) window.sample = { id: track.dataset.trackId, started: performance.now(), stalls: [] };
    }, true);
    audio.addEventListener('waiting', () => {
      if (window.sample?.ms != null && audio.currentTime > .05)
        window.sample.stalls.push(audio.currentTime.toFixed(1));
    });
    audio.addEventListener('playing', () => {
      if (window.sample) window.sample.ms ??= Math.round(performance.now() - window.sample.started);
    });
  });
  const times = [];
  let failed = 0;
  console.log('序号\t歌曲\t取址状态\t音源\t返回音质\t取址首包\t点击至起播');
  for (const [index, { id, name }] of tracks.entries()) {
    if (positions.size && !positions.has(index + 1)) continue;
    const card = cards.nth(index);
    await card.tap();
    await page.waitForFunction(({ id, seconds }) => {
      const audio = document.querySelector('audio[data-yunyue-audio]');
      return window.sample?.id === id && (document.querySelector('.music-error') ||
        (window.sample.ms != null && !audio.paused && audio.currentTime >= seconds));
    }, { id, seconds }, { timeout: 15000 + seconds * 1000 }).catch(error => {
      if (error.name !== 'TimeoutError') throw error;
    });
    const state = await page.evaluate(() => {
      const audio = document.querySelector('audio[data-yunyue-audio]');
      return {
        selected: document.querySelector('.music-playlist-track[aria-current]')?.closest('[data-track-id]')?.dataset.trackId,
        clicked: window.sample?.id, ms: window.sample?.ms, time: audio.currentTime, paused: audio.paused, stalls: window.sample?.stalls,
        error: Boolean(document.querySelector('.music-error')),
      };
    });
    const ok = state.clicked === id && state.selected === id && state.ms != null &&
      state.time >= seconds && !state.paused && !state.error && !state.stalls.length;
    if (ok) times.push(state.ms);
    else failed++;
    const lookup = sources.get(id);
    console.log([index + 1, name, lookup?.status ?? '-', lookup?.source ?? '-', lookup?.quality ?? '-',
      lookup?.lookup >= 0 ? lookup.lookup + ' ms' : '-', state.ms != null ? state.ms + ' ms' : '起播失败',
      ...(state.stalls?.length ? ['等待位置 ' + state.stalls.join('、') + ' 秒'] : []),
      ...(!ok ? ['未通过，进度 ' + state.time.toFixed(1) + ' 秒'] : []),
      ...(ok && state.ms > 3000 ? ['超过 3 秒'] : [])].join('\t'));
  }
  const slow = times.filter(ms => ms > 3000).length;
  console.log(`共 ${times.length + failed} 首，每首检查 ${seconds} 秒，未通过 ${failed} 首，起播超过 3 秒 ${slow} 首。`);
  if (times.length) {
    times.sort((a, b) => a - b);
    const percentile = p => times[Math.ceil(p * times.length) - 1];
    console.log(`起播 P50 ${percentile(.5)} ms，P95 ${percentile(.95)} ms，最慢 ${times.at(-1)} ms。`);
  }
  console.log(`浏览器收到音频正文，中转 ${bytes.relay} 字节，直连 ${bytes.direct} 字节。`);
  if (failed) process.exitCode = 1;
} finally {
  await browser.close();
}
