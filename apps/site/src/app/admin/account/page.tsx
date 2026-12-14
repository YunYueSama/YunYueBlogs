import { usableImage } from '@/components/content/data';
import { imageVariant } from '@/lib/image-variants';
import { redirect } from 'next/navigation';
import { AdminShell, StudioBar } from '@/components/admin/AdminShell';
import { getLoginSession } from '@/lib/auth';
import { FirstPasswordDialog } from '@/components/admin/FirstPasswordDialog';

const messages: Record<string, string> = {
  fields: '请填写站长账号和当前密码。',
  strength: '新密码至少需要 12 个字符，UTF-8 编码后最多 72 字节。',
  confirm: '两次输入的新密码不一致。',
  same: '新密码必须与当前密码不同。',
  unchanged: '请修改账号或填写新密码后再保存。',
  current: '当前密码未通过验证，请重新填写。',
  taken: '这个账号名已被使用，请换一个。',
};

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const user = await getLoginSession();
  if (!user) redirect('/admin/login');
  const first = user.mustChangePassword;
  const error = (await searchParams).error;
  const form = (
    <>
      <h2 id="account-title">{first ? '首次登录，请设置新密码' : '账号与密码'}</h2>
      <p id="account-description">
        {first
          ? '为站长账号 ' + user.username + ' 设置新密码，保存后进入创作间。'
          : '可单独修改登录账号或密码。保存后，所有设备都需要重新登录。'}
      </p>
      <form method="post" action="/api/auth/account" className="studio-stack">
        {!first && (
          <>
            <label>
              站长账号
              <input
                name="username"
                required
                maxLength={80}
                autoComplete="username"
                defaultValue={user.username}
              />
            </label>
            <label>
              当前密码
              <input name="currentPassword" type="password" required autoComplete="current-password" />
            </label>
          </>
        )}
        <label>
          新密码
          <input
            name="newPassword"
            type="password"
            required={first}
            minLength={12}
            autoComplete="new-password"
          />
          <small>{first ? '至少 12 个字符。' : '至少 12 个字符。仅修改账号时留空。'}</small>
        </label>
        <label>
          确认新密码
          <input name="confirmPassword" type="password" required={first} autoComplete="new-password" />
        </label>
        {error && Object.hasOwn(messages, error) && <p role="alert">{messages[error]}</p>}
        <button className="studio-primary">{first ? '保存并进入创作间' : '保存并重新登录'}</button>
      </form>
    </>
  );
  return first ? (
    <main className="studio-login studio-first-login">
      <FirstPasswordDialog>{form}</FirstPasswordDialog>
    </main>
  ) : (
    <AdminShell
      name={user.nickname || '站长'}
      avatar={usableImage(user.avatar) ? imageVariant(user.avatar, 96) : '/images/yunyue-avatar.webp'}
    >
      <StudioBar />
      <section className="account-sheet">{form}</section>
    </AdminShell>
  );
}
