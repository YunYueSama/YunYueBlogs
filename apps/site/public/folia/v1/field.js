// SPDX-License-Identifier: AGPL-3.0-only
// Adapted from chthollyphile's GeometricBackground.tsx and GeometricBackground.css,
// 2026-12-14. Canvas 2D, repeatable per-song seed and a single clock for every shape.
import { createVisualizerRng } from './seed.js';

export function createShapes(canvas, seed) {
  const pen = canvas.getContext('2d');
  const random = createVisualizerRng(seed);
  const shapes = Array.from({length:15}, () => ({
    type: Math.floor(random() * 4),
    x: random(), y: random(), size: 40 + random() * 100,
    duration: 30 + random() * 30, delay: random() * 5,
    opacity: .11 + random() * .08, reverse: random() > .5,
    filled: random() < .3, angle: random() * 2 * Math.PI,
  }));
  const particles = Array.from({length:20}, () => ({
    size: random() * 4 + 1, left: random(), top: random(), opacity: random() * .3,
    duration: 15 + random() * 20, delay: random() * 10,
  }));
  const cross = new Path2D('M-.3 -.5 L-.5 -.3 -.2 0 -.5 .3 -.3 .5 0 .2 .3 .5 .5 .3 .2 0 .5 -.3 .3 -.5 0 -.2 Z');
  return (time, ratio) => {
    const {width, height} = canvas;
    pen.clearRect(0,0,width,height);
    pen.fillStyle = pen.strokeStyle = '#c7e7ff';
    for (const item of shapes) {
      const u = Math.max(0,time-item.delay) / item.duration % 1;
      const drift = (1 - 4 * Math.abs(u-.5)) * (item.reverse ? -1 : 1) * ratio;
      const size = item.size * ratio;
      pen.save();
      pen.globalAlpha = item.opacity;
      pen.translate(width*item.x+15*drift,height*item.y-30*drift);
      pen.rotate(item.angle + 2*Math.PI*u);
      pen.scale(size,size);
      pen.lineWidth = 1 / size;
      if (item.type === 3) pen.fill(cross);
      else {
        pen.beginPath();
        if (item.type === 0) pen.arc(0,0,.5,0,2*Math.PI);
        if (item.type === 1) pen.rect(-.5,-.5,1,1);
        if (item.type === 2) { pen.moveTo(0,-.5); pen.lineTo(.5,.5); pen.lineTo(-.5,.5); }
        if (item.filled || item.type === 2) pen.fill();
        else pen.stroke();
      }
      pen.restore();
    }
    for (const item of particles) {
      const u = Math.max(0,time-item.delay) / item.duration % 1;
      pen.globalAlpha = item.opacity * (1 - Math.abs(2*u-1));
      pen.beginPath();
      pen.arc(item.left*width,item.top*height-u*100*ratio,item.size*ratio*.5,0,2*Math.PI);
      pen.fill();
    }
  };
}

export async function createRain(canvas) {
  const { NebbiaGlassMotion } = await import('./nebbia.js');
  const rain = new NebbiaGlassMotion();
  const pen = canvas.getContext('2d');
  const bead = new OffscreenCanvas(32,40);
  const g = bead.getContext('2d');
  const reflection = g.createRadialGradient(20,28,1,16,20,18);
  for (const [stop,color] of [[0,'#fffadc'],[.2,'#fff2c494'],[.47,'#24222d4a'],[.87,'#12121ca1'],[1,'#f0f0ff66']])
    reflection.addColorStop(stop,color);
  g.fillStyle = reflection;
  g.beginPath();
  g.ellipse(16,20,14,18,0,0,2*Math.PI);
  g.fill();
  const drops = [];
  let w, h;
  return time => {
    if (w !== canvas.width || h !== canvas.height) {
      w = canvas.width;
      h = canvas.height;
      rain.buildField(w,h);
    }
    pen.clearRect(0,0,w,h);
    rain.beginFrame(time,false);
    rain.fieldInstances(drops,1);
    for (const mark of rain.trails) {
      pen.globalAlpha = mark.end === null ? 1 : Math.max(0,1-(time-mark.end)/3);
      pen.fillStyle = '#29243338';
      pen.fillRect(mark.x-1,mark.y0,mark.w*.055,mark.y1-mark.y0);
    }
    for (const list of [rain.trails, rain.smears]) {
      for (let i=list.length-1;i>=0;i--)
        if (list[i].end !== null && time-list[i].end>3) list.splice(i,1);
    }
    for (let i=0; i<drops.length; i+=6) {
      const width=drops[i+2]/4, height=drops[i+3]/4;
      pen.globalAlpha = .82*drops[i+5];
      pen.drawImage(bead,drops[i]-width/2,drops[i+1]-height/2,width,height);
    }
  };
}
