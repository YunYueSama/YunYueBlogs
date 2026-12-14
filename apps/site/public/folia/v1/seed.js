// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 chthollyphile. Adapted for browser workers on 2026-12-14. See ../index.html.
// Copyright (c) 2026 chthollyphile
// src/components/visualizer/visualizerSeedHash.ts
// 各模式共用的确定性散列：FNV-1a 字符串散列、带盐的数字种子混合、按元素下标取 0..1 抖动、按 key 播种的随机流。
// 不依赖全局随机状态，seek、重建、预热都得到同一帧。sonnet / tempera / lumiere / hanabi 的 *Random.ts 都从这里取。
/** FNV-1a 32 位字符串散列。 */
export const hashVisualizerSeed = (value) => {
    let hash = 2166136261;
    for (let index = 0; index < value.length; index += 1) {
        hash ^= value.charCodeAt(index);
        hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
};
export const createVisualizerRng = (seed) => {
    let state = typeof seed === 'number' ? seed >>> 0 : hashVisualizerSeed(seed);
    return () => {
        state = (state + 0x6d2b79f5) | 0;
        let t = Math.imul(state ^ (state >>> 15), 1 | state);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
};
