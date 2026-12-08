'use client';
import { useState } from 'react';
export function RepoImport() {
  const [busy, setBusy] = useState(false),
    [msg, setMsg] = useState('');
  return (
    <div>
      <button
        type="button"
        disabled={busy}
        onClick={async (e) => {
          const form = e.currentTarget.form;
          if (!form) return;
          const input = (key: string) => form.elements.namedItem(key) as HTMLInputElement;
          const match = input('repoUrl')
            .value.trim()
            .match(/^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)\/?$/i);
          if (!match) {
            setMsg('请先填写 GitHub 仓库链接。');
            return;
          }
          setBusy(true);
          try {
            const response = await fetch(
              'https://api.github.com/repos/' + match[1] + '/' + match[2].replace(/\.git$/, ''),
            );
            if (!response.ok) throw Error();
            const data = await response.json();
            input('name').value = data.name;
            input('description').value = data.description || '';
            input('techStack').value = (
              data.topics?.length ? data.topics : [data.language].filter(Boolean)
            ).join('，');
            setMsg('已填入仓库资料，可继续编辑。');
          } catch {
            setMsg('仓库资料暂时无法读取，可重试或手动填写。');
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? '读取中…' : '从 GitHub 填写资料'}
      </button>
      <small role="status">{msg}</small>
    </div>
  );
}
