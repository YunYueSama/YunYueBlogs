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

export function parseLyrics(value: string, offsetMs = 0): LyricLine[] {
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

function clampProgress(value: number) {
  return Math.min(1, Math.max(0, value));
}

function estimatedCharacterWeight(character: string) {
  if (/\s/u.test(character)) return 0.12;
  if (/[，、；：,;:。！？!?…]/u.test(character)) return 0.18;
  return 1;
}

function estimatedCharacterProgress(characters: string[], currentTime: number, lineStart: number, lineEnd: number) {
  const duration = Math.max(0.5, lineEnd - lineStart);
  const leadIn = Math.min(0.1, Math.max(0.03, duration * 0.02));
  const normalized = clampProgress((currentTime - lineStart - leadIn) / Math.max(0.2, duration - leadIn));
  const weights = characters.map(estimatedCharacterWeight);
  const totalWeight = weights.reduce((total, weight) => total + weight, 0);
  let consumedWeight = 0;

  return weights.map((weight) => {
    const progress = clampProgress((normalized * totalWeight - consumedWeight) / weight);
    consumedWeight += weight;
    return progress;
  });
}

/** Returns a 0..1 fill value for every Unicode character in a lyric line. */
export function lyricCharacterProgress(line: LyricLine, currentTime: number, lineEnd: number): number[] {
  const characters = [...line.text];
  if (!characters.length) return [];

  const safeLineEnd = lineEnd > line.time ? lineEnd : line.time + Math.max(2, characters.length * 0.24);
  const fallback = estimatedCharacterProgress(characters, currentTime, line.time, safeLineEnd);
  if (!line.words?.length) return fallback;

  const result = [...fallback];
  let textCursor = 0;
  let characterCursor = 0;
  line.words.forEach((word, wordIndex) => {
    const wordCharacters = [...word.text];
    const foundAt = line.text.indexOf(word.text, textCursor);
    const startAt = foundAt >= 0 ? [...line.text.slice(0, foundAt)].length : characterCursor;
    const nextWord = line.words?.[wordIndex + 1];
    const wordEnd = word.duration && word.duration > 0 ? word.time + word.duration : nextWord?.time ?? safeLineEnd;
    const wordProgress = clampProgress((currentTime - word.time) / Math.max(0.08, wordEnd - word.time));

    wordCharacters.forEach((_, index) => {
      if (startAt + index < result.length) result[startAt + index] = clampProgress(wordProgress * wordCharacters.length - index);
    });
    characterCursor = startAt + wordCharacters.length;
    if (foundAt >= 0) textCursor = foundAt + word.text.length;
  });

  return result;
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
export function clock(seconds: number) {
  const whole = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  return Math.floor(whole / 60) + ':' + String(whole % 60).padStart(2, '0');
}
