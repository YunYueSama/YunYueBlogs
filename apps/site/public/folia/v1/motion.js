// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 chthollyphile. Adapted for browser workers on 2026-12-14. See ../index.html.
// src/components/visualizer/monet/monetLyricMotion.ts
// Absolute-time envelopes shared by the DOM rail and embedded GPU lyrics.
export const MONET_SCROLL_SPRING = { stiffness: 142, damping: 28, mass: 0.82 };
export const MONET_SCALE_SPRING = { stiffness: 150, damping: 30, mass: 0.78 };
export const clampMonetProgress = (value) => Math.min(1, Math.max(0, value));
export function resolveMonetGlow(time, start, end, lineEnd) {
    if (time <= start)
        return 0;
    const rise = Math.max(0.001, end - start) * 1.18;
    const peak = start + rise;
    const tail = Math.max(lineEnd, end + 1.05);
    if (time <= peak) {
        const progress = clampMonetProgress((time - start) / rise);
        // 使用 Smoothstep (ease-in-out) 曲线，让发光开始和到达峰值时都平滑过渡
        return progress * progress * (3 - 2 * progress);
    }
    const remaining = 1 - clampMonetProgress((time - peak) / Math.max(0.18, tail - peak));
    // 使用 Smoothstep (ease-in-out)，让衰退初期缓慢（有“驻留”感），然后再平滑消失
    return remaining * remaining * (3 - 2 * remaining);
}
export function resolveMonetTone(status, offset) {
    if (status === 'active')
        return { alpha: 1, scale: 1, blur: 0, baseAlpha: 0.34 };
    const distance = Math.max(Math.abs(offset), 1);
    const waiting = status === 'waiting';
    return {
        alpha: waiting ? Math.max(0.36, 0.72 - (distance - 1) * 0.18) : Math.max(0.28, 0.52 - (distance - 1) * 0.12),
        scale: Math.max(0.68, 0.72 * Math.pow(0.9, distance - 1)),
        blur: waiting ? distance === 1 ? 0.7 : 1.8 + (distance - 2) * 0.8 : 1.1 + (distance - 1) * 0.7,
        baseAlpha: waiting ? 0.46 : 0.36,
    };
}
// src/components/visualizer/glowWordVariants.ts
// classic / partita 的 GlowWord 用的 framer-motion variants：外层容器（位置 / 缩放 / 旋转）与正文层（颜色 / 模糊）。
/** An active word grows to its config scale times this; glowWordOverlap.ts reserves room for it. */
export const GLOW_WORD_ACTIVE_SCALE = 1.4;
// Container motion is the "body" of each word.
// waiting/active/passed all reuse the same layout config but interpret it differently.
export const buildGlowWordLayoutVariants = (animationIntensity, enableWordRotation = true) => ({
    waiting: ({ config }) => ({
        opacity: 0,
        scale: 0.5,
        x: config.x + (Math.sin(config.y) * 100),
        y: config.y + (Math.cos(config.x) * 50),
        rotate: enableWordRotation ? config.rotate + 20 : 0,
        transition: { duration: 0.4 }
    }),
    active: ({ config }) => ({
        opacity: 1,
        scale: isNaN(config.scale) ? 1.5 : config.scale * GLOW_WORD_ACTIVE_SCALE,
        x: config.x,
        y: config.y,
        rotate: config.rotate,
        transition: {
            type: "spring",
            stiffness: 200,
            damping: 20,
            opacity: { duration: 0.1 }
        }
    }),
    passed: ({ config, baseColor }) => ({
        opacity: animationIntensity === 'chaotic' ? 0.9 : 0.82,
        scale: config.scale || 1,
        x: config.x,
        y: config.y,
        rotate: config.rotate + config.passedRotate,
        transition: {
            duration: 0.5,
            rotate: {
                duration: 5,
                ease: "linear"
            }
        }
    })
});
// cadenza/cadenzaEnvelopes.ts
export const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
export const mix = (from, to, amount) => from + (to - from) * amount;
const easeOutCubic = (value) => 1 - Math.pow(1 - clamp(value, 0, 1), 3);
const getClassicKeyframedGlow = (progress) => {
    if (progress <= 0 || progress >= 1) {
        return 0;
    }
    if (progress < 0.3) {
        return easeOutCubic(progress / 0.3);
    }
    return 1 - clamp((progress - 0.3) / 0.7, 0, 1);
};
export const getClassicGlowEnvelope = (time, lineTiming, word) => {
    if (lineTiming.wordRevealMode === 'instant') {
        const activeEndTime = lineTiming.lineRenderEndTime;
        if (time < word.startTime || time > activeEndTime) {
            return 0;
        }
        const pulseProgress = clamp((time - word.startTime) / 0.067, 0, 1);
        return getClassicKeyframedGlow(pulseProgress);
    }
    if (lineTiming.wordRevealMode === 'fast') {
        const duration = Math.max(word.endTime - word.startTime, 0.045);
        if (time < word.startTime) {
            return 0;
        }
        if (time <= word.endTime) {
            const progress = clamp((time - word.startTime) / duration, 0, 1);
            if (progress < 0.14) {
                return easeOutCubic(progress / 0.14);
            }
            if (progress < 0.82) {
                return 1;
            }
            return mix(1, 0.92, (progress - 0.82) / 0.18);
        }
        const fadeOut = clamp((time - word.endTime) / 0.14, 0, 1);
        return Math.pow(1 - fadeOut, 2);
    }
    const duration = Math.max(word.endTime - word.startTime, 0.1);
    if (time < word.startTime) {
        return 0;
    }
    if (time <= word.endTime) {
        const progress = clamp((time - word.startTime) / duration, 0, 1);
        if (progress < 0.18) {
            return easeOutCubic(progress / 0.18);
        }
        if (progress < 0.9) {
            return 1;
        }
        return mix(1, 0.9, (progress - 0.9) / 0.1);
    }
    const fadeOut = clamp((time - word.endTime) / 0.9, 0, 1);
    return 0.9 * Math.pow(1 - fadeOut, 2);
};
// claddagh/claddaghTimeline.ts
const getFractionalActiveIndex = (timeline, t, renderEnd) => {
    if (timeline.length === 0)
        return 0;
    if (timeline.length === 1) {
        const item = timeline[0];
        const targetEnd = typeof renderEnd === 'number' && Number.isFinite(renderEnd) ? renderEnd : item.endTime;
        const dur = Math.max(0.2, targetEnd - item.startTime);
        if (t <= item.startTime)
            return 0;
        return (t - item.startTime) / dur;
    }
    if (t <= timeline[0].startTime)
        return 0;
    const lastIdx = timeline.length - 1;
    // Allow smooth extrapolation/overshoot past the last character's start time to prevent freezing
    if (t >= timeline[lastIdx].startTime) {
        const lastItem = timeline[lastIdx];
        if (typeof renderEnd === 'number' && Number.isFinite(renderEnd) && renderEnd > lastItem.startTime) {
            const progress = clamp((t - lastItem.startTime) / (renderEnd - lastItem.startTime), 0, 1);
            return lastIdx + progress * 2.0;
        }
        const prevItem = timeline[lastIdx - 1];
        const itemDur = lastItem.endTime - lastItem.startTime;
        const gapDur = lastItem.startTime - prevItem.startTime;
        const stepDur = itemDur > 0 ? itemDur : (gapDur > 0 ? gapDur : 0.5);
        const progress = (t - lastItem.startTime) / stepDur;
        // Limit rotation allowance to 1.8 character units past the last char
        const cappedProgress = Math.min(progress, 1.8);
        return lastIdx + cappedProgress;
    }
    for (let i = 0; i < timeline.length - 1; i++) {
        const tStart = timeline[i].startTime;
        const tEnd = timeline[i + 1].startTime;
        if (t >= tStart && t < tEnd) {
            if (tEnd === tStart)
                return i;
            return i + (t - tStart) / (tEnd - tStart);
        }
    }
    return timeline.length - 1;
};
export const getLineWordOffset = (spacingInfo, latestTime, renderEnd) => {
    if (spacingInfo.length === 0)
        return 0;
    const fractionalIndex = getFractionalActiveIndex(spacingInfo, latestTime, renderEnd);
    const lastIdx = spacingInfo.length - 1;
    if (fractionalIndex <= lastIdx) {
        const intPart = Math.floor(fractionalIndex);
        const fracPart = fractionalIndex - intPart;
        const angleA = spacingInfo[intPart]?.nominalAngle ?? 0;
        const angleB = spacingInfo[Math.min(intPart + 1, lastIdx)]?.nominalAngle ?? 0;
        return angleA + (angleB - angleA) * fracPart;
    }
    const lastAngle = spacingInfo[lastIdx]?.nominalAngle ?? 0;
    const prevAngle = spacingInfo[Math.max(0, lastIdx - 1)]?.nominalAngle ?? 0;
    const step = lastAngle - prevAngle;
    const overshoot = fractionalIndex - lastIdx;
    return lastAngle + step * overshoot;
};
// lumiere/lumiereTransitions.ts
const LUMIERE_TRANSITION_KINDS = ['lights-out', 'flare-cut', 'focus-pull'];
const smooth = (value) => {
    const t = Math.min(1, Math.max(0, value));
    return t * t * (3 - 2 * t);
};
const LABELS = { 'lights-out': '熄灯', 'flare-cut': '闪白', 'focus-pull': '拉焦' };
export const LUMIERE_TRANSITIONS = Object.fromEntries(LUMIERE_TRANSITION_KINDS.map(kind => [kind, {
        kind,
        label: LABELS[kind],
        duration: (gap) => (kind === 'focus-pull'
            ? Math.min(0.6, Math.max(0.35, gap > 0 ? gap * 0.5 : 0.45))
            : Math.min(1.1, Math.max(0.5, gap > 0 ? gap * 0.6 : 0.8))),
        enterClamp: kind === 'focus-pull' ? [0.3, 0.6] : [0.4, 0.9],
        resolveFrame: (phase, progress) => {
            // 越靠近边界 near 越大。
            const near = phase === 'exit' ? smooth(progress) : 1 - smooth(progress);
            if (kind === 'lights-out')
                return { alpha: 1 - near, scale: 1, blur: 0 };
            if (kind === 'flare-cut')
                return { scale: 1 + 0.03 * near, blur: 7 * near * near, alpha: 1 - 0.35 * near * near };
            return { alpha: 1, blur: 12 * near, scale: 1 + 0.015 * near };
        },
    }]));
/** 进入阶段的时长：上一段 transitionOut 窗口（startTime..endTime）的长度钳在转场的 enterClamp 里。 */
export const resolveLumiereEnterDuration = (kind, startTime, endTime) => {
    const [min, max] = LUMIERE_TRANSITIONS[kind].enterClamp;
    return Math.max(min, Math.min(max, endTime - startTime));
};
