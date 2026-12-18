'use client';
import { useRef, useState, useTransition } from 'react';
import { checkImagebed, saveImagebed } from '@/actions/imagebed';
import { StudioForm } from './Form';
import { useUnsavedNavigation } from './useUnsavedNavigation';

export function ImagebedForm({
  name,
  enabled,
  revision,
  configured,
  endpoint,
  storage,
}: {
  name: string;
  enabled: boolean;
  revision: number;
  configured: boolean;
  endpoint: string;
  storage: string;
}) {
  const [dirty, setDirty] = useState(false);
  const [message, setMessage] = useState('');
  const [checking, check] = useTransition();
  const token = useRef<HTMLInputElement>(null);
  const clear = useRef<HTMLInputElement>(null);
  useUnsavedNavigation(dirty);
  return (
    <StudioForm
      action={saveImagebed}
      editor={{ dirty, label: '保存图床设置' }}
      onChange={() => setDirty(true)}
      onSaved={() => {
        setDirty(false);
        if (token.current) token.current.value = '';
        if (clear.current) clear.current.checked = false;
      }}
    >
      <input type="hidden" name="revision" value={revision} />
      <label className="studio-check">
        <input type="checkbox" name="enabled" defaultChecked={enabled} />
        使用图床上传新图片
      </label>
      <small>停用后使用{storage}。启用后上传失败时不会自动切换存储。</small>
      <label>
        图床名称
        <input name="name" required maxLength={60} defaultValue={name} />
      </label>
      <div className="imagebed-endpoint">
        <label>
          上传地址
          <input value={endpoint} readOnly />
        </label>
        <button
          type="button"
          disabled={checking}
          onClick={() =>
            check(async () => {
              try {
                setMessage(await checkImagebed());
              } catch {
                setMessage('检测未完成，请重试。');
              }
            })
          }
        >
          {checking ? '检查中…' : '检测连接'}
        </button>
      </div>
      {message && <small role="status">{message}</small>}
      <label>
        上传 Token
        <input
          name="token"
          ref={token}
          type="password"
          autoComplete="new-password"
          maxLength={4096}
          placeholder={configured ? '已配置，留空保留原凭据' : '只填写 Token，无需 Bearer 前缀'}
        />
      </label>
      {configured && (
        <label className="studio-check">
          <input name="clear" ref={clear} type="checkbox" />
          停用并保存时清除已存 Token
        </label>
      )}
    </StudioForm>
  );
}
