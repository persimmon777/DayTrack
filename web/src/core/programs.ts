// Программы развития: чистая логика расписания занятий.
// Программа идёт по занятиям, а не по датам: пропущенный день ничего не сдвигает, следующее занятие просто ждёт.
import { addDays, DayKey, weekday } from './time'

/** Дни недели в формате weekday(): 1 — вс, 2 — пн, … 7 — сб. */
export const weekdayChips: { id: number; title: string }[] = [
  { id: 2, title: 'Пн' }, { id: 3, title: 'Вт' }, { id: 4, title: 'Ср' }, { id: 5, title: 'Чт' }, { id: 6, title: 'Пт' }, { id: 7, title: 'Сб' }, { id: 1, title: 'Вс' },
]
export const defaultWeekdays = [2, 3, 4, 5, 6]
/** Мягкий лимит: больше двух программ сразу обычно не тянется. */
export const MAX_ACTIVE = 2

export interface RunLike {
  status: 'active' | 'paused' | 'done' | 'dropped'
  startDay: DayKey
  weekdays: number[]
  log: { lessonId: string; day: DayKey }[]
}

export const isPracticeDay = (weekdays: number[], key: DayKey) => weekdays.includes(weekday(key))

/** Сколько занятий пройдено (каждое считается один раз). */
export const doneCount = (run: RunLike) => new Set(run.log.map((l) => l.lessonId)).size

export const doneOn = (run: RunLike, key: DayKey) => run.log.some((l) => l.day === key)

export type DayStatus = 'due' | 'doneToday' | 'restDay' | 'finished' | 'paused'

export function dayStatus(run: RunLike, key: DayKey, total: number): DayStatus {
  if (run.status === 'done' || doneCount(run) >= total) return 'finished'
  if (run.status !== 'active') return 'paused'
  if (doneOn(run, key)) return 'doneToday'
  return isPracticeDay(run.weekdays, key) ? 'due' : 'restDay'
}

/** Сколько дней практики подряд пропущено перед `key` (с последнего занятия или старта). Нужно для мягкого «продолжим с того же места». */
export function missedBefore(run: RunLike, key: DayKey): number {
  const last = run.log.reduce((m, l) => Math.max(m, l.day), 0)
  const from = last ? addDays(last, 1) : run.startDay
  let n = 0
  for (let k = from; k < key && n < 60; k = addDays(k, 1)) if (isPracticeDay(run.weekdays, k)) n++
  return n
}
