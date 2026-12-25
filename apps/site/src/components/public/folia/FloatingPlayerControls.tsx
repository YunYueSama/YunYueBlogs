// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 chthollyphile and Folia contributors.
// Adapted 2026-12-15 from FloatingPlayerControls.tsx, TrackTitleNavigator.tsx
// and Folia-rust player_bar.rs. Keep the same live seek input in both layouts.
import { type CSSProperties, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { PlayToggle } from '../Player';
import { usePlayer } from '../PlayerProvider';
import { useTrackTitlePreview, type TrackNavSide } from './useTrackTitlePreview';

function TrackTitleNavigator() {
  const { track, tracks, next, mode, phase, prepareTrack } = usePlayer();
  const disabled = !track || phase === 'loading-playlist';
  const index = tracks.findIndex((item) => item.id === track?.id);
  // Shuffle picks at click time, so it cannot promise a neighbour in advance.
  const adjacent = (step: number) => index < 0 || mode === 'shuffle' || tracks.length < 2
    ? null : tracks[(index + step + tracks.length) % tracks.length];
  const previous = adjacent(-1), following = adjacent(1);
  const prevTitle = previous?.title ?? null, nextTitle = following?.title ?? null;
  const {displayTitle, previewTitle, shownPreview, enterSeq, slide, enterZone, leaveZone, beginSwitch} =
    useTrackTitlePreview({title: track?.title || '云端音乐', trackKey: track?.id || '', prevTitle, nextTitle, disabled});

  const renderArrow = (side: TrackNavSide) => {
    const prev = side === 'prev';
    const label = prev ? '上一首' : '下一首';
    const target = prev ? previous : following;
    const Icon = prev ? ChevronLeft : ChevronRight;
    return (
      <button
        type="button"
        aria-label={label}
        disabled={disabled}
        title={target?.title || label}
        onPointerEnter={(event) => {
          if (event.pointerType !== 'mouse') return;
          enterZone(side);
          if (!event.buttons) prepareTrack(target?.id);
        }}
        onPointerDown={(event) => { if (event.button === 0) prepareTrack(target?.id, true); }}
        onPointerLeave={() => { leaveZone(); prepareTrack(); }}
        onClick={() => { beginSwitch(side); next(prev ? -1 : 1); }}
      >
        <Icon size={17} />
      </button>
    );
  };
  return (
    <div className="track-navigator" data-preview={previewTitle !== null}>
      {renderArrow('prev')}
      <div>
        <span key={enterSeq} style={{ '--slide': (enterSeq ? slide : 0) + 'px' } as CSSProperties}>{displayTitle}</span>
        <span aria-hidden="true">{shownPreview}</span>
      </div>
      {renderArrow('next')}
    </div>
  );
}

export function FloatingPlayerControls({ children, slots }: {children: ReactNode; slots: ReactNode}) {
  const {phase} = usePlayer();
  return (
    <div className="music-capsule" data-playing={phase === 'playing'}>
      <div className="capsule-glass" aria-hidden="true" />
      <TrackTitleNavigator />
      <PlayToggle className="radio-play music-play-button" />
      <div className="capsule-slots">{slots}</div>
      {children}
    </div>
  );
}
