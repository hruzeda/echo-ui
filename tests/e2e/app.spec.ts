import { expect, test } from '@playwright/test';
import JSZip from 'jszip';

test('prepares a track and follows subtitles when seeking', async ({ page }) => {
  const zip = new JSZip();
  zip.file('no_vocals.mp3', 'fake audio');
  zip.file('vocals.mp3', 'vocals');
  zip.file(
    'vocals.srt',
    '1\n00:00:01,000 --> 00:00:01,000\nFirst line\n\n2\n00:00:03,000 --> 00:00:04,000\nSecond line',
  );
  const body = await zip.generateAsync({ type: 'nodebuffer' });
  await page.route('**/separate', async (route) => {
    expect(route.request().postDataJSON()).toEqual({ url: 'https://youtube.com/watch?v=test' });
    await route.fulfill({ status: 200, contentType: 'application/zip', body });
  });
  await page.goto('/');
  await page.getByLabel('VIDEO URL').fill('https://youtube.com/watch?v=test');
  await page.getByRole('button', { name: 'Create karaoke track' }).click();
  await expect(page.getByText('vocals.srt')).toBeVisible();
  await expect(page.getByText('Listen for your cue...')).toBeVisible();
  await page.locator('audio').evaluate((audio: HTMLAudioElement) => {
    Object.defineProperty(audio, 'currentTime', { configurable: true, value: 1.5 });
    audio.dispatchEvent(new Event('seeked'));
  });
  await expect(page.locator('.current-lyric')).toHaveText('First line');
  await page.locator('audio').evaluate((audio: HTMLAudioElement) => {
    Object.defineProperty(audio, 'currentTime', { configurable: true, value: 3.5 });
    audio.dispatchEvent(new Event('seeked'));
  });
  await expect(page.locator('.current-lyric')).toHaveText('Second line');
});

test('surfaces backend errors', async ({ page }) => {
  await page.route('**/separate', (route) => route.fulfill({ status: 400, json: { detail: 'Download failed' } }));
  await page.goto('/');
  await page.getByLabel('VIDEO URL').fill('https://youtube.com/watch?v=test');
  await page.getByRole('button', { name: 'Create karaoke track' }).click();
  await expect(page.getByRole('alert')).toHaveText('Download failed');
});

test('plays a stems-only response with an uploaded SRT', async ({ page }) => {
  const sampleRate = 8000;
  const samples = sampleRate * 2;
  const wav = Buffer.alloc(44 + samples * 2);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(sampleRate, 24);
  wav.writeUInt32LE(sampleRate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(samples * 2, 40);
  const zip = new JSZip();
  zip.file('no_vocals.mp3', wav);
  const body = await zip.generateAsync({ type: 'nodebuffer' });
  await page.route('**/separate', (route) => route.fulfill({ status: 200, contentType: 'application/zip', body }));
  await page.goto('/');
  await page.getByLabel('VIDEO URL').fill('https://youtube.com/watch?v=test');
  await page.getByRole('button', { name: 'Create karaoke track' }).click();
  await expect(page.getByText('No subtitles returned. Add an SRT file to see lyrics.')).toBeVisible();
  await page.locator('#subtitle-file').setInputFiles({
    name: 'song.srt',
    mimeType: 'text/plain',
    buffer: Buffer.from('1\n00:00:00,100 --> 00:00:01,500\nSing along'),
  });
  await expect(page.getByText('song.srt')).toBeVisible();
  await page.locator('audio').evaluate((audio: HTMLAudioElement) => audio.play());
  await expect(page.locator('.current-lyric')).toHaveText('Sing along');
});
