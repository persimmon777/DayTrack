import * as S from './store'
import type { CategoryKind } from '../core/kinds'
import { DayKey, endAfter, resolve, todayKey } from '../core/time'
import { occurs } from '../core/periods'
import { effectiveMinutes } from '../core/alloc'

/** Что запланировано на день: блоки плана, занятия расписания (если ещё не подставлены) и напоминания. */
export interface CalendarEntry {
  id: string
  start: number | null
  end: number | null
  title: string
  color: string
  kind: CategoryKind | null
  source: 'block' | 'schedule' | 'reminder' | 'fact'
  /** Смежная категория: её цвет и доля времени. */
  mix?: { color: string; share: number }
}

export function calendarEntries(key: DayKey): CalendarEntry[] {
  const st = S.getState()
  const d = st.days[key]
  const out: CalendarEntry[] = S.activeBlocks(d).map((b) => {
    const c = S.category(b.categoryId)
    return { id: b.id, start: b.start, end: b.end, title: b.title, color: c?.color ?? '#7F8C8D', kind: c?.kind ?? null, source: 'block', ...mixOf(b.mix) }
  })
  if (key >= todayKey() && !d?.scheduleApplied && !d?.lockedAt) {
    for (const r of S.rulesFor(key)) {
      const start = resolve(Math.floor(r.startMinute / 60), r.startMinute % 60, key)
      const c = S.category(r.categoryId)
      out.push({ id: `rule-${r.id}`, start, end: endAfter(start, r.endMinute), title: r.title, color: c?.color ?? '#7F8C8D', kind: c?.kind ?? null, source: 'schedule' })
    }
  }
  for (const r of st.reminders) {
    if (!occurs(key, r.firstDay, r.repeat)) continue
    const start = r.minute === null ? null : resolve(Math.floor(r.minute / 60), r.minute % 60, key)
    out.push({ id: `rem-${r.id}`, start, end: null, title: r.title, color: '#F0932B', kind: null, source: 'reminder' })
  }
  return out.sort((a, b) => (a.start ?? -1) - (b.start ?? -1))
}

const mixOf = (mix: { categoryId: string; share: number } | null | undefined) => {
  const c = mix ? S.category(mix.categoryId) : undefined
  return c && mix ? { mix: { color: c.color, share: mix.share } } : {}
}

/** День закрашивается по факту, когда вечерний разбор заполнен и есть записи факта. */
export const filledByFact = (key: DayKey) => {
  const st = S.getState()
  return !!st.reflections[key] && (st.days[key]?.facts.length ?? 0) > 0
}

/** Что было на самом деле: записи факта и напоминания. */
export function factEntries(key: DayKey): CalendarEntry[] {
  const st = S.getState()
  const out: CalendarEntry[] = (st.days[key]?.facts ?? []).map((f) => {
    const c = S.category(f.categoryId)
    return { id: f.id, start: f.start, end: f.end, title: f.title, color: c?.color ?? '#7F8C8D', kind: c?.kind ?? null, source: 'fact' as const, ...mixOf(f.mix) }
  })
  for (const r of st.reminders) {
    if (!occurs(key, r.firstDay, r.repeat)) continue
    const start = r.minute === null ? null : resolve(Math.floor(r.minute / 60), r.minute % 60, key)
    out.push({ id: `rem-${r.id}`, start, end: null, title: r.title, color: '#F0932B', kind: null, source: 'reminder' })
  }
  return out.sort((a, b) => (a.start ?? -1) - (b.start ?? -1))
}

/** Записи для клетки календаря: по факту после вечернего разбора, иначе по плану. */
export const dayEntries = (key: DayKey) => (filledByFact(key) ? factEntries(key) : calendarEntries(key))

/**
 * Заливка дня: доли категорий по запланированному времени и время самого раннего дела.
 * Сон в заливку и в «самое раннее» не входит: иначе он закрашивал бы почти весь день.
 */
export function dayFill(entries: CalendarEntry[]) {
  const timed = entries.filter((e) => e.source !== 'reminder' && e.start !== null && e.end !== null && e.kind !== 'sleep')
  const byColor = new Map<string, number>()
  const add = (color: string, m: number) => byColor.set(color, (byColor.get(color) ?? 0) + m)
  // Пересечения делятся поровну, смежная категория получает свою долю.
  const eff = effectiveMinutes(timed.map((e) => ({ start: e.start!, end: e.end! })))
  timed.forEach((e, i) => {
    if (e.mix) { add(e.color, eff[i] * (1 - e.mix.share)); add(e.mix.color, eff[i] * e.mix.share) }
    else add(e.color, eff[i])
  })
  const parts = [...byColor].map(([color, minutes]) => ({ color, minutes })).filter((p) => p.minutes > 0).sort((a, b) => b.minutes - a.minutes)
  const total = parts.reduce((a, p) => a + p.minutes, 0)
  const earliest = entries.filter((e) => e.start !== null && e.kind !== 'sleep').map((e) => e.start!).sort((a, b) => a - b)[0] ?? null
  return { parts, total, earliest }
}

/** CSS-фон с полосами категорий слева направо пропорционально времени. */
export function fillBackground(parts: { color: string; minutes: number }[]): string | undefined {
  const total = parts.reduce((a, p) => a + p.minutes, 0)
  if (!total) return undefined
  let acc = 0
  const stops = parts.map((p) => {
    const from = (acc / total) * 100
    acc += p.minutes
    const to = (acc / total) * 100
    return `${p.color} ${from.toFixed(2)}% ${to.toFixed(2)}%`
  })
  return `linear-gradient(to right, ${stops.join(', ')})`
}
