import { expect, test } from './browser';

test('旧版歌词居中并突出当前句，首末句可定位，保留译文与逐字扫色', async ({ page }) => {
  await page.route('**/api/music/*', async route => {
    const url = new URL(route.request().url());
    return route.fulfill({json: url.searchParams.get('part') === 'lyrics'
      ? {original:'[0,3000]<0,1500,0>第一<1500,1500,0>句\n[00:03.00]第二句\n[00:06.00]第三句',translation:'[00:00.00]First line'}
      : {url:'/studio-audio/study-1.wav'}});
  });
  await page.goto('/music');
  const panel=page.getByRole('region',{name:'同步歌词'});
  const current=panel.locator('[aria-current="true"]');
  const centered=()=>current.evaluate(el=>{const r=el.getBoundingClientRect(),box=el.parentElement!.getBoundingClientRect();return Math.abs(r.top+r.height/2-box.top-box.height/2);});
  await expect(current).toContainText('第一句');
  await expect.poll(centered).toBeLessThan(3);
  await expect(current.locator('small')).toHaveText('First line');
  await expect(current.locator('.sung-word')).toHaveCount(2);
  await page.getByRole('region',{name:'播放器'}).getByRole('button',{name:'播放',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector<HTMLAudioElement>('audio[data-yunyue-audio]')!.currentTime>0.1);
  await page.getByRole('region',{name:'播放器'}).getByRole('button',{name:'暂停播放'}).click();
  await panel.getByRole('button',{name:'第三句',exact:true}).click();
  await expect(current).toContainText('第三句');
  await expect.poll(centered).toBeLessThan(3);
  await page.setViewportSize({width:390,height:844});
  await expect.poll(centered).toBeLessThan(3);
  await page.emulateMedia({reducedMotion:'reduce'});
  await expect(current).toHaveCSS('transition-duration','0s');
});

test('已确认器乐直接返回纯音乐，未知空歌词和加载失败不会被误标', async ({page,request})=>{
  const pure=await request.get('/api/music/netease%3A501638?part=lyrics');
  expect(pure.ok()).toBeTruthy();expect((await pure.json()).original).toBe('[00:00.00]纯音乐');
  const vocal=await request.get('/api/music/netease%3A501886?part=lyrics');
  expect((await vocal.json()).original).not.toContain('纯音乐');
  let kind='pure';
  await page.route('**/api/music/*',async route=>{
    if(new URL(route.request().url()).searchParams.get('part')!=='lyrics')return route.fulfill({json:{url:'/studio-audio/study-1.wav'}});
    if(kind==='error')return route.fulfill({status:502,json:{error:'unavailable'}});
    return route.fulfill({json:{original:kind==='pure'?'[00:00.00]作曲：测试\n[00:05.00]纯音乐，请欣赏':''}});
  });
  for(const state of ['pure','empty','error']){
    kind=state;await page.goto('/music');
    const panel=page.getByRole('region',{name:'同步歌词'});
    await expect(panel.getByText(state==='pure'?'纯音乐':state==='empty'?'暂时没有同步歌词':'歌词暂时无法加载。',{exact:true})).toBeVisible();
    if(state!=='pure')await expect(panel.getByText('纯音乐',{exact:true})).toHaveCount(0);
  }
});
