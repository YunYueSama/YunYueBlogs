import { expect, test } from './browser';

test('音乐面板进入和退出原生全屏时保留播放，音量位于全屏按钮左侧', async ({ page }) => {
  let sourceRequests = 0;
  await page.route('**/api/music/*', route => {
    if (new URL(route.request().url()).searchParams.get('part') === 'lyrics') {
      return route.fulfill({json:{original:'[00:00.00]全屏中仍在播放\n[00:08.00]下一句歌词'}});
    }
    sourceRequests++;
    return route.fulfill({json:{url:'/studio-audio/study-1.wav'}});
  });
  await page.goto('/music');
  const player = page.getByRole('region',{name:'播放器'});
  const enter = player.getByRole('button',{name:'全屏播放',exact:true});
  await expect(enter).toBeEnabled();
  await player.getByRole('button',{name:'播放',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector<HTMLAudioElement>('audio')!.currentTime > .1);
  const position = () => page.evaluate(()=>document.querySelector<HTMLAudioElement>('audio')!.currentTime);
  const started = await position();
  for (const size of [{width:1440,height:900},{width:390,height:844},{width:844,height:390}]) {
    await page.setViewportSize(size);
    const volume = (await player.getByRole('slider',{name:'音量',exact:true}).boundingBox())!;
    const button = (await enter.boundingBox())!;
    expect(volume.x + volume.width).toBeLessThan(button.x);
    await enter.click();
    await expect.poll(()=>page.evaluate(()=>document.fullscreenElement?.getAttribute('aria-label'))).toBe('播放器');
    const exit = player.getByRole('button',{name:'退出全屏',exact:true});
    await expect(exit).toBeVisible();
    const fits = await player.evaluate(el => {
      const rect=el.getBoundingClientRect(), controls=el.querySelector('.music-controls')!.getBoundingClientRect();
      return {width:Math.abs(rect.width-innerWidth),height:Math.abs(rect.height-innerHeight),controlsVisible:controls.bottom<=innerHeight && controls.top>=0,overflow:el.scrollWidth>el.clientWidth};
    });
    expect(fits.width).toBeLessThan(2);expect(fits.height).toBeLessThan(2);
    expect(fits.controlsVisible).toBe(true);expect(fits.overflow).toBe(false);
    const lyric = player.locator('.lyric-list [aria-current]');
    await expect.poll(()=>lyric.evaluate(el=>{const r=el.getBoundingClientRect(),box=el.parentElement!.getBoundingClientRect();return Math.abs(r.top+r.height/2-box.top-box.height/2);})).toBeLessThan(3);
    await exit.click();
    await expect(enter).toBeVisible();
    await expect.poll(()=>page.evaluate(()=>document.fullscreenElement===null)).toBe(true);
  }
  // Browser-initiated exits (including Esc) must also reset the control state.
  await enter.click();await expect(player.getByRole('button',{name:'退出全屏'})).toBeVisible();
  await page.evaluate(()=>document.exitFullscreen());
  await expect(enter).toBeVisible();
  expect(await position()).toBeGreaterThan(started);
  expect(await page.evaluate(()=>document.querySelector<HTMLAudioElement>('audio')!.paused)).toBe(false);
  expect(sourceRequests).toBe(1);
  expect(await page.locator('audio').count()).toBe(1);
  await player.getByRole('button',{name:'暂停播放'}).click();
});

test('浏览器拒绝全屏时保留面板并提供可重试反馈', async ({ page }) => {
  await page.addInitScript(()=>{
    Element.prototype.requestFullscreen = () => Promise.reject(new DOMException('Not allowed','NotAllowedError'));
  });
  await page.goto('/music');
  const player=page.getByRole('region',{name:'播放器'});
  await player.getByRole('button',{name:'全屏播放'}).click();
  await expect(player.getByText('暂时无法切换全屏，请重试。')).toBeVisible();
  await expect(player.getByRole('button',{name:'全屏播放'})).toBeEnabled();
  expect(await page.evaluate(()=>document.fullscreenElement)).toBeNull();
});
