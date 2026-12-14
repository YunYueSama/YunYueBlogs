'use client';
import { useState } from 'react';

export function FriendAvatar({ name, src }: { name: string; src: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <span className="friend-avatar" aria-hidden="true">
      {src && !failed ? (
        <img loading="lazy" src={src} onError={() => setFailed(true)} alt="" />
      ) : (
        Array.from(name.trim())[0]
      )}
    </span>
  );
}
