import { test, expect } from './browser';
import type { Page } from '@playwright/test';
import { PrismaClient } from '@prisma/client';
import { join } from 'node:path';

const db = new PrismaClient({ datasourceUrl: 'file:' + join(process.env.YUNYUE_TEST_INSTALL!, 'test.db').replaceAll('\\','/') });
test.afterAll(() => db.$disconnect());
async function login(page: Page) {
  await page.goto('/admin/login');
  await page.getByLabel('站长账号').fill('test-editor');
  await page.getByLabel('密码',{exact:true}).fill(process.env.YUNYUE_TEST_PASSWORD!);
  await page.getByRole('button',{name:'登录创作间'}).click();
  await expect(page).toHaveURL(/\/admin$/);
}

// Earlier fixtures fit on one music page and did not cover publishing filters or journal image order.
test('曲库分页与上架筛选一致，手机返回保留筛选与页码', async ({page}) => {
  await db.track.createMany({data:Array.from({length:34},(_,i)=>({id:'qa-library-'+i,title:'分页曲库 '+i,artist:'验收',active:i<32,order:10000+i,audioUrl:'/studio-audio/study-1.wav'}))});
  try {
    await login(page); await page.setViewportSize({width:390,height:844});
    await page.goto('/admin/music?'+new URLSearchParams({find:'分页曲库',status:'active',page:'2'}));
    await expect(page.locator('.track-list .order-card')).toHaveCount(2);
    await expect(page.getByRole('navigation',{name:'列表分页'})).toContainText('共 32 项 · 第 2 页');
    await page.locator('.track-list .order-card a').first().click();
    await expect(page.locator('.track-detail')).toBeVisible();
    await page.getByRole('link',{name:'← 返回曲库'}).click();
    await expect(page.getByRole('navigation',{name:'列表分页'})).toContainText('第 2 页');
    await page.getByRole('combobox',{name:'上架状态'}).click();
    await page.getByRole('option',{name:'未上架',exact:true}).click();
    await page.getByRole('button',{name:'筛选',exact:true}).click();
    await expect(page.getByRole('navigation',{name:'列表分页'})).toContainText('共 2 项 · 第 1 页');
    await expect(page.locator('.track-list .order-card')).toHaveCount(2);
  } finally { await db.track.deleteMany({where:{id:{startsWith:'qa-library-'}}}); }
});

test('长随笔共用格式和预览，图片拖动与键盘排序保存一致', async ({page}) => {
  const images=['/brand/favicon.png','/brand/studio-cover.webp'];
  const row=await db.journalEntry.create({data:{id:'qa-journal-order',slug:'qa-journal-order',type:'essay',title:'长随笔排序验收',content:'随笔正文',images:JSON.stringify(images)}});
  try {
    await login(page); await page.goto('/admin/journal?q='+encodeURIComponent(row.title!));
    await page.getByRole('button',{name:'编辑',exact:true}).click();
    const dialog=page.getByRole('dialog',{name:'编辑手记'});
    await dialog.getByLabel('手记正文',{exact:true}).fill('随笔格式');
    await dialog.getByLabel('手记正文',{exact:true}).selectText();
    await dialog.getByRole('button',{name:'加粗',exact:true}).click();
    await dialog.getByRole('button',{name:'预览',exact:true}).click();
    await expect(dialog.locator('.studio-preview strong')).toHaveText('随笔格式');
    await dialog.getByRole('button',{name:'写作',exact:true}).click();
    const transfer=await page.evaluateHandle(()=>new DataTransfer());
    await dialog.locator('.editor-image-strip img').first().dispatchEvent('dragstart',{dataTransfer:transfer});
    await dialog.locator('.editor-image-strip figure').last().dispatchEvent('drop',{dataTransfer:transfer});
    await expect(dialog.locator('input[name="images"]')).toHaveValue([...images].reverse().join('\n'));
    await dialog.getByRole('button',{name:'图片 2 上移'}).click();
    await expect(dialog.locator('input[name="images"]')).toHaveValue(images.join('\n'));
    await dialog.getByRole('button',{name:'图片 1 下移'}).click();
    await dialog.getByRole('button',{name:'保存修改',exact:true}).click();
    await expect(dialog).toHaveCount(0);
    const saved=await db.journalEntry.findUniqueOrThrow({where:{id:row.id}});
    expect(saved.content).toBe('**随笔格式**'); expect(JSON.parse(saved.images)).toEqual([...images].reverse());
  } finally { await db.journalEntry.delete({where:{id:row.id}}); }
});

// Old fixtures were smaller than a page and never exercised selected-page scope or stale batch writes.
test('301 篇文章分页、筛选和本页批量分类一致，冲突时整批不覆盖', async ({page})=>{
  const category=await db.category.create({data:{name:'分页验收分类',slug:'qa-page-category'}});
  await db.post.createMany({data:Array.from({length:301},(_,i)=>({id:'qa-page-'+String(i).padStart(3,'0'),title:'分页验收 '+i,slug:'qa-page-'+i,content:'验收正文',categoryId:i<151?category.id:null}))});
  await login(page);
  await page.goto('/admin/posts?q='+encodeURIComponent('分页验收'));
  const rows=page.locator('.studio-post-list .studio-row');
  await expect(rows).toHaveCount(30);
  await expect(page.getByRole('navigation',{name:'列表分页'})).toContainText('共 301 项');
  const first=await rows.locator('strong').allTextContents();
  await page.getByRole('link',{name:'下一页',exact:true}).click();
  await expect(page.getByRole('navigation',{name:'列表分页'})).toContainText('第 2 页');
  await expect(rows).toHaveCount(30);
  expect((await rows.locator('strong').allTextContents()).some(title=>first.includes(title))).toBe(false);
  const secondPage = await rows.locator('strong').allTextContents();
  await rows.first().getByRole('link').first().click();
  await page.getByRole('link',{name:'← 文稿管理',exact:true}).click();
  await expect(page.getByRole('navigation',{name:'列表分页'})).toContainText('第 2 页');
  await expect(rows.locator('strong')).toHaveText(secondPage);
  await page.goto('/admin/posts?'+new URLSearchParams({q:'分页验收',category:category.id,page:'6'}));
  await expect(rows).toHaveCount(1);
  await expect(page.getByRole('navigation',{name:'列表分页'})).toContainText('共 151 项');
  await page.goto('/admin/posts?q='+encodeURIComponent('分页验收'));
  await page.getByLabel('选择本页文章',{exact:true}).check();
  await page.getByRole('combobox',{name:'批量分类',exact:true}).click();
  await page.getByRole('option',{name:'分页验收分类',exact:true}).click();
  const selected=(await rows.locator('a[href^="/admin/posts/"]').evaluateAll(nodes=>nodes.map(node=>(node as HTMLAnchorElement).pathname.split('/').pop()!)));
  await db.post.update({where:{id:selected[0]},data:{content:'另一窗口的正文'}});
  await page.getByRole('button',{name:'应用到 30 篇'}).click();
  await expect(page.locator('.studio-bulk-tools')).toContainText('本批未修改');
  await page.reload();
  await page.getByLabel('选择本页文章',{exact:true}).check();
  await page.getByRole('combobox',{name:'批量分类',exact:true}).click();
  await page.getByRole('option',{name:'分页验收分类',exact:true}).click();
  await page.getByRole('button',{name:'应用到 30 篇'}).click();
  await expect(page.locator('.studio-bulk-tools')).toContainText('已更新 30 篇文章');
  expect(await db.post.count({where:{id:{in:selected},categoryId:category.id}})).toBe(30);
});

// Typing previously posted previews; closed media panels could load every media record eagerly.
test('写作预览在本地完成，素材按打开请求并在关闭后恢复焦点',async({page})=>{
  await login(page);
  const requests:string[]=[];page.on('request',r=>{if(r.url().includes('/api/admin/'))requests.push(new URL(r.url()).pathname);});
  await page.goto('/admin/posts/new');
  await page.getByLabel('文章标题').fill('预览验收');
  await page.getByLabel('Markdown 正文').fill('## 本地预览标题\n\n正文');
  await page.getByRole('button',{name:'预览',exact:true}).click();
  await expect(page.locator('.studio-preview')).toContainText('本地预览标题');
  await page.getByRole('button',{name:'手机宽度'}).click();
  await expect(page.locator('.studio-preview')).toHaveCSS('width','390px');
  await expect(page.locator('.studio-preview').getByRole('heading',{name:'预览验收'})).toBeVisible();
  expect(requests).not.toContain('/api/admin/preview');expect(requests).not.toContain('/api/admin/media');
  await page.getByRole('button',{name:'核对发布效果'}).click();
  await expect(page.locator('.studio-preview')).toContainText('已核对服务器渲染效果');
  expect(requests.filter(path=>path==='/api/admin/preview')).toHaveLength(1);
  await page.getByRole('button',{name:'写作',exact:true}).click();
  const trigger=page.getByRole('button',{name:'插图',exact:true});
  await trigger.click();
  await expect(page.getByRole('dialog',{name:'选择素材'})).toBeVisible();
  await expect.poll(()=>requests.includes('/api/admin/media')).toBe(true);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog',{name:'选择素材'})).toHaveCount(0);
  await expect(trigger).toBeFocused();
});

for(const legacy of [false,true])test(`未保存编辑可取消返回和前进，确认离开后可恢复本机草稿${legacy?'（旧浏览器）':''}`,async({page})=>{
  if(legacy)await page.addInitScript(()=>Object.defineProperty(window,'navigation',{value:undefined}));
  await login(page);await page.goto('/admin/posts');
  await page.getByRole('link',{name:'写文章',exact:true}).click();
  await expect(page).toHaveURL(/\/posts\/new$/);
  await page.getByLabel('文章标题').fill('返回保护');await page.getByLabel('Markdown 正文').fill('未提交正文');
  const prompts: string[] = [];
  page.on('dialog', async dialog => {
    prompts.push(dialog.message());
    if (prompts.length === 2) await dialog.accept();
    else await dialog.dismiss();
  });
  await page.evaluate(()=>history.back());
  await expect.poll(() => prompts.length).toBe(1);
  await expect(page).toHaveURL(/\/posts\/new$/);
  await expect(page.getByLabel('Markdown 正文')).toHaveValue('未提交正文');
  // Waiting for the list to settle missed the old editor guard intercepting an immediate Back.
  await page.evaluate(() => {
    const observer = new MutationObserver(() => {
      if (location.pathname !== '/admin/posts' || !document.querySelector('h1')?.textContent?.includes('文稿管理')) return;
      observer.disconnect();
      history.back();
    });
    observer.observe(document.body, { childList: true, subtree: true });
  });
  await page.getByRole('link',{name:'← 文稿管理'}).click();
  const restore = page.getByRole('button',{name:'恢复编辑'});
  await expect(restore).toBeVisible();
  expect(prompts).toHaveLength(2);
  await restore.click();
  await expect(page.getByLabel('Markdown 正文')).toHaveValue('未提交正文');
  await page.evaluate(()=>history.forward());
  await expect.poll(() => prompts.length).toBe(3);
  await expect(page).toHaveURL(/\/posts\/new$/);
  await expect(page.getByLabel('Markdown 正文')).toHaveValue('未提交正文');
});

// A changed public slug must still resolve; withdrawing must invalidate every historic path.
test('修改公开地址保留旧链接，撤回后新旧链接均不可公开访问',async({page,request})=>{
  const post=await db.post.create({data:{title:'地址保护验收',slug:'qa-old-address',content:'公开正文',published:true,publishedAt:new Date()}});
  await login(page);await page.goto('/admin/posts/'+post.id);
  await page.getByRole('button',{name:'发布设置'}).click();await page.getByText('高级选项（地址 / 摘要）').click();
  await page.getByLabel('文章地址标识').fill('qa-new-address');
  await expect(page.getByRole('dialog')).toContainText('将自动跳转到新地址');
  await page.getByRole('button',{name:'完成设置'}).click();await page.getByRole('button',{name:'更新文章',exact:true}).click();
  await expect(page.locator('.studio-editor-status')).toContainText('已更新公开文章');
  const old=await request.get('/posts/qa-old-address',{maxRedirects:0});
  // App Router may stream a redirect after the shell; both forms must name the canonical target.
  expect(old.status()===308 || (await old.text()).includes('/posts/qa-new-address')).toBe(true);
  expect((await request.get('/posts/qa-new-address')).ok()).toBe(true);
  await page.getByRole('button',{name:'发布设置'}).click();await page.getByLabel('公开到博客').uncheck();
  await page.getByRole('button',{name:'完成设置'}).click();await page.getByRole('button',{name:'撤回为草稿'}).click();
  await expect(page.locator('.studio-editor-status')).toContainText('草稿已保存');
  expect((await request.get('/posts/qa-old-address')).status()).toBe(404);
  expect((await request.get('/posts/qa-new-address')).status()).toBe(404);
});

test('曲目资料和歌词一次保存，可连续编辑，试听不会标记未保存',async({page})=>{
  // Thumbnail selection must never rewrite the stored original, including after an early image failure.
  const coverUrl = 'https://p1.music.126.net/example/cover.jpg';
  const images:string[] = [];
  await page.route('https://p1.music.126.net/example/**',r=>{
    images.push(r.request().url());
    return r.abort();
  });
  const track=await db.track.create({data:{title:'单次保存验收',artist:'测试作者',coverUrl,audioUrl:'/studio-audio/study-1.wav',active:false}});
  await login(page);await page.goto('/admin/music?track='+track.id);
  await expect(page.getByText('暂时无法预览，请检查图片地址。')).toBeVisible();
  expect(images.length).toBeGreaterThan(0);
  expect(images.every(src=>src.includes('thumbnail=96y96'))).toBe(true);
  await page.getByLabel('曲名',{exact:true}).fill('资料已更新');
  await page.getByRole('button',{name:'歌词',exact:true}).click();
  await page.getByLabel('原文 LRC',{exact:true}).fill('[00:00.00]第一句\n[00:03.00]第二句');
  await page.getByLabel('译文 LRC').fill('[00:00.00]First line');
  await page.getByRole('button',{name:'保存修改',exact:true}).click();
  await expect(page.locator('.track-editor')).toContainText('已保存。');
  const saved=await db.track.findUniqueOrThrow({where:{id:track.id}});
  expect(saved.coverUrl).toBe(coverUrl);
  expect(saved.title).toBe('资料已更新');expect(saved.translationText).toContain('First line');
  await page.getByLabel('原文 LRC',{exact:true}).fill('[00:00.00]纯音乐');
  await page.getByRole('button',{name:'保存修改',exact:true}).click();
  await expect(page.locator('.editor-save-row')).toContainText('一并保存');
  await expect(page.getByLabel('歌词同步预览')).toContainText('纯音乐');
  await page.getByLabel('试听音量').fill('0.5');
  await expect(page.locator('.editor-save-row')).not.toContainText('有未保存的修改');
  await page.setViewportSize({width:390,height:844});await page.getByRole('link',{name:'← 返回曲库'}).click();
  await expect(page.locator('.track-list')).toBeVisible();await expect(page.locator('.track-detail')).not.toBeVisible();
});

// Existing style tests had true word data only, and did not measure the manual follow timer.
test('普通 LRC 不伪造逐词，最后一次浏览三秒后跟随，背景参数跨刷新保留',async({page})=>{
  let media=0;page.on('request',r=>{if(r.resourceType()==='media')media++;});
  await page.route('**/api/music/*',route=>route.fulfill({json:new URL(route.request().url()).searchParams.has('part')
    ?{original:'[00:00.00]第一句\n[00:05.00]第二句\n[00:10.00]第三句',translation:'[00:00.00]First line'}:{url:'/studio-audio/study-1.wav'}}));
  await page.goto('/music');const panel=page.getByRole('region',{name:'同步歌词'});
  await expect(panel.locator('[data-timing="word"]')).toHaveCount(0);
  await expect(panel.locator('[data-timing="line"]').first()).toBeVisible();
  await panel.focus();await page.keyboard.press('ArrowDown');await expect(panel).toHaveAttribute('data-following','false');
  await page.waitForTimeout(1700);await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(1500);await expect(panel).toHaveAttribute('data-following','false');
  await expect(panel).toHaveAttribute('data-following','true',{timeout:2200});
  await page.getByRole('button',{name:'播放设置',exact:true}).click();
  const dialog=page.getByRole('dialog',{name:'播放设置'});await dialog.getByRole('tab',{name:'背景类型',exact:true}).click();
  await dialog.getByRole('slider',{name:'背景浓度'}).fill('42');await dialog.getByRole('slider',{name:'背景柔焦'}).fill('36');
  await page.reload();await page.getByRole('button',{name:'播放设置',exact:true}).click();await dialog.getByRole('tab',{name:'背景类型',exact:true}).click();
  await expect(dialog.getByRole('slider',{name:'背景浓度'})).toHaveValue('42');await expect(dialog.getByRole('slider',{name:'背景柔焦'})).toHaveValue('36');expect(media).toBe(0);
});

test('关闭 Robin 中止未完成请求，恢复输入并把焦点交回图标',async({page})=>{
  let release!:()=>void;
  const pending=new Promise<void>(resolve=>{release=resolve;});
  await page.route('**/api/chat',async route=>{await pending;await route.fulfill({json:{reply:'已中止的旧回复'}}).catch(()=>{});});
  await page.goto('/about');const trigger=page.locator('.shell-desktop-dock').getByRole('button',{name:'打开罗宾'});
  await trigger.click();const dialog=page.getByRole('dialog',{name:'知更鸟罗宾'});
  await dialog.getByLabel('给罗宾的消息').fill('中止验收');
  const request=page.waitForRequest('**/api/chat');await dialog.getByRole('button',{name:'发送消息'}).click();await request;
  await dialog.getByRole('button',{name:'关闭',exact:true}).click();await expect(trigger).toBeFocused();
  release();await trigger.click();await expect(dialog.getByLabel('给罗宾的消息')).toHaveValue('中止验收');
  await expect(dialog).not.toContainText('已中止的旧回复');await expect(page).toHaveURL(/\/about$/);
});

// The activity list is limited to eight items. It cannot establish whether any drafts exist.
test('最近八篇已公开时工作台仍能续写较早草稿，正文只推荐已公开的续篇', async ({page}) => {
  const entries = Array.from({length:9}, (_,i) => ({
    id:'qa-reading-'+i, slug:'qa-reading-'+i, title:'书房手稿 '+i, content:'正文',
    published:i!==0, seriesName:'书房专栏', seriesOrder:i===0 ? 2 : i===1 ? 1 : i+1,
    publishedAt:i===0 ? null : new Date('2021-01-01'),
    updatedAt:new Date(Date.UTC(2090,0,1+i)),
  }));
  await db.post.createMany({data:entries});
  try {
    await login(page);
    const start = page.getByRole('region',{name:'继续创作'});
    await expect(start.getByRole('heading')).toHaveText('书房手稿 0');
    await expect(start.getByRole('link')).toHaveAttribute('href','/admin/posts/qa-reading-0');
    await expect(page.getByRole('region',{name:'最近编辑'}).getByText('已公开')).toHaveCount(8);
    await page.goto('/posts/qa-reading-1');
    const next = page.getByRole('navigation',{name:'继续阅读'});
    await expect(next.getByRole('link',{name:/下一篇/})).toHaveAttribute('href','/posts/qa-reading-2');
    await expect(next).not.toContainText('书房手稿 0');
    // A cached first chapter must stop advertising the withdrawn second one.
    await page.goto('/admin/posts/qa-reading-2');
    await page.getByRole('button',{name:'发布设置'}).click();
    await page.getByLabel('公开到博客').uncheck();
    await page.getByRole('button',{name:'完成设置'}).click();
    await page.getByRole('button',{name:'撤回为草稿'}).click();
    await expect(page.locator('.studio-editor-status')).toContainText('草稿已保存');
    await page.goto('/posts/qa-reading-1');
    await expect(next.getByRole('link',{name:/下一篇/})).toHaveAttribute('href','/posts/qa-reading-3');
  } finally {
    await db.post.deleteMany({where:{id:{in:entries.map(e=>e.id)}}});
  }
});

test('文稿大纲跳过代码块，跳转和退出专注时保持正文位置', async ({page}) => {
  await page.setViewportSize({width:1440,height:900});
  await login(page);
  await page.goto('/admin/posts/new');
  const body=page.getByLabel('Markdown 正文',{exact:true});
  const content='## 序章\n~~~sh\n## 注释\n~~~\n'+'正文段落\n'.repeat(80)+'### 后记\n尾声';
  await body.fill(content);
  const outline=page.getByRole('navigation',{name:'文稿大纲'});
  await expect(outline.getByRole('button')).toHaveText(['序章','后记']);
  await outline.getByRole('button',{name:'后记'}).click();
  const caret=()=>body.evaluate((el:HTMLTextAreaElement)=>el.selectionStart);
  expect(await caret()).toBe(content.indexOf('### 后记'));
  expect(await body.evaluate(el=>el.scrollTop)).toBeGreaterThan(0);
  await page.getByRole('button',{name:'专注',exact:true}).click();
  await expect(outline).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(outline).toBeVisible();
  expect(await caret()).toBe(content.indexOf('### 后记'));
  await expect(body).toHaveValue(content);
});
