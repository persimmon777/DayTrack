// Шкала «нравится — не нравится» для записей факта: −2…+2.
// Считаем долю времени, а не число дел: час приятного весит больше, чем пять минут неприятного.
import { effectiveMinutes } from './alloc'

export type Liking = -2 | -1 | 0 | 1 | 2

export const likingScale: { value: Liking; icon: string; title: string }[] = [
  { value: -2, icon: '😣', title: 'совсем не нравилось' },
  { value: -1, icon: '🙁', title: 'скорее не нравилось' },
  { value: 0, icon: '😐', title: 'нейтрально' },
  { value: 1, icon: '🙂', title: 'нравилось' },
  { value: 2, icon: '😍', title: 'очень нравилось' },
]
export const likingTitle = (v: number | null | undefined) => likingScale.find((x) => x.value === v)?.title ?? ''

export interface LikingStats {
  /** Всё время факта, минут (пересечения — один раз). */
  total: number
  /** Сколько из него оценено. */
  rated: number
  liked: number; neutral: number; disliked: number
  /** Средняя оценка по времени, −2…+2, или null, если ничего не оценено. */
  average: number | null
}

/** `minutes` можно передать заранее (если пересечения посчитаны по всем записям дня, а не по выборке). */
export function likingStats(items: { start: number; end: number; liking?: number | null; minutes?: number }[]): LikingStats {
  const eff = items.every((x) => x.minutes !== undefined) ? items.map((x) => x.minutes!) : effectiveMinutes(items)
  const r: LikingStats = { total: 0, rated: 0, liked: 0, neutral: 0, disliked: 0, average: null }
  let weighted = 0
  items.forEach((it, i) => {
    const m = eff[i]
    r.total += m
    if (it.liking === undefined || it.liking === null) return
    r.rated += m
    weighted += m * it.liking
    if (it.liking > 0) r.liked += m
    else if (it.liking < 0) r.disliked += m
    else r.neutral += m
  })
  if (r.rated > 0) r.average = weighted / r.rated
  for (const k of ['total', 'rated', 'liked', 'neutral', 'disliked'] as const) r[k] = Math.round(r[k])
  return r
}

/** Доли от оценённого времени (0…1). */
export const likingShares = (s: LikingStats) => (s.rated ? { liked: s.liked / s.rated, neutral: s.neutral / s.rated, disliked: s.disliked / s.rated } : null)
