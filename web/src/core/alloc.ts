// Распределение времени по категориям.
// 1) Если дела пересекаются по времени, общее время считается один раз, а время пересечения делится между ними поровну:
//    два дела с 10:00 до 11:00 — это час, по 30 минут каждому.
// 2) Смежная категория: дело может делиться между двумя категориями, например «Готовка под подкаст» — 60% быт, 40% отдых.
import { minutesBetween } from './time'

export interface Span { start: number; end: number }
export interface Mix { categoryId: string; share: number }
export interface AllocItem<K = string> extends Span { categoryId: string | null; kind?: K; mix?: (Mix & { kind?: K }) | null }

/** Время объединения интервалов в минутах (пересечения — один раз). */
export function unionMinutes(spans: Span[]): number {
  const s = spans.filter((x) => x.end > x.start).sort((a, b) => a.start - b.start)
  let total = 0, curStart = -Infinity, curEnd = -Infinity
  for (const x of s) {
    if (x.start > curEnd) { if (curEnd > curStart) total += curEnd - curStart; curStart = x.start; curEnd = x.end }
    else curEnd = Math.max(curEnd, x.end)
  }
  if (curEnd > curStart) total += curEnd - curStart
  return Math.round(total / 60000)
}

/** Сколько минут достаётся каждому интервалу, если время пересечений делить поровну. Сумма равна unionMinutes. */
export function effectiveMinutes(spans: Span[]): number[] {
  const points = [...new Set(spans.flatMap((s) => [s.start, s.end]))].sort((a, b) => a - b)
  const result = spans.map(() => 0)
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i], b = points[i + 1]
    const active = spans.map((s, j) => (s.start <= a && s.end >= b && s.end > s.start ? j : -1)).filter((j) => j >= 0)
    if (!active.length) continue
    const share = (b - a) / 60000 / active.length
    for (const j of active) result[j] += share
  }
  // Если пересечений нет, возвращаем ровно minutesBetween, чтобы не расходиться с остальным приложением из-за округления.
  return result.map((m, j) => (Math.abs(m - (spans[j].end - spans[j].start) / 60000) < 1e-6 ? minutesBetween(spans[j].start, spans[j].end) : m))
}

/** Доли категорий одного дела: основная получает остаток после смежной. */
export function splitByMix<K>(item: AllocItem<K>, minutes: number): { categoryId: string | null; kind?: K; minutes: number }[] {
  const share = item.mix && item.mix.categoryId !== item.categoryId ? Math.min(0.9, Math.max(0.1, item.mix.share)) : 0
  if (!share) return [{ categoryId: item.categoryId, kind: item.kind, minutes }]
  return [
    { categoryId: item.categoryId, kind: item.kind, minutes: minutes * (1 - share) },
    { categoryId: item.mix!.categoryId, kind: item.mix!.kind, minutes: minutes * share },
  ]
}

/** Все доли всех дел: с учётом пересечений и смежных категорий. */
export function allocate<K>(items: AllocItem<K>[]): { index: number; categoryId: string | null; kind?: K; minutes: number }[] {
  const eff = effectiveMinutes(items)
  return items.flatMap((it, index) => splitByMix(it, eff[index]).map((p) => ({ ...p, index })))
}

/** Текст доли: «Быт 60% · Отдых 40%». */
export const mixLabel = (primary: string, secondary: string, share: number) =>
  `${primary} ${Math.round((1 - share) * 100)}% · ${secondary} ${Math.round(share * 100)}%`
