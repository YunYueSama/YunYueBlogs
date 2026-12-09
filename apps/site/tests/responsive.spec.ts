import { test, expect } from './browser';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

// Tablet navigation and the new mobile list/detail path were absent from the earlier desktop-only checks.
test('三主题和四档宽度下工作区可操作，页面无横向溢出',async({page})=>{
  test.setTimeout(120000);
  const dir=process.env.STUDIO_CAPTURE_DIR;
  if(dir)await mkdir(dir,{recursive:true});
  await page.route('**/api/music/*',route=>route.fulfill({json:new URL(route.request().url()).searchParams.has('part')
    ?{original:'[0,5000]<0,2500,0>月光漫过窗台<2500,2500,0>风轻轻翻动书页\n[5000,6000]<0,6000,0>而故事还在继续',translation:'[00:00.00]Moonlight on the windowsill, a breeze turns the page.\n[00:05.00]And the story continues.'}:{url:'/studio-audio/study-1.wav'}}));
  await page.goto('/admin/login');await page.getByLabel('站长账号').fill('test-editor');await page.getByLabel('密码',{exact:true}).fill(process.env.YUNYUE_TEST_PASSWORD!);
  await page.getByRole('button',{name:'登录创作间'}).click();await expect(page).toHaveURL(/\/admin$/);
  for(const theme of ['aoko','alice','soujuurou'])for(const width of [390,768,1280,1440]){
    await page.setViewportSize({width,height:width===390?844:960});
    await page.evaluate(theme=>{localStorage.setItem('yunyue-theme',theme);document.documentElement.dataset.theme=theme;window.dispatchEvent(new Event('yunyue:theme'));},theme);
    const routes=width===768||width===1280?['/','/music','/admin/music']:
      theme==='aoko'?['/','/posts/post_1783409121','/music','/about','/bangumi','/admin','/admin/posts/new','/admin/music?track=studio-study-1','/admin/media','/admin/settings?tab=author']:
      ['/','/posts/post_1783409121','/music','/admin'];
    for(const route of routes){
      await page.goto(route);await page.evaluate(()=>document.fonts.ready);
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),`${theme} ${width} ${route}`).toBe(true);
      if(route==='/admin/posts/new')await expect(page.getByLabel('文章标题')).toBeVisible();
      else await expect(page.locator('h1').first()).toBeVisible();
      if(route==='/admin/music'&&width<1024)await expect(page.locator('.track-list')).toBeVisible();
      if(route==='/music'){
        await expect(page.getByRole('region',{name:'同步歌词'})).toContainText('月光漫过窗台');
        await expect.poll(()=>page.locator('.radio-cover img').evaluateAll(images=>images.filter(img=>(img as HTMLImageElement).complete&&!(img as HTMLImageElement).naturalWidth).length)).toBe(0);
      }
      if(dir)await page.screenshot({path:join(dir,[theme,width,route.replace(/[^a-z0-9]/gi,'-')||'home'].join('_')+'.png'),animations:'disabled'});
    }
  }
});
