'use client';
import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Upload } from 'lucide-react';
export function MediaUploader({ albumId, limitMb }: { albumId?: string; limitMb: number }) {
  const router = useRouter(),
    input = useRef<HTMLInputElement>(null),
    lock = useRef(false);
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState(''),
    [over, setOver] = useState(false);
  async function upload(files: File[]) {
    if (lock.current || files.length === 0) return;
    lock.current = true;
    setBusy(true);
    let count = 0;
    const errors: string[] = [];
    try {
      for (const file of files) {
        if (file.size > limitMb * 1024 * 1024) {
          errors.push(file.name + '：单张图片限 ' + limitMb + ' MB。');
          continue;
        }
        setMessage(`上传中（${count + 1}/${files.length}）`);
        const form = new FormData();
        form.set('file', file);
        if (albumId) form.set('albumId', albumId);
        try {
          const res = await fetch('/api/upload', { method: 'POST', body: form });
          const result = await res.json();
          if (res.ok && result.url) count++;
          else errors.push(file.name + '：' + (result.error || '上传未完成。'));
        } catch {
          errors.push(file.name + '：连接中断，请在素材库确认后重试。');
        }
      }
      if (count) router.refresh();
      setMessage([`已上传 ${count} 张图片。`, ...errors].join(' '));
    } finally {
      lock.current = false;
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  }
  return (
    <div className="studio-stack">
      <div
        className={'studio-upload ' + (over ? 'is-over' : '')}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          void upload(Array.from(e.dataTransfer.files));
        }}
      >
        <Upload size={26} />
        <strong>{albumId ? '将照片拖入此相册' : '将图片拖到这里'}</strong>
        <span>JPEG、PNG、WebP、AVIF 或 GIF，单张不超过 {limitMb} MB。保存为静态 WebP。</span>
        <input
          hidden
          ref={input}
          type="file"
          multiple
          accept="image/jpeg,image/png,image/webp,image/avif,image/gif"
          onChange={(e) => void upload(Array.from(e.target.files || []))}
        />
        <button type="button" onClick={() => input.current?.click()} disabled={busy}>
          选择图片
        </button>
      </div>
      {message && <p role="status">{message}</p>}
    </div>
  );
}
