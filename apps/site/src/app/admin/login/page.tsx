import { redirect } from 'next/navigation';
import { getSession } from '@/lib/auth';
import { LoginForm } from '@/components/admin/LoginForm';

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (await getSession()) redirect('/admin');
  return (
    <main className="studio-login">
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
          <LoginForm invalid={(await searchParams).error === 'credentials'} />
          <a href="/">返回公开博客</a>
        </div>
      </section>
    </main>
  );
}
