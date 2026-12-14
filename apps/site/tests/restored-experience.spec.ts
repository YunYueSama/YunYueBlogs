import type { Page, Locator } from '@playwright/test';
import { expect, test } from './browser';

async function drag(page:Page,handle:Locator,dx:number,dy:number){const r=(await handle.boundingBox())!;await page.mouse.move(r.x+r.width/2,r.y+r.height/2);await page.mouse.down();await page.mouse.move(r.x+r.width/2+dx,r.y+r.height/2+dy,{steps:12});await page.mouse.up();}

test('Robin 在普通、减少透明度和高对比模式均保留原页面背景及位置', async ({ page }) => {
 const cdp = await page.context().newCDPSession(page);
 for (const mode of ['normal', 'reduced', 'contrast']) {
  await cdp.send('Emulation.setEmulatedMedia', { features: [
   {name:'prefers-reduced-transparency',value:mode==='reduced'?'reduce':'no-preference'},
   {name:'forced-colors',value:mode==='contrast'?'active':'none'},
  ]});
  for (const width of [1440,390]) {
   await page.setViewportSize({width,height:900});
   await page.goto('/about');
   await page.evaluate(()=>scrollTo(0,200));
   const before = await page.locator('.author-masthead').boundingBox();
   const scroll = await page.evaluate(()=>scrollY);
   const header = await page.locator('.shell-header').evaluate(el=>getComputedStyle(el).backdropFilter);
   await page.getByRole('button',{name:'打开罗宾'}).filter({visible:true}).click();
   const dialog = page.getByRole('dialog',{name:'知更鸟罗宾'});
   await expect(dialog).toBeVisible();
   expect(await dialog.evaluate(el=>getComputedStyle(el,'::backdrop').backgroundColor)).toBe('rgba(22, 27, 39, 0.2)');
   expect(await page.locator('.shell-header').evaluate(el=>getComputedStyle(el).backdropFilter)).toBe(header);
   expect(await page.evaluate(()=>scrollY)).toBe(scroll);
   expect(await page.locator('.author-masthead').boundingBox()).toEqual(before);
   await expect(page).toHaveURL(/\/about$/);
   expect(page.context().pages()).toHaveLength(1);
   await page.keyboard.press('Escape');
   await expect(dialog).not.toBeVisible();
   expect(await page.evaluate(()=>scrollY)).toBe(scroll);
  }
 }
});

test('悬浮播放器与 Robin 可拖动、复位并保留窗口状态，按钮不被拖动吞掉',async({page})=>{
 await page.route('https://v1.hitokoto.cn/**',r=>r.fulfill({json:{hitokoto:'测试一句话',from:'测试来源'}}));
 await page.goto('/about');
 const player=page.getByRole('complementary',{name:'悬浮音乐播放器'});
 const disc=player.getByRole('button',{name:'展开迷你播放器'});
 await expect(disc).toBeVisible();const old=(await player.boundingBox())!;
 await drag(page,disc,120,-120);await expect(player).toHaveAttribute('data-expanded','false');
 await expect.poll(async()=>((await player.boundingBox())!.x-old.x)).toBeGreaterThan(100);
 await disc.click();await expect(player).toHaveAttribute('data-expanded','true');
 const handle=player.getByLabel('移动音乐播放器');await drag(page,handle,110,-80);
 await handle.focus();await page.keyboard.press('Alt+Home');await expect.poll(async()=>(await player.boundingBox())!.x).toBeLessThan(30);
 const launch=page.locator('.shell-desktop-dock').getByRole('button',{name:'打开罗宾'});
 const prior=(await launch.boundingBox())!;await drag(page,launch,-120,-90);
 await expect.poll(async()=>(await launch.boundingBox())!.x).toBeLessThan(prior.x-100);
 await launch.click();const dialog=page.getByRole('dialog',{name:'知更鸟罗宾'});await expect(dialog).toBeVisible();
 const before=(await dialog.boundingBox())!;await drag(page,dialog.locator('.shell-dialog-head h2'),-80,30);
 await expect.poll(async()=>(await dialog.boundingBox())!.x).toBeLessThan(before.x-50);
 await dialog.getByLabel('给罗宾的消息').fill('保留这段未发送的文字');
 const art=dialog.locator('.robin-character-art img');await art.evaluate(el=>el.setAttribute('data-test-retained','yes'));
 await dialog.getByRole('button',{name:'关闭',exact:true}).click();await launch.click();
 await expect(dialog.getByLabel('给罗宾的消息')).toHaveValue('保留这段未发送的文字');await expect(art).toHaveAttribute('data-test-retained','yes');
 await page.setViewportSize({width:390,height:844});const box=(await dialog.boundingBox())!;expect(box.x).toBeGreaterThanOrEqual(0);expect(box.x+box.width).toBeLessThanOrEqual(391);
});

test('一言一小时内切页与刷新复用，过期重新获取，角色语录随主题切换并保留出处',async({page})=>{
 await page.setViewportSize({width:1440,height:1000});
 let hits=0;await page.route('https://v1.hitokoto.cn/**',route=>{hits++;return route.fulfill({json:{hitokoto:'一言缓存样本'+hits,from:'来源',uuid:'test-quote'}});});
 await page.goto('/');await expect(page.locator('.shell-header').getByRole('complementary',{name:'一言'})).toContainText('一言缓存样本1');
 await page.getByRole('navigation',{name:'主导航',exact:true}).getByRole('link',{name:'关于',exact:true}).click();
 await expect(page).toHaveURL(/\/about$/);expect(hits).toBe(1);
 await page.reload();await expect(page.getByRole('complementary',{name:'一言'})).toContainText('一言缓存样本1');expect(hits).toBe(1);
 await page.evaluate(()=>{const k='yunyue:hitokoto:restored:v1';const q=JSON.parse(sessionStorage.getItem(k)!);q.cachedAt=Date.now()-3600001;sessionStorage.setItem(k,JSON.stringify(q));});
 await page.reload();await expect(page.getByRole('complementary',{name:'一言'})).toContainText('一言缓存样本2');expect(hits).toBe(2);
 const quote=page.getByRole('complementary',{name:'魔夜角色语录'});await quote.scrollIntoViewIfNeeded();const first=await quote.locator('blockquote').innerText();
 await quote.getByRole('button',{name:'换一句角色语录'}).click();await expect(quote.locator('blockquote')).not.toHaveText(first);await expect(quote.getByRole('link')).toHaveAttribute('href',/^https:\/\/github.com\/kurikomoe\//);
 await page.evaluate(()=>{document.documentElement.dataset.theme='alice';window.dispatchEvent(new Event('yunyue:theme'));});await expect(quote).toContainText('久远寺有珠');
});

test('带指纹的图片缓存一年，普通可替换图片保留短缓存',async({request})=>{
 const hashed=await request.get('/images/robin/avatar-43191644.webp');expect(hashed.status()).toBe(200);expect(hashed.headers()['cache-control']).toContain('max-age=31536000');expect(hashed.headers()['cache-control']).toContain('immutable');
 const regular=await request.get('/images/yunyue-avatar.webp');expect(regular.status()).toBe(200);expect(regular.headers()['cache-control']).toContain('max-age=3600');expect(regular.headers()['cache-control']).not.toContain('immutable');
});


test('Robin 恢复聊天风格与剧透偏好，发送后保留对话并可清空',async({page})=>{
 const reply='你好，我是 Robin。'.repeat(50);
 let body:Record<string,unknown>|undefined;
 await page.route('**/api/chat',async r=>{body=r.request().postDataJSON();return r.fulfill({json:{reply,mode:'chat'}});});
 await page.goto('/about');await page.locator('.shell-desktop-dock').getByRole('button',{name:'打开罗宾'}).click();
 const dialog=page.getByRole('dialog',{name:'知更鸟罗宾'});
 await dialog.getByText('聊天偏好',{exact:true}).click();
 await dialog.getByRole('combobox',{name:'说话风格'}).click();await page.getByRole('option',{name:'简洁讲解'}).click();
 await dialog.getByLabel('允许剧透').check();await dialog.getByLabel('给罗宾的消息').fill('介绍一下自己');await dialog.getByRole('button',{name:'发送消息'}).click();
 await expect(dialog.getByText(reply,{exact:true})).toBeVisible();expect(body?.tone).toBe('clear');expect(body?.spoilers).toBe(true);
 await expect(page).toHaveURL(/\/about$/);expect(page.context().pages()).toHaveLength(1);
 for(const width of [1440,390]){await page.setViewportSize({width,height:844});await expect(dialog.getByRole('button',{name:'发送消息'})).toBeVisible();expect(await dialog.locator('.robin-messages').evaluate(el=>el.scrollHeight>el.clientHeight)).toBe(true);expect(await page.evaluate(()=>scrollY)).toBe(0);}
 await dialog.getByRole('button',{name:'清空对话'}).click();await expect(dialog.getByText(reply,{exact:true})).toHaveCount(0);
});

test('手机 Robin 连续触摸拖动后仍可点击打开',async({browser,baseURL})=>{
 const context=await browser.newContext({baseURL,viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 const page=await context.newPage();await page.goto('/about');
 const handle=page.locator('.shell-mobile-dock .dock-robin');await expect(handle).toBeVisible();await handle.tap();await page.getByRole('dialog',{name:'知更鸟罗宾'}).getByRole('button',{name:'关闭',exact:true}).click();
 const r=(await handle.boundingBox())!,x=r.x+r.width/2,y=r.y+r.height/2;const cdp=await context.newCDPSession(page);
 await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
 for(let i=1;i<=10;i++)await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x-i*10,y:y-i*15}]});
 await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 const end=(await handle.boundingBox())!;expect(end.x).toBeLessThan(r.x-80);await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:end.x+end.width/2,y:end.y+end.height/2}]});await new Promise(resolve=>setTimeout(resolve,80));await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await expect(page.getByRole('dialog',{name:'知更鸟罗宾'})).toBeVisible();await context.close();
});

test('一言恢复旧缓存后不延长一小时有效期，短暂故障可在切页后恢复',async({page})=>{
 await page.setViewportSize({width:1440,height:900});let hits=0,failed=false;
 await page.route('https://v1.hitokoto.cn/**',r=>{hits++;return failed?r.fulfill({status:503,json:{error:'temporary'}}):r.fulfill({json:{hitokoto:'真实缓存时效'+hits,from:'来源'}});});
 await page.goto('/about');await expect(page.getByRole('complementary',{name:'一言'})).toContainText('真实缓存时效1');
 await page.evaluate(()=>{const key='yunyue:hitokoto:restored:v1',q=JSON.parse(sessionStorage.getItem(key)!);q.cachedAt=Date.now()-59*60000;sessionStorage.setItem(key,JSON.stringify(q));});
 await page.reload();await expect(page.getByRole('complementary',{name:'一言'})).toContainText('真实缓存时效1');expect(hits).toBe(1);
 await page.clock.setFixedTime(Date.now()+2*60000);
 await page.getByRole('navigation',{name:'主导航',exact:true}).getByRole('link',{name:'首页',exact:true}).click();
 await expect(page.getByRole('complementary',{name:'一言'})).toContainText('真实缓存时效2');
 failed=true;await page.evaluate(()=>sessionStorage.removeItem('yunyue:hitokoto:restored:v1'));await page.reload();await expect.poll(()=>hits).toBe(3);
 await expect(page.getByRole('complementary',{name:'一言'})).toContainText('站内摘句');failed=false;
 await page.getByRole('navigation',{name:'主导航',exact:true}).getByRole('link',{name:'关于',exact:true}).click();
 await expect(page.getByRole('complementary',{name:'一言'})).toContainText('真实缓存时效4');
});

test('手机键盘压缩视口后 Robin 输入和发送保持在窗口内部',async({page})=>{
 await page.setViewportSize({width:390,height:844});await page.goto('/about');await page.locator('.shell-mobile-dock .dock-robin').click();
 const dialog=page.getByRole('dialog',{name:'知更鸟罗宾'});await expect(dialog).toBeVisible();
 await page.setViewportSize({width:390,height:400});
 for(const preferences of [false,true]){
  if(preferences)await dialog.getByText('聊天偏好',{exact:true}).click();
  const bounds=await dialog.evaluate(el=>{const box=el.getBoundingClientRect(),button=el.querySelector('[aria-label="发送消息"]')!.getBoundingClientRect();return{bottom:button.bottom,limit:Math.min(box.bottom,innerHeight),top:button.top};});
  expect(bounds.bottom).toBeLessThanOrEqual(bounds.limit);expect(bounds.top).toBeGreaterThan(0);
  await dialog.getByLabel('给罗宾的消息').fill('键盘展开时仍可输入');
 }
});

test('首次打开 Robin 时聊天窗口能在后续脚本请求被阻断时显示', async ({page}) => {
  await page.goto('/about');
  const launcher = page.getByRole('button',{name:'打开罗宾'});
  await expect(launcher).toBeVisible();
  // The desktop dock hydrates its independent player before we isolate Robin's click.
  await expect(page.getByLabel('悬浮音乐播放器')).toBeVisible();
  await page.route('**/_next/static/chunks/*.js*', route => route.abort());
  await launcher.click();
  const dialog = page.getByRole('dialog',{name:'知更鸟罗宾'});
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('textarea')).toBeVisible();
  await expect(page).toHaveURL(/\/about$/);
});


test('窄屏导航保留一言，三个角色分别记住换过的语录', async ({page})=>{
  await page.setViewportSize({width:320,height:568});
  await page.route('https://v1.hitokoto.cn/**', r=>r.fulfill({json:{hitokoto:'风吹过书页',from:'诗集',uuid:'test-mobile'}}));
  await page.goto('/');
  const header=page.locator('.shell-header').getByRole('complementary',{name:'一言'});
  await expect(header.getByText('风吹过书页')).toBeInViewport();
  await expect(header).toContainText('诗集');
  const quote=page.getByRole('complementary',{name:'魔夜角色语录'});
  const line=quote.locator('blockquote');
  const picks=new Map<string,string>();
  const theme=async(id:string)=>page.evaluate(t=>{
    document.documentElement.dataset.theme=t;
    window.dispatchEvent(new Event('yunyue:theme'));
  },id);
  for(const [id,name] of [['aoko','苍崎青子'],['alice','久远寺有珠'],['soujuurou','静希草十郎']]){
    await theme(id);
    await expect(quote).toContainText(name);
    const before=await line.innerText();
    await quote.getByRole('button',{name:'换一句角色语录'}).click();
    await expect(line).not.toHaveText(before);
    picks.set(id,await line.innerText());
    await expect(quote.getByRole('link')).toHaveAttribute('href',/^https:/);
  }
  await page.reload();
  for(const [id,text] of picks) {
    await theme(id);
    await expect(line).toHaveText(text);
  }
});

test('长一言与出处在导航内换行，超长内容可展开且不撑宽页面',async({page})=>{
  const line='把同班的可爱女同学娶回家就是我最大的梦想。';
  let quote=line;
  await page.route('https://v1.hitokoto.cn/**',route=>route.fulfill({json:{hitokoto:quote,from:'月色真美',uuid:'quote-test'}}));
  await page.goto('/music');
  const area=page.getByRole('complementary',{name:'一言'});
  const text=area.locator('.header-quote-copy > span');
  await expect(text).toHaveText(line);
  for (const width of [2546,1440,1280,1101,1024,768,390,320]){
    await page.setViewportSize({width,height:844});
    await expect.poll(()=>text.evaluate(node=>{
      const rect=node.getBoundingClientRect();
      const header=node.closest('header')!.getBoundingClientRect();
      return node.scrollWidth<=node.clientWidth+1 && node.scrollHeight<=node.clientHeight+1 &&
        rect.top>=header.top && rect.bottom<=header.bottom && document.documentElement.scrollWidth<=innerWidth;
    })).toBe(true);
  }
  quote=line.repeat(3);
  await page.evaluate(()=>sessionStorage.clear());
  await page.reload();
  await area.getByRole('button',{name:'展开完整一言'}).click();
  await expect(area.locator(':popover-open p')).toBeInViewport();
  await expect(area.locator(':popover-open a')).toHaveAttribute('href',/^https:\/\/hitokoto.cn/);
  await page.keyboard.press('Escape');
  await expect(area.locator(':popover-open')).toHaveCount(0);
});
