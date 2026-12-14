import { expect, test } from './browser';

test('音乐面板进入和退出原生全屏时保留播放，音量位于全屏按钮左侧', async ({ page }) => {
  const sourceRequests: string[] = [];
  await page.route('**/api/music/*', route => {
    if (new URL(route.request().url()).searchParams.get('part') === 'lyrics') {
      return route.fulfill({json:{original:'[00:00.00]全屏中仍在播放\n[00:08.00]下一句歌词'}});
    }
    sourceRequests.push(new URL(route.request().url()).pathname);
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
    const lyric = player.locator('.lyric-scene [aria-current]');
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
  expect(sourceRequests.filter(path => path === sourceRequests[0])).toHaveLength(1);
  expect(sourceRequests.length).toBeLessThanOrEqual(2); // One successor's metadata can be prepared.
  expect(await page.locator('audio').count()).toBe(1);
  await player.getByRole('button',{name:'暂停播放'}).click();
});

test('拖动只在松手时定位，设置与歌单视图保留且不重建音频', async ({ page }) => {
  await page.route('**/api/music/*', route => route.fulfill({json:
    new URL(route.request().url()).searchParams.get('part') === 'lyrics'
      ? {original:'[0,4000]<0,2000,0>月光<2000,2000,0>雨声\n[5000,4000]<0,4000,0>下一句'}
      : {url:'/studio-audio/study-1.wav',expiresAt:Date.now()+120000}}));
  await page.goto('/music');
  const player=page.getByRole('region',{name:'播放器'});
  await player.getByRole('button',{name:'播放',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector<HTMLAudioElement>('audio')!.currentTime>.1);
  await player.getByRole('button',{name:'暂停播放'}).click();
  const slider=player.getByRole('slider',{name:'播放进度'});
  await slider.scrollIntoViewIfNeeded();
  const box=(await slider.boundingBox())!;
  const before=await page.locator('audio').evaluate((audio:HTMLAudioElement)=>audio.currentTime);
  await page.mouse.move(box.x+box.width*.2,box.y+box.height/2);await page.mouse.down();
  await page.mouse.move(box.x+box.width*.65,box.y+box.height/2,{steps:8});
  expect(await page.locator('audio').evaluate((audio:HTMLAudioElement)=>audio.currentTime)).toBeCloseTo(before,1);
  await page.mouse.up();
  expect(await page.locator('audio').evaluate((audio:HTMLAudioElement)=>audio.currentTime)).toBeGreaterThan(before+1);
  await player.getByRole('button',{name:'播放设置'}).click();
  const settings=page.getByRole('dialog',{name:'播放设置'});
  await expect(settings).toBeVisible();await settings.getByRole('button',{name:'静止',exact:true}).click();
  await expect(player).toHaveAttribute('data-appearance','still');
  await page.keyboard.press('Escape');await expect(settings).not.toBeVisible();
  await page.getByRole('tab',{name:'歌单',exact:true}).click();
  await page.getByRole('button',{name:'列表视图'}).click();
  await page.getByRole('searchbox',{name:'查找歌单'}).fill('云');
  await page.getByRole('tab',{name:'歌词',exact:true}).click();
  await page.getByRole('tab',{name:'歌单',exact:true}).click();
  await expect(page.getByRole('searchbox',{name:'查找歌单'})).toHaveValue('云');
  await expect(page.getByRole('button',{name:'列表视图'})).toHaveAttribute('aria-pressed','true');
  expect(await page.locator('audio').count()).toBe(1);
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


test('页内全屏能用 Esc 恢复，取消歌曲排序不改变原顺序',async({page})=>{
  await page.addInitScript(()=>Object.defineProperty(document,'fullscreenEnabled',{value:false}));
  await page.route('**/api/music/*',r=>r.fulfill({json:{original:'[00:00.00]序曲',url:'/studio-audio/study-1.wav'}}));
  await page.goto('/music');
  await page.getByRole('button',{name:'全屏播放',exact:true}).click();
  await expect(page.locator('.shell-header')).toBeHidden();
  await expect(page.getByRole('button',{name:'退出全屏'})).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.shell-header')).toBeVisible();
  await page.getByRole('tab',{name:'歌单'}).click();
  const rows=page.locator('.music-playlist-row');
  const first=await rows.first().getAttribute('data-track-id');
  await page.getByRole('button',{name:'调整顺序'}).click();
  await rows.first().getByRole('button').press('ArrowRight');
  await expect(rows.nth(1)).toHaveAttribute('data-track-id',first!);
  await page.getByRole('button',{name:'取消',exact:true}).click();
  await expect(rows.first()).toHaveAttribute('data-track-id',first!);
  for(const [width,height] of [[320,568],[390,844],[844,390]]){
    await page.setViewportSize({width,height});
    await expect(page.getByRole('button',{name:'全屏播放'})).toBeInViewport({ratio:.95});
    await page.getByRole('button',{name:'全屏播放'}).click({trial:true,timeout:3000});
    await expect(rows.first()).toBeInViewport({ratio:.95});
  }
});
