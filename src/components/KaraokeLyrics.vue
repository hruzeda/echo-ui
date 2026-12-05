<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { getCuePhase, getLyricDisplay, groupLyricLines, type SubtitleCue } from '@/karaoke';

const props = defineProps<{
  audioUrl: string;
  cues: SubtitleCue[];
  currentTime: number;
  preparedLyrics: string | null;
}>();

const lyricsContainer = ref<HTMLElement | null>(null);
const lyricMeasurements = ref<HTMLElement | null>(null);
const visibleOption = ref(0);
let lyricObserver: ResizeObserver | undefined;

const lyricLines = computed(() => groupLyricLines(props.cues, props.preparedLyrics));
const lyricDisplay = computed(() => getLyricDisplay(props.cues, lyricLines.value, props.currentTime));
const lineOptions = computed(() => {
  const index = lyricDisplay.value.index;
  return [[0], [0, 1], [-1, 0, 1], [-1, 0, 1, 2], [-2, -1, 0, 1, 2]].map((offsets) =>
    offsets
      .map((offset) => {
        const lineIndex = index + offset;
        return { line: lyricLines.value[lineIndex], lineIndex, offset };
      })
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
  [lineOptions, () => lyricDisplay.value.countdown, () => props.currentTime],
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

onBeforeUnmount(() => lyricObserver?.disconnect());
</script>

<template>
  <div ref="lyricsContainer" class="lyrics" aria-label="Lyrics">
    <template v-if="cues.length">
      <div class="lyric-window">
        <p v-if="lyricDisplay.countdown" class="countdown" aria-label="Lyrics begin in">
          {{ lyricDisplay.countdown }}
        </p>
        <p v-if="!lyricDisplay.current" class="lyric-placeholder">That’s a wrap.</p>
        <TransitionGroup name="lyric-line" tag="div" class="lyric-lines">
          <p
            v-for="{ line, lineIndex, offset } in lineOptions[visibleOption]"
            :key="lineIndex"
            class="lyric-line"
            :class="offset === 0 ? 'current-lyric' : offset > 0 ? 'next-lyric' : 'previous-lyric'"
          >
            <template v-for="(cue, index) in line.cues" :key="index"
              >{{ index ? ' ' : ''
              }}<span :class="`lyric-${getCuePhase(cue, currentTime)}`">{{ cue.text }}</span></template
            >
          </p>
        </TransitionGroup>
      </div>
    </template>
    <template v-else>
      <div class="music-symbol" aria-hidden="true">♫</div>
      <p class="lyric-placeholder">
        {{ audioUrl ? 'Add subtitles to sing along' : 'A little room for the music' }}
      </p>
      <p class="lyric-hint">
        {{ audioUrl ? 'Choose an SRT file below to show lyrics in time.' : 'Your lyrics will find their place here.' }}
      </p>
    </template>
    <div ref="lyricMeasurements" class="lyric-measurements" aria-hidden="true">
      <div v-for="(option, optionIndex) in lineOptions" :key="optionIndex" class="lyric-window">
        <p v-if="lyricDisplay.countdown" class="countdown">{{ lyricDisplay.countdown }}</p>
        <p v-if="!lyricDisplay.current" class="lyric-placeholder">That’s a wrap.</p>
        <p v-for="{ line, offset } in option" :key="offset" class="lyric-line" :class="{ 'is-current': offset === 0 }">
          <template v-for="(cue, index) in line.cues" :key="index"
            >{{ index ? ' ' : ''
            }}<span :class="`lyric-${getCuePhase(cue, currentTime)}`">{{ cue.text }}</span></template
          >
        </p>
      </div>
    </div>
  </div>
</template>

<style scoped>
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
.lyric-lines {
  position: relative;
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.lyric-line-move,
.lyric-line-enter-active,
.lyric-line-leave-active {
  transition:
    transform 280ms ease,
    opacity 280ms ease;
}
.lyric-line-enter-from {
  opacity: 0;
  transform: translateY(12px);
}
.lyric-line-leave-active {
  position: absolute;
  width: 100%;
}
.lyric-line-leave-to {
  opacity: 0;
  transform: translateY(-12px);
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
</style>
