'use client';

import { useState, type ReactNode } from 'react';
import dynamic from 'next/dynamic';
import type {ImageItem} from './Gallery';
const ImagePreview=dynamic(()=>import('./Gallery').then(module=>module.Gallery));

export function CodeCopy({ children }: { children: ReactNode }) {
  const [preview,setPreview]=useState<{images:ImageItem[];index:number}|null>(null);
  return (
    <div
      onClick={async (event) => {
        const clicked = (event.target as Element).closest('[data-image-open]')?.querySelector<HTMLImageElement>('img');
        if(clicked){
          const nodes=[...event.currentTarget.querySelectorAll<HTMLImageElement>('[data-image-open] img')];
          setPreview({images:nodes.map(image=>({url:image.dataset.originalSrc||image.src,caption:image.alt})),index:nodes.indexOf(clicked)});
          return;
        }
        const button = (event.target as Element).closest<HTMLButtonElement>('[data-copy-code]');
        const code = button?.closest('figure')?.querySelector('pre code');
        if (!button || !code) return;
        try {
          await navigator.clipboard.writeText(code.textContent || '');
          button.textContent = '已复制';
        } catch {
          button.textContent = '请手动选择复制';
        }
      }}
    >
      {children}
      {preview && <ImagePreview images={preview.images} label="文章图片" previewOnly initialIndex={preview.index} onClose={()=>setPreview(null)}/>}
    </div>
  );
}
