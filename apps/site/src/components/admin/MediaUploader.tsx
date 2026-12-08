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
  const [items, setItems] = useState<{ file: File; status: string; failed: boolean }[]>([]);
  async function upload(files: File[], retry = false) {
    if (lock.current || !files.length) return;
    lock.current = true;
    setBusy(true);
    const queue = files.map((file) => ({ file, status: '等待上传', failed: false }));
    if (!retry) setItems(queue);
    function update(file: File, status: string, failed = false) {
      setItems((old) => old.map((item) => (item.file === file ? { file, status, failed } : item)));
    }
    let cursor = 0,
      count = 0;
    async function worker() {
      while (cursor < files.length) {
        const file = files[cursor++];
        if (file.size > limitMb * 1024 * 1024) {
          update(file, '超过 ' + limitMb + ' MB', true);
          continue;
        }
        try {
          await new Promise<void>((resolve, reject) => {
            const xhr = new XMLHttpRequest(),
              form = new FormData();
            form.set('file', file);
            if (albumId) form.set('albumId', albumId);
            xhr.open('POST', '/api/upload');
            xhr.responseType = 'json';
            xhr.upload.onprogress = (e) =>
              update(
                file,
                e.lengthComputable ? '上传 ' + Math.round((e.loaded / e.total) * 100) + '%' : '正在上传',
              );
            xhr.upload.onload = () => update(file, '等待服务器处理');
            xhr.onload = () =>
              xhr.status === 201 && xhr.response?.url
                ? resolve()
                : reject(Error(xhr.response?.error || '上传未完成'));
            xhr.onerror = () => reject(Error('连接中断，请先核对素材库。'));
            xhr.send(form);
          });
          count++;
          update(file, '已完成');
        } catch (e) {
          update(file, e instanceof Error ? e.message : '上传失败', true);
        }
      }
    }
    try {
      await Promise.all([worker(), worker()]);
      if (count) router.refresh();
      setMessage('已上传 ' + count + ' 张图片。');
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
      {items.map((item, i) => (
        <div className="studio-row" key={i}>
          <span>{item.file.name}</span>
          <small>{item.status}</small>
          {item.failed && (
            <button disabled={busy} onClick={() => upload([item.file], true)}>
              重试
            </button>
          )}
        </div>
      ))}
      {message && <p role="status">{message}</p>}
    </div>
  );
}
