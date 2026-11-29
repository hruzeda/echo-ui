import JSZip from 'jszip';

export interface SubtitleCue {
  start: number;
  end: number;
  text: string;
}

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
  const cues = blocks.map((block) => {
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
    if (cues[i].start === cues[i].end) cues[i].end = nextStart ?? cues[i].start + 1;
  }
  return cues;
}

export async function extractKaraokeFiles(
  data: ArrayBuffer,
): Promise<{ audio: Blob; subtitles: string | null; subtitleName: string | null }> {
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
