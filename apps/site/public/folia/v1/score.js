// SPDX-License-Identifier: AGPL-3.0-only
// Browser adaptation, 2026-12-14. Input and output times are seconds.
// Sample decorative curves once per cue. The player retains the original syllable timestamps.
import {
  MONET_SCALE_SPRING, MONET_SCROLL_SPRING, resolveMonetGlow, resolveMonetTone,
  buildGlowWordLayoutVariants, getClassicGlowEnvelope, getLineWordOffset,
  LUMIERE_TRANSITIONS, resolveLumiereEnterDuration,
} from './motion.js';

// Folia-rust styles/monet/motion.rs, unit step response released from rest.
function spring({stiffness, damping, mass = 1}, time) {
  const omega = Math.sqrt(stiffness / mass);
  const zeta = damping / (2 * Math.sqrt(stiffness * mass));
  const decay = Math.exp(-zeta * omega * time);
  const wd = omega * Math.sqrt(Math.abs(1 - zeta * zeta));
  const arg = wd * time;
  if (zeta < 1) return 1 - decay * (Math.cos(arg) + zeta * omega / wd * Math.sin(arg));
  if (zeta > 1) return 1 - decay * (Math.cosh(arg) + zeta * omega / wd * Math.sinh(arg));
  return 1 - decay * (1 + omega * time);
}

function easing(config) {
  const stops = Array.from({length:31}, (_,i) => i === 30 ? 1 : +spring(config,i*.027).toFixed(4));
  return 'linear(' + stops.join(',') + ')';
}

const scroll = easing(MONET_SCROLL_SPRING);
const scale = easing(MONET_SCALE_SPRING);
const tones = [-2,-1,0,1,2].map(i => resolveMonetTone(i < 0 ? 'passed' : i ? 'waiting' : 'active',i));

// From VisualizerTilt.tsx, using the v0.1.4 defaults.
function lineCount(length, seed) {
  const x = Math.sin(seed * 1000 + 1) * 10000;
  const jitter = (x - Math.floor(x)) * .6 + .7;
  const score = Math.log(length + 4) / Math.log(24) * jitter * .75;
  return score < .45 ? 1 : score < 1.05 ? 2 : score < 1.7 ? 3 : 4;
}
// VisualizerTilt.tsx uses a short pulse followed by a held afterglow.
function getCharPulseIntensity(currentTime, {startTime,endTime}) {
  const rawDuration = Math.max(endTime-startTime,.05);
  const duration = Math.min(Math.max(rawDuration,.2),.9);
  const elapsed = currentTime-startTime;
  if (elapsed < 0) return 0;
  if (elapsed <= duration) return Math.sin(elapsed/duration*Math.PI);
  const afterElapsed = elapsed-duration;
  const afterglowRamp = duration*1.2;
  if (afterElapsed >= afterglowRamp) return .25;
  return .25*(afterElapsed/afterglowRamp);
}

// Keep long, untimed rests from consuming unbounded memory.
function curve(start, end, sample) {
  const duration = Math.max(.001,end-start);
  const count = Math.min(720, Math.max(8, Math.ceil(duration * 60)));
  const values = new Float32Array(count + 1);
  for (let i=0; i<=count; i++) values[i] = sample(start + duration * (i/count));
  return {start, duration, values};
}
const variants = buildGlowWordLayoutVariants('normal');
const layout = {config:{x:0,y:0,scale:1,rotate:0,passedRotate:0}};
const active = variants.active(layout), passed = variants.passed(layout);
function pulse(style, word, end) {
  const {start, end: stop} = word;
  if (style === 'monet') return curve(start, Math.min(end,stop+1.05),
    t => resolveMonetGlow(t,start,stop,end));
  if (style === 'cadenza') {
    const timing = {wordRevealMode: stop-start < .16 ? 'fast' : 'normal'};
    const range = {startTime:start,endTime:stop};
    return curve(start,stop+.9,t => getClassicGlowEnvelope(t,timing,range));
  }
  return curve(start,stop+passed.transition.duration,t => {
    const arrival = spring(active.transition,t-start);
    const exit = Math.max(0,t-stop)/passed.transition.duration;
    return arrival * (1-exit) ** 2;
  });
}

self.onmessage = ({data}) => {
  const {id, style, index, start, end, words, length, marks} = data;
  const result = {id};
  if (style === 'monet') Object.assign(result,{tones,scroll,scale});
  if (style === 'tilt') {
    result.groups = lineCount(length,start);
    result.lifts = marks.map(({start,duration}) => {
      const char = {startTime:start,endTime:start+duration};
      return curve(start,start+Math.min(.9,Math.max(.2,duration))*2.2,t=>getCharPulseIntensity(t,char));
    });
  }
  if (style === 'classic' || style === 'partita') {
    result.growth = active.scale - passed.scale;
    result.rest = passed.opacity;
  }
  if (style === 'claddagh' && marks.length) {
    const spacing = marks.map(({start,duration},i) =>
      ({nominalAngle:i,startTime:start,endTime:start+duration}));
    result.orbit = curve(start,end,t => getLineWordOffset(spacing,t,end));
  }
  if (style === 'lumiere') {
    const kind = ['lights-out','focus-pull','flare-cut'][index%3];
    const def = LUMIERE_TRANSITIONS[kind];
    result.light = {
      duration:resolveLumiereEnterDuration(kind,start,end),
      frames:Array.from({length:25},(_,i)=>def.resolveFrame('enter',i/24)),
    };
  }
  if (data.timed && ['monet','classic','partita','cadenza'].includes(style)) {
    result.pulses = words.map(word=>pulse(style,word,end));
  }
  postMessage(result);
};
