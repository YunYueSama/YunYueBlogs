// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 chthollyphile and Folia contributors.
// folia-major 72aba91d, monetLyricsModel.ts + monetRailLayout.ts.
// 2026-12-15: use the browser's shaped line heights and theme ink. The
// fullscreen player keeps the current line centred when the toolbar fades.
type RailEntry = { offset: number; status: 'active' | 'waiting' | 'passed' };
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const MONET_ACTIVE_GAP_PX = 18;
const MONET_INACTIVE_GAP_PX = 14;
const MONET_ACTIVE_GAP_RATIO = 0.49;
const MONET_INACTIVE_GAP_RATIO = 0.38;
const MONET_LARGE_SCREEN_MIN_PX = 1536;
const MONET_LARGE_SCREEN_FULL_PX = 2200;
const MONET_LARGE_SCREEN_MAX_SCALE = 1.16;
export const resolveMonetLargeScreenScale = (referenceWidth: number): number => {
    if (referenceWidth <= MONET_LARGE_SCREEN_MIN_PX) {
        return 1;
    }

    const progress = Math.min(
        1,
        (referenceWidth - MONET_LARGE_SCREEN_MIN_PX) / (MONET_LARGE_SCREEN_FULL_PX - MONET_LARGE_SCREEN_MIN_PX),
    );
    return 1 + (MONET_LARGE_SCREEN_MAX_SCALE - 1) * progress;
};

const resolveLineTone = (
    entry: RailEntry,
    inactiveScale: number,
) => {
    if (entry.status === 'active') {
        return {
            opacity: 1,
            scale: 1,
            blurPx: 0,
            baseAlpha: 0.34,
            zIndex: 4,
        };
    }

    const distance = Math.max(Math.abs(entry.offset), 1);
    const isWaiting = entry.status === 'waiting';
    const scale = clamp(inactiveScale * Math.pow(0.9, distance - 1), 0.68, 0.92);

    return {
        opacity: isWaiting
            ? clamp(0.72 - (distance - 1) * 0.18, 0.36, 0.72)
            : clamp(0.52 - (distance - 1) * 0.12, 0.28, 0.52),
        scale,
        blurPx: isWaiting
            ? distance === 1 ? 0.7 : 1.8 + (distance - 2) * 0.8
            : 1.1 + (distance - 1) * 0.7,
        baseAlpha: isWaiting ? 0.46 : 0.36,
        zIndex: isWaiting ? 3 - distance : 2 - distance,
    };
};

const resolveLineGap = (
    previous: RailEntry,
    next: RailEntry,
    lyricFontPx: number,
): number => (
    previous.status === 'active' || next.status === 'active'
        ? Math.max(MONET_ACTIVE_GAP_PX, lyricFontPx * MONET_ACTIVE_GAP_RATIO)
        : Math.max(MONET_INACTIVE_GAP_PX, lyricFontPx * MONET_INACTIVE_GAP_RATIO)
);

export function positionMonetRail(rail: HTMLElement[], anchor: number, height: number, maxScale: number) {
    const style = getComputedStyle(rail[anchor]);
    const lyricFontPx = parseFloat(style.fontSize);
    const inactiveFontPx = parseFloat(style.getPropertyValue('--inactive-px'));
    const inactiveScale = clamp(inactiveFontPx / Math.max(lyricFontPx, 1), 0.72, 0.92);
    const focalPoint = rail[anchor].closest(':fullscreen, [data-immersive]') ? 0.5 : 0.46;
    const measuredEntries = rail.map((node, index) => {
        const offset = index - anchor;
        const status: RailEntry['status'] = offset === 0 ? 'active' : offset < 0 ? 'passed' : 'waiting';
        const tone = resolveLineTone({offset, status}, inactiveScale);
        if (offset === 0) tone.scale = maxScale;
        return {node, offset, status, tone, y: 0, scaledHeight: node.offsetHeight * tone.scale};
    });
    const anchorIndex = anchor;
    const focusCenterY = height * focalPoint;
    measuredEntries[anchorIndex].y = focusCenterY - measuredEntries[anchorIndex].scaledHeight / 2;

    for (let index = anchorIndex + 1; index < measuredEntries.length; index += 1) {
        const previous = measuredEntries[index - 1];
        const current = measuredEntries[index];
        current.y = previous.y + previous.scaledHeight + resolveLineGap(previous, current, lyricFontPx);
    }

    for (let index = anchorIndex - 1; index >= 0; index -= 1) {
        const current = measuredEntries[index];
        const next = measuredEntries[index + 1];
        current.y = next.y - current.scaledHeight - resolveLineGap(current, next, lyricFontPx);
    }

    for (const {node, tone, y} of measuredEntries) {
        node.style.setProperty('--line-shift', y + 'px');
        node.style.setProperty('--tone-scale', String(tone.scale));
        node.style.setProperty('--tone-alpha', String(tone.opacity));
        node.style.setProperty('--tone-ink', String(tone.baseAlpha));
        node.style.setProperty('--tone-blur', tone.blurPx + 'px');
        node.style.zIndex = String(tone.zIndex);
    }
}
