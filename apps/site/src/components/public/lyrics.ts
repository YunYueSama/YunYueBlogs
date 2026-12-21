export type LyricLine = {
  time: number;
  duration?: number;
  text: string;
  words?: LyricWord[];
};

export type LyricWord = {
  time: number;
  duration?: number;
  text: string;
};

const TIMESTAMP = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;
const WORD_TIMESTAMP = /<(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?>/g;
const MILLISECOND_LINE = /^\[(\d+),(\d+)\](.*)$/;
const MILLISECOND_WORD = /\((\d+),(\d+)(?:,\d+)?\)([^()]*)/g;
const KRC_WORD = /<(\d+),(\d+)(?:,\d+)?>([^<]*)/g;

function removeControlCharacters(value: string) {
  return [...value].filter((character) => {
    const code = character.codePointAt(0) ?? 0;
    return !((code <= 31) || (code >= 127 && code <= 159) || (code >= 0x200b && code <= 0x200d) || code === 0xfeff);
  }).join('');
}

function timestampToSeconds(minutes: string, seconds: string, fraction = '') {
  const parsedMinutes = Number(minutes);
  const parsedSeconds = Number(seconds);
  if (!Number.isFinite(parsedMinutes) || !Number.isFinite(parsedSeconds) || parsedSeconds > 59) return null;

  const milliseconds = fraction ? Number(fraction.padEnd(3, '0').slice(0, 3)) : 0;
  return parsedMinutes * 60 + parsedSeconds + milliseconds / 1000;
}

function parseMillisecondLine(line: string): LyricLine | null {
  const lineMatch = line.match(MILLISECOND_LINE);
  if (!lineMatch) return null;

  const lineStart = Number(lineMatch[1]) / 1000;
  const lineDuration = Number(lineMatch[2]) / 1000;
  if (!Number.isFinite(lineStart) || !Number.isFinite(lineDuration)) return null;

  const usesKrcWords = KRC_WORD.test(lineMatch[3]);
  KRC_WORD.lastIndex = 0;
  const wordPattern = usesKrcWords ? KRC_WORD : MILLISECOND_WORD;
  const rawWords = [...lineMatch[3].matchAll(wordPattern)].flatMap((match) => {
    const rawStart = Number(match[1]) / 1000;
    const duration = Number(match[2]) / 1000;
    const text = removeControlCharacters(match[3]);
    if (!text || !Number.isFinite(rawStart) || !Number.isFinite(duration)) return [];

    return [{ rawStart, duration, text }];
  });
  // KRC always stores offsets; YRC/QRC sources may store either offsets or absolute times.
  const usesLineOffsets = usesKrcWords || Boolean(rawWords.length && rawWords[0].rawStart < lineStart - 0.001);
  const words = rawWords.map(({ rawStart, duration, text }) => ({
    time: usesLineOffsets ? lineStart + rawStart : rawStart,
    duration,
    text,
  }));
  const text = removeControlCharacters(words.map((word) => word.text).join('')).trim();
  if (!text) {
    const plain = removeControlCharacters(lineMatch[3]).trim();
    return plain ? { time: lineStart, duration: lineDuration, text: plain } : null;
  }
  return { time: lineStart, duration: lineDuration, text, words };
}

function parseEnhancedWords(rawText: string): LyricWord[] {
  const timestamps = [...rawText.matchAll(WORD_TIMESTAMP)];
  return timestamps.flatMap((timestamp, index) => {
    const time = timestampToSeconds(timestamp[1], timestamp[2], timestamp[3]);
    const textStart = (timestamp.index ?? 0) + timestamp[0].length;
    const textEnd = timestamps[index + 1]?.index ?? rawText.length;
    const text = removeControlCharacters(rawText.slice(textStart, textEnd));
    if (time === null || !text) return [];

    const nextTimestamp = timestamps[index + 1];
    const nextTime = nextTimestamp ? timestampToSeconds(nextTimestamp[1], nextTimestamp[2], nextTimestamp[3]) : null;
    return [{ time, duration: nextTime !== null ? Math.max(0, nextTime - time) : undefined, text }];
  });
}

function timedLines(value: string, offsetMs = 0): LyricLine[] {
  if (!value || value.length > 1_048_576) return [];
  const embedded = Number(value.match(/\[offset:([+-]?\d+)\]/i)?.[1]) || 0;
  const timeOffset = -(embedded + (Number.isFinite(offsetMs) ? offsetMs : 0)) / 1000;

  const lyrics: LyricLine[] = [];
  const seen = new Set<string>();

  for (const line of value.split(/\r?\n/)) {
    const millisecondLine = parseMillisecondLine(line);
    if (millisecondLine) {
      const shiftedLine = {
        ...millisecondLine,
        time: Math.max(0, millisecondLine.time + timeOffset),
        ...(millisecondLine.words ? { words: millisecondLine.words.map((word) => ({ ...word, time: word.time + timeOffset })) } : {}),
      };
      const key = `${shiftedLine.time}:${shiftedLine.text}`;
      if (!seen.has(key)) {
        seen.add(key);
        lyrics.push(shiftedLine);
      }
      continue;
    }

    const timestamps = [...line.matchAll(TIMESTAMP)];
    if (!timestamps.length) continue;

    const rawText = line.replace(TIMESTAMP, '');
    const words = parseEnhancedWords(rawText);
    const text = removeControlCharacters(rawText.replace(WORD_TIMESTAMP, '')).trim();
    if (!text) continue;
    const firstLineTime = timestampToSeconds(timestamps[0][1], timestamps[0][2], timestamps[0][3]);

    for (const timestamp of timestamps) {
      const time = timestampToSeconds(timestamp[1], timestamp[2], timestamp[3]);
      if (time === null) continue;
      const shiftedTime = Math.max(0, time + timeOffset);
      const key = `${shiftedTime}:${text}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const shiftedWords = words.map((word) => ({ ...word, time: word.time + time - (firstLineTime ?? time) + timeOffset }));
      lyrics.push({ time: shiftedTime, text, ...(shiftedWords.length ? { words: shiftedWords } : {}) });
    }
  }

  return lyrics.sort((left, right) => left.time - right.time);
}

function promotional(lines: LyricLine[]) {
  return lines.length === 1 && lines[0].text.replace(/\s/g, '') === '酷狗音乐就是歌多';
}

// Only the exact one-line placeholder is eligible for replacement. Preserve
// free-form text and other hand edits, including those without timestamps.
export function isKugouPlaceholder(value: string) {
  return value.includes('酷') && promotional(timedLines(value));
}

export function parseLyrics(value: string, offsetMs = 0): LyricLine[] {
  const lines = timedLines(value, offsetMs);
  return promotional(lines) ? [] : lines;
}

function clampProgress(value: number) {
  return Math.min(1, Math.max(0, value));
}

function estimatedCharacterWeight(character: string) {
  if (/\s/u.test(character)) return 0.12;
  if (/[，、；：,;:。！？!?…]/u.test(character)) return 0.18;
  return 1;
}

/** Compile Unicode positions and timing once per line, outside the animation loop. */
export function compileLyricCharacters(line: LyricLine, lineEnd: number) {
  const characters = [...line.text];
  const end = lineEnd > line.time ? lineEnd : line.time + Math.max(2, characters.length * .24);
  const words = line.words;
  if (words?.length) {
    // KRC/YRC concatenate every token. Enhanced LRC may also have an untimed
    // prefix. Align from the end in Unicode characters so trimming whitespace
    // never moves a repeated syllable to a different mark.
    const suffix = words.map(word => word.text).join('').trimEnd();
    const prefix = characters.length - [...suffix].length;
    const spans: { start: number; duration: number; word: number }[] = [];
    let cursor = Math.min(0, prefix);
    const append = (text: string, start: number, duration: number, word: number) => {
      const units = [...text];
      const voiced = units.map(char => !/[\s\p{P}]/u.test(char));
      const count = voiced.filter(Boolean).length;
      const step = duration / (count || units.length);
      let beat = 0;
      for (let i = 0; i < units.length; i++, cursor++) {
        const advances = voiced[i] || !count;
        if (cursor >= 0 && cursor < characters.length) {
          spans.push({ start: start + beat * step, duration: advances && step > 0 ? step : .001, word });
        }
        if (advances) beat++;
      }
    };
    if (prefix > 0) {
      append(characters.slice(0, prefix).join(''), line.time, Math.max(0, words[0].time - line.time), -1);
    }
    words.forEach((word, i) => {
      const duration = word.duration ?? Math.max(0, (words[i + 1]?.time ?? end) - word.time);
      append(word.text, word.time, duration, i);
    });
    return spans;
  }

  // Only plain LRC needs estimated handwriting. Never smooth over a timed rest.
  const duration = Math.max(.5, end - line.time);
  const lead = Math.min(.1, Math.max(.03, duration * .02));
  const weights = characters.map(estimatedCharacterWeight);
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  let consumed = 0;
  return weights.map(weight => {
    const start = line.time + lead + consumed / total * Math.max(.2, duration - lead);
    consumed += weight;
    return { start, duration: weight / total * Math.max(.2, duration - lead), word: -1 };
  });
}

/** Compatibility helper for callers outside the frame loop. */
export function lyricCharacterProgress(line: LyricLine, currentTime: number, lineEnd: number): number[] {
  return compileLyricCharacters(line, lineEnd).map(span => clampProgress((currentTime - span.start) / span.duration));
}


export function lineAt(lines: LyricLine[], time: number) {
  let start = 0,
    end = lines.length;
  while (start < end) {
    const mid = Math.floor((start + end) / 2);
    if (lines[mid].time <= time) start = mid + 1;
    else end = mid;
  }
  return start - 1;
}

export function isInstrumentalLyrics(lines: LyricLine[]) {
  const label = /^(?:此歌曲为没有填词的)?纯音乐(?:[，,]\s*请您?欣赏)?[。！!.]?$/;
  return lines.some(line => label.test(line.text)) && lines.every(line => label.test(line.text) || /^(?:作曲|编曲|制作人|演奏)\s*[:：]/.test(line.text));
}
export function clock(seconds: number) {
  const whole = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  return Math.floor(whole / 60) + ':' + String(whole % 60).padStart(2, '0');
}

export function alignTranslations(lines: LyricLine[], translated: LyricLine[]) {
  const byLine = new Map<LyricLine,string>();
  for (const entry of translated) {
    const i=lineAt(lines,entry.time), before=lines[i], after=lines[i+1];
    const row=before && (!after || entry.time-before.time<=after.time-entry.time) ? before : after;
    if(!row || Math.abs(row.time-entry.time)>.4)continue;
    byLine.set(row,[byLine.get(row),entry.text].filter(Boolean).join('\n'));
  }
  return byLine;
}
