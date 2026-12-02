import { useState } from 'preact/hooks'
import * as S from '../data/store'
import { dayEntries, dayFill, filledByFact, fillBackground } from '../data/calendar'
import { openSheet, closeSheet, Sheet } from './sheets'
import { BlockEditor, BlockDetail, FactEditor } from './sheets/editors'
import { ReminderEditor } from './sheets/more'
import { useSwipe } from './swipe'
import { addDays, DayKey, fmtDayLong, fmtMonth, fmtTime, resolve, todayKey, windowOf } from '../core/time'
import { daysIn, periodRange, shiftPeriod } from '../core/periods'

/** Календарь месяца: день закрашен цветами категорий запланированного, в клетке — время самого раннего дела. */
export function CalendarTab(props: { onOpenDay: (k: DayKey) => void }) {
  const [month, setMonth] = useState(todayKey())
  const [dir, setDir] = useState<'next' | 'prev' | ''>('')
  const go = (steps: number) => { setDir(steps > 0 ? 'next' : 'prev'); setMonth((m) => shiftPeriod(m, 'month', steps)) }
  const swipe = useSwipe(() => go(-1), () => go(1))
  const range = periodRange('month', month)
  const keys = daysIn(range)
  const today = todayKey()
  const blanks = (new Date(Math.floor(range[0] / 10000), Math.floor(range[0] / 100) % 100 - 1, 1).getDay() + 6) % 7
  const cells = keys.map((k) => {
    const entries = dayEntries(k)
    const fill = dayFill(entries)
    return { k, entries, fill, byFact: filledByFact(k) }
  })
  const isCurrent = today >= range[0] && today <= range[1]
  return (
    <div class="tab">
      <header class="topbar">
        <button class="icon-btn" aria-label="Предыдущий месяц" onClick={() => go(-1)}>‹</button>
        <span class="day-title">{fmtMonth(month)}</span>
        <div class="topbar-right">
          {!isCurrent && <button class="link small" onClick={() => { setDir(today > month ? 'next' : 'prev'); setMonth(today) }}>Сегодня</button>}
          <button class="icon-btn" aria-label="Следующий месяц" onClick={() => go(1)}>›</button>
        </div>
      </header>
      <div class="content swipe-area" {...swipe}>
        <div class={`mcal slide-${dir}`} key={range[0]}>
          {['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'].map((w) => <span class="cal-wd">{w}</span>)}
          {Array.from({ length: blanks }, () => <span />)}
          {cells.map(({ k, entries, fill, byFact }) => {
            const bg = fillBackground(fill.parts)
            const hasReminder = entries.some((e) => e.source === 'reminder')
            return (
              <button class={`mcal-cell ${bg ? 'filled' : ''} ${k === today ? 'today' : ''} ${k < today ? 'past' : ''} ${byFact ? 'by-fact' : ''}`}
                style={bg ? { background: bg } : undefined}
                aria-label={`${fmtDayLong(k)}: ${entries.length ? entries.map((e) => e.title).join(', ') : 'ничего не запланировано'}`}
                onClick={() => openSheet(() => <DayPopup dayKey={k} onOpenDay={props.onOpenDay} />)}>
                <span class="mcal-num">{k % 100}</span>
                {fill.earliest !== null && <span class="mcal-time">{fmtTime(fill.earliest)}</span>}
                {entries.length > 1 && <span class="mcal-more">+{entries.length - 1}</span>}
                {hasReminder && <span class="mcal-bell">🔔</span>}
                {byFact && <span class="mcal-fact" aria-label="по факту">✓</span>}
              </button>
            )
          })}
        </div>
        <p class="muted small pad">Цвет дня — категории дел по доле времени: по плану, а после заполненного вечернего разбора — по факту (такие дни отмечены ✓). В клетке — начало самого раннего дела. Сон в заливку не входит. Месяцы листаются свайпом влево и вправо.</p>
      </div>
    </div>
  )
}

/** Список дел дня по нажатию на клетку. */
function DayPopup(props: { dayKey: DayKey; onOpenDay: (k: DayKey) => void }) {
  // День внутри окна можно листать: свайпом влево-вправо или стрелками.
  const [dayKey, setDayKey] = useState(props.dayKey)
  const [dir, setDir] = useState<'next' | 'prev' | ''>('')
  const step = (n: number) => { setDir(n > 0 ? 'next' : 'prev'); setDayKey((k) => addDays(k, n)) }
  const swipe = useSwipe(() => step(-1), () => step(1))
  const entries = dayEntries(dayKey)
  const byFact = filledByFact(dayKey)
  const fill = dayFill(entries)
  const bg = fillBackground(fill.parts)
  const nextStart = () => {
    const last = Math.max(0, ...S.activeBlocks(S.day(dayKey)).map((b) => b.end))
    return last && last < windowOf(dayKey).end ? last : resolve(9, 0, dayKey)
  }
  const time = (e: (typeof entries)[number]) =>
    e.start === null ? 'весь день' : e.end !== null && e.end !== e.start ? `${fmtTime(e.start)}–${fmtTime(e.end)}` : fmtTime(e.start)
  return (
    <Sheet title="День">
      <div class="day-nav">
        <button class="icon-btn" aria-label="Предыдущий день" onClick={() => step(-1)}>‹</button>
        <span class="day-title">{fmtDayLong(dayKey)}</span>
        <button class="icon-btn" aria-label="Следующий день" onClick={() => step(1)}>›</button>
      </div>
      {bg && <div class="bar popup-bar" style={{ background: bg }} />}
      <div class={`group-body swipe-area slide-${dir}`} key={dayKey} {...swipe}>
        {byFact && <p class="pad muted small">По факту — вечерний разбор этого дня заполнен.</p>}
        {!entries.length && <p class="pad muted">На этот день ничего не запланировано.</p>}
        {entries.map((e) => (
          <div class={`row ${e.source !== 'schedule' ? 'tappable' : ''}`} onClick={() => {
            if (e.source === 'block') openSheet(() => <BlockDetail dayKey={dayKey} blockId={e.id} />)
            if (e.source === 'fact') { const f = S.day(dayKey)?.facts.find((x) => x.id === e.id); if (f) openSheet(() => <FactEditor dayKey={dayKey} fact={f} />) }
            if (e.source === 'reminder') { const r = S.getState().reminders.find((x) => `rem-${x.id}` === e.id); if (r) openSheet(() => <ReminderEditor reminder={r} dayKey={dayKey} />) }
          }}>
            <span class="popup-mark">{e.source === 'reminder' ? '🔔' : <i class="dot" style={{ background: e.color, marginRight: 0 }} />}</span>
            <span class="mono popup-time">{time(e)}</span>
            <span class="grow">{e.title}{e.source === 'schedule' && <span class="muted small"> · расписание</span>}</span>
          </div>
        ))}
      </div>
      <p class="muted small center-text">Дни листаются свайпом влево и вправо</p>
      <div class="sheet-actions">
        <button class="primary" onClick={() => openSheet(() => <BlockEditor dayKey={dayKey} start={nextStart()} />)}>＋ Запланировать на этот день</button>
        <div class="two">
          <button class="secondary" onClick={() => openSheet(() => <ReminderEditor dayKey={dayKey} />)}>🔔 Напоминание</button>
          <button class="secondary" onClick={() => { closeSheet(); props.onOpenDay(dayKey) }}>Открыть день</button>
        </div>
      </div>
    </Sheet>
  )
}
