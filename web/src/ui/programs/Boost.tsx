import { useState } from 'preact/hooks'
import * as S from '../../data/store'
import type { ProgramRun } from '../../data/model'
import { programById, type ProgramDef, type Lesson } from '../../data/programs'
import { extraOf, keyLessonIds, phaseTitle, type MeasurePhase } from '../../data/programExtras'
import { weekReviewPrompt } from '../../data/programReview'
import { boosterDue, measureDue, repeatCandidate, weekReviewDue } from '../../core/programs'
import { Card, Group } from '../kit'
import { Sheet, closeSheet, openSheet, toast } from '../sheets'
import { useStore } from '../hooks'
import { todayKey, type DayKey } from '../../core/time'

const runById = (id: string) => S.getState().programRuns.find((r) => r.id === id)
const copyText = (text: string, msg: string) => navigator.clipboard.writeText(text).then(() => toast(msg)).catch(() => toast('Не удалось скопировать'))

// MARK: Что пора сделать по программе

export interface Nudge { key: string; icon: string; title: string; text: string; open: () => void }

export function nudgesFor(run: ProgramRun, p: ProgramDef & { lessons: Lesson[] }, today: DayKey = todayKey()): Nudge[] {
  const out: Nudge[] = []
  const phase = measureDue(run, p.lessons.length, today)
  if (phase && extraOf(p.id).measures.length) {
    out.push({
      key: `m-${phase}`, icon: '📊', title: phase === 'start' ? 'Замер до начала' : phase === 'follow' ? 'Замер через месяц' : `Замер: ${phaseTitle[phase].toLowerCase()}`,
      text: phase === 'start' ? '1 минута: оцени, где ты сейчас. Потом будет с чем сравнить.' : phase === 'follow' ? 'Месяц после программы: проверим, что осталось.' : 'Оцени себя по тем же вопросам — увидишь реальный прогресс.',
      open: () => openSheet(() => <MeasureSheet runId={run.id} phase={phase} />),
    })
  }
  if (run.status !== 'dropped') {
    const week = weekReviewDue(run, p.weeks.map((_, w) => p.lessons.filter((l) => l.week === w).map((l) => l.id)))
    if (week !== null) out.push({ key: `w-${week}`, icon: '🗓️', title: `Итог недели ${week + 1}`, text: '3 коротких вопроса и разбор недели нейросетью.', open: () => openSheet(() => <WeekReviewSheet runId={run.id} week={week} />) })
  }
  if (run.status === 'active' || run.status === 'done') {
    const rep = repeatCandidate(run, keyLessonIds(p.id), today)
    const booster = boosterDue(run, today)
    if (booster) out.push({ key: `b-${booster}`, icon: '🔁', title: `Закрепление: ${booster} дней после программы`, text: '10 минут: повтори ключевые упражнения, чтобы навык не ушёл.', open: () => openSheet(() => <BoosterSheet runId={run.id} days={booster} />) })
    else if (rep) {
      const l = p.lessons.find((x) => x.id === rep)
      if (l) out.push({ key: `r-${rep}`, icon: '🔁', title: `Повторить: ${l.title}`, text: 'Необязательно, 5 минут. Повтор через неделю закрепляет навык.', open: () => openSheet(() => <RepeatSheet runId={run.id} lessonId={rep} />) })
    }
  }
  return out
}

export function NudgeRows(props: { items: Nudge[] }) {
  return <>{props.items.map((n) => (
    <button class="nudge-row" onClick={n.open}>
      <span class="nudge-icon">{n.icon}</span>
      <span class="grow"><b>{n.title}</b><span class="muted small block">{n.text}</span></span>
      <span class="chevron">›</span>
    </button>
  ))}</>
}

// MARK: Замер

export function MeasureSheet(props: { runId: string; phase: MeasurePhase }) {
  const run = runById(props.runId)
  const items = run ? extraOf(run.programId).measures : []
  const prev = run?.measures?.find((m) => m.phase === props.phase)
  const [answers, setAnswers] = useState<(number | null)[]>(items.map((_, i) => prev?.answers[i] ?? null))
  if (!run) return <Sheet title="Замер"><p class="empty">Программа не найдена.</p></Sheet>
  const p = programById(run.programId)!
  const ready = answers.every((a) => a !== null)
  const save = () => {
    S.saveMeasure(run, props.phase, answers.map((a) => a ?? 0))
    closeSheet()
    toast(props.phase === 'start' ? 'Записано. В середине и в конце сравним.' : 'Записано. Сравнение — на странице программы.')
  }
  const set = (i: number, v: number) => setAnswers(answers.map((a, j) => (j === i ? v : a)))
  return (
    <Sheet title={`Замер: ${phaseTitle[props.phase].toLowerCase()}`} onSave={save} saveDisabled={!ready}>
      <p class="muted small">{p.icon} {p.title}. Отвечай про последние 1–2 недели, честно и без оглядки на прошлые ответы — здесь нет правильных цифр.</p>
      {items.map((it, i) => (
        <Group title={`${i + 1}. ${it.q}`}>
          {it.kind === 'scale' ? (
            <div class="scale10">
              <div class="scale10-buttons">{Array.from({ length: 11 }, (_, v) => <button class={answers[i] === v ? 'on' : ''} onClick={() => set(i, v)}>{v}</button>)}</div>
              <div class="scale-labels"><span>{it.low}</span><span>{it.high}</span></div>
            </div>
          ) : (
            <div class="chips minutes-chips">{[5, 10, 15, 20, 30, 45, 60, 90].map((v) => <button class={`chip ${answers[i] === v ? 'on' : ''}`} onClick={() => set(i, v)}>{v} мин</button>)}</div>
          )}
        </Group>
      ))}
      <button class="primary wide" disabled={!ready} onClick={save}>Сохранить замер</button>
    </Sheet>
  )
}

/** Сравнение замеров на странице программы. */
export function MeasuresCard(props: { run: ProgramRun }) {
  useStore()
  const items = extraOf(props.run.programId).measures
  const phases = (['start', 'mid', 'end', 'follow'] as MeasurePhase[]).filter((ph) => props.run.measures?.some((m) => m.phase === ph))
  if (!items.length || !phases.length) return null
  const val = (ph: MeasurePhase, i: number) => props.run.measures!.find((m) => m.phase === ph)!.answers[i]
  return (
    <Card>
      <div class="card-head"><b>📊 Мои замеры</b><span class="muted small">{phases.map((ph) => phaseTitle[ph]).join(' → ')}</span></div>
      {items.map((it, i) => {
        const first = val(phases[0], i), last = val(phases[phases.length - 1], i)
        const diff = last - first
        const good = phases.length > 1 && diff !== 0 && (diff > 0) === (it.better === 'higher')
        const bad = phases.length > 1 && diff !== 0 && !good
        return (
          <div class="measure-row">
            <span class="small">{it.q}</span>
            <span class="measure-vals">
              {phases.map((ph, k) => <>{k > 0 && <span class="muted"> → </span>}<b>{val(ph, i)}</b></>)}
              {it.kind === 'minutes' && <span class="muted small"> мин</span>}
              {good && <span class="tag done">лучше</span>}{bad && <span class="tag warn">хуже</span>}
            </span>
          </div>
        )
      })}
      <p class="muted small">Это твои самооценки, а не тест. Колебания на 1 балл — обычный шум; смотри на общий сдвиг.</p>
    </Card>
  )
}

// MARK: Итог недели

export function WeekReviewSheet(props: { runId: string; week: number }) {
  const run = runById(props.runId)
  const prev = run?.weekReviews?.[props.week]
  const [good, setGood] = useState(prev?.good ?? '')
  const [hard, setHard] = useState(prev?.hard ?? '')
  const [next, setNext] = useState(prev?.next ?? '')
  if (!run) return <Sheet title="Итог недели"><p class="empty">Программа не найдена.</p></Sheet>
  const p = programById(run.programId)!
  const store = () => S.saveWeekReview(run, props.week, { good: good.trim(), hard: hard.trim(), next: next.trim() })
  return (
    <Sheet title={`Итог недели ${props.week + 1}`} onSave={() => { store(); closeSheet(); toast('Итог недели сохранён') }}>
      <p class="muted small">{p.icon} {p.title} · «{p.weeks[props.week].title}». Пара строк на каждый вопрос.</p>
      <Group title="Что получилось?"><textarea class="row-input" rows={2} value={good} onInput={(e) => setGood((e.target as HTMLTextAreaElement).value)} /></Group>
      <Group title="Что было трудно?"><textarea class="row-input" rows={2} value={hard} onInput={(e) => setHard((e.target as HTMLTextAreaElement).value)} /></Group>
      <Group title="Что сделаю иначе на следующей неделе?"><textarea class="row-input" rows={2} value={next} onInput={(e) => setNext((e.target as HTMLTextAreaElement).value)} /></Group>
      <div class="sheet-actions">
        <button class="primary" onClick={() => { store(); closeSheet(); toast('Итог недели сохранён') }}>Сохранить</button>
        <button class="secondary" onClick={() => { store(); const t = weekReviewPrompt(runById(props.runId)!, props.week); if (t) copyText(t, 'Разбор недели скопирован — вставь в чат с нейросетью') }}>🤖 Скопировать разбор недели для нейросети</button>
      </div>
    </Sheet>
  )
}

// MARK: Повтор и закрепление

export function RepeatSheet(props: { runId: string; lessonId: string }) {
  const run = runById(props.runId)
  const p = run && programById(run.programId)
  const lesson = p?.lessons.find((l) => l.id === props.lessonId)
  const [note, setNote] = useState('')
  if (!run || !p || !lesson) return <Sheet title="Повторение"><p class="empty">Занятие не найдено.</p></Sheet>
  const done = () => { S.saveRepeat(run, lesson.id, note); closeSheet(); toast('Повтор записан') }
  return (
    <Sheet title="Повторение">
      <div>
        <span class="muted small">{p.icon} {p.title} · повтор через неделю</span>
        <h3 class="lesson-title">{lesson.title}</h3>
        <span class="muted small">Можно короче, чем в первый раз: 5–10 минут.</span>
      </div>
      <Card>{lesson.steps.map((s, i) => <p class="lesson-step">{lesson.steps.length > 1 && <b>{i + 1}. </b>}{s}</p>)}</Card>
      <Group title="Что изменилось по сравнению с первым разом?" footer="Необязательно. Попадёт в разбор программы.">
        <textarea class="row-input" rows={3} value={note} onInput={(e) => setNote((e.target as HTMLTextAreaElement).value)} />
      </Group>
      <button class="primary wide" onClick={done}>✓ Повторил</button>
      <button class="link small muted" onClick={() => { S.saveRepeat(run, lesson.id, '', true); closeSheet() }}>Не сегодня — убрать из списка</button>
    </Sheet>
  )
}

export function BoosterSheet(props: { runId: string; days: number }) {
  const run = runById(props.runId)
  const p = run && programById(run.programId)
  if (!run || !p) return <Sheet title="Закрепление"><p class="empty">Программа не найдена.</p></Sheet>
  const keys = keyLessonIds(p.id).slice(0, 3).map((id) => p.lessons.find((l) => l.id === id)).filter((l): l is Lesson => !!l)
  return (
    <Sheet title="Закрепление">
      <p>{p.icon} <b>{p.title}</b> — прошло {props.days} дней после программы. Навыки без практики слабеют, а короткое повторение сейчас помогает их удержать.</p>
      <Group title="Повтори 1–2 упражнения (по 5 минут)">
        {keys.map((l) => <button class="link-row" onClick={() => openSheet(() => <RepeatSheet runId={run.id} lessonId={l.id} />)}>🔁 {l.title}</button>)}
      </Group>
      {props.days === 28 && <p class="muted small">После этого сделай замер «через месяц» — он появится в плане дня.</p>}
      <button class="primary wide" onClick={() => { S.doneBooster(run, props.days); closeSheet(); toast('Закрепление отмечено') }}>✓ Готово</button>
    </Sheet>
  )
}
