import Link from 'next/link';
import { redirect } from 'next/navigation';
import { AdminShell } from '@/components/admin/AdminShell';
import { getLoginSession } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

const messages: Record<string, string> = {
  fields: '请填写站长账号和当前密码。',
  strength: '新密码至少需要 12 个字符，UTF-8 编码后最多 72 字节。',
  confirm: '两次输入的新密码不一致。',
  same: '新密码必须与当前密码不同。',
  unchanged: '请修改账号或填写新密码后再保存。',
  current: '当前密码未通过验证，请重新填写。',
  code: '设置码不正确，请核对安装目录中的 initial-login.txt。',
  taken: '这个账号名已被使用，请换一个。',
};

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const user = await getLoginSession();
  if (!user) redirect('/admin/login');
  const first = user.mustChangePassword;
  const needsCode = first && !!await prisma.user.count({ where: { id: user.id, setupCodeHash: { not: null } } });
  const error = (await searchParams).error;
  const form = <>
    <h2>{first ? '首次登录，请设置新密码' : '账号与密码'}</h2>
    <p>{first ? '设置新密码后即可进入创作间。' : '可单独修改登录账号或密码。保存后，所有设备都需要重新登录。'}</p>
    <form method="post" action="/api/auth/account" className="studio-stack">
      <label>站长账号<input name="username" required maxLength={80} autoComplete="username" defaultValue={user.username} /></label>
      <label>当前密码<input name="currentPassword" type="password" required autoComplete="current-password" /></label>
      {needsCode && <label>首次设置码<input name="setupCode" required autoComplete="off" maxLength={24} />
        <small>见安装目录 prisma/data/initial-login.txt。</small></label>}
      <label>新密码<input name="newPassword" type="password" required={first} minLength={12} autoComplete="new-password" />
        <small>{first ? '至少 12 个字符。' : '至少 12 个字符。仅修改账号时留空。'}</small></label>
      <label>确认新密码<input name="confirmPassword" type="password" required={first} autoComplete="new-password" /></label>
      {error && Object.hasOwn(messages, error) && <p role="alert">{messages[error]}</p>}
      <button className="studio-primary">保存并重新登录</button>
    </form>
  </>;
  return first
    ? <main className="studio-login"><section className="studio-login-art"><div><span>云月创作间</span><h1>设置站长账号</h1></div></section>
        <section className="studio-login-form"><div>{form}<Link href="/">返回公开博客</Link></div></section></main>
    : <AdminShell><section className="studio-panel">{form}</section></AdminShell>;
}
