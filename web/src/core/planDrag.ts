// Перетаскивание блоков плана по шкале: блок, который протащили через соседа,
// встаёт на место соседа, а сосед — на прежнее место перетаскиваемого блока.
// Так блоки меняются местами по цепочке, не наезжая друг на друга.

export interface PlanBlockSpan { id: string; start: number; end: number }
export interface DayWindow { start: number; end: number }

export const MOVE_SNAP_MS = 15 * 60 * 1000

/** Ближайшее к rawStart положение с шагом 15 минут от исходного времени блока, в пределах дня. */
export function snapDragStart(originalStart: number, rawStart: number, duration: number, window: DayWindow): number {
  const snapped = originalStart + Math.round((rawStart - originalStart) / MOVE_SNAP_MS) * MOVE_SNAP_MS
  const min = window.start
  const max = Math.max(min, window.end - duration)
  return Math.min(Math.max(snapped, min), max)
}

/** Новые времена блоков после перетаскивания `dragId` к моменту `targetStart`. */
export function swapDragSpans(
  blocks: PlanBlockSpan[],
  dragId: string,
  targetStart: number,
  window: DayWindow,
): PlanBlockSpan[] {
  const original = blocks.map((b) => ({ ...b })).sort((a, b) => a.start - b.start)
  const from = original.findIndex((b) => b.id === dragId)
  if (from < 0) return original
  const dragged = original[from]
  const duration = Math.max(0, dragged.end - dragged.start)
  const target = snapDragStart(dragged.start, targetStart, duration, window)
  if (target === dragged.start) return original

  const slots = original.map((b) => b.start)
  const others = original.filter((b) => b.id !== dragId)
  const center = (b: PlanBlockSpan) => b.start + Math.max(0, b.end - b.start) / 2
  const desiredCenter = target + duration / 2
  // Куда встаёт перетаскиваемый блок в порядке центров: блоки с центрами раньше него
  // остаются выше, остальные сдвигаются на его прежнее место.
  const to = others.filter((b) => center(b) < desiredCenter).length

  const byId = new Map(original.map((b) => [b.id, b]))
  const arranged = (index: number): PlanBlockSpan[] => {
    const order = others.slice()
    order.splice(index, 0, dragged)
    const starts = new Map(order.map((b, i) => [b.id, slots[i]]))
    return original.map((b) => ({ id: b.id, start: starts.get(b.id)!, end: starts.get(b.id)! + Math.max(0, b.end - b.start) }))
  }
  const withTarget = (spans: PlanBlockSpan[]): PlanBlockSpan[] =>
    spans.map((s) => s.id === dragId ? { id: s.id, start: target, end: target + duration } : s)
  const valid = (spans: PlanBlockSpan[]): boolean => {
    const moved = new Set(spans.filter((s) => byId.get(s.id)!.start !== s.start).map((s) => s.id))
    for (const s of spans) {
      if (!moved.has(s.id)) continue
      if (s.start < window.start || s.end > window.end) return false
    }
    for (let a = 0; a < spans.length; a++) {
      for (let b = a + 1; b < spans.length; b++) {
        const x = spans[a], y = spans[b]
        if (!moved.has(x.id) && !moved.has(y.id)) continue
        if (x.start < y.end && y.start < x.end) return false
      }
    }
    return true
  }

  // Если цель свободна — блок просто встаёт на неё, соседей не трогаем.
  const free = withTarget(original)
  if (valid(free)) return free

  // Иначе ищем ближайшую к желаемой позицию в порядке, где все блоки помещаются без наложений.
  const step = to > from ? -1 : 1
  for (let index = to; index !== from; index += step) {
    const spans = arranged(index)
    if (!valid(spans)) continue
    // За пределами места, куда встал блок, можно продолжить движение по свободному времени.
    const beyond = index > from ? target >= slots[index] : target <= slots[index]
    if (beyond) {
      const moved = withTarget(spans)
      if (valid(moved)) return moved
    }
    return spans
  }
  // Обмен не помещается (например, длинный блок не влезает в место короткого) — оставляем как было.
  return original
}
