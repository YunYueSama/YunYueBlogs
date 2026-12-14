// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) 2026 chthollyphile. Adapted for browser workers on 2026-12-14. See ../index.html.
import { createVisualizerRng } from './seed.js';
// nebbiaConstants.ts: only the constants used by the glass particle field.
const NEBBIA_FIXED = { fieldDrops: 0.5, wind: 0, bumpRate: 1, bumpFall: 0.5 };
const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));
// src/components/visualizer/nebbia/nebbiaDropSpring.ts
// 水珠的惯性：玻璃跟车身一震，挂在玻璃上的水珠被表面张力拉着，像挂在弹簧上一样先被甩开、再阻尼回弹。
// 每颗水珠相对玻璃的偏移是一个弹簧阻尼振子 u'' + 2ζω u' + ω² u = -G·g''（g 是玻璃在屏幕上的位移）：
// 大水珠重、弹簧软，频率低、甩得开，回弹慢；小水珠被玻璃粘住，不动（PIN_R 以下），中间渐变。
// 按几个半径各算一个振子，中间插值。
// 振子只跟真实时间走（颠簸本来就不跟歌词时间），暂停时停住。
/** 振子对应的可见半径（CSS 像素）和固有频率（Hz）。 */
const RADII = [1.5, 3, 5, 8];
const FREQ = [11, 8, 5.5, 3.6];
const ZETA = 0.18;
/** 玻璃位移在屏幕上只有车身位移的 0.35（nebbiaFrameUniforms.ts 的 glassShift），水珠被甩开的幅度放大一点才看得出。 */
const GLASS = 0.35;
const GAIN = 3;
/** 半径（CSS 像素）在 PIN_R 以下的水珠被粘住不动，到 FREE_R 才完全甩得动。 */
const PIN_R = 2.5, FREE_R = 6;
/** 积分步长和二阶差分的间隔（秒）。 */
const STEP = 1 / 480;
export class NebbiaDropSpring {
    u = RADII.map(() => [0, 0]);
    v = RADII.map(() => [0, 0]);
    last = -1;
    /** 推进到 now：`shakeAt(t)` 是车身在 t 时刻的位移。frozen 时只记下时刻。 */
    step(now, frozen, shakeAt) {
        const from = this.last;
        this.last = now;
        if (frozen || from < 0 || now <= from)
            return;
        // 掉帧或切走很久回来：只补最后 0.1 秒，不一下子积分一大段
        let t = Math.max(from, now - 0.1);
        while (t < now) {
            const h = Math.min(STEP, now - t);
            const g0 = shakeAt(t - STEP), g1 = shakeAt(t), g2 = shakeAt(t + STEP);
            for (let axis = 0; axis < 2; axis += 1) {
                const acc = -GAIN * GLASS * (g2[axis] - 2 * g1[axis] + g0[axis]) / (STEP * STEP);
                RADII.forEach((_, i) => {
                    const w = FREQ[i] * Math.PI * 2;
                    const a = acc - 2 * ZETA * w * this.v[i][axis] - w * w * this.u[i][axis];
                    // 半隐式欧拉：先更新速度再更新位置，弹簧不会越积越大
                    this.v[i][axis] += a * h;
                    this.u[i][axis] += this.v[i][axis] * h;
                });
            }
            t += h;
        }
    }
    /** 半径 r 的水珠这一帧相对玻璃的偏移 [dx, dy]，和顺着甩动方向的拉长量（正 = 竖着拉长）。 */
    offset(r) {
        let i = 0;
        while (i < RADII.length - 2 && r > RADII[i + 1])
            i += 1;
        const f = clamp((r - RADII[i]) / (RADII[i + 1] - RADII[i]));
        const free = clamp((r - PIN_R) / (FREE_R - PIN_R));
        const dx = (this.u[i][0] + (this.u[i + 1][0] - this.u[i][0]) * f) * free;
        const dy = (this.u[i][1] + (this.u[i + 1][1] - this.u[i][1]) * f) * free;
        // 甩得越远拉得越长：偏移和半径比，竖的比横的明显
        const stretch = clamp((Math.abs(dy) - Math.abs(dx) * 0.5) / Math.max(r, 1) * 0.12, -0.25, 0.35);
        return [dx, dy, stretch];
    }
}
/** 偏移超过这么多像素才算甩出印子（每颗水珠都算，印子宽跟着水珠大小走）；回到这么近以内算停下。 */
const SMEAR_MIN = 0.6;
const SMEAR_REST = 0.3;
/** 风把下淌的水珠往后推：每往下 1 像素横向挪多少。 */
export const windDrift = (dy, busSpeed) => -dy * NEBBIA_FIXED.wind * busSpeed;
export class NebbiaGlassMotion {
    /** 这一帧要画进水珠纹理的实例（擦痕边、下淌、雨点）。 */
    drops = [];
    trails = [];
    smears = [];
    fieldDrops = [];
    bumps = [];
    nextBump = 0;
    rng = createVisualizerRng(777);
    now = 0;
    H = 0;
    /** 上一次颠的时刻：颠得密（跟底鼓）时每一下震落的概率按间隔打折，不然几分钟里大水珠全掉光。 */
    lastTrigger = -Infinity;
    spring = new NebbiaDropSpring();
    bump = 1;
    /** 雾上的凝结水珠：下半部分略多略大。 */
    buildField(W, H) {
        const rnd = createVisualizerRng(4242), n = Math.round(W * H / 2200 * NEBBIA_FIXED.fieldDrops);
        this.fieldDrops = [];
        for (let i = 0; i < n; i += 1) {
            const big = rnd() < 0.12;
            const w = big ? 40 + rnd() * 34 : 14 + rnd() ** 1.4 * 22;
            const sp = rnd() * 0.25;
            const x = rnd() * W, y = H * (1 - rnd() ** 1.25);
            this.fieldDrops.push({ x, y, hx: x, hy: y, w: w * (1 + sp * 0.5), h: w * (1 + sp), phase: rnd() * 6.28, fall: null, smear: null });
        }
        this.trails.length = 0;
        this.smears.length = 0;
        this.H = H;
    }
    /** 每帧开头：清空实例，按时间偶尔颠一下（`randomBumps` 为 false 时颠簸跟鼓点，由外面 trigger）。paused 时不颠。 */
    beginFrame(now, paused, randomBumps = true) {
        this.now = now;
        this.drops.length = 0;
        this.spring.step(now, paused, t => this.shakeAt(t));
        if (paused || !randomBumps || this.bump <= 0 || NEBBIA_FIXED.bumpRate <= 0)
            return;
        if (now > this.nextBump) {
            if (this.nextBump > 0)
                this.trigger(now, 0.5 + this.rng() * 0.7);
            this.nextBump = now + (3 + this.rng() * 9) / NEBBIA_FIXED.bumpRate;
        }
    }
    /** 颠一下：越大的水珠越容易被震落。 */
    trigger(now, a) {
        this.bumps.push({ t: now, a });
        while (this.bumps.length && now - this.bumps[0].t > 3)
            this.bumps.shift();
        // 随机颠簸平均 7.5 秒一下，按这个间隔算满；底鼓 0.5 秒一下就只有 1/15
        const fallShare = clamp((now - this.lastTrigger) / 7.5);
        this.lastTrigger = now;
        for (const d of this.fieldDrops) {
            if (d.fall || d.w < 26)
                continue;
            if (this.rng() < NEBBIA_FIXED.bumpFall * a * fallShare * (d.w - 24) / 45) {
                // 掉下去的水珠不再接着它原来位置上的甩痕
                if (d.smear && d.smear.end === null)
                    d.smear.end = now;
                d.smear = null;
                const trail = { x: d.x, y0: d.y - d.h * 0.05, y1: d.y, w: d.w, end: null, seed: this.rng() * 100 };
                d.fall = { t0: now + this.rng() * 0.12, y0: d.y, len: (30 + this.rng() * 150) * d.w / 50, dur: 1 + this.rng() * 2.2, trail };
                this.trails.push(trail);
            }
        }
    }
    /** 这一帧的车身位移（CSS 像素）。 */
    shake() { return this.shakeAt(this.now); }
    /** t 时刻的车身位移：先往下一沉，再阻尼回弹，横向带一点。 */
    shakeAt(t) {
        let x = 0, y = 0;
        for (const b of this.bumps) {
            const dt = t - b.t;
            if (dt < 0)
                continue;
            const k = b.a * this.bump;
            y += k * 7 * Math.exp(-dt * 4.5) * Math.sin(dt * Math.PI * 2 * 3.8);
            // 横向的正弦带初相，颠的那一刻会跳一下：头 50 毫秒渐入，不然水珠的惯性被这一跳横着猛甩出去
            x += k * 2 * Math.exp(-dt * 5.5) * Math.sin(dt * Math.PI * 2 * 2.7 + 1.2) * (1 - Math.exp(-dt * 60));
        }
        return [x, y];
    }
    /** 水珠表面的细颤：颠簸后自己来回压扁、拉长几下（被甩开的拉长另算，见 nebbiaDropSpring.ts）。 */
    wobble(phase) {
        let w = 0;
        for (const b of this.bumps) {
            const dt = this.now - b.t;
            if (dt >= 0)
                w += b.a * this.bump * 0.07 * Math.exp(-dt * 3.2) * Math.sin(dt * Math.PI * 2 * 7 + phase);
        }
        return w;
    }
    /** 放一颗水珠：r 是看得见的半径，sx / sy 压扁拉长。 */
    put(x, y, r, alpha, sx = 1, sy = 1) {
        if (r < 0.5 || alpha <= 0.01)
            return;
        const [dx, dy, st] = this.spring.offset(r);
        const wb = this.wobble(x * 0.05 + y * 0.03) - st;
        const w = r * 8 * sx * (1 + wb), h = r * 8 * sy * (1 - wb);
        this.drops.push(x + dx, y + dy, w, h, w / 100, Math.min(1, alpha));
    }
    /** 雾上水珠这一帧的实例：晃动，掉落中的往下走走停停并拉长。 */
    fieldInstances(out, busSpeed) {
        out.length = 0;
        for (const d of this.fieldDrops) {
            let x = d.x, y = d.y, stretch = 0;
            if (d.fall) {
                const f = d.fall, tr = f.trail, u = clamp((this.now - f.t0) / f.dur);
                y = f.y0 + f.len * (u - Math.sin(u * 6 * Math.PI) / (6 * Math.PI));
                x = tr.x + Math.sin(y * 0.07 + tr.seed) * 1.4 + Math.sin(y * 0.021 + tr.seed * 2) * 2.2 + windDrift(y - tr.y0, busSpeed);
                stretch = 0.4 * (1 - Math.cos(u * 6 * Math.PI)) * (u < 1 ? 1 : 0);
                tr.y1 = y;
                if (u >= 1) {
                    tr.end = this.now;
                    d.fall = null;
                    // 掉出屏幕的在原处重新凝出来，否则留在落点
                    if (y - d.h / 8 > this.H) {
                        d.x = d.hx;
                        d.y = d.hy;
                    }
                    else {
                        d.x = x;
                        d.y = y;
                    }
                }
            }
            const [dx, dy, st] = this.spring.offset(d.w / 8);
            if (!d.fall)
                this.trackSmear(d, dx, dy);
            const wb = this.wobble(d.phase) - st;
            out.push(x + dx, y + dy, d.w * (1 + wb), d.h * (1 - wb + stretch), d.w / 100, 1);
        }
        return out;
    }
    /** 记下一颗水珠甩过的范围：沿着甩动方向的两头，甩得更远就往外扩；停下后由 nebbiaMask.ts 慢慢回雾。 */
    trackSmear(d, dx, dy) {
        const far = Math.hypot(dx, dy);
        let m = d.smear;
        if (far < SMEAR_REST) {
            if (m && m.end === null)
                m.end = this.now;
            return;
        }
        // 上一道已经回雾了的不再续，另起一道
        if (m?.gone)
            m = null;
        if (!m) {
            if (far < SMEAR_MIN)
                return;
            m = { x: d.x, y: d.y, w: d.w, ax: 0, ay: 0, bx: 0, by: 0, end: null };
            d.smear = m;
            this.smears.push(m);
        }
        m.end = null;
        // 两头按竖直方向分：往上甩的最远点、往下甩的最远点（横向跟着）
        if (dy < m.ay) {
            m.ax = dx;
            m.ay = dy;
        }
        if (dy > m.by) {
            m.bx = dx;
            m.by = dy;
        }
    }
}
