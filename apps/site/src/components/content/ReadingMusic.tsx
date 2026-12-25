'use client';

import { Headphones, LoaderCircle, Pause, Play } from 'lucide-react';
import { usePlayer } from '@/components/public/PlayerProvider';
import { Cover } from '@/components/public/Player';
import { setTheme, themes, useTheme, type Theme } from '@/components/public/ThemeSwitcher';

export function CharacterSwitch({ theme }: { theme: Theme }) {
  const current = useTheme();
  const { name, label, icon: Mark } = themes.find((t) => t.id === theme)!;
  return (
    <button
      className="letter-switch"
      aria-pressed={current === theme}
      aria-label={'切换到' + name + '主题'}
      type="button"
      onClick={() => setTheme(theme)}
    >
      <Mark size={18} aria-hidden="true" />
      {label}
    </button>
  );
}

export function Listen({ title, variant }: { title: string; variant: 'list' | 'portrait' | 'side' }) {
  const { tracks, track, phase, toggle, play } = usePlayer();
  const song = tracks.find(
    (t) =>
      (t.album.includes('魔法使いの夜') ||
        t.album.includes('魔法使之夜') ||
        (title === '星が瞬くこんな夜に' && t.artist.toLowerCase() === 'supercell')) &&
      t.title.replace(/\s*[~～](?:ゲームVer\.[~～]|メインテーマ)$/u, '') === title,
  );
  if (!song) return null;
  const current = track?.id === song.id;
  const busy = current && phase === 'resolving-track';
  const active = busy || (current && phase === 'playing');
  const action = active ? '暂停' : '播放';
  return (
    <button
      type="button"
      className={'listen listen-' + variant}
      aria-label={action + '《' + title + '》'}
      onClick={() => (current ? toggle() : play(song.id))}
    >
      {variant === 'side' && (
        <>
          <span>
            <Headphones size={15} />
            随文听
          </span>
          <Cover small thumbnail lazy track={song} />
          <span>
            {title}
            <small>{song.artist}</small>
          </span>
        </>
      )}
      {busy ? (
        <LoaderCircle size={16} className="radio-loading-icon" />
      ) : active ? (
        <Pause size={15} />
      ) : (
        <Play size={15} />
      )}
      {variant === 'portrait' && (active ? '暂停' : '随文听')}
    </button>
  );
}
