// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 chthollyphile and Folia contributors.
// 2026-12-15, adapted from folia-major partitaLayout.ts and classic/Visualizer.tsx.
// Use the existing segmented words with their source times. Bound the offsets
// to the available row on phones and after a display-scale change.
import type { CSSProperties } from 'react';

type Word = {start: number};
type Placement = {x: number; y: number; rotate: number; scale: number};

export function partitaRows(words: Word[], startTime: number, capacity: number) {
    const actualRowCount = Math.min(words.length, capacity);
    let seed = startTime;
    const random = () => {
        const x = Math.sin(seed++) * 10000;
        return x - Math.floor(x);
    };

    const chunks: Word[][] = [];
    let remainingUnits = words.length;
    let remainingChunks = actualRowCount;
    let unitIndex = 0;

    for (let c = 0; c < actualRowCount; c++) {
        // Chunk lengths are intentionally uneven.
        // Perfectly even splitting looked too mechanical and killed the handwritten score vibe.
        const isLastChunk = c === actualRowCount - 1;
        const avg = remainingUnits / remainingChunks;

        let chunkLength = 1;
        if (isLastChunk) {
            chunkLength = remainingUnits;
        } else {
            const max = Math.ceil(avg * 1.5);
            const min = 1;
            const randVal = random();
            chunkLength = Math.max(min, Math.min(max, Math.round(avg + (randVal - 0.5) * avg)));
        }

        chunkLength = Math.max(1, Math.min(chunkLength, remainingUnits - (remainingChunks - 1)));

        chunks.push(words.slice(unitIndex, unitIndex + chunkLength));
        unitIndex += chunkLength;
        remainingUnits -= chunkLength;
        remainingChunks--;
    }

    return chunks.map(chunk => {
      const staggerMagnitude = 20 + random() * 80;
      const staggerScale = 0.8 + random() * 0.9;
      const placements = chunk.map((_, idx) => {
        const wordSeed = chunk[0].start + idx * 7.13;
        const random = (offset: number) => {
            const x = Math.sin(wordSeed + offset) * 10000;
            return x - Math.floor(x);
        };

        return {
            x: (random(1) - 0.5) * 6 * 2,
            y: (random(2) - 0.5) * 6 * 2,
            rotate: (random(3) - 0.5) * 3 * 2,
            scale: staggerScale,
        };
      });
      return {count: chunk.length, staggerMagnitude, placements};
    });
}

export function classicPlacement(seed: number, i: number): Placement {
    const wordSeed = seed + i;

    // Tiny deterministic RNG so every word gets its own reproducible offsets.
    const random = (offset: number) => {
        const x = Math.sin(wordSeed + offset) * 10000;
        return x - Math.floor(x);
    };
    return {
      x: (random(1) - 0.5) * 40,
      y: (random(2) - 0.5) * 40,
      rotate: (random(3) - 0.5) * 10,
      scale: 1.1 + random(4) * 0.2,
    };
}

export function glowStyle(place: Placement): CSSProperties {
    return {
      '--offset-x': place.x + 'px',
      '--offset-y': place.y + 'px',
      '--word-angle': place.rotate + 'deg',
      '--growth': place.scale,
    } as CSSProperties;
}
