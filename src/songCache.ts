import type { KaraokeFiles } from '@/karaoke';

export type RecognitionModel = 'whisperx' | 'qwen';

interface CachedSong extends KaraokeFiles {
  url: string;
  lyrics?: string | null;
  model?: RecognitionModel;
  language?: string;
  lastUsed: number;
}

const DATABASE = 'echo-song-cache';
const STORE = 'songs';
const MAX_SONGS = 2;

function openCache(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    let blocked = false;
    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE, { keyPath: 'url' });
    };
    request.onblocked = () => {
      blocked = true;
      reject(new Error('The song cache is blocked by another tab.'));
    };
    request.onerror = () => reject(request.error ?? new Error('Could not open the song cache.'));
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      if (blocked) db.close();
      else resolve(db);
    };
  });
}

async function accessCache(
  url: string,
  lyrics: string | null,
  model: RecognitionModel,
  language: string,
  files?: KaraokeFiles,
): Promise<KaraokeFiles | undefined> {
  const db = await openCache();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE, 'readwrite');
      const store = transaction.objectStore(STORE);
      let result: KaraokeFiles | undefined;
      transaction.oncomplete = () => resolve(result);
      transaction.onabort = () => reject(transaction.error ?? new Error('Song cache transaction aborted.'));
      transaction.onerror = () => reject(transaction.error ?? new Error('Song cache transaction failed.'));
      const request = store.getAll();
      request.onsuccess = () => {
        try {
          const entries: CachedSong[] = request.result;
          const existing = entries.find((entry) => entry.url === url);
          const song =
            files ??
            (existing &&
            (existing.lyrics ?? null) === lyrics &&
            (existing.model ?? 'whisperx') === model &&
            (existing.language ?? 'en') === language
              ? existing
              : undefined);
          if (!song) return;
          result = { audio: song.audio, subtitles: song.subtitles, subtitleName: song.subtitleName };
          const lastUsed = Math.max(Date.now(), ...entries.map((entry) => entry.lastUsed + 1));
          if (files && !existing && entries.length >= MAX_SONGS) {
            entries.sort((a, b) => a.lastUsed - b.lastUsed);
            store.delete(entries[0].url);
          }
          store.put({ url, lyrics, model, language, ...result, lastUsed } satisfies CachedSong);
        } catch (error) {
          transaction.abort();
          reject(error);
        }
      };
    });
  } finally {
    db.close();
  }
}

export async function getCachedSong(
  url: string,
  lyrics: string | null,
  model: RecognitionModel,
  language: string,
): Promise<KaraokeFiles | undefined> {
  return accessCache(url, lyrics, model, language);
}

export async function cacheSong(
  url: string,
  lyrics: string | null,
  model: RecognitionModel,
  language: string,
  files: KaraokeFiles,
): Promise<void> {
  await accessCache(url, lyrics, model, language, files);
}
