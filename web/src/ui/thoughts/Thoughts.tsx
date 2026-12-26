import { useEffect, useRef, useState } from 'preact/hooks'
import * as S from '../../data/store'
import type { Thought } from '../../data/model'
import { Card, Fold, Group } from '../kit'
import { Sheet, closeSheet, openSheet, toast } from '../sheets'
import { useStore } from '../hooks'
import { findSimilar, frequencyText, guessKind, hitsWithin, isFaded, isHot, kindInfo, lastHit, thoughtKinds, HOT_DAYS, HOT_HITS, type ThoughtKind } from '../../core/thoughts'
import { addDays, fmtDay, fmtTime, keyOf, todayKey } from '../../core/time'

// MARK: Быстрый доступ

// iOS открывает клавиатуру только если поле получило фокус прямо в обработчике нажатия.
// Окно рисуется чуть позже, поэтому сначала фокусируется невидимое поле, а затем фокус переходит в настоящее.
let proxy: HTMLInputElement | null = null
function focusProxy() {
  if (!proxy) {
    proxy = document.createElement('input')
    proxy.setAttribute('aria-hidden', 'true')
    Object.assign(proxy.style, { position: 'fixed', top: '0', left: '0', opacity: '0', height: '0', fontSize: '16px', pointerEvents: 'none' })
    document.body.appendChild(proxy)
  }
  proxy.focus()
}
const releaseProxy = () => { proxy?.remove(); proxy = null }

export function openThoughts() {
  focusProxy()
  openSheet(() => <ThoughtsSheet />)
}

/** Кнопка 💭 на всех вкладках, слева внизу. Точка — есть мысли, которые возвращаются. */
export function ThoughtsButton() {
  useStore()
  const hot = S.hotThoughts().length
  return (
    <button class="thought-fab" aria-label="Лист мыслей" onClick={openThoughts}>
      💭{hot > 0 && <span class="thought-dot">{hot}</span>}
    </button>
  )
}

// MARK: Лист мыслей

export function ThoughtsSheet() {
  useStore()
  const [text, setText] = useState('')
  const [kind, setKind] = useState<ThoughtKind | null>(null)
  const [flash, setFlash] = useState<string | null>(null)
  const [showOld, setShowOld] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const now = Date.now()

  useEffect(() => {
    // Небольшая задержка: окно должно появиться, иначе Safari прокручивает страницу к полю.
    const id = setTimeout(() => { input.current?.focus(); releaseProxy() }, 30)
    return () => { clearTimeout(id); releaseProxy() }
  }, [])

  const all = S.thoughtList()
  const active = all.filter((t) => t.status === 'active')
  const query = text.trim()
  const similar = query.length >= 3 ? findSimilar(query, active.map((t) => t.text)).slice(0, 3).map((i) => active[i]) : []
  const guessed = query ? guessKind(query) : 'other'
  const chosenKind = kind ?? guessed

  const highlight = (id: string) => { setFlash(id); setTimeout(() => setFlash((f) => (f === id ? null : f)), 1200) }
  const add = () => {
    if (!query) return
    const t = S.addThought(query, chosenKind)
    setText(''); setKind(null)
    highlight(t.id)
    input.current?.focus()
  }
  const bump = (t: Thought) => {
    S.bumpThought(t)
    highlight(t.id)
    if (text) { setText(''); setKind(null) }
    if (isHot(t, Date.now()) && t.hits.length === HOT_HITS) toast('Эта мысль возвращается уже 3 раза за неделю. Она появится в плане дня, чтобы с ней что-то сделать.')
  }

  const hot = active.filter((t) => isHot(t, now)).sort((a, b) => hitsWithin(b.hits, now, HOT_DAYS) - hitsWithin(a.hits, now, HOT_DAYS))
  const fresh = active.filter((t) => !isHot(t, now) && !isFaded(t, now)).sort((a, b) => lastHit(b) - lastHit(a))
  const faded = active.filter((t) => !isHot(t, now) && isFaded(t, now)).sort((a, b) => lastHit(b) - lastHit(a))
  const closed = all.filter((t) => t.status !== 'active').sort((a, b) => (b.resolvedAt ?? 0) - (a.resolvedAt ?? 0)).slice(0, 30)

  const row = (t: Thought) => <ThoughtRow t={t} now={now} flash={flash === t.id} onBump={() => bump(t)} />

  return (
    <Sheet title="Мысли">
      <div class="thought-input">
        <input ref={input} value={text} placeholder="О чём думаешь?" enterKeyHint="done"
          onInput={(e) => setText((e.target as HTMLInputElement).value)} onKeyDown={(e) => { if (e.key === 'Enter') add() }} />
        <button class="primary small" disabled={!query} onClick={add}>Записать</button>
      </div>
      {query && (
        <div class="chips thought-kinds">
          {thoughtKinds.map((k) => <button class={`chip ${chosenKind === k.id ? 'on' : ''}`} onClick={() => setKind(k.id)}>{k.icon} {k.title}</button>)}
        </div>
      )}
      {similar.length > 0 && (
        <Group title="Уже было похожее — подумал снова?">
          {similar.map((t) => (
            <div class="thought-row">
              <span class="grow">{kindInfo(t.kind).icon} {t.text} <span class="muted small">· {frequencyText(t.hits, now)}</span></span>
              <button class="bump" onClick={() => bump(t)}>+1</button>
            </div>
          ))}
        </Group>
      )}

      {hot.length > 0 && <Group title="🔁 Возвращаются" footer={`${HOT_HITS} раза и больше за ${HOT_DAYS} дней. Нажми на мысль, чтобы решить, что с ней сделать.`}>{hot.map(row)}</Group>}
      {fresh.length > 0 && <Group title="Недавние">{fresh.map(row)}</Group>}
      {!active.length && !query && (
        <p class="empty">Записывай всё, что крутится в голове. Если мысль вернулась — нажми «+» рядом с ней.
          Когда она возвращается {HOT_HITS} раза за неделю, приложение предложит превратить её в задачу, фокус или разобрать.</p>
      )}
      {(faded.length > 0 || closed.length > 0) && (
        <button class="link small" onClick={() => setShowOld(!showOld)}>{showOld ? 'Скрыть старые' : `Показать старые и решённые (${faded.length + closed.length})`}</button>
      )}
      {showOld && faded.length > 0 && <Group title="Давно не возвращались" footer="Больше 30 дней без повторов. Если вспомнишь — нажми «+».">{faded.map(row)}</Group>}
      {showOld && closed.length > 0 && <Group title="Решённые и отпущенные">{closed.map(row)}</Group>}
    </Sheet>
  )
}

function ThoughtRow(props: { t: Thought; now: number; flash: boolean; onBump: () => void }) {
  const { t } = props
  const done = t.status !== 'active'
  return (
    <div class={`thought-row ${props.flash ? 'flash' : ''}`}>
      <span class="grow tappable" onClick={() => openSheet(() => <ThoughtDetail id={t.id} />)}>
        <span class={done ? 'done' : ''}>{kindInfo(t.kind).icon} {t.text}</span>
        <span class="muted small block">
          {done ? (t.status === 'released' ? 'отпущена' : t.outcome || 'решено') : frequencyText(t.hits, props.now)}
        </span>
      </span>
      <button class="bump" aria-label="Подумал ещё раз" onClick={props.onBump}>+</button>
    </div>
  )
}

// MARK: Одна мысль

const hitLabel = (at: number) => {
  const k = keyOf(at)
  const day = k === todayKey() ? 'сегодня' : k === addDays(todayKey(), -1) ? 'вчера' : fmtDay(k)
  return `${day}, ${fmtTime(at)}`
}

export function ThoughtDetail(props: { id: string }) {
  useStore()
  const t = S.thoughtList().find((x) => x.id === props.id)
  const [text, setText] = useState(t?.text ?? '')
  if (!t) return <Sheet title="Мысль"><p class="empty">Мысль удалена.</p></Sheet>
  const save = () => { if (text.trim() && text.trim() !== t.text) S.updateThought(t, { text: text.trim() }) }
  const done = (fn: () => void, message: string) => { save(); fn(); closeSheet(); toast(message) }
  const today = todayKey()
  return (
    <Sheet title="Мысль" onClose={() => { save(); closeSheet() }}>
      <Group>
        <textarea class="row-input" rows={2} value={text} onInput={(e) => setText((e.target as HTMLTextAreaElement).value)} onBlur={save} />
      </Group>
      <div class="chips thought-kinds">
        {thoughtKinds.map((k) => <button class={`chip ${t.kind === k.id ? 'on' : ''}`} onClick={() => S.updateThought(t, { kind: k.id })}>{k.icon} {k.title}</button>)}
      </div>

      <Card>
        <div class="card-head"><b>Думал об этом: {t.hits.length}</b>
          <span class="row-buttons">
            {t.hits.length > 1 && <button class="link small muted" onClick={() => S.undoBump(t)}>Убрать последний</button>}
            <button class="bump" onClick={() => S.bumpThought(t)}>+</button>
          </span>
        </div>
        <HitDots hits={t.hits} />
        <p class="muted small">{[...t.hits].reverse().slice(0, 5).map(hitLabel).join(' · ')}{t.hits.length > 5 ? ' …' : ''}</p>
      </Card>

      {t.breakdown && (t.breakdown.what || t.breakdown.can || t.breakdown.cannot) && (
        <Card>
          <b>Разбор</b>
          {t.breakdown.what && <p class="small"><span class="muted">Что тревожит:</span> {t.breakdown.what}</p>}
          {t.breakdown.can && <p class="small"><span class="muted">Что могу сделать:</span> {t.breakdown.can}</p>}
          {t.breakdown.cannot && <p class="small"><span class="muted">Не от меня зависит:</span> {t.breakdown.cannot}</p>}
        </Card>
      )}

      {t.status === 'active' ? (
        <Group title="Что с ней сделать">
          {t.kind === 'worry' && <button class="link-row" onClick={() => { save(); openSheet(() => <WorryBreakdown id={t.id} />) }}>🧭 Разобрать за 2 минуты</button>}
          <button class="link-row" onClick={() => done(() => S.thoughtToTask(t, today, text.trim() || t.text), 'Добавлено в задачи на сегодня')}>📌 Задача на сегодня</button>
          <button class="link-row" onClick={() => done(() => S.thoughtToTask(t, addDays(today, 1), text.trim() || t.text), 'Добавлено в задачи на завтра')}>📅 Задача на завтра</button>
          {t.kind !== 'worry' && <button class="link-row" onClick={() => done(() => S.thoughtToFocus(t), 'Добавлен фокус на эту неделю')}>🎯 Фокус недели</button>}
          <button class="link-row" onClick={() => done(() => S.resolveThought(t, 'done'), 'Отмечено как решённое')}>✅ Уже решено</button>
          <button class="link-row" onClick={() => done(() => S.resolveThought(t, 'released'), 'Мысль отпущена')}>🍃 Отпустить</button>
          <button class="link-row" onClick={() => done(() => S.snoozeThought(t, 7), 'Не буду напоминать неделю')}>💤 Не напоминать неделю</button>
        </Group>
      ) : (
        <Group footer={t.status === 'released' ? 'Если мысль вернётся и ты нажмёшь «+», она снова станет активной.' : undefined}>
          <button class="link-row" onClick={() => S.reopenThought(t)}>↩️ Вернуть в активные</button>
        </Group>
      )}
      <Group>
        <button class="danger-row" onClick={() => { if (confirmDelete()) { S.deleteThought(t); closeSheet() } }}>Удалить мысль</button>
      </Group>
    </Sheet>
  )
}

const confirmDelete = () => window.confirm('Удалить мысль вместе с историей повторов?')

/** Полоска за 14 дней: сколько раз в какой день думал о мысли. */
function HitDots(props: { hits: number[] }) {
  const today = todayKey()
  const days = Array.from({ length: 14 }, (_, i) => addDays(today, i - 13))
  const counts = new Map<number, number>()
  for (const h of props.hits) { const k = keyOf(h); counts.set(k, (counts.get(k) ?? 0) + 1) }
  return (
    <div class="hit-dots" title="Последние 14 дней">
      {days.map((k) => { const n = counts.get(k) ?? 0; return <i class={n ? 'on' : ''} style={n ? { opacity: Math.min(1, 0.35 + n * 0.25) } : undefined}>{n > 1 ? n : ''}</i> })}
    </div>
  )
}

// MARK: Разбор беспокойства

export function WorryBreakdown(props: { id: string }) {
  const t = S.thoughtList().find((x) => x.id === props.id)
  const [what, setWhat] = useState(t?.breakdown?.what ?? '')
  const [can, setCan] = useState(t?.breakdown?.can ?? '')
  const [cannot, setCannot] = useState(t?.breakdown?.cannot ?? '')
  if (!t) return <Sheet title="Разбор"><p class="empty">Мысль удалена.</p></Sheet>
  const store = () => S.updateThought(t, { breakdown: { what: what.trim(), can: can.trim(), cannot: cannot.trim() } })
  const finish = (fn: () => void, message: string) => { store(); fn(); closeSheet(); closeSheet(); toast(message) }
  return (
    <Sheet title="Разбор" onSave={() => { store(); closeSheet() }}>
      <p class="muted small">«{t.text}». Ответь коротко — даже пара слов помогает: тревога становится конкретной, а с конкретным можно что-то сделать.</p>
      <Group title="1. Чего именно я боюсь?" footer="Самый плохой и самый вероятный вариант.">
        <textarea class="row-input" rows={2} value={what} onInput={(e) => setWhat((e.target as HTMLTextAreaElement).value)} />
      </Group>
      <Group title="2. Что я могу сделать?" footer="Один маленький шаг, на 5–15 минут.">
        <textarea class="row-input" rows={2} value={can} onInput={(e) => setCan((e.target as HTMLTextAreaElement).value)} />
      </Group>
      <Group title="3. Что от меня не зависит?" footer="Это можно отпустить: думать об этом дальше бесполезно.">
        <textarea class="row-input" rows={2} value={cannot} onInput={(e) => setCannot((e.target as HTMLTextAreaElement).value)} />
      </Group>
      <div class="row-buttons wrap">
        <button class="primary" disabled={!can.trim()} onClick={() => finish(() => S.thoughtToTask(t, todayKey(), can.trim()), 'Шаг добавлен в задачи на сегодня')}>📌 Шаг — в задачи на сегодня</button>
        <button class="secondary" onClick={() => finish(() => S.resolveThought(t, 'released'), 'Мысль отпущена')}>🍃 Отпустить</button>
      </div>
    </Sheet>
  )
}

// MARK: Карточка в плане дня

const hotText: Record<ThoughtKind, string> = {
  task: 'Это дело не отпускает. Если записать его в задачи, голове станет легче.',
  idea: 'Идея возвращается — может, стоит дать ей время на этой неделе?',
  worry: 'Эта тревога возвращается. Разбор за 2 минуты помогает сделать её конкретной.',
  other: 'Мысль возвращается. Реши, что с ней сделать, — или отпусти.',
}

export function HotThoughtsCard() {
  const now = Date.now()
  const list = S.hotThoughts(now).slice(0, 2)
  if (!list.length) return null
  return (
    <Fold id="thoughts" class="thoughts-card" title={`💭 Мысли возвращаются: ${list.length}`}>
      {list.map((t) => (
        <div class="advice-item">
          <p><b>{kindInfo(t.kind).icon} {t.text}</b> <span class="muted small">· {frequencyText(t.hits, now)}</span></p>
          <p class="small muted">{hotText[t.kind]}</p>
          <div class="row-buttons">
            {t.kind === 'worry'
              ? <button class="primary small" onClick={() => openSheet(() => <WorryBreakdown id={t.id} />)}>Разобрать</button>
              : t.kind === 'idea'
                ? <button class="primary small" onClick={() => { S.thoughtToFocus(t); toast('Добавлен фокус на эту неделю') }}>В фокус недели</button>
                : <button class="primary small" onClick={() => { S.thoughtToTask(t, todayKey()); toast('Добавлено в задачи на сегодня') }}>В задачи</button>}
            <button class="secondary small" onClick={() => openSheet(() => <ThoughtDetail id={t.id} />)}>Ещё…</button>
            <button class="link small muted push" onClick={() => { S.snoozeThought(t, 3); toast('Напомню через 3 дня, если мысль будет возвращаться') }}>Не сейчас</button>
          </div>
        </div>
      ))}
    </Fold>
  )
}
