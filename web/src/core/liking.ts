// Шкала «нравится — не нравится» для записей факта: ползунок от 1 до 100.
//
// Удовлетворённость днём = среднее оценок, взвешенное по времени: час дела на 80 и полчаса на 20
// дают (60·80 + 30·20) / 90 = 60. Так долгие дела весят больше коротких.
// Оценка дня показывается, только если оценено хотя бы 30% отмеченного времени, — иначе она случайна.
// Зоны: 1–40 — не нравилось, 41–60 — нейтрально, 61–100 — нравилось.
import { effectiveMinutes } from './alloc'

export const LIKE_FROM = 61
export const DISLIKE_TO = 40
/** Минимальная доля оценённого времени, чтобы показывать оценку дня. */
export const MIN_COVERAGE = 0.3

const bands: [number, string][] = [[20, 'совсем не нравилось'], [40, 'скорее не нравилось'], [60, 'нейтрально'], [80, 'нравилось'], [100, 'очень нравилось']]
export const likingTitle = (v: number | null | undefined) => (typeof v === 'number' ? bands.find(([to]) => v <= to)?.[1] ?? '' : '')

/** Цвет для значения: красный → серый → зелёный. */
export function likingColor(v: number): string {
  if (v <= DISLIKE_TO) return '#EB4D4B'
  if (v < LIKE_FROM) return '#B2BEC3'
  return '#6AB04C'
}

/** Старые оценки −2…+2 (первая версия шкалы) в новые 1–100. */
export const fromOldLiking = (v: number) => ({ '-2': 10, '-1': 30, '0': 50, '1': 75, '2': 95 } as Record<string, number>)[String(v)] ?? v

export interface LikingStats {
  /** Всё время факта, минут (пересечения — один раз). */
  total: number
  /** Сколько из него оценено. */
  rated: number
  liked: number; neutral: number; disliked: number
  /** Средняя оценка по времени, 1–100, или null, если ничего не оценено. */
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
    if (typeof it.liking !== 'number') return
    r.rated += m
    weighted += m * it.liking
    if (it.liking >= LIKE_FROM) r.liked += m
    else if (it.liking <= DISLIKE_TO) r.disliked += m
    else r.neutral += m
  })
  if (r.rated > 0) r.average = Math.round(weighted / r.rated)
  for (const k of ['total', 'rated', 'liked', 'neutral', 'disliked'] as const) r[k] = Math.round(r[k])
  return r
}

/** Доли от оценённого времени (0…1). */
export const likingShares = (s: LikingStats) => (s.rated ? { liked: s.liked / s.rated, neutral: s.neutral / s.rated, disliked: s.disliked / s.rated } : null)

/** Удовлетворённость днём (1–100) или null, если оценено слишком мало времени. */
export const daySatisfaction = (s: LikingStats) => (s.average !== null && s.total > 0 && s.rated / s.total >= MIN_COVERAGE ? s.average : null)
