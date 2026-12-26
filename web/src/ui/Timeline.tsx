import { useEffect, useRef, useState } from 'preact/hooks'
import { layout } from '../core/comparison'
import { swapDragSpans, type PlanBlockSpan } from '../core/planDrag'
import { fmtRange, fmtTime } from '../core/time'

export interface TimelineItem { id: string; title: string; start: number; end: number; color: string; badge?: string; badgeColor?: string; ghost?: boolean; /** Смежная категория: второй цвет и его доля. */ color2?: string; share?: number }
export interface TimelineColumn {
  items: TimelineItem[]
  onTapItem?: (id: string) => void
  onTapSpace?: (time: number) => void
  /** Сдвиг блоков перетаскиванием; включён только у плана. */
  onMoveItems?: (moves: PlanBlockSpan[]) => void
}

const LONG_PRESS_MS = 360
const MOVE_SLOP = 10
const EDGE_SCROLL_PX = 64
const EDGE_SCROLL_STEP = 10

interface DragPreview { id: string; column: number; spans: PlanBlockSpan[] }
interface Gesture {
  kind: 'mouse' | 'touch'
  touchId: number
  id: string
  column: number
  startX: number
  startY: number
  lastX: number
  lastY: number
  startScrollY: number
  active: boolean
  dragged: boolean
  timer: number
  raf: number
  cleanup: () => void
}

function sameSpans(a: PlanBlockSpan[] | undefined, b: PlanBlockSpan[]): boolean {
  if (!a || a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) if (a[i].id !== b[i].id || a[i].start !== b[i].start || a[i].end !== b[i].end) return false
  return true
}

/** Шкала дня с одной или несколькими колонками рядом. */
export function Timeline(props: { window: { start: number; end: number }; columns: TimelineColumn[]; titles: string[]; now?: number | null; hourHeight?: number }) {
  const hh = props.hourHeight ?? 56
  const compact = hh < 40
  const hours = Math.max(1, Math.round((props.window.end - props.window.start) / 3600000))
  const total = hours * hh
  const y = (t: number) => (Math.min(Math.max(t - props.window.start, 0), props.window.end - props.window.start) / 3600000) * hh
  const timeAt = (offsetY: number) => {
    const sec = (Math.min(Math.max(offsetY, 0), total) / hh) * 3600
    const snapped = Math.floor(sec / 900) * 900
    return props.window.start + Math.min(snapped * 1000, props.window.end - props.window.start - 900000)
  }

  const rootRef = useRef<HTMLDivElement>(null)
  const columnsRef = useRef(props.columns)
  columnsRef.current = props.columns
  const windowRef = useRef(props.window)
  windowRef.current = props.window
  const hhRef = useRef(hh)
  hhRef.current = hh
  const gestureRef = useRef<Gesture | null>(null)
  const previewRef = useRef<DragPreview | null>(null)
  const suppressClickUntil = useRef(0)
  const [drag, setDrag] = useState<DragPreview | null>(null)

  const updatePreview = (clientY: number) => {
    const g = gestureRef.current
    if (!g || !g.active) return
    const col = columnsRef.current[g.column]
    if (!col) return
    const blocks = col.items.filter((i) => !i.ghost).map((i) => ({ id: i.id, start: i.start, end: i.end }))
    const item = blocks.find((b) => b.id === g.id)
    if (!item) return
    // Сдвиг пальца/курсора плюс прокрутка страницы: шкала едет под неподвижной рукой.
    const deltaY = clientY - g.startY + (window.scrollY - g.startScrollY)
    const rawStart = item.start + (deltaY / hhRef.current) * 3600000
    const spans = swapDragSpans(blocks, g.id, rawStart, windowRef.current)
    if (sameSpans(previewRef.current?.spans, spans)) return
    previewRef.current = { id: g.id, column: g.column, spans }
    setDrag(previewRef.current)
  }

  const finishGesture = (commit: boolean) => {
    const g = gestureRef.current
    if (!g) return
    gestureRef.current = null
    clearTimeout(g.timer)
    cancelAnimationFrame(g.raf)
    g.cleanup()
    if (g.active) {
      document.body.classList.remove('tl-dragging')
      suppressClickUntil.current = Date.now() + 400
      // Сначала сохраняем перенос, пока превью ещё на экране: иначе блоки
      // на миг вернулись бы на старые места перед перерисовкой.
      if (commit) {
        const col = columnsRef.current[g.column]
        const preview = previewRef.current
        const moves: PlanBlockSpan[] = []
        for (const s of preview?.spans ?? []) {
          const item = col?.items.find((i) => i.id === s.id)
          if (item && !item.ghost && (item.start !== s.start || item.end !== s.end)) moves.push(s)
        }
        if (moves.length) col?.onMoveItems?.(moves)
      }
    } else if (g.dragged && g.kind === 'mouse') {
      suppressClickUntil.current = Date.now() + 400
    }
    previewRef.current = null
    setDrag(null)
  }

  const beginGesture = (kind: 'mouse' | 'touch', clientX: number, clientY: number, item: TimelineItem, columnIndex: number, touchId = -1) => {
    if (gestureRef.current) return
    const g: Gesture = {
      kind, touchId, id: item.id, column: columnIndex,
      startX: clientX, startY: clientY, lastX: clientX, lastY: clientY,
      startScrollY: window.scrollY,
      active: false, dragged: false, timer: 0, raf: 0, cleanup: () => {},
    }
    const onMove = (x: number, y: number) => {
      const cur = gestureRef.current
      if (!cur || cur !== g) return
      const dist = Math.hypot(x - cur.startX, y - cur.startY)
      if (!cur.active) {
        if (dist > MOVE_SLOP) {
          cur.dragged = true
          // Касание до долгого нажатия — обычная прокрутка страницы.
          if (cur.kind === 'touch') { finishGesture(false); return }
        }
        cur.lastX = x
        cur.lastY = y
        return
      }
      cur.dragged = true
      cur.lastX = x
      cur.lastY = y
      updatePreview(y)
    }
    const activate = () => {
      const cur = gestureRef.current
      if (!cur || cur !== g) return
      cur.active = true
      document.body.classList.add('tl-dragging')
      if (typeof navigator.vibrate === 'function') try { navigator.vibrate(10) } catch { /* вибрация необязательна */ }
      updatePreview(cur.lastY)
      const tick = () => {
        const now = gestureRef.current
        if (!now || now !== g || !now.active) return
        if (now.dragged) {
          if (now.lastY < EDGE_SCROLL_PX) window.scrollBy(0, -EDGE_SCROLL_STEP)
          else if (now.lastY > window.innerHeight - EDGE_SCROLL_PX) window.scrollBy(0, EDGE_SCROLL_STEP)
          updatePreview(now.lastY)
        }
        now.raf = window.requestAnimationFrame(tick)
      }
      g.raf = window.requestAnimationFrame(tick)
    }
    if (kind === 'mouse') {
      const onMouseMove = (ev: MouseEvent) => onMove(ev.clientX, ev.clientY)
      const onMouseUp = () => finishGesture(true)
      const onBlur = () => finishGesture(false)
      window.addEventListener('mousemove', onMouseMove)
      window.addEventListener('mouseup', onMouseUp)
      window.addEventListener('blur', onBlur)
      g.cleanup = () => {
        window.removeEventListener('mousemove', onMouseMove)
        window.removeEventListener('mouseup', onMouseUp)
        window.removeEventListener('blur', onBlur)
      }
    } else {
      const findTouch = (list: TouchList) => {
        for (let i = 0; i < list.length; i++) if (list[i].identifier === g.touchId) return list[i]
        return null
      }
      const onTouchMove = (ev: TouchEvent) => {
        const cur = gestureRef.current
        if (!cur || cur !== g) return
        const t = findTouch(ev.touches)
        if (!t) return
        if (!cur.active) { onMove(t.clientX, t.clientY); return }
        if (ev.cancelable) ev.preventDefault()
        onMove(t.clientX, t.clientY)
      }
      const onTouchEnd = (ev: TouchEvent) => {
        if (gestureRef.current !== g || !findTouch(ev.changedTouches)) return
        finishGesture(true)
      }
      const onTouchCancel = (ev: TouchEvent) => {
        if (gestureRef.current !== g || !findTouch(ev.changedTouches)) return
        finishGesture(false)
      }
      const onBlur = () => finishGesture(false)
      window.addEventListener('touchmove', onTouchMove, { passive: false })
      window.addEventListener('touchend', onTouchEnd)
      window.addEventListener('touchcancel', onTouchCancel)
      window.addEventListener('blur', onBlur)
      g.cleanup = () => {
        window.removeEventListener('touchmove', onTouchMove)
        window.removeEventListener('touchend', onTouchEnd)
        window.removeEventListener('touchcancel', onTouchCancel)
        window.removeEventListener('blur', onBlur)
      }
    }
    gestureRef.current = g
    g.timer = window.setTimeout(activate, LONG_PRESS_MS)
  }

  useEffect(() => {
    const root = rootRef.current
    if (!root) return
    // touchstart слушаем сами: Preact на устройствах без поддержки касаний
    // вешает onTouchStart под неверным именем события.
    const onTouchStart = (ev: TouchEvent) => {
      if (ev.touches.length !== 1) return
      const blockEl = (ev.target as Element | null)?.closest?.('.tl-block') as HTMLElement | null
      if (!blockEl || blockEl.classList.contains('ghost')) return
      const columnIndex = Number(blockEl.dataset.column)
      const col = columnsRef.current[columnIndex]
      const item = col?.items.find((i) => i.id === blockEl.dataset.id)
      if (!col?.onMoveItems || !item || item.ghost) return
      const t = ev.touches[0]
      beginGesture('touch', t.clientX, t.clientY, item, columnIndex, t.identifier)
    }
    root.addEventListener('touchstart', onTouchStart, { passive: true })
    return () => {
      root.removeEventListener('touchstart', onTouchStart)
      finishGesture(false)
    }
  }, [])

  return (
    <div class="timeline-wrap" ref={rootRef}>
      <div class="timeline-header">
        <span class="gutter" />
        {props.titles.map((t) => <span class="col-title">{t}</span>)}
      </div>
      <div class="timeline" style={{ height: total }}>
        {Array.from({ length: hours }, (_, i) => (
          <div class="hour" id={`hour-${i}`} style={{ top: i * hh, height: hh }}>
            <span class="hour-label">{fmtTime(props.window.start + i * 3600000)}</span>
          </div>
        ))}
        <div class="columns">
          {props.columns.map((col, columnIndex) => {
            const preview = drag && drag.column === columnIndex ? drag : null
            const spans = preview ? new Map(preview.spans.map((s) => [s.id, s])) : null
            const items = spans
              ? col.items.map((item) => { const s = spans.get(item.id); return s && !item.ghost ? { ...item, start: s.start, end: s.end } : item })
              : col.items
            const slots = layout(items.map((i) => ({ start: i.start, end: i.end })))
            return (
              <div class="tl-column" onClick={(e) => {
                if (Date.now() < suppressClickUntil.current || gestureRef.current?.active) return
                if (!col.onTapSpace || e.target !== e.currentTarget) return
                const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
                col.onTapSpace(timeAt(e.clientY - rect.top))
              }}>
                {items.map((item, idx) => {
                  const top = y(item.start)
                  const height = Math.max(y(item.end) - top, compact ? 14 : 22)
                  const s = slots[idx]
                  const width = 100 / s.columnCount
                  const movable = !item.ghost && !!col.onMoveItems
                  const dragging = preview?.id === item.id
                  const shifting = !!preview && !dragging && (item.start !== col.items[idx].start || item.end !== col.items[idx].end)
                  return (
                    <div class={`tl-block ${item.ghost ? 'ghost' : ''} ${compact ? 'compact' : ''} ${item.color2 ? 'mixed' : ''} ${movable ? 'movable' : ''} ${dragging ? 'dragging' : ''} ${shifting ? 'shifting' : ''}`}
                      key={item.id}
                      data-id={item.id}
                      data-column={columnIndex}
                      draggable={false}
                      style={{ top, height, left: `calc(${s.column * width}% + 1px)`, width: `calc(${width}% - 2px)`, '--c': item.color, ...(item.color2 ? { '--c2': item.color2, '--split': `${Math.round((1 - (item.share ?? 0.5)) * 100)}%` } : {}) } as never}
                      onClick={(e) => {
                        e.stopPropagation()
                        if (Date.now() < suppressClickUntil.current || gestureRef.current?.active) return
                        if (!item.ghost) col.onTapItem?.(item.id)
                      }}
                      onMouseDown={(e) => {
                        if (e.button !== 0 || !movable) return
                        // Не даём браузеру начать выделение текста вместо переноса.
                        e.preventDefault()
                        beginGesture('mouse', e.clientX, e.clientY, item, columnIndex)
                      }}
                      onDragStart={(e) => { if (movable) e.preventDefault() }}
                      onContextMenu={(e) => { if (movable) e.preventDefault() }}>
                      {compact
                        ? <span class="tl-line"><b>{item.ghost ? '↑ ' : ''}{item.title}</b> <span class="tl-time">{fmtRange(item.start, item.end)}</span></span>
                        : <>
                          <b class="tl-title" style={{ WebkitLineClamp: height > 52 ? 2 : 1 }}>{item.ghost ? '↑ ' : ''}{item.title}</b>
                          {height >= 36 && <span class="tl-time">{fmtRange(item.start, item.end)}</span>}
                        </>}
                      {item.badge && <span class="tl-badge" style={{ color: item.badgeColor }}>{item.badge}</span>}
                    </div>
                  )
                })}
              </div>
            )
          })}
        </div>
        {props.now && props.now >= props.window.start && props.now < props.window.end && <div class="now-line" style={{ top: y(props.now) }} />}
      </div>
    </div>
  )
}

/** Прокрутить шкалу к нужному часу. */
export function scrollToHour(hour: number) {
  requestAnimationFrame(() => {
    const el = document.getElementById(`hour-${Math.min(Math.max(hour, 0), 23)}`)
    if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 120 })
  })
}
