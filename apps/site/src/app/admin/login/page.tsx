import { redirect } from 'next/navigation';
import { getLoginSession } from '@/lib/auth';
import { LoginForm } from '@/components/admin/LoginForm';

import { ClearAccountDrafts } from '@/components/admin/ClearAccountDrafts';
export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; updated?: string }>;
}) {
  const user = await getLoginSession();
  if (user) redirect(user.mustChangePassword ? '/admin/account' : '/admin');
  const query = await searchParams;
  return (
    <main className="studio-login">
      {query.updated === '1' && <ClearAccountDrafts />}
      <section className="studio-login-art">
        <div>
          <span>云月创作间</span>
          <h1>
            把日常写成文字，
            <br />
            把喜欢留在这里。
          </h1>
        </div>
      </section>
      <section className="studio-login-form">
        <div>
          <p className="studio-byline">YunYueSama</p>
          <h2>回到创作间</h2>
          {query.updated === '1' && <p role="status">账密已更新，请使用新的账密登录。</p>}
          <LoginForm invalid={query.error === 'credentials'} />
          <a href="/">返回公开博客</a>
        </div>
      </section>
    </main>
  );
}
