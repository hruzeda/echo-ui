<script setup lang="ts">
import type { SubtitleCue } from '@/karaoke';
import KaraokeLyrics from '@/components/KaraokeLyrics.vue';

defineProps<{
  audioUrl: string;
  cues: SubtitleCue[];
  currentTime: number;
  preparedLyrics: string | null;
  setupCollapsed: boolean;
  subtitleError: string;
  subtitleName: string;
}>();

defineEmits<{
  playbackError: [];
  play: [];
  timeupdate: [event: Event];
  subtitlesChange: [event: Event];
}>();
</script>

<template>
  <div class="stage" :class="{ 'is-collapsed': setupCollapsed }">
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

    <KaraokeLyrics :audio-url="audioUrl" :cues="cues" :current-time="currentTime" :prepared-lyrics="preparedLyrics" />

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
        @timeupdate="$emit('timeupdate', $event)"
        @seeked="$emit('timeupdate', $event)"
        @loadedmetadata="$emit('timeupdate', $event)"
        @ended="$emit('timeupdate', $event)"
        @play="$emit('play')"
        @error="$emit('playbackError')"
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
        @change="$emit('subtitlesChange', $event)"
      />
    </div>
    <p v-if="subtitleError" class="error subtitle-error" role="alert">{{ subtitleError }}</p>
  </div>
</template>

<style scoped>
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
.section-heading {
  display: flex;
  gap: 13px;
  align-items: flex-start;
}
.step-number {
  border: 1px solid #cdd8c8;
  color: #70886a;
  width: 31px;
  height: 31px;
  border-radius: 50%;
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
.stage.is-collapsed .section-heading p {
  display: none;
}
.section-heading p {
  color: #999b90;
  margin: 0;
  font-size: 12px;
}
.live-badge {
  color: #8d9b84;
  font-size: 8px;
  font-weight: 700;
  letter-spacing: 0.8px;
  white-space: nowrap;
  padding-top: 9px;
}
.live-badge span {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #9ab38b;
  display: inline-block;
  margin-right: 4px;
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
  font-weight: 700;
  letter-spacing: 1.5px;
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
  font-weight: 700;
  letter-spacing: 1.5px;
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
  font-size: 10px;
  font-weight: 700;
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
.error {
  color: #a7392d;
  font-size: 13px;
  line-height: 1.5;
  overflow-wrap: anywhere;
}
.subtitle-error {
  margin-bottom: 0;
}
@media (max-width: 700px) {
  .stage {
    padding: 12px;
  }
  .stage-top {
    flex-wrap: wrap;
  }
  .stage-top .section-heading p,
  .live-badge {
    display: none;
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
  .stage.is-collapsed {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    grid-template-areas:
      'heading player'
      'lyrics player'
      'lyrics subtitles'
      'lyrics error';
    column-gap: 16px;
  }
  .stage.is-collapsed .stage-top {
    grid-area: heading;
  }
  .stage.is-collapsed :deep(.lyrics) {
    grid-area: lyrics;
    min-height: 0;
  }
  .stage.is-collapsed .player {
    grid-area: player;
    align-self: end;
  }
  .stage.is-collapsed .subtitle-upload {
    grid-area: subtitles;
  }
  .stage.is-collapsed .subtitle-error {
    grid-area: error;
  }
}
</style>
