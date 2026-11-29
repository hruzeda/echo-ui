# Echo karaoke UI

Start the backend in `../echo` on port 8000, then run:

```sh
npm install
npm run dev
```

Paste a video URL to prepare an instrumental track. Playback controls, including seeking, keep the current SRT cue in sync. The backend returns `no_vocals.mp3` and `vocals.mp3` in a ZIP and may include `vocals.srt` generated from the vocal track. The player uses `no_vocals.mp3` and automatically loads `vocals.srt` when present; if it is missing, add an SRT file using the player. A single differently named SRT in the ZIP is also supported. Word-by-word highlighting is not yet supported.

Some transcriptions contain zero-duration cues. The player displays these until the next distinct cue start, or for one second when there is no later cue; their exact duration is an estimate.

During development, Vite proxies `/separate` to `http://127.0.0.1:8000`. Set `ECHO_API_URL` when starting Vite to change that target. For a deployed or Capacitor build, set `VITE_API_BASE_URL` at build time to the backend origin (for example `https://api.example.com`), and configure the backend to allow the app's origin via CORS. Alternatively, serve the UI and proxy `/separate` from the same origin.

Run `npm run test:unit`, `npm run test:e2e`, and `npm run build` to validate changes.
