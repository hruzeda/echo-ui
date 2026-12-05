# Echo karaoke UI

Start the backend in `../echo` on port 8000, then run:

```sh
npm install
npm run dev
```

Paste a video URL to prepare an instrumental track. Playback controls, including seeking, keep the current SRT cue in sync. The backend returns `no_vocals.mp3` and `vocals.mp3` in a ZIP and may include `vocals.srt` generated from the vocal track. The player uses `no_vocals.mp3` and automatically loads `vocals.srt` when present; if it is missing, add an SRT file using the player. A single differently named SRT in the ZIP is also supported.

Optionally expand **Lyrics and speech recognition options** and paste up to 10,000 characters. These lyrics are sent to the backend for forced alignment; leave the field empty to use automatic transcription. The backend can reject lyrics it cannot align.

In the same options, choose experimental Qwen instead of the default WhisperX and optionally select a language for transcription and alignment. Both models default to English; the available languages depend on the selected model. WhisperX may download an alignment model the first time a language is used.

Some transcriptions contain zero-duration cues. The player displays these until the next distinct cue start, or for one second when there is no later cue; their exact duration is an estimate.

The player fits up to two previous and two upcoming lines around the current line, prioritizing the next line, then the previous line, another upcoming line, and another previous line. Supplied lyric line breaks are used when subtitle words can be matched in order; otherwise, single-word cues are grouped into approximate lines of up to eight words, splitting at sentence endings or vocal gaps longer than five seconds. Words missing from the SRT are not displayed or assigned guessed timings. Uploaded SRTs use their own text rather than the supplied lyrics. A three-second visual countdown precedes the first cue and resumes after vocal gaps longer than five seconds. Gaps are based on subtitle timings, not silence in the instrumental.

The current cue is highlighted, upcoming cues are dimmed, and sung cues return to normal weight. When an SRT cue contains multiple words, the entire cue is highlighted because individual word timings are not available.

Playback automatically collapses the song input to give the player more room. Use **Choose song** to reopen it or **Collapse** to close it manually.

The two most recently used tracks are saved in this browser's IndexedDB, keyed by the exact trimmed video URL. Reusing a URL with the same model, language, and supplied lyrics (or both without lyrics) avoids another API request. Different lyrics, model, or language reprocess and replace that URL's cached version; a third URL replaces the least recently used one. Older cached tracks are treated as WhisperX and English results. Supplied lyrics are stored locally with the instrumental and API-provided subtitles so the cache can match them; manually uploaded subtitles are not saved. Use **Reprocess track** to bypass and update the cache. Browser storage limits, private browsing, or clearing site data can remove or prevent cached tracks. A cache failure is shown in the player and does not prevent requesting or playing a track.

During development, Vite proxies `/separate` to `http://127.0.0.1:8000`. Set `ECHO_API_URL` when starting Vite to change that target. For a deployed or Capacitor build, set `VITE_API_BASE_URL` at build time to the backend origin (for example `https://api.example.com`), and configure the backend to allow the app's origin via CORS. Alternatively, serve the UI and proxy `/separate` from the same origin.

Run `npm run test:unit`, `npm run test:e2e`, and `npm run build` to validate changes.
