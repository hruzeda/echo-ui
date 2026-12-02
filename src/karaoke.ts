import JSZip from 'jszip';

export interface SubtitleCue {
  start: number;
  end: number;
  text: string;
  sourceEnd?: number;
}

export interface LyricLine {
  start: number;
  end: number;
  text: string;
  cues: SubtitleCue[];
}

export interface KaraokeFiles {
  audio: Blob;
  subtitles: string | null;
  subtitleName: string | null;
}

const LONG_PAUSE_SECONDS = 5;
const COUNTDOWN_SECONDS = 3;
const WORDS_PER_LINE = 8;

function timestamp(value: string): number {
  const match = /^(\d+):(\d{2}):(\d{2})[,.](\d{3})$/.exec(value);
  if (!match || Number(match[2]) > 59 || Number(match[3]) > 59) {
    throw new Error('Invalid SRT timestamp.');
  }
  return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]) + Number(match[4]) / 1000;
}

export function parseSrt(srt: string): SubtitleCue[] {
  const blocks = srt
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .trim()
    .split(/\n[ \t]*\n/);
  const cues: SubtitleCue[] = blocks.map((block) => {
    const lines = block.split('\n');
    if (/^\d+$/.test(lines[0].trim())) lines.shift();
    const timing = lines
      .shift()
      ?.trim()
      .match(/^(\S+)\s+-->\s+(\S+)(?:\s+.*)?$/);
    if (!timing) throw new Error('Invalid SRT subtitle timing.');
    const start = timestamp(timing[1]);
    const end = timestamp(timing[2]);
    const text = lines
      .join('\n')
      .replace(/<[^>]*>/g, '')
      .trim();
    if (end < start || !text) throw new Error('Invalid SRT subtitle cue.');
    return { start, end, text };
  });
  if (!cues.length) throw new Error('The SRT file contains no subtitles.');
  cues.sort((a, b) => a.start - b.start);

  // Whisper can emit zero-duration words; display them until the next distinct cue.
  let nextStart: number | undefined;
  for (let i = cues.length - 1; i >= 0; i--) {
    if (i < cues.length - 1 && cues[i + 1].start > cues[i].start) nextStart = cues[i + 1].start;
    if (cues[i].start === cues[i].end) {
      cues[i].sourceEnd = cues[i].end;
      cues[i].end = nextStart ?? cues[i].start + 1;
    }
  }
  return cues;
}

function groupBySuppliedLines(cues: SubtitleCue[], lyrics: string): LyricLine[] | undefined {
  const sourceLines = lyrics
    .split(/\r\n?|\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (sourceLines.length < 2) return undefined;
  const normalize = (word: string) => word.toLocaleLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  const sourceWords = sourceLines.flatMap((line, lineIndex) =>
    line.split(/\s+/).map((word) => ({ word: normalize(word), lineIndex })),
  );
  const grouped: SubtitleCue[][] = sourceLines.map(() => []);
  let position = 0;
  for (const cue of cues) {
    const words = cue.text.split(/\s+/).map(normalize);
    if (words.some((word) => !word)) return undefined;
    let lineIndex: number | undefined;
    for (const word of words) {
      while (position < sourceWords.length && sourceWords[position].word !== word) position++;
      if (position === sourceWords.length) return undefined;
      if (lineIndex !== undefined && lineIndex !== sourceWords[position].lineIndex) return undefined;
      lineIndex = sourceWords[position++].lineIndex;
    }
    if (lineIndex === undefined) return undefined;
    grouped[lineIndex].push(cue);
  }
  return grouped
    .filter((line) => line.length)
    .map((line) => ({
      start: line[0].start,
      end: Math.max(...line.map((cue) => cue.end)),
      text: line.map((cue) => cue.text).join(' '),
      cues: line,
    }));
}

export function groupLyricLines(cues: SubtitleCue[], lyrics?: string | null): LyricLine[] {
  if (lyrics && cues.length) {
    const suppliedLines = groupBySuppliedLines(cues, lyrics);
    if (suppliedLines) return suppliedLines;
  }
  const lines: LyricLine[] = [];
  let words: SubtitleCue[] = [];
  let wordEnd = 0;

  function flush() {
    if (!words.length) return;
    lines.push({
      start: words[0].start,
      end: Math.max(...words.map((cue) => cue.end)),
      text: words.map((cue) => cue.text).join(' '),
      cues: words,
    });
    words = [];
  }

  for (const cue of cues) {
    const isWord = !/\s/.test(cue.text);
    if (!isWord) {
      flush();
      lines.push({ start: cue.start, end: cue.end, text: cue.text, cues: [cue] });
      continue;
    }
    if (words.length && cue.start - wordEnd > LONG_PAUSE_SECONDS) flush();
    words.push(cue);
    wordEnd = Math.max(words.length === 1 ? cue.start : wordEnd, cue.sourceEnd ?? cue.end);
    if (words.length >= WORDS_PER_LINE || /[.!?…]["'”’)]*$/.test(cue.text)) flush();
  }
  flush();
  return lines;
}

export function getCuePhase(cue: SubtitleCue, time: number): 'upcoming' | 'active' | 'sung' {
  if (time < cue.start) return 'upcoming';
  return time < cue.end ? 'active' : 'sung';
}

export function getLyricDisplay(
  cues: SubtitleCue[],
  lines: LyricLine[],
  time: number,
): {
  current: LyricLine | undefined;
  next: LyricLine | undefined;
  index: number;
  countdown: number | undefined;
} {
  const nextCueIndex = cues.findIndex((cue) => cue.start > time);
  const nextCue = nextCueIndex === -1 ? undefined : cues[nextCueIndex];
  const previous = cues.slice(0, nextCueIndex === -1 ? cues.length : nextCueIndex);
  const previousEnd = previous.length ? Math.max(...previous.map((cue) => cue.sourceEnd ?? cue.end)) : undefined;
  const inLongPause =
    nextCue !== undefined &&
    (previousEnd === undefined || (previousEnd <= time && nextCue.start - previousEnd > LONG_PAUSE_SECONDS));
  const remaining = nextCue ? nextCue.start - time : 0;
  const countdown = inLongPause && remaining <= COUNTDOWN_SECONDS ? Math.ceil(remaining) : undefined;

  let index = lines.findIndex((line) => line.start > time);
  if (index === -1) index = lines.length;
  if (inLongPause) {
    index = lines.findIndex((line) => line.cues.includes(nextCue));
  } else if (index > 0) index--;
  if (index === lines.length - 1 && !nextCue && time >= Math.max(...cues.map((cue) => cue.end))) index = lines.length;
  return { current: lines[index], next: lines[index + 1], index, countdown };
}

export async function extractKaraokeFiles(data: ArrayBuffer): Promise<KaraokeFiles> {
  const zip = await JSZip.loadAsync(data);
  const files = Object.values(zip.files).filter((file) => !file.dir);
  const audio = files.filter((file) => /(?:^|\/)no_vocals\.mp3$/i.test(file.name));
  const subtitles = files.filter((file) => /\.srt$/i.test(file.name));
  const vocalSubtitles = subtitles.filter((file) => /(?:^|\/)vocals\.srt$/i.test(file.name));
  if (audio.length !== 1) throw new Error('The server ZIP must contain one no_vocals.mp3 instrumental track.');
  if (vocalSubtitles.length > 1 || (!vocalSubtitles.length && subtitles.length > 1)) {
    throw new Error('The server ZIP contains ambiguous SRT files.');
  }
  const subtitle = vocalSubtitles[0] ?? subtitles[0];
  return {
    audio: new Blob([await audio[0].async('arraybuffer')], { type: 'audio/mpeg' }),
    subtitles: subtitle ? await subtitle.async('string') : null,
    subtitleName: subtitle ? (subtitle.name.split('/').pop() ?? null) : null,
  };
}
