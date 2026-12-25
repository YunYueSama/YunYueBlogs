'use client';

import { LampDesk } from 'lucide-react';
import { useState } from 'react';

export function SnowNight() {
  const [lit, setLit] = useState(true);
  return (
    <figure className="snow-night" data-lit={lit}>
      <div>
        <img
          src="/manor/night-57271c11.avif"
          alt="积雪覆盖的久远寺邸"
          width="680"
          height="383"
          loading="lazy"
          fetchPriority="low"
        />
        <img src="/manor/lit-5e79f7d1.avif" alt="" width="680" height="383" loading="lazy" />
      </div>
      <figcaption>
        久远寺邸 · 雪夜
        <button
          type="button"
          role="switch"
          aria-label="洋馆窗灯"
          aria-checked={lit}
          onClick={() => setLit(!lit)}
        >
          <LampDesk size={17} aria-hidden="true" />
          {lit ? '关灯' : '开灯'}
        </button>
      </figcaption>
    </figure>
  );
}
