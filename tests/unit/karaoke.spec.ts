import JSZip from 'jszip';
import { describe, expect, test } from 'vitest';

import { extractKaraokeFiles, getCuePhase, getLyricDisplay, groupLyricLines, parseSrt } from '@/karaoke';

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
      { start: 28.86, end: 29.5, sourceEnd: 28.86, text: 'First' },
      { start: 28.86, end: 29.5, sourceEnd: 28.86, text: 'Second' },
      { start: 29.5, end: 30, text: 'Third' },
      { start: 30, end: 31, sourceEnd: 30, text: 'Last' },
    ]);
  });
});

describe('karaoke display', () => {
  test('groups word cues into lines, preserves subtitle lines and splits at pauses', () => {
    const cues = [
      ...'one two three four five six seven eight nine'.split(' ').map((text, index) => ({
        start: index,
        end: index + 0.5,
        text,
      })),
      { start: 9, end: 10, text: 'A complete line\nand another' },
      { start: 11, end: 12, text: 'hello' },
      { start: 18, end: 19, text: 'again!' },
    ];
    expect(groupLyricLines(cues).map((line) => line.text)).toEqual([
      'one two three four five six seven eight',
      'nine',
      'A complete line\nand another',
      'hello',
      'again!',
    ]);
    const lines = groupLyricLines(cues);
    expect(lines[0].cues).toEqual(cues.slice(0, 8));
    expect(lines[2].cues).toEqual([cues[9]]);
  });

  test('uses supplied line breaks for matching cues, including omitted words and punctuation differences', () => {
    const cues = [
      { start: 1, end: 2, text: 'cause' },
      { start: 2, end: 3, text: 'I' },
      { start: 3, end: 4, text: 'sing' },
      { start: 4, end: 5, text: 'again' },
    ];
    const lines = groupLyricLines(cues, "'Cause I\nreally sing\nagain");
    expect(lines.map((line) => line.text)).toEqual(['cause I', 'sing', 'again']);
    expect(lines.flatMap((line) => line.cues)).toEqual(cues);
  });

  test('falls back to subtitle grouping when supplied lyrics cannot be mapped safely', () => {
    const cues = [
      { start: 1, end: 2, text: 'First line' },
      { start: 2, end: 3, text: 'next' },
    ];
    expect(groupLyricLines(cues, 'First\nline next')).toEqual(groupLyricLines(cues));
    expect(groupLyricLines(cues, 'Different lyrics\nentirely')).toEqual(groupLyricLines(cues));
  });

  test('tracks each cue through its timing boundaries, including estimated and overlapping cues', () => {
    const cues = parseSrt(
      '1\n00:00:01,000 --> 00:00:01,000\nHello\n\n2\n00:00:02,000 --> 00:00:03,000\nthere\n\n3\n00:00:02,500 --> 00:00:04,000\nfriend',
    );
    expect(cues.map((cue) => getCuePhase(cue, 0))).toEqual(['upcoming', 'upcoming', 'upcoming']);
    expect(cues.map((cue) => getCuePhase(cue, 1))).toEqual(['active', 'upcoming', 'upcoming']);
    expect(cues.map((cue) => getCuePhase(cue, 2.5))).toEqual(['sung', 'active', 'active']);
    expect(cues.map((cue) => getCuePhase(cue, 3))).toEqual(['sung', 'sung', 'active']);
  });

  test('counts down before the first cue and after vocal gaps strictly longer than five seconds', () => {
    const cues = [
      { start: 5, end: 6, text: 'First line' },
      { start: 11, end: 12, text: 'Second line' },
      { start: 18, end: 19, text: 'Third line' },
    ];
    const lines = groupLyricLines(cues);
    expect(getLyricDisplay(cues, lines, 1).countdown).toBeUndefined();
    expect(getLyricDisplay(cues, lines, 2).countdown).toBe(3);
    expect(getLyricDisplay(cues, lines, 4.1).countdown).toBe(1);
    expect(getLyricDisplay(cues, lines, 5).countdown).toBeUndefined();
    expect(getLyricDisplay(cues, lines, 9).countdown).toBeUndefined();
    expect(getLyricDisplay(cues, lines, 14).countdown).toBeUndefined();
    expect(getLyricDisplay(cues, lines, 15).countdown).toBe(3);
    expect(getLyricDisplay(cues, lines, 15).current?.text).toBe('Third line');
    expect(getLyricDisplay(cues, lines, 19).current).toBeUndefined();
  });

  test('uses the original timing of zero-duration cues and handles overlapping vocals', () => {
    const cues = parseSrt(
      '1\n00:00:01,000 --> 00:00:01,000\nHello\n\n2\n00:00:10,000 --> 00:00:14,000\nLong line\n\n3\n00:00:11,000 --> 00:00:12,000\nShort line\n\n4\n00:00:19,000 --> 00:00:20,000\nNext line',
    );
    const lines = groupLyricLines(cues);
    expect(getLyricDisplay(cues, lines, 7).countdown).toBe(3);
    expect(getLyricDisplay(cues, lines, 16).countdown).toBeUndefined();
  });

  test('keeps the upcoming cue on its supplied line during a long pause within that line', () => {
    const cues = [
      { start: 1, end: 2, text: 'sing' },
      { start: 10, end: 11, text: 'again' },
      { start: 12, end: 13, text: 'next' },
    ];
    const lines = groupLyricLines(cues, 'sing again\nnext');
    expect(getLyricDisplay(cues, lines, 7).current?.text).toBe('sing again');
    expect(getLyricDisplay(cues, lines, 7).countdown).toBe(3);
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
