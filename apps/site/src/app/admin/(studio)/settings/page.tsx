import { prisma } from '@/lib/prisma';
import Link from 'next/link';
import { ThemeSelect } from '@/components/ThemeSelect';
import { requireAdmin } from '@/lib/auth';
import { saveSite } from '@/actions/settings';
import { VerifyPublication } from '@/components/admin/VerifyPublication';
import { StudioForm, Save } from '@/components/admin/Form';
import {
  ItemForm,
  RecordDetails,
  textField,
  check,
  lines,
  orderField,
  unpack,
} from '@/components/admin/ItemForm';
const friendFields = [
  textField('name', '站点名称', true),
  textField('url', '站点 HTTPS 地址', true),
  textField('avatar', '头像地址'),
  lines('description', '站点介绍'),
  orderField,
  check('active', '审核通过并展示'),
];
export default async function SettingsManager() {
  const current = await requireAdmin();
  const [site, user, friends] = await Promise.all([
    prisma.siteSetting.findUniqueOrThrow({ where: { id: 'default' } }),
    prisma.user.findUniqueOrThrow({ where: { id: current.id } }),
    prisma.friendLink.findMany({ orderBy: [{ order: 'asc' }, { id: 'asc' }] }),
  ]);
  return (
    <>
      <header className="studio-heading">
        <div>
          <h1>站点设置</h1>
          <p>维护书房形象、作者介绍与公开友链。</p>
        </div>
      </header>
      <section className="studio-panel">
        <h2>站长账号</h2>
        <p>当前登录账号为 {current.username}。</p>
        <Link href="/admin/account" className="studio-secondary">管理账号与密码</Link>
      </section>
      <section className="studio-panel">
        <h2>站点与作者</h2>
        <StudioForm action={saveSite}>
          <div className="studio-field-grid">
            <label>
              站点名
              <input name="siteName" required defaultValue={site.siteName} />
            </label>
            <label>
              站点副标题
              <input name="subtitle" defaultValue={site.subtitle} />
            </label>
            <label>
              桌面书房插画
              <input name="desktopHeroImg" required defaultValue={site.desktopHeroImg} />
            </label>
            <label>
              手机版书房插画
              <input name="mobileHeroImg" required defaultValue={site.mobileHeroImg} />
            </label>
            <label>
              默认主题
              <ThemeSelect label="默认主题" name="defaultTheme" defaultValue={site.defaultTheme}
                options={[
                  ['aoko', '苍崎青子 · 青色回路'],
                  ['alice', '久远寺有珠 · 洋馆月色'],
                  ['soujuurou', '静希草十郎 · 山间来风'],
                ]} />
            </label>
            <label>
              备案号
              <input name="icpBeian" defaultValue={site.icpBeian} />
            </label>
            <label className="studio-wide">
              随机语录（每行一条）
              <textarea name="quotes" defaultValue={unpack(site.quotesJson, '\n')} />
            </label>
            <label>
              站长昵称
              <input name="nickname" defaultValue={user.nickname} required />
            </label>
            <label>
              头像地址
              <input name="avatar" defaultValue={user.avatar} />
            </label>
            <label className="studio-wide">
              作者简介
              <textarea name="bio" defaultValue={user.bio} />
            </label>
            <label className="studio-wide">
              关于页正文（Markdown）
              <textarea name="aboutContent" defaultValue={site.aboutContent} rows={7} />
            </label>
          </div>
          <Save>保存站点设置</Save>
        </StudioForm>
      </section>
      <h2>友链审核</h2>
      <RecordDetails title="添加友链">
        <ItemForm kind="friends" fields={friendFields} />
      </RecordDetails>
      {friends.map((item) => (
        <RecordDetails key={item.id} title={item.name} note={item.active ? '已通过' : '待审核'}>
          <ItemForm kind="friends" fields={friendFields} item={item} />
        </RecordDetails>
      ))}
      <section className="studio-panel">
        <h2>公开页面</h2>
        <VerifyPublication />
      </section>
    </>
  );
}
