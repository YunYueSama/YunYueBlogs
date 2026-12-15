'use client';
import { useId, useState } from 'react';
import { Github } from 'lucide-react';

const fields = { name: '项目名', description: '介绍', techStack: '技术栈' };
type Field = keyof typeof fields;
type Replacement = { key: Field; before: string; value: string };

export function RepoImport({ initial, changed }: { initial: string; changed: () => void }) {
  const inputId = useId();
  const statusId = inputId + '-status';
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [replacements, setReplacements] = useState<Replacement[]>([]);

  function reset() {
    setError('');
    setMessage('');
    setReplacements([]);
  }

  async function read(form: HTMLFormElement) {
    reset();
    const repo = form.elements.namedItem('repoUrl') as HTMLInputElement;
    const repoUrl = repo.value.trim();
    if (!repoUrl) {
      setError('请先填写 GitHub 仓库链接。');
      repo.focus();
      return;
    }
    const before = new FormData(form);
    setBusy(true);
    try {
      const response = await fetch('/api/admin/github', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ repoUrl }),
        signal: AbortSignal.timeout(12000),
      });
      const data = await response.json();
      if (!form.isConnected || repo.value.trim() !== repoUrl) return;
      if (!response.ok) {
        setError(data.error || '读取失败，请稍后重试。');
        return;
      }
      const filled: string[] = [];
      const conflicts: Replacement[] = [];
      for (const key of Object.keys(fields) as Field[]) {
        const input = form.elements.namedItem(key) as HTMLInputElement | HTMLTextAreaElement;
        const value = data[key];
        // A slow response must not replace text typed while GitHub was loading.
        if (!value || input.value !== before.get(key) || input.value === value) continue;
        if (input.value.trim()) {
          conflicts.push({ key, before: input.value, value });
        } else {
          input.value = value;
          filled.push(fields[key]);
        }
      }
      if (filled.length) changed();
      setReplacements(conflicts);
      const source = data.source === 'page' ? '仓库页面' : ' GitHub ';
      setMessage(filled.length
        ? '已从' + source + '填入' + filled.join('、') + '。'
        : '已读取' + source.trimEnd() + '，已保留原内容。');
    } catch {
      if (repo.value.trim() === repoUrl) setError('连接中断，请重试或手动填写。');
    } finally {
      setBusy(false);
    }
  }

  function replace(form: HTMLFormElement) {
    const updates = replacements.map(({ key, before, value }) => ({
      input: form.elements.namedItem(key) as HTMLInputElement | HTMLTextAreaElement, before, value,
    }));
    reset();
    if (updates.some(({ input, before }) => input.value !== before)) {
      setMessage('内容已修改，请重新读取仓库资料。');
      return;
    }
    for (const { input, value } of updates) input.value = value;
    changed();
    setMessage('已更新项目资料，保存后生效。');
  }

  return (
    <div className="repo-import">
      <div className="repo-import-row">
        <label htmlFor={inputId}>仓库链接</label>
        <input id={inputId} name="repoUrl" defaultValue={initial} onChange={reset} aria-describedby={statusId} />
        <button type="button" disabled={busy} onClick={event => read(event.currentTarget.form!)}>
          <Github size={16} aria-hidden="true" />
          {busy ? '正在读取…' : '从 GitHub 填写资料'}
        </button>
      </div>
      <div className="repo-import-feedback">
        <small id={statusId} role="status" className={error ? 'studio-error' : ''}>{error || message}</small>
        {replacements.length > 0 && (
          <button type="button" onClick={event => replace(event.currentTarget.form!)}>
            用仓库资料替换{replacements.map(({ key }) => fields[key]).join('、')}
          </button>
        )}
      </div>
    </div>
  );
}
