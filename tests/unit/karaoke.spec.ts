import JSZip from 'jszip';
import { describe, expect, test } from 'vitest';

import { extractKaraokeFiles, parseSrt } from '@/karaoke';

describe('SRT subtitles', () => {
  test('parses and sorts multiline cues with BOM, CRLF and formatting', () => {
    expect(
      parseSrt(
        '\uFEFF2\r\n00:00:02,500 --> 00:00:04,000\r\n<i>Second</i>\r\nline\r\n\r\n1\r\n00:00:00,000 --> 00:00:01,000\r\nFirst',
      ),
    ).toEqual([
      { start: 0, end: 1, text: 'First' },
      { start: 2.5, end: 4, text: 'Second\nline' },
    ]);
  });

  test.each(['', '1\nbad --> timing\nhello', '1\n00:00:02,000 --> 00:00:01,000\nhello'])(
    'rejects invalid subtitles',
    (srt) => expect(() => parseSrt(srt)).toThrow(),
  );

  test('keeps zero-duration words visible until the next distinct cue, including at the end', () => {
    const srt = [
      '1\n00:00:28,860 --> 00:00:28,860\nFirst',
      '2\n00:00:28,860 --> 00:00:28,860\nSecond',
      '3\n00:00:29,500 --> 00:00:30,000\nThird',
      '4\n00:00:30,000 --> 00:00:30,000\nLast',
    ].join('\n\n');
    expect(parseSrt(srt)).toEqual([
      { start: 28.86, end: 29.5, text: 'First' },
      { start: 28.86, end: 29.5, text: 'Second' },
      { start: 29.5, end: 30, text: 'Third' },
      { start: 30, end: 31, text: 'Last' },
    ]);
  });
});

describe('backend ZIP', () => {
  test('extracts the instrumental and prefers vocals.srt from nested paths', async () => {
    const zip = new JSZip();
    zip.file('stems/no_vocals.mp3', 'audio');
    zip.file('stems/vocals.mp3', 'vocals');
    zip.file('stems/vocals.srt', 'subtitle');
    zip.file('other.srt', 'other subtitle');
    const result = await extractKaraokeFiles(await zip.generateAsync({ type: 'arraybuffer' }));
    expect(result.audio.size).toBe(5);
    expect(result.subtitles).toBe('subtitle');
    expect(result.subtitleName).toBe('vocals.srt');
  });

  test('keeps support for a single differently named SRT and rejects ambiguous subtitles', async () => {
    const zip = new JSZip();
    zip.file('no_vocals.mp3', 'audio');
    zip.file('lyrics.srt', 'subtitle');
    expect((await extractKaraokeFiles(await zip.generateAsync({ type: 'arraybuffer' }))).subtitles).toBe('subtitle');
    zip.file('other.srt', 'other subtitle');
    await expect(extractKaraokeFiles(await zip.generateAsync({ type: 'arraybuffer' }))).rejects.toThrow('ambiguous');
  });

  test('accepts a stems-only response and rejects missing instrumental', async () => {
    const zip = new JSZip();
    zip.file('no_vocals.mp3', 'audio');
    expect((await extractKaraokeFiles(await zip.generateAsync({ type: 'arraybuffer' }))).subtitles).toBeNull();
    zip.remove('no_vocals.mp3');
    zip.file('vocals.mp3', 'audio');
    await expect(extractKaraokeFiles(await zip.generateAsync({ type: 'arraybuffer' }))).rejects.toThrow(
      'no_vocals.mp3',
    );
  });
});
