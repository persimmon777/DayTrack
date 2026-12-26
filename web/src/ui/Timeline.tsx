import { useEffect, useRef, useState } from 'preact/hooks'
import { layout } from '../core/comparison'
import { fmtRange, fmtTime } from '../core/time'
import { arrangeDrag, type Span } from '../core/planMove'

export interface TimelineItem { id: string; title: string; start: number; end: number; color: string; badge?: string; badgeColor?: string; ghost?: boolean; /** Смежная категория: второй цвет и его доля. */ color2?: string; share?: number }
export interface TimelineColumn {
  items: TimelineItem[]
  onTapItem?: (id: string) => void
  onTapSpace?: (time: number) => void
  /** Перетаскивание блоков: новые времена всех сдвинутых блоков (перетаскиваемого и соседей). Включается только там, где передано. */
  onMoveItems?: (moves: Span[], draggedId: string) => void
}

/** Сколько держать палец на блоке, чтобы он «приподнялся» и его можно было перетаскивать. */
const HOLD_MS = 280
/** Сдвиг пальца до этого порога — ещё касание; дальше до долгого нажатия — прокрутка страницы. */
const SLOP_PX = 8
const EDGE_PX = 90

interface Drag {
  id: string
  column: number
  originalStart: number
  duration: number
  startY: number
  startScroll: number
  lastY: number
  active: boolean
  timer: number
  raf: number
  touch: boolean
  detach: () => void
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

  // MARK: Перетаскивание
  const [preview, setPreview] = useState<{ id: string; column: number; spans: Map<string, Span> } | null>(null)
  const drag = useRef<Drag | null>(null)
  const suppressClickUntil = useRef(0)
  const latest = useRef({ window: props.window, hh, columns: props.columns })
  latest.current = { window: props.window, hh, columns: props.columns }

  // Расстановка блоков колонки при текущем положении пальца.
  const arrange = (d: Drag): Span[] => {
    const { window: win, hh: h, columns } = latest.current
    const deltaY = d.lastY - d.startY + (window.scrollY - d.startScroll)
    const rawStart = deltaY === 0 ? d.originalStart : d.originalStart + (deltaY / h) * 3600000
    const blocks = (columns[d.column]?.items ?? []).filter((i) => !i.ghost).map((i) => ({ id: i.id, start: i.start, end: i.end }))
    return arrangeDrag(blocks, d.id, rawStart, win)
  }

  const update = () => {
    const d = drag.current
    if (!d || !d.active) return
    const spans = arrange(d)
    setPreview((p) => {
      if (p && p.id === d.id && spans.every((s) => { const q = p.spans.get(s.id); return q && q.start === s.start && q.end === s.end })) return p
      return { id: d.id, column: d.column, spans: new Map(spans.map((s) => [s.id, s])) }
    })
  }

  // У края экрана шкала прокручивается сама, пока палец держит блок.
  const autoScroll = () => {
    const d = drag.current
    if (!d || !d.active) return
    const bottomLimit = window.innerHeight - EDGE_PX - 60
    const speed = d.lastY < EDGE_PX ? -Math.ceil((EDGE_PX - d.lastY) / 8) : d.lastY > bottomLimit ? Math.ceil((d.lastY - bottomLimit) / 8) : 0
    if (speed) { window.scrollBy(0, speed); update() }
    d.raf = requestAnimationFrame(autoScroll)
  }

  const finish = (commit: boolean) => {
    const d = drag.current
    if (!d) return
    drag.current = null
    clearTimeout(d.timer)
    cancelAnimationFrame(d.raf)
    d.detach()
    if (!d.active) return
    document.body.classList.remove('tl-dragging')
    suppressClickUntil.current = Date.now() + 450
    const col = latest.current.columns[d.column]
    const moves = commit ? arrange(d).filter((s) => { const i = col?.items.find((x) => x.id === s.id); return i && (i.start !== s.start || i.end !== s.end) }) : []
    // Сначала сохраняем перенос, потом убираем превью, чтобы блоки не мелькнули на старых местах.
    if (moves.length) col?.onMoveItems?.(moves, d.id)
    setPreview(null)
  }

  const activate = () => {
    const d = drag.current
    if (!d || d.active) return
    d.active = true
    document.body.classList.add('tl-dragging')
    ;(navigator as Navigator & { vibrate?: (ms: number) => boolean }).vibrate?.(10)
    setPreview({ id: d.id, column: d.column, spans: new Map() })
    d.raf = requestAnimationFrame(autoScroll)
  }

  const begin = (item: TimelineItem, column: number, clientY: number, clientX: number, touch: boolean) => {
    if (drag.current) return
    const onMove = (y: number, x: number, ev: Event) => {
      const d = drag.current
      if (!d) return
      if (!d.active) {
        const moved = Math.hypot(x - clientX, y - clientY) > SLOP_PX
        // До долгого нажатия палец просто прокручивает страницу; мышь начинает тащить сразу.
        if (moved) { if (d.touch) { finish(false); return } activate() } else return
      }
      ev.preventDefault()
      d.lastY = y
      update()
    }
    const tm = (e: TouchEvent) => onMove(e.touches[0].clientY, e.touches[0].clientX, e)
    const mm = (e: MouseEvent) => onMove(e.clientY, e.clientX, e)
    const end = () => finish(true)
    const cancel = () => finish(false)
    if (touch) {
      document.addEventListener('touchmove', tm, { passive: false })
      document.addEventListener('touchend', end)
      document.addEventListener('touchcancel', cancel)
    } else {
      document.addEventListener('mousemove', mm)
      document.addEventListener('mouseup', end)
    }
    drag.current = {
      id: item.id, column, originalStart: item.start, duration: item.end - item.start,
      startY: clientY, startScroll: window.scrollY, lastY: clientY, active: false, raf: 0, touch,
      timer: touch ? window.setTimeout(activate, HOLD_MS) : 0,
      detach: () => {
        document.removeEventListener('touchmove', tm)
        document.removeEventListener('touchend', end)
        document.removeEventListener('touchcancel', cancel)
        document.removeEventListener('mousemove', mm)
        document.removeEventListener('mouseup', end)
      },
    }
  }
  useEffect(() => () => finish(false), [])
  return (
    <div class="timeline-wrap">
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
          {props.columns.map((col, colIndex) => {
            // Пока блок тащат, он рисуется на новом месте, и раскладка пересчитывается вживую.
            const moved = preview && preview.column === colIndex ? preview.spans : null
            const items = col.items.map((i) => { const m = moved?.get(i.id); return m ? { ...i, start: m.start, end: m.end } : i })
            const slots = layout(items.map((i) => ({ start: i.start, end: i.end })))
            return (
              <div class="tl-column" onClick={(e) => {
                if (!col.onTapSpace || e.target !== e.currentTarget) return
                const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
                col.onTapSpace(timeAt(e.clientY - rect.top))
              }}>
                {items.map((item, idx) => {
                  const top = y(item.start)
                  const height = Math.max(y(item.end) - top, compact ? 14 : 22)
                  const s = slots[idx]
                  const width = 100 / s.columnCount
                  const movable = !!col.onMoveItems && !item.ghost
                  const dragging = preview?.id === item.id && movable
                  const shifting = !!moved && !dragging && moved.has(item.id)
                  return (
                    <div class={`tl-block ${item.ghost ? 'ghost' : ''} ${compact ? 'compact' : ''} ${item.color2 ? 'mixed' : ''} ${movable ? 'movable' : ''} ${dragging ? 'dragging' : ''} ${shifting ? 'shifting' : ''}`}
                      style={{ top, height, left: `calc(${s.column * width}% + 1px)`, width: `calc(${width}% - 2px)`, '--c': item.color, ...(item.color2 ? { '--c2': item.color2, '--split': `${Math.round((1 - (item.share ?? 0.5)) * 100)}%` } : {}) } as never}
                      onTouchStart={movable ? (e) => { if (e.touches.length === 1) begin(col.items[idx], colIndex, e.touches[0].clientY, e.touches[0].clientX, true) } : undefined}
                      onMouseDown={movable ? (e) => { if (e.button === 0) begin(col.items[idx], colIndex, e.clientY, e.clientX, false) } : undefined}
                      onContextMenu={movable ? (e) => e.preventDefault() : undefined}
                      onClick={(e) => { e.stopPropagation(); if (Date.now() < suppressClickUntil.current) return; if (!item.ghost) col.onTapItem?.(item.id) }}>
                      {dragging && <span class="tl-drag-time">{fmtRange(item.start, item.end)}</span>}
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
