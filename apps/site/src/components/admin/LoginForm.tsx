'use client';
import { useState } from 'react';
export function LoginForm({ invalid }: { invalid: boolean }) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(invalid ? '账号或密码有误，请重新填写。' : '');
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { Accept: 'application/json' },
        body: data,
      });
      if (!response.ok) {
        const data = await response.json();
        setError(data.error);
        return;
      }
      const result = await response.json();
      window.location.replace(result.mustChangePassword ? '/admin/account' : '/admin');
    } catch {
      setError('无法连接创作间，请检查网络后重试。');
    } finally {
      setBusy(false);
    }
  }
  return (
    <form method="post" action="/api/auth/login" onSubmit={submit} className="studio-stack">
      <label>
        站长账号
        <input name="username" autoComplete="username" required maxLength={120} />
      </label>
      <label>
        密码
        <input
          name="password"
          type="password"
          autoComplete="current-password"
          maxLength={1024}
          required
        />
      </label>
      {error && <p role="alert">{error}</p>}
      <button className="studio-primary" disabled={busy}>
        {busy ? '正在登录…' : '登录创作间'}
      </button>
    </form>
  );
}
