<script setup lang="ts">
import { IonContent, IonPage } from '@ionic/vue';
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import {
  extractKaraokeFiles,
  getCuePhase,
  getLyricDisplay,
  groupLyricLines,
  parseSrt,
  type KaraokeFiles,
  type SubtitleCue,
} from '@/karaoke';
import { cacheSong, getCachedSong } from '@/songCache';

const videoUrl = ref('');
const lyrics = ref('');
const loading = ref(false);
const error = ref('');
const subtitleError = ref('');
const audioUrl = ref('');
const cues = ref<SubtitleCue[]>([]);
const currentTime = ref(0);
const subtitleName = ref('');
const cacheNotice = ref('');
const preparedUrl = ref('');
const setupCollapsed = ref(false);
const preparedLyrics = ref<string | null>(null);
const lyricsContainer = ref<HTMLElement | null>(null);
const lyricMeasurements = ref<HTMLElement | null>(null);
const visibleOption = ref(0);
let request: AbortController | undefined;
let lyricObserver: ResizeObserver | undefined;

const lyricLines = computed(() => groupLyricLines(cues.value, preparedLyrics.value));
const lyricDisplay = computed(() => getLyricDisplay(cues.value, lyricLines.value, currentTime.value));
const lyricsLength = computed(() => Array.from(lyrics.value).length);
const lineOptions = computed(() => {
  const index = lyricDisplay.value.index;
  return [[0], [0, 1], [-1, 0, 1], [-1, 0, 1, 2], [-2, -1, 0, 1, 2]].map((offsets) =>
    offsets
      .map((offset) => ({ line: lyricLines.value[index + offset], offset }))
      .filter((entry) => lyricDisplay.value.current && entry.line !== undefined),
  );
});

function measureLyrics() {
  const container = lyricsContainer.value;
  const measurements = lyricMeasurements.value;
  if (!container || !measurements) return;
  const style = getComputedStyle(container);
  const available = container.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
  const options = Array.from(measurements.children);
  let selected = 0;
  for (let i = 0; i < options.length; i++) {
    if (options[i].getBoundingClientRect().height <= available + 0.5) selected = i;
    else break;
  }
  visibleOption.value = selected;
}

watch(
  [lineOptions, () => lyricDisplay.value.countdown, currentTime],
  async () => {
    await nextTick();
    measureLyrics();
  },
  { flush: 'post' },
);

onMounted(() => {
  lyricObserver = new ResizeObserver(measureLyrics);
  if (lyricsContainer.value) lyricObserver.observe(lyricsContainer.value);
  lyricMeasurements.value?.querySelectorAll('.lyric-window').forEach((element) => lyricObserver?.observe(element));
});

async function prepareSong(force = false) {
  if (loading.value) return;
  const url = videoUrl.value.trim();
  const suppliedLyrics = lyrics.value || null;
  error.value = '';
  subtitleError.value = '';
  cacheNotice.value = '';
  if (suppliedLyrics && !suppliedLyrics.trim()) {
    error.value = 'Lyrics cannot contain only whitespace.';
    return;
  }
  if (suppliedLyrics && Array.from(suppliedLyrics).length > 10000) {
    error.value = 'Lyrics must be 10,000 characters or fewer.';
    return;
  }
  loading.value = true;
  request = new AbortController();

  try {
    let files: KaraokeFiles | undefined;
    if (!force) {
      try {
        files = await getCachedSong(url, suppliedLyrics);
        if (files) cacheNotice.value = 'Loaded from this device.';
      } catch {
        cacheNotice.value = 'Could not read the local song cache.';
      }
    }
    if (request.signal.aborted) return;
    const fromCache = !!files;
    if (!files) {
      const base = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');
      const response = await fetch(`${base}/separate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/zip' },
        body: JSON.stringify(suppliedLyrics === null ? { url } : { url, lyrics: suppliedLyrics }),
        signal: request.signal,
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(typeof body?.detail === 'string' ? body.detail : `Server returned ${response.status}.`);
      }
      files = await extractKaraokeFiles(await response.arrayBuffer());
    }
    if (request.signal.aborted) return;
    const parsedCues = files.subtitles !== null ? parseSrt(files.subtitles) : [];
    const newUrl = URL.createObjectURL(files.audio);
    if (audioUrl.value) URL.revokeObjectURL(audioUrl.value);
    audioUrl.value = newUrl;
    cues.value = parsedCues;
    preparedLyrics.value = suppliedLyrics;
    subtitleName.value = files.subtitleName || '';
    currentTime.value = 0;
    preparedUrl.value = url;
    if (!fromCache) {
      try {
        await cacheSong(url, suppliedLyrics, files);
        if (!cacheNotice.value) cacheNotice.value = 'Saved on this device.';
      } catch {
        cacheNotice.value = 'The track is ready, but could not be saved to the local song cache.';
      }
    }
  } catch (cause) {
    if (cause instanceof DOMException && cause.name === 'AbortError') return;
    error.value = cause instanceof Error ? cause.message : 'Could not prepare this song.';
  } finally {
    loading.value = false;
    request = undefined;
  }
}

async function loadSubtitles(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  subtitleError.value = '';
  try {
    cues.value = parseSrt(await file.text());
    preparedLyrics.value = null;
    subtitleName.value = file.name;
  } catch (cause) {
    subtitleError.value = cause instanceof Error ? cause.message : 'Could not read the subtitle file.';
  } finally {
    input.value = '';
  }
}

function updateTime(event: Event) {
  currentTime.value = (event.target as HTMLAudioElement).currentTime;
}

onBeforeUnmount(() => {
  lyricObserver?.disconnect();
  request?.abort();
  if (audioUrl.value) URL.revokeObjectURL(audioUrl.value);
});
</script>

<template>
  <ion-page>
    <ion-content :fullscreen="true">
      <div class="app-shell">
        <header class="topbar">
          <a class="brand" href="/home" aria-label="Echo home"><span class="brand-mark">♪</span> echo<span>.</span></a>
          <span class="top-label"><span class="status-dot"></span> YOUR PERSONAL KARAOKE STUDIO</span>
        </header>

        <main :class="{ 'focus-mode': setupCollapsed }">
          <section class="intro">
            <div class="eyebrow"><span></span> YOUR STAGE AWAITS</div>
            <h1>Every song has<br /><em>your voice</em> in it.</h1>
            <p>Turn a song into your next sing-along. Just add a link, and we’ll set the stage.</p>
          </section>

          <section class="workspace" :class="{ 'is-collapsed': setupCollapsed }" aria-label="Karaoke studio">
            <div class="setup">
              <div class="setup-heading">
                <div class="section-heading">
                  <span class="step-number">01</span>
                  <div>
                    <h2>Pick your song</h2>
                    <p>Start with a YouTube link</p>
                  </div>
                </div>
                <button
                  v-if="audioUrl"
                  class="collapse-button"
                  type="button"
                  aria-controls="song-form"
                  :aria-expanded="!setupCollapsed"
                  @click="setupCollapsed = !setupCollapsed"
                >
                  {{ setupCollapsed ? 'Choose song' : 'Collapse' }}
                </button>
              </div>
              <form id="song-form" v-show="!setupCollapsed" @submit.prevent="prepareSong()">
                <label for="video-url">VIDEO URL</label>
                <div class="input-wrap">
                  <span class="link-icon" aria-hidden="true">↗</span>
                  <input
                    id="video-url"
                    v-model="videoUrl"
                    type="url"
                    required
                    placeholder="https://youtube.com/watch?v=..."
                  />
                </div>
                <details class="lyrics-options">
                  <summary>Add lyrics for alignment (optional)</summary>
                  <label for="alignment-lyrics">LYRICS</label>
                  <textarea
                    id="alignment-lyrics"
                    v-model="lyrics"
                    rows="4"
                    placeholder="Paste the lyrics to improve their timing"
                    aria-describedby="lyrics-help"
                  ></textarea>
                  <p id="lyrics-help" class="lyrics-help">{{ lyricsLength }} / 10,000 characters</p>
                </details>
                <button class="prepare-button" type="submit" :disabled="loading">
                  <span>{{ loading ? 'Preparing your song...' : 'Create karaoke track' }}</span><span aria-hidden="true"
                    >↗</span
                  >
                </button>
                <button
                  v-if="preparedUrl && preparedUrl === videoUrl.trim()"
                  class="reprocess-button"
                  type="button"
                  :disabled="loading"
                  @click="prepareSong(true)"
                >
                  Reprocess track
                </button>
              </form>
              <p v-if="loading" class="form-note" role="status">Separating audio can take a few minutes. Hang tight.</p>
              <p v-if="cacheNotice" class="form-note" role="status">{{ cacheNotice }}</p>
              <p v-if="error" class="error" role="alert">{{ error }}</p>
              <div v-if="!setupCollapsed" class="setup-footer"><span>✦</span> A LITTLE MAGIC, A LOT OF MUSIC</div>
            </div>

            <div class="stage">
              <div class="stage-top">
                <div class="section-heading">
                  <span class="step-number stage-number">02</span>
                  <div>
                    <h2>The stage is yours</h2>
                    <p>Your lyrics will appear here</p>
                  </div>
                </div>
                <span class="live-badge"><span></span> {{ audioUrl ? 'READY TO PLAY' : 'WAITING FOR A TRACK' }}</span>
              </div>

              <div ref="lyricsContainer" class="lyrics" aria-label="Lyrics">
                <template v-if="cues.length">
                  <div class="lyric-window">
                    <p v-if="lyricDisplay.countdown" class="countdown" aria-label="Lyrics begin in">
                      {{ lyricDisplay.countdown }}
                    </p>
                    <p v-if="!lyricDisplay.current" class="lyric-placeholder">That’s a wrap.</p>
                    <p
                      v-for="{ line, offset } in lineOptions[visibleOption]"
                      :key="offset"
                      class="lyric-line"
                      :class="offset === 0 ? 'current-lyric' : offset > 0 ? 'next-lyric' : 'previous-lyric'"
                    >
                      <template v-for="(cue, index) in line.cues" :key="index"
                        >{{ index ? ' ' : ''
                        }}<span :class="`lyric-${getCuePhase(cue, currentTime)}`">{{ cue.text }}</span></template
                      >
                    </p>
                  </div>
                </template>
                <template v-else>
                  <div class="music-symbol" aria-hidden="true">♫</div>
                  <p class="lyric-placeholder">
                    {{ audioUrl ? 'Add subtitles to sing along' : 'A little room for the music' }}
                  </p>
                  <p class="lyric-hint">
                    {{
                      audioUrl
                        ? 'Choose an SRT file below to show lyrics in time.'
                        : 'Your lyrics will find their place here.'
                    }}
                  </p>
                </template>
                <div ref="lyricMeasurements" class="lyric-measurements" aria-hidden="true">
                  <div v-for="(option, optionIndex) in lineOptions" :key="optionIndex" class="lyric-window">
                    <p v-if="lyricDisplay.countdown" class="countdown">{{ lyricDisplay.countdown }}</p>
                    <p v-if="!lyricDisplay.current" class="lyric-placeholder">That’s a wrap.</p>
                    <p
                      v-for="{ line, offset } in option"
                      :key="offset"
                      class="lyric-line"
                      :class="{ 'is-current': offset === 0 }"
                    >
                      <template v-for="(cue, index) in line.cues" :key="index"
                        >{{ index ? ' ' : ''
                        }}<span :class="`lyric-${getCuePhase(cue, currentTime)}`">{{ cue.text }}</span></template
                      >
                    </p>
                  </div>
                </div>
              </div>

              <div class="player">
                <div class="player-heading">
                  <div>
                    <span class="player-label">NOW PLAYING</span>
                    <p>{{ audioUrl ? 'Your instrumental track' : 'No track yet' }}</p>
                  </div>
                  <span class="sound-bars" aria-hidden="true">▂ ▅ ▃ ▆ ▂</span>
                </div>
                <audio
                  v-if="audioUrl"
                  :key="audioUrl"
                  :src="audioUrl"
                  controls
                  preload="metadata"
                  @timeupdate="updateTime"
                  @seeked="updateTime"
                  @loadedmetadata="updateTime"
                  @ended="updateTime"
                  @play="setupCollapsed = true"
                  @error="error = 'Unable to play the instrumental audio.'"
                />
                <div v-else class="empty-player">
                  <span>▶</span>
                  <div></div>
                  <span>0:00</span>
                </div>
              </div>

              <div v-if="audioUrl" class="subtitle-upload">
                <div>
                  <strong>LYRICS / SRT</strong>
                  <p>{{ subtitleName || 'No subtitles returned. Add an SRT file to see lyrics.' }}</p>
                </div>
                <label class="upload-button" for="subtitle-file">{{ subtitleName ? 'Change SRT' : 'Add SRT' }}</label>
                <input
                  id="subtitle-file"
                  class="file-input"
                  type="file"
                  accept=".srt,text/plain"
                  @change="loadSubtitles"
                />
              </div>
              <p v-if="subtitleError" class="error subtitle-error" role="alert">{{ subtitleError }}</p>
            </div>
          </section>
          <footer>MADE FOR THE MOMENTS YOU SING OUT LOUD <span>✳</span></footer>
        </main>
      </div>
    </ion-content>
  </ion-page>
</template>

<style scoped>
ion-content {
  --background: #f7f5ef;
  --color: #242721;
}
.app-shell {
  min-height: 100%;
  min-height: 100dvh;
  display: flex;
  flex-direction: column;
  color: #242721;
  font-family: Arial, sans-serif;
}
.topbar {
  min-height: calc(64px + env(safe-area-inset-top));
  padding: env(safe-area-inset-top) max(7%, env(safe-area-inset-right)) 0 max(7%, env(safe-area-inset-left));
  display: flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: space-between;
  border-bottom: 1px solid #e5e3db;
}
.brand {
  color: #252820;
  text-decoration: none;
  font-size: 30px;
  letter-spacing: -2px;
  font-weight: 800;
  display: flex;
  align-items: center;
  gap: 8px;
}
.brand > span:last-child {
  color: #dd744f;
  margin-left: -8px;
}
.brand-mark {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  background: #d9714c;
  color: white;
  font-size: 22px;
  letter-spacing: 0;
}
.top-label,
.eyebrow,
label,
.setup-footer,
.live-badge,
.player-label,
.subtitle-upload strong,
footer {
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 1.5px;
}
.top-label {
  color: #888b7f;
  display: flex;
  align-items: center;
  gap: 8px;
}
.status-dot,
.live-badge span {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #9ab38b;
  display: inline-block;
}
main {
  width: 100%;
  max-width: 1160px;
  margin: 0 auto;
  padding: 0 28px;
  flex: 1;
  display: flex;
  flex-direction: column;
}
.intro {
  text-align: center;
  padding: clamp(12px, 3vh, 36px) 0;
}
.focus-mode .intro {
  display: none;
}
.eyebrow {
  color: #c16f50;
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 9px;
}
.eyebrow span {
  width: 22px;
  height: 1px;
  background: #c16f50;
}
h1 {
  margin: 12px 0 8px;
  font-family: Georgia, serif;
  font-weight: 400;
  font-size: clamp(36px, min(5.7vw, 8vh), 64px);
  line-height: 1.05;
  letter-spacing: -2.5px;
}
h1 em {
  color: #cb7659;
  font-weight: 400;
}
.intro > p {
  color: #85877d;
  font-size: 14px;
  line-height: 1.7;
  margin: 0;
}
.workspace {
  display: grid;
  grid-template-columns: 0.88fr 1.12fr;
  flex: 1 0 auto;
  border: 1px solid #e4e3db;
  border-radius: 12px;
  overflow: hidden;
  box-shadow: 0 18px 50px #333b2410;
}
.workspace.is-collapsed {
  grid-template-columns: minmax(0, 1fr);
  grid-template-rows: auto minmax(0, 1fr);
}
.workspace.is-collapsed .setup {
  padding: 12px 16px;
}
.workspace.is-collapsed .section-heading p {
  display: none;
}
.workspace.is-collapsed .setup h2 {
  margin-bottom: 0;
  font-size: 18px;
}
.workspace.is-collapsed .form-note {
  margin: 4px 0 0;
}
.setup {
  background: #fffefa;
  padding: 32px;
  display: flex;
  flex-direction: column;
  min-height: 0;
}
.setup-heading {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
}
.collapse-button {
  padding: 8px 10px;
  border: 1px solid #b8c8b3;
  border-radius: 5px;
  background: transparent;
  color: #536b4e;
  font-size: 12px;
  white-space: nowrap;
  cursor: pointer;
}
.section-heading {
  display: flex;
  gap: 13px;
  align-items: flex-start;
}
.step-number {
  color: #c9785b;
  border: 1px solid #e9cfc1;
  border-radius: 50%;
  width: 31px;
  height: 31px;
  display: grid;
  place-items: center;
  flex-shrink: 0;
  font-size: 10px;
  font-weight: bold;
}
h2 {
  font-family: Georgia, serif;
  font-size: 21px;
  font-weight: 400;
  margin: 0 0 6px;
}
.section-heading p {
  color: #999b90;
  margin: 0;
  font-size: 12px;
}
form {
  margin-top: clamp(18px, 4vh, 40px);
}
label {
  display: block;
  color: #767b6c;
  margin-bottom: 10px;
}
.input-wrap {
  display: flex;
  align-items: center;
  border: 1px solid #e4e5dc;
  background: #fafbf7;
  border-radius: 6px;
  padding: 0 14px;
}
.link-icon {
  color: #a4a99c;
  font-size: 20px;
  margin-right: 10px;
}
input[type='url'] {
  width: 100%;
  min-width: 0;
  height: 50px;
  border: 0;
  outline: 0;
  background: transparent;
  color: #252820;
  font-size: 13px;
}
input::placeholder {
  color: #b6b9b0;
}
.input-wrap:focus-within {
  outline: 2px solid #9cad8d;
}
.lyrics-options {
  margin-top: 12px;
}
.lyrics-options summary {
  color: #536b4e;
  font-size: 12px;
  cursor: pointer;
}
.lyrics-options label {
  margin-top: 12px;
}
.lyrics-options textarea {
  width: 100%;
  padding: 10px 14px;
  border: 1px solid #e4e5dc;
  border-radius: 6px;
  background: #fafbf7;
  color: #252820;
  font: inherit;
  font-size: 13px;
  resize: vertical;
}
.lyrics-options textarea:focus-visible {
  outline: 2px solid #9cad8d;
}
.lyrics-help {
  margin: 4px 0 0;
  color: #767b6c;
  font-size: 11px;
}
.prepare-button {
  width: 100%;
  margin-top: 12px;
  border: 0;
  border-radius: 6px;
  background: #536b4e;
  color: white;
  padding: 17px;
  display: flex;
  justify-content: space-between;
  font-weight: 700;
  font-size: 13px;
  cursor: pointer;
}
.prepare-button:disabled {
  opacity: 0.7;
  cursor: wait;
}
.form-note {
  color: #85877d;
  font-size: 12px;
  line-height: 1.5;
}
.reprocess-button {
  padding: 0;
  background: transparent;
  color: #536b4e;
  font-size: 12px;
  text-decoration: underline;
  cursor: pointer;
}
.reprocess-button:disabled {
  opacity: 0.6;
  cursor: wait;
}
.error {
  color: #a7392d;
  font-size: 13px;
  line-height: 1.5;
  overflow-wrap: anywhere;
}
.setup-footer {
  margin-top: auto;
  padding-top: 20px;
  color: #b2b5a9;
  letter-spacing: 1px;
}
.setup-footer span {
  color: #d1896c;
  margin-right: 6px;
}
.stage {
  background: #f0f2e9;
  padding: 32px;
  display: flex;
  flex-direction: column;
  min-height: 0;
}
.stage-top {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 10px;
}
.stage-number {
  border-color: #cdd8c8;
  color: #70886a;
}
.live-badge {
  color: #8d9b84;
  font-size: 8px;
  letter-spacing: 0.8px;
  white-space: nowrap;
  padding-top: 9px;
}
.live-badge span {
  margin-right: 4px;
}
.lyrics {
  position: relative;
  flex: 1 1 0;
  min-height: 90px;
  padding: 16px 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  justify-content: center;
  justify-content: safe center;
  align-items: center;
  text-align: center;
}
.music-symbol {
  color: #bdcbb7;
  font-family: Georgia, serif;
  font-size: 50px;
  margin-bottom: 13px;
}
.lyric-placeholder {
  font-family: Georgia, serif;
  font-size: 20px;
  color: #6b7967;
  margin: 0;
}
.countdown {
  margin: 0;
  color: #c16f50;
  font-size: 15px;
  font-weight: 700;
}
.lyric-hint {
  color: #a4aea0;
  font-size: 12px;
  margin: 10px 0 0;
}
.lyric-window {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.lyric-measurements {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 0;
  overflow: hidden;
  visibility: hidden;
  pointer-events: none;
}
.lyric-line {
  font-family: Georgia, serif;
  font-size: 17px;
  line-height: 1.4;
  white-space: pre-line;
  overflow-wrap: anywhere;
  margin: 0;
  color: #344a31;
}
.current-lyric,
.lyric-line.is-current {
  font-size: clamp(22px, 3vw, 32px);
}
.lyric-upcoming {
  opacity: 0.65;
}
.lyric-active {
  color: #93452e;
  font-weight: 700;
}
.player {
  border-top: 1px solid #dce3d8;
  padding-top: 20px;
}
.player-heading {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.player-label {
  color: #9ba797;
  font-size: 9px;
}
.player-heading p {
  margin: 7px 0 0;
  font-size: 13px;
  font-weight: 700;
  color: #5a6e56;
}
.sound-bars {
  color: #9eb49a;
  letter-spacing: 2px;
}
audio {
  width: 100%;
  height: 42px;
  margin-top: 15px;
}
.empty-player {
  display: flex;
  align-items: center;
  gap: 16px;
  margin-top: 24px;
  color: #a5b3a0;
  font-size: 11px;
}
.empty-player div {
  height: 3px;
  flex: 1;
  background: #d5ded2;
  border-radius: 3px;
}
.subtitle-upload {
  border-top: 1px solid #dce3d8;
  margin-top: 18px;
  padding-top: 18px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.subtitle-upload strong {
  color: #879a82;
  font-size: 9px;
}
.subtitle-upload p {
  font-size: 12px;
  color: #6e7c6a;
  margin: 6px 0 0;
  overflow-wrap: anywhere;
}
.upload-button {
  margin: 0;
  color: #536b4e;
  border: 1px solid #b8c8b3;
  border-radius: 5px;
  padding: 10px;
  white-space: nowrap;
  cursor: pointer;
  letter-spacing: 0.3px;
}
.file-input {
  position: absolute;
  width: 1px;
  height: 1px;
  opacity: 0;
}
.subtitle-upload:focus-within .upload-button {
  outline: 2px solid #536b4e;
}
.subtitle-error {
  margin-bottom: 0;
}
footer {
  color: #b4b6ab;
  text-align: center;
  padding: 12px 0 calc(12px + env(safe-area-inset-bottom));
  font-size: 9px;
}
footer span {
  color: #d28a6c;
  margin-left: 5px;
}
@media (max-width: 700px) {
  .topbar {
    min-height: calc(54px + env(safe-area-inset-top));
    padding: env(safe-area-inset-top) max(20px, env(safe-area-inset-right)) 0 max(20px, env(safe-area-inset-left));
  }
  .top-label {
    font-size: 8px;
    letter-spacing: 0.7px;
  }
  main {
    padding: 0 max(16px, env(safe-area-inset-right)) env(safe-area-inset-bottom) max(16px, env(safe-area-inset-left));
  }
  .intro {
    padding: 8px 0;
  }
  .intro h1 {
    margin: 0;
    font-size: clamp(20px, 5.5vw, 25px);
    letter-spacing: -0.7px;
  }
  .intro h1 em::before {
    content: ' ';
    white-space: pre;
  }
  .intro h1 br,
  .eyebrow,
  .live-badge,
  .section-heading p,
  footer {
    display: none;
  }
  .intro > p {
    display: none;
  }
  .workspace {
    grid-template-columns: 1fr;
  }
  .setup {
    min-height: 0;
    padding: 12px;
  }
  form {
    margin-top: 8px;
  }
  .lyrics-options {
    margin-top: 8px;
  }
  input[type='url'] {
    height: 44px;
  }
  .prepare-button {
    padding: 12px 17px;
  }
  .setup-footer {
    display: none;
  }
  .stage {
    padding: 12px;
  }
  .stage-top {
    flex-wrap: wrap;
  }
  .player {
    padding-top: 10px;
  }
  audio {
    margin-top: 8px;
  }
  .subtitle-upload {
    margin-top: 10px;
    padding-top: 10px;
  }
}
@media (max-width: 700px) and (orientation: landscape) {
  .intro {
    display: none;
  }
  .workspace {
    grid-template-columns: 1fr 1fr;
  }
  .workspace.is-collapsed .stage {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    grid-template-areas:
      'heading player'
      'lyrics player'
      'lyrics subtitles'
      'lyrics error';
    column-gap: 16px;
  }
  .workspace.is-collapsed .stage-top {
    grid-area: heading;
  }
  .workspace.is-collapsed .lyrics {
    grid-area: lyrics;
    min-height: 0;
  }
  .workspace.is-collapsed .player {
    grid-area: player;
    align-self: end;
  }
  .workspace.is-collapsed .subtitle-upload {
    grid-area: subtitles;
  }
  .workspace.is-collapsed .subtitle-error {
    grid-area: error;
  }
}
</style>
