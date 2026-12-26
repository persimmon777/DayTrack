// Фото, видео и аудио к занятиям программ и вечернему разбору.
// Сами файлы лежат в IndexedDB (localStorage для них слишком мал), в состоянии приложения — только ссылки на них.

export type MediaKind = 'photo' | 'video' | 'audio'
export interface MediaRef { id: string; kind: MediaKind; mime: string; size: number; createdAt: number; seconds?: number }

export const mediaKinds: Record<MediaKind, { icon: string; title: string; accusative: string }> = {
  photo: { icon: '📷', title: 'Фото', accusative: 'фото' },
  video: { icon: '🎥', title: 'Видео', accusative: 'видео' },
  audio: { icon: '🎙️', title: 'Голос', accusative: 'аудио' },
}

/** Больше этого размера файл не принимаем: телефон может не выдержать, а нейросети такие файлы обычно не берут. */
export const MAX_BYTES = 300 * 1024 * 1024

const DB = 'daytrack-media'
const STORE = 'blobs'
let dbPromise: Promise<IDBDatabase> | null = null

function db(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB, 1)
      req.onupgradeneeded = () => { req.result.createObjectStore(STORE) }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => { dbPromise = null; reject(req.error) }
    })
  }
  return dbPromise
}

function tx<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return db().then((d) => new Promise<T>((resolve, reject) => {
    const t = d.transaction(STORE, mode)
    const req = run(t.objectStore(STORE))
    t.oncomplete = () => resolve(req.result)
    t.onerror = () => reject(t.error)
    t.onabort = () => reject(t.error)
  }))
}

export const putBlob = (id: string, blob: Blob) => tx('readwrite', (s) => s.put(blob, id)).then(() => undefined)
export const getBlob = (id: string) => tx<Blob | undefined>('readonly', (s) => s.get(id) as IDBRequest<Blob | undefined>)
export const deleteBlob = (id: string) => tx('readwrite', (s) => s.delete(id)).then(() => undefined)

/** Фото уменьшаются до 1600 px по длинной стороне: так их легче хранить и отправлять, а читаемость не страдает. */
export async function compressImage(file: Blob): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(file)
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height))
    if (scale === 1 && file.size < 1.5 * 1024 * 1024) { bitmap.close(); return file }
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bitmap.width * scale)
    canvas.height = Math.round(bitmap.height * scale)
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    bitmap.close()
    return await new Promise((resolve) => canvas.toBlob((b) => resolve(b ?? file), 'image/jpeg', 0.85))
  } catch {
    return file // формат, который браузер не умеет декодировать (например, HEIC в старом Safari), сохраняем как есть
  }
}

export function extOf(mime: string, kind: MediaKind): string {
  const m = mime.toLowerCase()
  if (m.includes('jpeg') || m.includes('jpg')) return 'jpg'
  if (m.includes('png')) return 'png'
  if (m.includes('heic')) return 'heic'
  if (m.includes('webp')) return 'webp'
  if (m.includes('quicktime')) return 'mov'
  if (m.includes('webm')) return 'webm'
  if (m.includes('ogg')) return 'ogg'
  if (m.includes('mpeg') && kind === 'audio') return 'mp3'
  if (m.includes('wav')) return 'wav'
  if (m.includes('mp4') || m.includes('m4a') || m.includes('aac')) return kind === 'audio' ? 'm4a' : 'mp4'
  return kind === 'photo' ? 'jpg' : kind === 'video' ? 'mp4' : 'm4a'
}

export function kindOfMime(mime: string): MediaKind | null {
  if (mime.startsWith('image/')) return 'photo'
  if (mime.startsWith('video/')) return 'video'
  if (mime.startsWith('audio/')) return 'audio'
  return null
}

export const fmtSize = (bytes: number) => bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} КБ` : `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} МБ`
export const fmtSeconds = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`

/** Занятия, где уместны вложения: схемы и записи на бумаге — фото, речевые упражнения — голос и видео. */
const A: MediaKind[] = ['audio'], P: MediaKind[] = ['photo'], V: MediaKind[] = ['video', 'audio'], AP: MediaKind[] = ['audio', 'photo']
export const lessonMedia: Record<string, MediaKind[]> = {
  'be-yourself.1.1': P, 'be-yourself.4.1': P, 'be-yourself.5.5': P, 'be-yourself.6.4': P,
  'confidence.2.1': P, 'confidence.4.2': P,
  'self-reliance.1.2': P, 'self-reliance.2.1': P, 'self-reliance.3.5': P,
  'memory.1.1': P, 'memory.1.5': A, 'memory.3.2': A, 'memory.3.5': P,
  'erudition.1.2': A, 'erudition.1.5': A, 'erudition.2.1': P, 'erudition.2.2': P, 'erudition.2.5': P, 'erudition.3.1': A, 'erudition.3.2': A, 'erudition.4.1': P,
  'speaking.1.1': A, 'speaking.1.2': A, 'speaking.1.3': A, 'speaking.1.4': A, 'speaking.1.5': AP,
  'speaking.2.1': A, 'speaking.2.2': A, 'speaking.2.3': A, 'speaking.2.4': A, 'speaking.2.5': A,
  'speaking.3.1': A, 'speaking.3.2': V, 'speaking.3.3': A, 'speaking.3.4': A,
  'speaking.4.1': P, 'speaking.4.2': V, 'speaking.4.3': A, 'speaking.4.4': V, 'speaking.4.5': V,
  'systems.1.2': P, 'systems.1.3': P, 'systems.2.1': P, 'systems.2.2': P, 'systems.2.4': P, 'systems.3.1': P, 'systems.3.2': P, 'systems.4.1': P, 'systems.4.2': P, 'systems.4.3': P,
  'focus.1.1': P, 'focus.1.5': P,
  'sociability.1.1': P, 'interest.2.1': P, 'questions.4.4': A,
  'vocal.1.1': A, 'vocal.1.4': A, 'vocal.1.5': A, 'vocal.2.1': A, 'vocal.2.2': A, 'vocal.2.3': A, 'vocal.2.4': A, 'vocal.2.5': A,
  'vocal.3.1': A, 'vocal.3.2': A, 'vocal.3.3': A, 'vocal.3.4': A, 'vocal.3.5': A,
  'vocal.4.1': P, 'vocal.4.2': A, 'vocal.4.3': A, 'vocal.4.4': A, 'vocal.4.5': V,
}
export const mediaForLesson = (lessonId: string): MediaKind[] => lessonMedia[lessonId] ?? []
