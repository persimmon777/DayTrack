// Еженедельные резервные копии.
// 1) Раз в неделю приложение само кладёт копию в IndexedDB (последние 6): защита от случайного удаления или неудачного восстановления.
// 2) Раз в неделю напоминает сохранить копию в «Файлы»: только такая копия переживёт очистку Safari или смену телефона.
//    Записать файл без нажатия пользователя Safari не разрешает, поэтому здесь — одно нажатие и системное окно «Поделиться».
import * as S from './store'
import { exportSnapshot, backupFileName, summaryOf } from './backup'

export const WEEK = 7 * 86400000
const KEEP = 6
const DB = 'daytrack-backups'
const STORE = 'snapshots'

export interface AutoBackup { at: number; summary: string; json: string }

let dbPromise: Promise<IDBDatabase> | null = null
function db(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB, 1)
      req.onupgradeneeded = () => { req.result.createObjectStore(STORE, { keyPath: 'at' }) }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => { dbPromise = null; reject(req.error) }
    })
  }
  return dbPromise
}

function run<T>(mode: IDBTransactionMode, body: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  return db().then((d) => new Promise<T | undefined>((resolve, reject) => {
    const t = d.transaction(STORE, mode)
    const req = body(t.objectStore(STORE))
    t.oncomplete = () => resolve(req ? req.result : undefined)
    t.onerror = () => reject(t.error)
    t.onabort = () => reject(t.error)
  }))
}

export async function listAutoBackups(): Promise<AutoBackup[]> {
  const all = (await run<AutoBackup[]>('readonly', (s) => s.getAll() as IDBRequest<AutoBackup[]>)) ?? []
  return all.sort((a, b) => b.at - a.at)
}

/** Полная копия в формате резервного файла (тот же формат, что у iOS-версии). */
export function snapshotJson(): string {
  return JSON.stringify(exportSnapshot(S.getState()), null, 2)
}

export async function makeAutoBackup(now = Date.now()): Promise<AutoBackup> {
  const json = snapshotJson()
  const entry: AutoBackup = { at: now, summary: summaryOf(JSON.parse(json)), json }
  await run('readwrite', (s) => { s.put(entry) })
  const all = await listAutoBackups()
  for (const old of all.slice(KEEP)) await run('readwrite', (s) => { s.delete(old.at) })
  const st = S.getState()
  st.lastAutoBackupAt = now
  S.commit()
  return entry
}

const hasData = () => {
  const st = S.getState()
  return Object.keys(st.days).length > 0 || st.reminders.length > 0 || st.projects.length > 0
}

/** Раз в неделю при открытии приложения. */
export async function autoBackupIfDue(now = Date.now()) {
  const st = S.getState()
  if (!hasData()) return
  if (st.lastAutoBackupAt && now - st.lastAutoBackupAt < WEEK) return
  try { await makeAutoBackup(now) } catch (e) { console.warn('Автокопия не сохранилась', e) }
}

export function startAutoBackup() {
  autoBackupIfDue()
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') autoBackupIfDue() })
  window.setInterval(() => autoBackupIfDue(), 30 * 60000)
}

/** Пора ли напомнить про копию в «Файлы». */
export function fileBackupDue(now = Date.now()): boolean {
  const st = S.getState()
  if (!hasData()) return false
  if (st.backupSnoozedUntil && now < st.backupSnoozedUntil) return false
  return !st.lastBackupAt || now - st.lastBackupAt >= WEEK
}

export function snoozeFileBackup(days = 1) {
  S.getState().backupSnoozedUntil = Date.now() + days * 86400000
  S.commit()
}

/**
 * Сохранить копию в файл: на iPhone открывается окно «Поделиться» с файлом (там — «Сохранить в Файлы»),
 * где это недоступно — обычная загрузка. Возвращает false, если человек закрыл окно, ничего не сохранив.
 */
export async function saveBackupFile(json = snapshotJson(), name = backupFileName()): Promise<boolean> {
  const file = new File([json], name, { type: 'application/json' })
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean }
  const coarse = matchMedia('(pointer: coarse)').matches
  if (coarse && nav.share && nav.canShare?.({ files: [file] })) {
    try { await nav.share({ files: [file], title: name }) } catch { return false }
  } else {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(file)
    a.download = name
    document.body.appendChild(a)
    a.click()
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove() }, 1000)
  }
  const st = S.getState()
  st.lastBackupAt = Date.now()
  st.backupSnoozedUntil = null
  S.commit()
  return true
}
