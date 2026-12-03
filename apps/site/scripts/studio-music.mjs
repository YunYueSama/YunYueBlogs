import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { appRoot } from './assets.mjs';

// Original instrumental exercises. Keep stable demo audio local and independent of the external catalogue.
const melodies = [
  [62, 69, 71, 69, 65, 64, 62, 0, 65, 67, 69, 72, 71, 69, 64, 62],
  [60, 64, 67, 71, 69, 67, 64, 0, 62, 65, 69, 72, 69, 65, 62, 60],
  [67, 71, 74, 76, 74, 71, 69, 0, 64, 67, 71, 74, 71, 67, 64, 62],
];
export async function generateDemoAudio() {
  const directory = resolve(appRoot, 'public/studio-audio');
  await mkdir(directory, { recursive: true });
  for (const [index, notes] of melodies.entries()) {
    const rate = 22050,
      beat = 0.65,
      length = Math.ceil((notes.length * beat + 0.9) * rate);
    const data = Buffer.alloc(44 + length * 2);
    data.write('RIFF');
    data.writeUInt32LE(data.length - 8, 4);
    data.write('WAVEfmt ', 8);
    data.writeUInt32LE(16, 16);
    data.writeUInt16LE(1, 20);
    data.writeUInt16LE(1, 22);
    data.writeUInt32LE(rate, 24);
    data.writeUInt32LE(rate * 2, 28);
    data.writeUInt16LE(2, 32);
    data.writeUInt16LE(16, 34);
    data.write('data', 36);
    data.writeUInt32LE(length * 2, 40);
    const signal = new Float32Array(length);
    notes.forEach((note, step) => {
      if (!note) return;
      const start = Math.round(step * beat * rate),
        hz = 440 * 2 ** ((note - 69) / 12);
      for (let j = 0; j < rate * 1.2 && start + j < length; j++) {
        const t = j / rate,
          phase = 2 * Math.PI * hz * t;
        const envelope =
          Math.min(1, t / 0.012) * Math.exp(-t * 5) * (1 - Math.min(1, (j / (rate * 1.2)) ** 8));
        signal[start + j] +=
          (Math.sin(phase) + 0.22 * Math.sin(phase * 2) + 0.11 * Math.sin(phase * 3)) * envelope * 0.33;
      }
    });
    for (let i = 0; i < length; i++)
      data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, signal[i])) * 32000), 44 + i * 2);
    await writeFile(resolve(directory, `study-${index + 1}.wav`), data);
  }
}
