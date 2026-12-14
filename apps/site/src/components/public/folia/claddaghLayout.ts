// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 chthollyphile and Folia contributors.
// folia-major 72aba91d, claddaghLayout.ts and CladdaghRingLine.tsx.
// 2026-12-15: reuse the browser's shaped spans and the existing media clock.
// Project just the current lyric and translation, with no second animation loop.
const CLADDAGH_MAX_ARC_SPAN = 4.25;
const CLADDAGH_BASE_TRACKING_EM = 0.18;
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
const normalizeReadableAngle = (degrees: number): number => {
    let normalized = degrees;
    while (normalized > 90) normalized -= 180;
    while (normalized < -90) normalized += 180;
    return normalized;
};

function spacing(nodes: HTMLElement[], fontPx: number, radiusPx: number) {
    const offsets = [0];
    for (const node of nodes) {
        const gap = offsets.length > 1 ? fontPx * CLADDAGH_BASE_TRACKING_EM : 0;
        offsets.push(offsets[offsets.length - 1] + node.offsetWidth + gap);
    }
    const totalWidth = offsets[offsets.length - 1];
    const safeRadius = Math.max(radiusPx, fontPx * 2, 1);
    const totalSpan = totalWidth / safeRadius;
    const scaleFactor = totalSpan > CLADDAGH_MAX_ARC_SPAN ? CLADDAGH_MAX_ARC_SPAN / totalSpan : 1.0;

    return nodes.map((node, index) => {
        const centerPx = (offsets[index] + offsets[index + 1]) / 2;
        const startAngle = centerPx / safeRadius;
        return {
            node,
            nominalAngle: (startAngle - totalSpan / 2) * scaleFactor,
            scaleFactor,
        };
    });
}

const thetaRot = -Math.PI / 4;
const cosTheta = Math.cos(thetaRot);
const sinTheta = Math.sin(thetaRot);
const focusScale = 0.65;

function project(items: ReturnType<typeof spacing>, radius: number, gapPx: number) {
  const R_ref = radius, R_major = radius, R_minor = radius * .09;
  const maxVisibleDist = radius * .48;
  const isTranslation = gapPx > 0;
  // Our full-width serif fills the em square. Reserve space for the focus
  // enlargement so the strokes of adjacent CJK glyphs stay separate.
  const inkScale = isTranslation ? .96 : .76;
  const previous = items.map(() => ({ transform: '', opacity: '', filter: '' }));
  return (wordOffset: number) => {
    for (let i = 0; i < items.length; i++) {
      const {node, nominalAngle, scaleFactor} = items[i];
      const psi = nominalAngle - wordOffset;
      const deltaDist = psi * R_ref;
      const thetaCurve = deltaDist / R_major;
      const localCos = Math.cos(thetaCurve);
      const D = (localCos + 1) / 2;
      const depthScale = 0.22 + 0.98 * Math.pow(D, 1.5);
      const spacingFactor = 0.35 + 0.65 * Math.pow(D, 1.2);
      const rawX = Math.sin(thetaCurve) * R_major * spacingFactor;
      const rawY = localCos * R_minor + gapPx * depthScale;
      const x = rawX * cosTheta - rawY * sinTheta;
      const y = rawX * sinTheta + rawY * cosTheta;

      const tangentX = Math.cos(thetaCurve) * R_major;
      const tangentY = -Math.sin(thetaCurve) * R_minor;
      const tangentAngle = normalizeReadableAngle(Math.atan2(
          tangentX * sinTheta + tangentY * cosTheta,
          tangentX * cosTheta - tangentY * sinTheta,
      ) * 180 / Math.PI);

      const F = Math.pow(1 - Math.min(1, Math.abs(deltaDist) / maxVisibleDist), 1.8);
      const opacity = (0.35 + 0.65 * Math.pow(D, 1.5) * (0.35 + 0.65 * F)) * (0.68 + 0.32 * Math.pow(D, 1.9));
      const scale = depthScale * (1 + focusScale * (isTranslation ? .35 : 1) * F) * scaleFactor * inkScale;
      const blur = 8 * (1 - D) * (1 - .5 * F);
      const tiltAngle = clamp(tangentAngle * (.4 + .6 * D), -38, 38);
      const transform = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px) rotate(' +
        tiltAngle.toFixed(2) + 'deg) scale(' + scale.toFixed(3) + ')';
      const alpha = (opacity * (isTranslation ? .9 : 1)).toFixed(3);
      // Quantize the blur and avoid repeatedly writing unchanged styles while the line rests.
      const filter = blur < .2 ? '' : 'blur(' + Math.round(blur * 2) / 2 + 'px)';
      const last = previous[i];
      if (last.transform !== transform) node.style.transform = last.transform = transform;
      if (last.opacity !== alpha) node.style.opacity = last.opacity = alpha;
      if (last.filter !== filter) node.style.filter = last.filter = filter;
    }
  };
}

export function measureCladdaghRing(el: HTMLElement, chars: HTMLElement[], subtitle: HTMLElement | null) {
  const fontPx = parseFloat(getComputedStyle(el).fontSize);
  const radius = Math.max(1, Math.min(el.clientWidth * .44, 560, el.clientHeight * .90));
  const lyrics = spacing(chars, fontPx, radius);
  const paint = project(lyrics, radius, 0);
  let translate: ReturnType<typeof project> | undefined;
  if (subtitle?.childElementCount) {
    const smaller = parseFloat(getComputedStyle(subtitle).fontSize);
    const secondary = spacing(Array.from(subtitle.querySelectorAll('span')), smaller, radius);
    // A long translation would disappear round the back of the ring. Keep it in reading order below.
    const fits = secondary[0].scaleFactor === 1 && Math.abs(secondary[0].nominalAngle) <= 1.15;
    subtitle.toggleAttribute('data-ring', fits);
    if (fits) {
      const gapPx = fontPx * .56 * (1 + focusScale * .5) + smaller * .8;
      translate = project(secondary, radius, gapPx);
    }
  }
  const last = lyrics.length - 1;
  let previousOffset: number | undefined;
  return (index: number | null) => {
    let wordOffset = 0;
    if (index !== null && last > 0) {
      const left = clamp(Math.floor(index), 0, last - 1);
      const from = lyrics[left].nominalAngle;
      wordOffset = from + (index - left) * (lyrics[left + 1].nominalAngle - from);
    }
    if (previousOffset === wordOffset) return;
    previousOffset = wordOffset;
    paint(wordOffset);
    translate?.(wordOffset);
  };
}
