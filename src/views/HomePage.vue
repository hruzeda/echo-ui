<script setup lang="ts">
import { IonContent, IonPage } from '@ionic/vue';
import { computed, onBeforeUnmount, ref } from 'vue';
import KaraokeStage from '@/components/KaraokeStage.vue';
import SongSetup from '@/components/SongSetup.vue';
import { supportsLanguage } from '@/data/recognitionLanguages';
import { extractKaraokeFiles, parseSrt, type KaraokeFiles, type SubtitleCue } from '@/karaoke';
import { cacheSong, getCachedSong, type RecognitionModel } from '@/songCache';

const videoUrl = ref('');
const lyrics = ref('');
const model = ref<RecognitionModel>('whisperx');
const language = ref('');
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
const lyricsLength = computed(() => Array.from(lyrics.value).length);
let request: AbortController | undefined;

async function prepareSong(force = false) {
  if (loading.value) return;
  const url = videoUrl.value.trim();
  const suppliedLyrics = lyrics.value || null;
  const selectedModel = model.value;
  const selectedLanguage = language.value;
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
  if (!supportsLanguage(selectedModel, selectedLanguage)) {
    error.value = 'Choose a language supported by the selected model.';
    return;
  }
  loading.value = true;
  request = new AbortController();

  try {
    let files: KaraokeFiles | undefined;
    if (!force) {
      try {
        files = await getCachedSong(url, suppliedLyrics, selectedModel, selectedLanguage || 'en');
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
        body: JSON.stringify({
          url,
          model: selectedModel,
          ...(suppliedLyrics === null ? {} : { lyrics: suppliedLyrics }),
          ...(selectedLanguage ? { language: selectedLanguage } : {}),
        }),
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
        await cacheSong(url, suppliedLyrics, selectedModel, selectedLanguage || 'en', files);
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
            <SongSetup
              v-model:video-url="videoUrl"
              v-model:lyrics="lyrics"
              v-model:model="model"
              v-model:language="language"
              v-model:setup-collapsed="setupCollapsed"
              :audio-url="audioUrl"
              :cache-notice="cacheNotice"
              :error="error"
              :loading="loading"
              :lyrics-length="lyricsLength"
              :prepared-url="preparedUrl"
              @prepare="prepareSong"
            />
            <KaraokeStage
              :audio-url="audioUrl"
              :cues="cues"
              :current-time="currentTime"
              :prepared-lyrics="preparedLyrics"
              :setup-collapsed="setupCollapsed"
              :subtitle-error="subtitleError"
              :subtitle-name="subtitleName"
              @play="setupCollapsed = true"
              @playback-error="error = 'Unable to play the instrumental audio.'"
              @subtitles-change="loadSubtitles"
              @timeupdate="updateTime"
            />
          </section>
          <footer>MADE FOR THE MOMENTS YOU SING OUT LOUD <span>✳</span></footer>
        </main>
      </div>
    </ion-content>
  </ion-page>
</template>

<style scoped src="@/theme/home-page.css"></style>
