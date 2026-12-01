// Программы развития: чистая логика расписания занятий.
// Программа идёт по занятиям, а не по датам: пропущенный день ничего не сдвигает, следующее занятие просто ждёт.
import { addDays, DayKey, keyOf, weekday } from './time'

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

// MARK: Замеры, недельные разборы, повторы и закрепление

export type Phase = 'start' | 'mid' | 'end' | 'follow'

export interface RunExtras extends RunLike {
  finishedAt: number | null
  measures?: { phase: Phase; at: number; answers: number[] }[]
  weekReviews?: Record<number, unknown>
  repeats?: { lessonId: string; day: DayKey }[]
  boosters?: number[]
}

/** Сколько дней от a до b. */
export function daysBetween(a: DayKey, b: DayKey): number {
  let n = 0
  for (let k = a; k < b && n < 400; k = addDays(k, 1)) n++
  return n
}

const hasPhase = (run: RunExtras, p: Phase) => !!run.measures?.some((m) => m.phase === p)

/** Какой замер пора сделать: в начале, на середине, в конце и через месяц после конца. */
export function measureDue(run: RunExtras, total: number, today: DayKey): Phase | null {
  if (run.status === 'dropped') return null
  const done = doneCount(run)
  if (!hasPhase(run, 'start')) return done === 0 || done < total / 2 ? 'start' : null
  if (done >= total) {
    if (!hasPhase(run, 'end')) return 'end'
    if (run.finishedAt && !hasPhase(run, 'follow') && daysBetween(keyOf(run.finishedAt), today) >= 28) return 'follow'
    return null
  }
  if (done >= Math.ceil(total / 2) && !hasPhase(run, 'mid')) return 'mid'
  return null
}

/** Первая неделя программы, которая пройдена целиком, но ещё без недельного разбора. */
export function weekReviewDue(run: RunExtras, weeks: string[][]): number | null {
  const done = new Set(run.log.map((l) => l.lessonId))
  for (let w = 0; w < weeks.length; w++) {
    if (weeks[w].every((id) => done.has(id)) && !run.weekReviews?.[w]) return w
  }
  return null
}

/** Ключевое упражнение для повтора: пройдено (или повторено) 7+ дней назад; самое давнее — первым. Не больше одного повтора в день. */
export function repeatCandidate(run: RunExtras, keyIds: string[], today: DayKey): string | null {
  if (run.repeats?.some((r) => r.day === today)) return null
  let best: { id: string; last: DayKey } | null = null
  for (const id of keyIds) {
    const days = [...run.log.filter((l) => l.lessonId === id).map((l) => l.day), ...(run.repeats ?? []).filter((r) => r.lessonId === id).map((r) => r.day)]
    if (!days.length) continue
    const last = Math.max(...days)
    if (daysBetween(last, today) >= 7 && (!best || last < best.last)) best = { id, last }
  }
  return best?.id ?? null
}

/** Закрепление после программы: через 14 и 28 дней. */
export function boosterDue(run: RunExtras, today: DayKey): 14 | 28 | null {
  if (run.status !== 'done' || !run.finishedAt) return null
  const since = daysBetween(keyOf(run.finishedAt), today)
  for (const d of [14, 28] as const) if (since >= d && !run.boosters?.includes(d)) return d
  return null
}
