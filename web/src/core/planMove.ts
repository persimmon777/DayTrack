// Перетаскивание блока плана по шкале: длительность сохраняется, начало — с шагом 5 минут, в пределах дня.

export const MOVE_STEP_MIN = 5

/** Новое начало блока после сдвига пальца на `deltaY` пикселей при высоте часа `hourHeight`. */
export function movedStart(originalStart: number, duration: number, deltaY: number, hourHeight: number, window: { start: number; end: number }, stepMin = MOVE_STEP_MIN): number {
  const step = stepMin * 60000
  const raw = originalStart + (deltaY / hourHeight) * 3600000
  // Шаг считается от начала окна, чтобы время попадало на ровные 5 минут (10:05, 10:10…).
  const snapped = window.start + Math.round((raw - window.start) / step) * step
  const max = Math.max(window.start, window.end - duration)
  return Math.min(Math.max(snapped, window.start), max)
}

export interface Span { id: string; start: number; end: number }

/**
 * Новое расписание блоков дня после перетаскивания `dragId` к началу `rawStart`.
 * - подняли верхний край выше середины другого блока — встаёт на его начало, он и следующие сдвигаются позже;
 * - опустили нижний край ниже середины следующих — пройденные блоки поднимаются на освободившееся место, перетаскиваемый встаёт после них;
 * - порядок не изменился — блок просто сдвигается: вверх не дальше конца предыдущего, вниз — следующие при наложении сдвигаются позже.
 * Блоки никогда не наезжают друг на друга из-за перетаскивания; ничего не сдвигается раньше, чем было, кроме пройденных блоков.
 */
export function arrangeDrag(blocks: Span[], dragId: string, rawStart: number, window: { start: number; end: number }, stepMin = MOVE_STEP_MIN): Span[] {
  const sorted = [...blocks].sort((a, b) => a.start - b.start || a.end - b.end)
  const from = sorted.findIndex((b) => b.id === dragId)
  if (from < 0) return blocks.map((b) => ({ ...b }))
  const dragged = sorted[from]
  const dur = dragged.end - dragged.start
  // Пока палец не сдвинулся, блок остаётся на своём (возможно, не кратном 5 минутам) времени.
  const desired = rawStart === dragged.start ? dragged.start : snapStart(rawStart, dur, window, stepMin)
  const others = sorted.filter((b) => b.id !== dragId)
  const mid = (b: Span) => (b.start + b.end) / 2
  // Вверх решает верхний край блока (поднял выше середины соседа — встал на его место),
  // вниз — нижний край (опустил ниже середины соседа — прошёл его).
  const to = desired < dragged.start
    ? Math.min(from, others.filter((b) => mid(b) < desired).length)
    : Math.max(from, others.filter((b) => mid(b) < desired + dur).length)

  const out = new Map<string, Span>(sorted.map((b) => [b.id, { ...b }]))
  const place = (b: Span, start: number) => out.set(b.id, { id: b.id, start, end: start + (b.end - b.start) })
  // Блоки после перетаскиваемого сдвигаются позже ровно настолько, чтобы не было наложений.
  const cascade = (followers: Span[], cursor: number) => {
    for (const f of followers) {
      const cur = out.get(f.id)!
      if (cur.start < cursor) place(f, cursor)
      cursor = Math.max(cursor, out.get(f.id)!.end)
    }
  }

  let start: number
  if (to === from) {
    const prev = others[from - 1]
    const lower = prev ? Math.min(prev.end, dragged.start) : window.start
    start = Math.max(desired, lower)
    place(dragged, start)
    cascade(others.slice(from), start + dur)
  } else if (to < from) {
    const target = others[to]
    const before = others[to - 1]
    const lower = before ? before.end : window.start
    start = Math.min(Math.max(desired, lower), target.start)
    place(dragged, start)
    cascade(others.slice(to), start + dur)
  } else {
    const passed = others.slice(from, to)
    const shift = passed[0].start - dragged.start
    for (const p of passed) place(p, p.start - shift)
    const lastEnd = out.get(passed[passed.length - 1].id)!.end
    start = Math.max(desired, lastEnd)
    place(dragged, start)
    cascade(others.slice(to), start + dur)
  }
  return blocks.map((b) => out.get(b.id)!)
}

/** Начало с шагом `stepMin` минут от начала дня, в пределах дня. */
export function snapStart(rawStart: number, duration: number, window: { start: number; end: number }, stepMin = MOVE_STEP_MIN): number {
  const step = stepMin * 60000
  const snapped = window.start + Math.round((rawStart - window.start) / step) * step
  return Math.min(Math.max(snapped, window.start), Math.max(window.start, window.end - duration))
}
