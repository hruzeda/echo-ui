<script setup lang="ts">
import { IonContent, IonPage } from '@ionic/vue';
import { computed, onBeforeUnmount, ref } from 'vue';
import { extractKaraokeFiles, parseSrt, type SubtitleCue } from '@/karaoke';

const videoUrl = ref('');
const loading = ref(false);
const error = ref('');
const subtitleError = ref('');
const audioUrl = ref('');
const cues = ref<SubtitleCue[]>([]);
const currentTime = ref(0);
const subtitleName = ref('');
let request: AbortController | undefined;

const activeCues = computed(() =>
  cues.value.filter((cue) => cue.start <= currentTime.value && currentTime.value < cue.end),
);
const nextCue = computed(() => cues.value.find((cue) => cue.start > currentTime.value));

async function prepareSong() {
  if (loading.value) return;
  error.value = '';
  subtitleError.value = '';
  loading.value = true;
  request = new AbortController();

  try {
    const base = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');
    const response = await fetch(`${base}/separate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/zip' },
      body: JSON.stringify({ url: videoUrl.value.trim() }),
      signal: request.signal,
    });
    if (!response.ok) {
      const body = await response.json().catch(() => null);
      throw new Error(typeof body?.detail === 'string' ? body.detail : `Server returned ${response.status}.`);
    }

    const files = await extractKaraokeFiles(await response.arrayBuffer());
    if (request.signal.aborted) return;
    const parsedCues = files.subtitles !== null ? parseSrt(files.subtitles) : [];
    const newUrl = URL.createObjectURL(files.audio);
    if (audioUrl.value) URL.revokeObjectURL(audioUrl.value);
    audioUrl.value = newUrl;
    cues.value = parsedCues;
    subtitleName.value = files.subtitleName || '';
    currentTime.value = 0;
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

        <main>
          <section class="intro">
            <div class="eyebrow"><span></span> YOUR STAGE AWAITS</div>
            <h1>Every song has<br /><em>your voice</em> in it.</h1>
            <p>Turn a song into your next sing-along. Just add a link, and we’ll set the stage.</p>
          </section>

          <section class="workspace" aria-label="Karaoke studio">
            <div class="setup">
              <div class="section-heading">
                <span class="step-number">01</span>
                <div>
                  <h2>Pick your song</h2>
                  <p>Start with a YouTube link</p>
                </div>
              </div>
              <form @submit.prevent="prepareSong">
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
                <button class="prepare-button" type="submit" :disabled="loading">
                  <span>{{ loading ? 'Preparing your song...' : 'Create karaoke track' }}</span><span aria-hidden="true"
                    >↗</span
                  >
                </button>
                <p v-if="loading" class="form-note" role="status">
                  Separating audio can take a few minutes. Hang tight.
                </p>
                <p v-if="error" class="error" role="alert">{{ error }}</p>
              </form>
              <div class="setup-footer"><span>✦</span> A LITTLE MAGIC, A LOT OF MUSIC</div>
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

              <div class="lyrics" aria-label="Lyrics">
                <template v-if="activeCues.length">
                  <p v-for="cue in activeCues" :key="`${cue.start}-${cue.end}-${cue.text}`" class="current-lyric">
                    {{ cue.text }}
                  </p>
                  <p v-if="nextCue" class="next-lyric">{{ nextCue.text }}</p>
                </template>
                <template v-else-if="cues.length">
                  <p class="lyric-placeholder">{{ nextCue ? 'Listen for your cue...' : 'That’s a wrap.' }}</p>
                  <p v-if="nextCue" class="next-lyric">{{ nextCue.text }}</p>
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
  color: #242721;
  font-family: Arial, sans-serif;
}
.topbar {
  height: 82px;
  padding: 0 7%;
  display: flex;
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
  max-width: 1160px;
  margin: auto;
  padding: 0 28px;
}
.intro {
  text-align: center;
  padding: 76px 0 54px;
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
  margin: 20px 0 18px;
  font-family: Georgia, serif;
  font-weight: 400;
  font-size: clamp(42px, 5.7vw, 70px);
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
  border: 1px solid #e4e3db;
  border-radius: 12px;
  overflow: hidden;
  box-shadow: 0 18px 50px #333b2410;
}
.setup {
  background: #fffefa;
  padding: 32px;
  display: flex;
  flex-direction: column;
  min-height: 490px;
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
  margin-top: 55px;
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
.error {
  color: #a7392d;
  font-size: 13px;
  line-height: 1.5;
  overflow-wrap: anywhere;
}
.setup-footer {
  margin-top: auto;
  padding-top: 40px;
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
  flex: 1;
  min-height: 210px;
  padding: 35px 0;
  display: flex;
  flex-direction: column;
  justify-content: center;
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
.lyric-hint {
  color: #a4aea0;
  font-size: 12px;
  margin: 10px 0 0;
}
.current-lyric {
  font-family: Georgia, serif;
  font-size: clamp(22px, 3vw, 32px);
  line-height: 1.4;
  white-space: pre-line;
  margin: 0 0 12px;
  color: #344a31;
}
.next-lyric {
  font-family: Georgia, serif;
  white-space: pre-line;
  font-size: 17px;
  line-height: 1.4;
  color: #a2b09c;
  margin: 12px 0 0;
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
  padding: 39px 0 50px;
  font-size: 9px;
}
footer span {
  color: #d28a6c;
  margin-left: 5px;
}
@media (max-width: 700px) {
  .topbar {
    height: 68px;
    padding: 0 20px;
  }
  .top-label {
    font-size: 8px;
    letter-spacing: 0.7px;
  }
  main {
    padding: 0 16px;
  }
  .intro {
    padding: 54px 0 38px;
  }
  .workspace {
    grid-template-columns: 1fr;
  }
  .setup {
    min-height: 0;
    padding: 26px;
  }
  form {
    margin-top: 35px;
  }
  .setup-footer {
    padding-top: 30px;
  }
  .stage {
    padding: 26px;
    min-height: 410px;
  }
  .stage-top {
    flex-wrap: wrap;
  }
}
</style>
