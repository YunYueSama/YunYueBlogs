import { prisma } from '@/lib/prisma';
import Link from 'next/link';
import { requireAdmin } from '@/lib/auth';
import { checkFriend, saveSite } from '@/actions/settings';
import { StudioForm, Save } from '@/components/admin/Form';
import { unpack } from '@/components/admin/content-options';
import { Visibility } from '@/components/admin/WorkControls';
import { CollectionEditor } from '@/components/admin/CollectionEditor';
import { ImageChoice, Quotes } from '@/components/admin/SettingFields';
export default async function SettingsManager({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const current = await requireAdmin();
  const tab = (await searchParams).tab || 'appearance';
  const [site, user, friends] = await Promise.all([
    prisma.siteSetting.findUniqueOrThrow({ where: { id: 'default' }, select: { siteName:true, subtitle:true, desktopHeroImg:true, mobileHeroImg:true, defaultTheme:true, icpBeian:true, quotesJson:true, aboutContent:tab==='author', githubUrl:tab==='author', contactEmail:tab==='author' } }),
    tab === 'author' ? prisma.user.findUniqueOrThrow({
      where: { id: current.id },
      select: { nickname: true, avatar: true, bio: true },
    }) : null,
    tab === 'friends' ? prisma.friendLink.findMany({ orderBy: [{ order: 'asc' }, { id: 'asc' }] }) : [],
  ]);
  return (
    <>
      <header className="studio-heading">
        <div>
          <h1>站点设置</h1>
          <p>维护书房形象、作者介绍与公开友链。</p>
        </div>
      </header>
      <nav className="studio-segments">
        {[
          ['appearance', '书房与外观'],
          ['author', '作者与关于'],
          ['friends', '友链管理'],
        ].map(([key, label]) => (
          <Link key={key} href={'?tab=' + key} aria-current={tab === key ? 'page' : undefined}>
            {label}
          </Link>
        ))}
      </nav>
      {tab !== 'friends' ? (
        <section className="studio-panel">
          <StudioForm key={tab} action={saveSite}>
            <input type="hidden" name="section" value={tab} />
            <div className="studio-field-grid">
              {tab !== 'author' ? (
                <>
                  <label>
                    站点名
                    <input name="siteName" required defaultValue={site.siteName} />
                  </label>
                  <label>
                    站点副标题
                    <input name="subtitle" defaultValue={site.subtitle} />
                  </label>
                  <ImageChoice
                    required
                    label="桌面书房插画"
                    name="desktopHeroImg"
                    initial={site.desktopHeroImg}
                  />
                  <ImageChoice
                    required
                    label="手机版书房插画"
                    name="mobileHeroImg"
                    initial={site.mobileHeroImg}
                  />
                  <fieldset className="studio-wide">
                    <legend>默认主题</legend>
                    <div className="theme-cards">
                      {[
                        ['aoko', '苍崎青子', '#08767c'],
                        ['alice', '久远寺有珠', '#80689f'],
                        ['soujuurou', '静希草十郎', '#5c7350'],
                      ].map(([id, name, color]) => (
                        <label key={id}>
                          <input
                            type="radio"
                            name="defaultTheme"
                            value={id}
                            defaultChecked={id === site.defaultTheme}
                          />
                          <i style={{ background: color }} />
                          {name}
                        </label>
                      ))}
                    </div>
                  </fieldset>
                  <label>
                    备案号
                    <input name="icpBeian" defaultValue={site.icpBeian} />
                  </label>
                  <Quotes initial={unpack(site.quotesJson, '\n').split('\n').filter(Boolean)} />
                </>
              ) : (
                <>
                  <label>
                    站长昵称
                    <input name="nickname" defaultValue={user?.nickname} required />
                  </label>
                  <ImageChoice name="avatar" label="头像地址" initial={user?.avatar || ''} />
                  <label className="studio-wide">
                    作者简介
                    <textarea name="bio" defaultValue={user?.bio} />
                  </label>
                  <label>GitHub 主页<input name="githubUrl" type="url" placeholder="https://github.com/…" defaultValue={site.githubUrl}/></label>
                  <label>公开联系邮箱<input name="contactEmail" type="email" defaultValue={site.contactEmail}/><small>留空时隐藏写信入口。</small></label>
                  <label className="studio-wide">
                    关于页正文（Markdown）
                    <textarea name="aboutContent" defaultValue={site.aboutContent} rows={7} />
                  </label>
                </>
              )}
            </div>
            <Save>保存站点设置</Save>
          </StudioForm>
        </section>
      ) : (
        <>
          <CollectionEditor kind="friends" title="添加友链" label="添加友链"/>
          <div className="studio-cards">
            {friends.map((item) => (
              <article className="studio-panel" key={item.id}>
                {item.avatar && <img src={item.avatar} alt="" width="48" height="48" loading="lazy" />}
                <h2>{item.name}</h2>
                <a href={item.url} target="_blank" rel="noreferrer">
                  {item.url} ↗
                </a>
                <p>{item.description}</p>
                <StudioForm action={checkFriend.bind(null, item.id)}>
                  <Save>测试连通性</Save>
                </StudioForm>
                <div className="studio-actions">
                  <Visibility kind="friends" id={item.id} value={item.active} label="展示" />
                  <CollectionEditor kind="friends" id={item.id} title="编辑友链"/>
                </div>
              </article>
            ))}
          </div>
        </>
      )}
    </>
  );
}
