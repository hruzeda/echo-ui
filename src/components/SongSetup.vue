<script setup lang="ts">
import type { RecognitionModel } from '@/songCache';
import { recognitionLanguages, supportsLanguage } from '@/data/recognitionLanguages';

const videoUrl = defineModel<string>('videoUrl', { required: true });
const lyrics = defineModel<string>('lyrics', { required: true });
const model = defineModel<RecognitionModel>('model', { required: true });
const language = defineModel<string>('language', { required: true });
const setupCollapsed = defineModel<boolean>('setupCollapsed', { required: true });

defineProps<{
  audioUrl: string;
  cacheNotice: string;
  error: string;
  loading: boolean;
  lyricsLength: number;
  preparedUrl: string;
}>();

const emit = defineEmits<{
  prepare: [force: boolean];
}>();
</script>

<template>
  <div class="setup" :class="{ 'is-collapsed': setupCollapsed }">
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
    <form id="song-form" v-show="!setupCollapsed" @submit.prevent="emit('prepare', false)">
      <label for="video-url">VIDEO URL</label>
      <div class="input-wrap">
        <span class="link-icon" aria-hidden="true">↗</span>
        <input id="video-url" v-model="videoUrl" type="url" required placeholder="https://youtube.com/watch?v=..." />
      </div>
      <details class="lyrics-options">
        <summary>Lyrics and speech recognition options</summary>
        <label for="alignment-lyrics">LYRICS</label>
        <textarea
          id="alignment-lyrics"
          v-model="lyrics"
          rows="4"
          placeholder="Paste the lyrics to improve their timing"
          aria-describedby="lyrics-help"
        ></textarea>
        <p id="lyrics-help" class="lyrics-help">{{ lyricsLength }} / 10,000 characters</p>
        <label for="recognition-model">MODEL</label>
        <select id="recognition-model" v-model="model">
          <option value="whisperx">WhisperX (default)</option>
          <option value="qwen">Qwen (experimental)</option>
        </select>
        <label for="recognition-language">LANGUAGE</label>
        <select id="recognition-language" v-model="language" aria-describedby="language-help">
          <option value="">English (default)</option>
          <option
            v-for="option in recognitionLanguages"
            :key="option.code"
            :value="option.code"
            :disabled="!supportsLanguage(model, option.code)"
          >
            {{ option.name }}
          </option>
        </select>
        <p id="language-help" class="lyrics-help">
          {{
            supportsLanguage(model, language)
              ? 'Used for transcription and alignment.'
              : 'Choose a language supported by the selected model.'
          }}
        </p>
      </details>
      <button class="prepare-button" type="submit" :disabled="loading">
        <span>{{ loading ? 'Preparing your song...' : 'Create karaoke track' }}</span>
        <span aria-hidden="true">↗</span>
      </button>
      <button
        v-if="preparedUrl && preparedUrl === videoUrl.trim()"
        class="reprocess-button"
        type="button"
        :disabled="loading"
        @click="emit('prepare', true)"
      >
        Reprocess track
      </button>
    </form>
    <p v-if="loading" class="form-note" role="status">Separating audio can take a few minutes. Hang tight.</p>
    <p v-if="cacheNotice" class="form-note" role="status">{{ cacheNotice }}</p>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <div v-if="!setupCollapsed" class="setup-footer"><span>✦</span> A LITTLE MAGIC, A LOT OF MUSIC</div>
  </div>
</template>

<style scoped>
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
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 1.5px;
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
.lyrics-options textarea,
.lyrics-options select {
  width: 100%;
  padding: 10px 14px;
  border: 1px solid #e4e5dc;
  border-radius: 6px;
  background: #fafbf7;
  color: #252820;
  font: inherit;
  font-size: 13px;
}
.lyrics-options textarea {
  resize: vertical;
}
.lyrics-options textarea:focus-visible,
.lyrics-options select:focus-visible {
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
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 1px;
}
.setup-footer span {
  color: #d1896c;
  margin-right: 6px;
}
.setup.is-collapsed {
  padding: 12px 16px;
}
.setup.is-collapsed .section-heading p {
  display: none;
}
.setup.is-collapsed h2 {
  margin-bottom: 0;
  font-size: 18px;
}
.setup.is-collapsed .form-note {
  margin: 4px 0 0;
}
@media (max-width: 700px) {
  .setup {
    min-height: 0;
    padding: 12px;
  }
  .section-heading p {
    display: none;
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
}
</style>
