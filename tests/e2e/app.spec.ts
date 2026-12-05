import { expect, test } from '@playwright/test';
import JSZip from 'jszip';

function silentWav(): Buffer {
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
  return wav;
}

for (const viewport of [
  { width: 375, height: 667 },
  { width: 390, height: 844 },
  { width: 667, height: 375 },
  { width: 1280, height: 720 },
]) {
  test(`fits the viewport before and after loading a track (${viewport.width}x${viewport.height})`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    const zip = new JSZip();
    zip.file('no_vocals.mp3', silentWav());
    zip.file('vocals.srt', '1\n00:00:01,000 --> 00:00:02,000\nSing along');
    const body = await zip.generateAsync({ type: 'nodebuffer' });
    await page.route('**/separate', (route) => route.fulfill({ status: 200, contentType: 'application/zip', body }));
    await page.goto('/');

    async function expectViewportFit() {
      const dimensions = await page.locator('ion-content').evaluate(async (element) => {
        const content = element as HTMLElement & { getScrollElement: () => Promise<HTMLElement> };
        const scroll = await content.getScrollElement();
        return {
          height: scroll.clientHeight,
          scrollHeight: scroll.scrollHeight,
          width: scroll.clientWidth,
          scrollWidth: scroll.scrollWidth,
        };
      });
      expect(dimensions.scrollHeight).toBeLessThanOrEqual(dimensions.height + 1);
      expect(dimensions.scrollWidth).toBeLessThanOrEqual(dimensions.width + 1);
    }

    await expect(page.getByRole('button', { name: 'Create karaoke track' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Create karaoke track' })).toBeInViewport({ ratio: 1 });
    await expectViewportFit();
    await page.getByLabel('VIDEO URL').fill('https://youtube.com/watch?v=test');
    await page.getByRole('button', { name: 'Create karaoke track' }).click();
    await expect(page.getByText('Saved on this device.')).toBeVisible();
    await expect(page.locator('audio')).toBeVisible();
    await expect(page.getByText('Change SRT')).toBeVisible();
    await expect(page.locator('audio')).toBeInViewport({ ratio: 1 });
    await expect(page.getByText('Change SRT')).toBeInViewport({ ratio: 1 });
    await expect(page.locator('.current-lyric')).toBeInViewport({ ratio: 1 });
    await expectViewportFit();

    await page.locator('audio').evaluate((audio: HTMLAudioElement) => {
      audio.loop = true;
      return audio.play();
    });
    const expand = page.getByRole('button', { name: 'Choose song' });
    await expect(expand).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByLabel('VIDEO URL')).toBeHidden();
    await expect(page.locator('audio')).toBeInViewport({ ratio: 1 });
    await expect(page.getByText('Change SRT')).toBeInViewport({ ratio: 1 });
    await expectViewportFit();
    const stageHeight = await page.locator('.stage').evaluate((element) => element.getBoundingClientRect().height);
    const setupHeight = await page.locator('.setup').evaluate((element) => element.getBoundingClientRect().height);
    expect(stageHeight).toBeGreaterThan(setupHeight);
    await expand.click();
    const collapse = page.getByRole('button', { name: 'Collapse' });
    await expect(collapse).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByLabel('VIDEO URL')).toBeVisible();
    expect(await page.locator('audio').evaluate((audio: HTMLAudioElement) => audio.paused)).toBe(false);
    await collapse.click();
    await expect(page.getByLabel('VIDEO URL')).toBeHidden();
  });
}

test('keeps player controls visible when subtitle text exceeds the lyrics area', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const zip = new JSZip();
  zip.file('no_vocals.mp3', silentWav());
  zip.file('vocals.srt', `1\n00:00:01,000 --> 00:00:02,000\n${Array(30).fill('A long line of lyrics').join('\n')}`);
  const body = await zip.generateAsync({ type: 'nodebuffer' });
  await page.route('**/separate', (route) => route.fulfill({ status: 200, contentType: 'application/zip', body }));
  await page.goto('/');
  await page.getByLabel('VIDEO URL').fill('https://youtube.com/watch?v=test');
  await page.getByRole('button', { name: 'Create karaoke track' }).click();
  await expect(page.getByText('Saved on this device.')).toBeVisible();
  await expect(page.locator('audio')).toBeInViewport({ ratio: 1 });
  await expect(page.getByText('Change SRT')).toBeInViewport({ ratio: 1 });
  const lyrics = page.locator('.lyrics');
  const overflow = await lyrics.evaluate((element) => ({
    height: element.clientHeight,
    scrollHeight: element.scrollHeight,
  }));
  expect(overflow.scrollHeight).toBeGreaterThan(overflow.height);
});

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
    expect(route.request().postDataJSON()).toEqual({ url: 'https://youtube.com/watch?v=test', model: 'whisperx' });
    await route.fulfill({ status: 200, contentType: 'application/zip', body });
  });
  await page.goto('/');
  await page.getByLabel('VIDEO URL').fill('https://youtube.com/watch?v=test');
  await page.getByRole('button', { name: 'Create karaoke track' }).click();
  await expect(page.getByText('vocals.srt')).toBeVisible();
  await expect(page.getByLabel('Lyrics begin in')).toHaveText('1');
  await expect(page.locator('.current-lyric')).toHaveText('First line');
  await expect(page.locator('.next-lyric')).toHaveText('Second line');
  await page.locator('audio').evaluate((audio: HTMLAudioElement) => {
    Object.defineProperty(audio, 'currentTime', { configurable: true, value: 1.5 });
    audio.dispatchEvent(new Event('seeked'));
  });
  await expect(page.locator('.current-lyric')).toHaveText('First line');
  await expect(page.locator('.current-lyric .lyric-active')).toHaveText('First line');
  await page.locator('audio').evaluate((audio: HTMLAudioElement) => {
    Object.defineProperty(audio, 'currentTime', { configurable: true, value: 3.5 });
    audio.dispatchEvent(new Event('seeked'));
  });
  await expect(page.locator('.current-lyric')).toHaveText('Second line');
});

test('shows upcoming grouped words and a countdown after a long vocal break', async ({ page }) => {
  const zip = new JSZip();
  zip.file('no_vocals.mp3', 'fake audio');
  zip.file(
    'vocals.srt',
    '1\n00:00:04,000 --> 00:00:05,000\nHello\n\n2\n00:00:05,000 --> 00:00:06,000\nthere.\n\n3\n00:00:12,000 --> 00:00:13,000\nSing\n\n4\n00:00:13,000 --> 00:00:14,000\nagain.',
  );
  await page.route('**/separate', async (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/zip',
      body: await zip.generateAsync({ type: 'nodebuffer' }),
    }),
  );
  await page.goto('/');
  await page.getByLabel('VIDEO URL').fill('https://youtube.com/watch?v=test');
  await page.getByRole('button', { name: 'Create karaoke track' }).click();
  await expect(page.locator('.current-lyric')).toHaveText('Hello there.');
  await expect(page.locator('.next-lyric')).toHaveText('Sing again.');
  await expect(page.locator('.current-lyric .lyric-upcoming')).toHaveCount(2);
  await page.locator('audio').evaluate((audio: HTMLAudioElement) => {
    Object.defineProperty(audio, 'currentTime', { configurable: true, value: 4.5 });
    audio.dispatchEvent(new Event('timeupdate'));
  });
  await expect(page.locator('.current-lyric .lyric-active')).toHaveText('Hello');
  await expect(page.locator('.current-lyric .lyric-upcoming')).toHaveText('there.');
  expect(
    await page.locator('.current-lyric .lyric-active').evaluate((element) => getComputedStyle(element).fontWeight),
  ).toBe('700');
  expect(
    Number(
      await page.locator('.current-lyric .lyric-upcoming').evaluate((element) => getComputedStyle(element).opacity),
    ),
  ).toBeLessThan(1);
  await page.locator('audio').evaluate((audio: HTMLAudioElement) => {
    Object.defineProperty(audio, 'currentTime', { configurable: true, value: 5.5 });
    audio.dispatchEvent(new Event('timeupdate'));
  });
  await expect(page.locator('.current-lyric .lyric-sung')).toHaveText('Hello');
  await expect(page.locator('.current-lyric .lyric-active')).toHaveText('there.');
  expect(
    await page.locator('.current-lyric .lyric-sung').evaluate((element) => getComputedStyle(element).fontWeight),
  ).toBe('400');
  await page.locator('audio').evaluate((audio: HTMLAudioElement) => {
    Object.defineProperty(audio, 'currentTime', { configurable: true, value: 4.5 });
    audio.dispatchEvent(new Event('seeked'));
  });
  await expect(page.locator('.current-lyric .lyric-active')).toHaveText('Hello');
  await expect(page.locator('.current-lyric .lyric-upcoming')).toHaveText('there.');
  await page.locator('audio').evaluate((audio: HTMLAudioElement) => {
    Object.defineProperty(audio, 'currentTime', { configurable: true, value: 9.5 });
    audio.dispatchEvent(new Event('seeked'));
  });
  await expect(page.getByLabel('Lyrics begin in')).toHaveText('3');
  await expect(page.locator('.current-lyric')).toHaveText('Sing again.');
  await page.locator('audio').evaluate((audio: HTMLAudioElement) => {
    Object.defineProperty(audio, 'currentTime', { configurable: true, value: 12.5 });
    audio.dispatchEvent(new Event('seeked'));
  });
  await expect(page.getByLabel('Lyrics begin in')).toHaveCount(0);
});

test('uses prepared lyric line breaks and fits the prioritized window as space changes', async ({ page }) => {
  const zip = new JSZip();
  zip.file('no_vocals.mp3', silentWav());
  zip.file(
    'vocals.srt',
    ['one', 'two', 'three', 'four', 'five', 'six', 'seven']
      .map((word, i) => `${i + 1}\n00:00:0${i + 1},000 --> 00:00:0${i + 2},000\n${word}`)
      .join('\n\n'),
  );
  await page.route('**/separate', async (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/zip',
      body: await zip.generateAsync({ type: 'nodebuffer' }),
    }),
  );
  await page.goto('/');
  await page.getByLabel('VIDEO URL').fill('https://youtube.com/watch?v=lines');
  await page.getByText('Lyrics and speech recognition options').click();
  await page.getByLabel('LYRICS', { exact: true }).fill('one\ntwo\nthree\nfour\nfive\nsix\nseven');
  await page.getByRole('button', { name: 'Create karaoke track' }).click();
  await expect(page.getByText('Saved on this device.')).toBeVisible();
  await page.locator('audio').evaluate((audio: HTMLAudioElement) => {
    Object.defineProperty(audio, 'currentTime', { configurable: true, value: 4.5 });
    audio.dispatchEvent(new Event('seeked'));
  });
  const lyrics = page.locator('.lyrics');
  const visible = lyrics.locator(':scope > .lyric-window .lyric-line');
  for (const [option, expected] of [
    [0, ['four']],
    [1, ['four', 'five']],
    [2, ['three', 'four', 'five']],
    [3, ['three', 'four', 'five', 'six']],
    [4, ['two', 'three', 'four', 'five', 'six']],
  ] as const) {
    await lyrics.evaluate((element, index) => {
      const measurement = element.querySelectorAll('.lyric-measurements > .lyric-window')[index];
      const style = getComputedStyle(element);
      const height =
        measurement.getBoundingClientRect().height + parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
      (element as HTMLElement).style.flex = `0 0 ${Math.ceil(height)}px`;
    }, option);
    await expect(visible).toHaveText([...expected]);
    expect(await lyrics.evaluate((element) => element.scrollHeight <= element.clientHeight + 1)).toBe(true);
  }
  await page.getByLabel('LYRICS', { exact: true }).fill('edited\ntext');
  await expect(visible).toHaveText(['two', 'three', 'four', 'five', 'six']);
});

test('surfaces backend errors', async ({ page }) => {
  await page.route('**/separate', (route) => route.fulfill({ status: 400, json: { detail: 'Download failed' } }));
  await page.goto('/');
  await page.getByLabel('VIDEO URL').fill('https://youtube.com/watch?v=test');
  await page.getByRole('button', { name: 'Create karaoke track' }).click();
  await expect(page.getByRole('alert')).toHaveText('Download failed');
});

test('plays a stems-only response with an uploaded SRT', async ({ page }) => {
  const zip = new JSZip();
  zip.file('no_vocals.mp3', silentWav());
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

test('caches two songs across reloads, evicts the least recently used, and allows reprocessing', async ({ page }) => {
  const zip = new JSZip();
  zip.file('no_vocals.mp3', 'fake audio');
  zip.file('vocals.srt', '1\n00:00:01,000 --> 00:00:02,000\nCached lyrics');
  const body = await zip.generateAsync({ type: 'nodebuffer' });
  const requests: string[] = [];
  await page.route('**/separate', async (route) => {
    requests.push(route.request().postDataJSON().url);
    await route.fulfill({ status: 200, contentType: 'application/zip', body });
  });
  await page.goto('/');
  const input = page.getByLabel('VIDEO URL');
  const prepare = page.getByRole('button', { name: 'Create karaoke track' });
  const a = 'https://youtube.com/watch?v=a';
  const b = 'https://youtube.com/watch?v=b';
  const c = 'https://youtube.com/watch?v=c';

  await input.fill(a);
  await prepare.click();
  await expect(page.getByText('Saved on this device.')).toBeVisible();
  await input.fill(b);
  await prepare.click();
  await expect(page.getByText('Saved on this device.')).toBeVisible();
  await page.reload();
  await input.fill(a);
  await prepare.click();
  await expect(page.getByText('Loaded from this device.')).toBeVisible();
  await expect(page.locator('.current-lyric')).toHaveText('Cached lyrics');
  expect(requests).toEqual([a, b]);
  await input.fill(c);
  await prepare.click();
  await expect(page.getByText('Saved on this device.')).toBeVisible();
  await input.fill(b);
  await prepare.click();
  await expect(page.getByText('Saved on this device.')).toBeVisible();
  expect(requests).toEqual([a, b, c, b]);
  await page.getByRole('button', { name: 'Reprocess track' }).click();
  await expect(page.getByText('Saved on this device.')).toBeVisible();
  expect(requests).toEqual([a, b, c, b, b]);
});

test('sends optional lyrics and reuses only the matching cached version', async ({ page }) => {
  const zip = new JSZip();
  zip.file('no_vocals.mp3', silentWav());
  zip.file('vocals.srt', '1\n00:00:01,000 --> 00:00:02,000\nAligned text');
  const body = await zip.generateAsync({ type: 'nodebuffer' });
  const requests: { url: string; lyrics?: string; model: string }[] = [];
  await page.route('**/separate', async (route) => {
    const request = route.request().postDataJSON();
    requests.push(request);
    if (request.lyrics === 'Unmatched words') {
      await route.fulfill({ status: 422, json: { detail: 'Could not align lyrics.' } });
    } else {
      await route.fulfill({ status: 200, contentType: 'application/zip', body });
    }
  });
  await page.goto('/');
  const url = 'https://youtube.com/watch?v=test';
  await page.getByLabel('VIDEO URL').fill(url);
  const prepare = page.getByRole('button', { name: 'Create karaoke track' });
  await prepare.click();
  await expect(page.getByText('Saved on this device.')).toBeVisible();
  expect(requests).toEqual([{ url, model: 'whisperx' }]);
  await page.getByText('Lyrics and speech recognition options').click();
  const lyrics = page.getByLabel('LYRICS', { exact: true });
  const supplied = 'First line\nSecond line';
  await lyrics.fill(supplied);
  await prepare.click();
  await expect(page.getByText('Saved on this device.')).toBeVisible();
  expect(requests).toEqual([
    { url, model: 'whisperx' },
    { url, lyrics: supplied, model: 'whisperx' },
  ]);
  await prepare.click();
  await expect(page.getByText('Loaded from this device.')).toBeVisible();
  expect(requests).toHaveLength(2);
  await lyrics.fill('Unmatched words');
  await prepare.click();
  await expect(page.getByRole('alert')).toHaveText('Could not align lyrics.');
  await lyrics.fill(supplied);
  await prepare.click();
  await expect(page.getByText('Loaded from this device.')).toBeVisible();
  expect(requests).toHaveLength(3);
  await page.reload();
  await page.getByLabel('VIDEO URL').fill(url);
  await page.getByText('Lyrics and speech recognition options').click();
  await lyrics.fill(supplied);
  await prepare.click();
  await expect(page.getByText('Loaded from this device.')).toBeVisible();
  expect(requests).toHaveLength(3);
  await lyrics.fill('');
  await prepare.click();
  await expect(page.getByText('Saved on this device.')).toBeVisible();
  expect(requests).toEqual([
    { url, model: 'whisperx' },
    { url, lyrics: supplied, model: 'whisperx' },
    { url, lyrics: 'Unmatched words', model: 'whisperx' },
    { url, model: 'whisperx' },
  ]);
});

test('switches recognition models without reusing a different model’s cached track', async ({ page }) => {
  const zip = new JSZip();
  zip.file('no_vocals.mp3', silentWav());
  const body = await zip.generateAsync({ type: 'nodebuffer' });
  const requests: { url: string; lyrics?: string; model: string }[] = [];
  await page.route('**/separate', async (route) => {
    requests.push(route.request().postDataJSON());
    await route.fulfill({ status: 200, contentType: 'application/zip', body });
  });
  await page.goto('/');
  const url = 'https://youtube.com/watch?v=model';
  await page.getByLabel('VIDEO URL').fill(url);
  await page.getByText('Lyrics and speech recognition options').click();
  await page.getByLabel('LYRICS', { exact: true }).fill('Some lyrics');
  const prepare = page.getByRole('button', { name: 'Create karaoke track' });
  await prepare.click();
  await expect(page.getByText('Saved on this device.')).toBeVisible();
  const model = page.getByLabel('MODEL', { exact: true });
  await model.selectOption('qwen');
  await prepare.click();
  await expect(page.getByText('Saved on this device.')).toBeVisible();
  await prepare.click();
  await expect(page.getByText('Loaded from this device.')).toBeVisible();
  await page.getByRole('button', { name: 'Reprocess track' }).click();
  await expect(page.getByText('Saved on this device.')).toBeVisible();
  await model.selectOption('whisperx');
  await prepare.click();
  await expect(page.getByText('Saved on this device.')).toBeVisible();
  expect(requests).toEqual([
    { url, lyrics: 'Some lyrics', model: 'whisperx' },
    { url, lyrics: 'Some lyrics', model: 'qwen' },
    { url, lyrics: 'Some lyrics', model: 'qwen' },
    { url, lyrics: 'Some lyrics', model: 'whisperx' },
  ]);
});

test('sends the selected language and caches only matching languages', async ({ page }) => {
  const zip = new JSZip();
  zip.file('no_vocals.mp3', silentWav());
  const body = await zip.generateAsync({ type: 'nodebuffer' });
  const requests: { url: string; model: string; language?: string; lyrics?: string }[] = [];
  await page.route('**/separate', async (route) => {
    requests.push(route.request().postDataJSON());
    await route.fulfill({ status: 200, contentType: 'application/zip', body });
  });
  await page.goto('/');
  const url = 'https://youtube.com/watch?v=language';
  await page.getByLabel('VIDEO URL').fill(url);
  await page.getByText('Lyrics and speech recognition options').click();
  await page.getByLabel('LYRICS', { exact: true }).fill('Olá');
  const prepare = page.getByRole('button', { name: 'Create karaoke track' });
  await prepare.click();
  await expect(page.getByText('Saved on this device.')).toBeVisible();
  const language = page.getByLabel('LANGUAGE', { exact: true });
  await language.selectOption('pt');
  await prepare.click();
  await expect(page.getByText('Saved on this device.')).toBeVisible();
  await prepare.click();
  await expect(page.getByText('Loaded from this device.')).toBeVisible();
  await page.getByRole('button', { name: 'Reprocess track' }).click();
  await expect(page.getByText('Saved on this device.')).toBeVisible();
  await language.selectOption('');
  await prepare.click();
  await expect(page.getByText('Saved on this device.')).toBeVisible();
  expect(requests).toEqual([
    { url, model: 'whisperx', lyrics: 'Olá' },
    { url, model: 'whisperx', lyrics: 'Olá', language: 'pt' },
    { url, model: 'whisperx', lyrics: 'Olá', language: 'pt' },
    { url, model: 'whisperx', lyrics: 'Olá' },
  ]);
});

test('prevents unsupported language and model combinations', async ({ page }) => {
  const zip = new JSZip();
  zip.file('no_vocals.mp3', silentWav());
  const body = await zip.generateAsync({ type: 'nodebuffer' });
  const requests: { model: string; language?: string }[] = [];
  await page.route('**/separate', async (route) => {
    requests.push(route.request().postDataJSON());
    await route.fulfill({ status: 200, contentType: 'application/zip', body });
  });
  await page.goto('/');
  await page.getByLabel('VIDEO URL').fill('https://youtube.com/watch?v=languages');
  await page.getByText('Lyrics and speech recognition options').click();
  const language = page.getByLabel('LANGUAGE', { exact: true });
  const model = page.getByLabel('MODEL', { exact: true });
  await expect(language.locator('option[value="yue"]')).toBeDisabled();
  await language.selectOption('ar');
  await model.selectOption('qwen');
  await expect(language.locator('option[value="ar"]')).toBeDisabled();
  await page.getByRole('button', { name: 'Create karaoke track' }).click();
  await expect(page.getByRole('alert')).toHaveText('Choose a language supported by the selected model.');
  expect(requests).toHaveLength(0);
  await language.selectOption('yue');
  await page.getByRole('button', { name: 'Create karaoke track' }).click();
  await expect(page.getByText('Saved on this device.')).toBeVisible();
  expect(requests).toEqual([{ url: 'https://youtube.com/watch?v=languages', model: 'qwen', language: 'yue' }]);
});

test('validates lyrics without rejecting the 10,000-character limit', async ({ page }) => {
  const zip = new JSZip();
  zip.file('no_vocals.mp3', silentWav());
  const body = await zip.generateAsync({ type: 'nodebuffer' });
  const requests: { lyrics?: string }[] = [];
  await page.route('**/separate', async (route) => {
    requests.push(route.request().postDataJSON());
    await route.fulfill({ status: 200, contentType: 'application/zip', body });
  });
  await page.goto('/');
  await page.getByLabel('VIDEO URL').fill('https://youtube.com/watch?v=test');
  await page.getByText('Lyrics and speech recognition options').click();
  const lyrics = page.getByLabel('LYRICS', { exact: true });
  const prepare = page.getByRole('button', { name: 'Create karaoke track' });
  await lyrics.fill('  \n ');
  await prepare.click();
  await expect(page.getByRole('alert')).toHaveText('Lyrics cannot contain only whitespace.');
  await lyrics.fill('a'.repeat(10001));
  await prepare.click();
  await expect(page.getByRole('alert')).toHaveText('Lyrics must be 10,000 characters or fewer.');
  expect(requests).toHaveLength(0);
  const maximum = '😀'.repeat(10000);
  await lyrics.fill(maximum);
  await expect(page.getByText('10000 / 10,000 characters')).toBeVisible();
  await prepare.click();
  await expect(page.getByText('Saved on this device.')).toBeVisible();
  expect(requests).toEqual([{ url: 'https://youtube.com/watch?v=test', lyrics: maximum, model: 'whisperx' }]);
});

test('reuses old cached songs when no alignment lyrics are supplied', async ({ page }) => {
  await page.goto('/');
  const url = 'https://youtube.com/watch?v=old';
  await page.evaluate(
    async ({ url, wav }) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open('echo-song-cache', 1);
        request.onupgradeneeded = () => request.result.createObjectStore('songs', { keyPath: 'url' });
        request.onerror = () => reject(request.error);
        request.onsuccess = () => resolve(request.result);
      });
      await new Promise<void>((resolve, reject) => {
        const transaction = db.transaction('songs', 'readwrite');
        transaction.objectStore('songs').put({
          url,
          audio: new Blob([new Uint8Array(wav)], { type: 'audio/mpeg' }),
          subtitles: '1\n00:00:01,000 --> 00:00:02,000\nOld cached lyrics',
          subtitleName: 'vocals.srt',
          lastUsed: 1,
        });
        transaction.oncomplete = () => resolve();
        transaction.onabort = () => reject(transaction.error);
      });
      db.close();
    },
    { url, wav: Array.from(silentWav()) },
  );
  let requests = 0;
  const zip = new JSZip();
  zip.file('no_vocals.mp3', silentWav());
  const body = await zip.generateAsync({ type: 'nodebuffer' });
  await page.route('**/separate', (route) => {
    requests++;
    expect(route.request().postDataJSON()).toEqual({ url, model: 'qwen' });
    return route.fulfill({ status: 200, contentType: 'application/zip', body });
  });
  await page.getByLabel('VIDEO URL').fill(url);
  await page.getByRole('button', { name: 'Create karaoke track' }).click();
  await expect(page.getByText('Loaded from this device.')).toBeVisible();
  await expect(page.locator('.current-lyric')).toHaveText('Old cached lyrics');
  expect(requests).toBe(0);
  await page.getByText('Lyrics and speech recognition options').click();
  await page.getByLabel('MODEL', { exact: true }).selectOption('qwen');
  await page.getByRole('button', { name: 'Create karaoke track' }).click();
  await expect(page.getByText('Saved on this device.')).toBeVisible();
  expect(requests).toBe(1);
});

test('plays the response and reports when browser storage is unavailable', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(indexedDB, 'open', {
      value: () => {
        throw new DOMException('Storage is unavailable', 'SecurityError');
      },
    });
  });
  const zip = new JSZip();
  zip.file('no_vocals.mp3', 'fake audio');
  const body = await zip.generateAsync({ type: 'nodebuffer' });
  await page.route('**/separate', (route) => route.fulfill({ status: 200, contentType: 'application/zip', body }));
  await page.goto('/');
  await page.getByLabel('VIDEO URL').fill('https://youtube.com/watch?v=test');
  await page.getByRole('button', { name: 'Create karaoke track' }).click();
  await expect(page.getByText('The track is ready, but could not be saved to the local song cache.')).toBeVisible();
  await expect(page.locator('audio')).toHaveCount(1);
});
