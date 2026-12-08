'use client';
import { useState } from 'react';
import { verifyPublication } from '@/actions/settings';

export function VerifyPublication() {
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState('');
  async function run() {
    setBusy(true);
    setMessage('正在核验公开页面…');
    try {
      const info = await verifyPublication();
      const urls = ['/', ...(info.slug ? ['/posts/' + encodeURIComponent(info.slug)] : [])];
      const checks: string[] = [];
      const pages = await Promise.all(
        urls.map(async (url) => {
          const response = await fetch(url, {
            cache: 'no-store',
            credentials: 'omit',
            headers: { Accept: 'text/html' },
          });
          checks[urls.indexOf(url)] = url + ' · HTTP ' + response.status;
          if (!response.ok) throw new Error('公开页面暂未通过核验，请打开页面检查后重试。');
          return new DOMParser().parseFromString(await response.text(), 'text/html');
        }),
      );
      if (
        !pages[0].querySelector('h1') ||
        (info.title && pages[1]?.querySelector('h1')?.textContent?.trim() !== info.title)
      ) {
        setMessage('公开页面内容尚未匹配当前记录，请稍后重新校验。');
        return;
      }
      setMessage(
        checks.join('　') +
          '　' +
          (info.title
            ? '已回读公开首页与最新文章《' + info.title + '》。'
            : '已回读公开首页，当前没有公开文章。'),
      );
    } catch {
      setMessage('公开页面核验未完成，请检查网络与前台页面后重试。');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="studio-stack">
      <button type="button" className="studio-primary" onClick={run} disabled={busy}>
        {busy ? '正在核验…' : '重新校验公开页面'}
      </button>
      {message && <p role="status">{message}</p>}
    </div>
  );
}
