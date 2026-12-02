import { useState } from 'preact/hooks'
import * as S from '../../data/store'
import type { ProgramRun } from '../../data/model'
import { programs, programById, type Lesson } from '../../data/programs'
import { Card, Fold, Group } from '../kit'
import { Sheet, closeSheet, openSheet, toast } from '../sheets'
import { useStore } from '../hooks'
import { doneCount, missedBefore, weekdayChips, defaultWeekdays, MAX_ACTIVE } from '../../core/programs'
import { fmtDay, todayKey, type DayKey } from '../../core/time'
import { mediaForLesson } from '../../data/media'
import { MediaAttach } from '../media/Media'
import { ProgramReview } from './Review'
import { hasMaterials, materialsPrompt } from '../../data/lessonPrompts'
import { MeasureSheet, MeasuresCard, NudgeRows, nudgesFor } from './Boost'
import { extraOf } from '../../data/programExtras'
import { miniVersion } from '../../data/programExtras'

const plural = (n: number, one: string, few: string, many: string) => {
  const m10 = n % 10, m100 = n % 100
  return m10 === 1 && m100 !== 11 ? one : m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20) ? few : many
}
const daysText = (w: number[]) => w.length === 7 ? 'каждый день' : weekdayChips.filter((c) => w.includes(c.id)).map((c) => c.title.toLowerCase()).join(', ')

// MARK: Карточка во вкладке «Фокусы»

export function ProgramsCard() {
  const runs = S.activeRuns()
  const finished = S.getState().programRuns.filter((r) => r.status === 'done')
  return (
    <Card>
      <b>🌱 Программы развития</b>
      <p class="muted small">Курсы на 4–6 недель: каждый день практики — одно короткое задание на навык. Пропуск ничего не ломает: программа ждёт с того же места.</p>
      {runs.map((r) => <RunRow run={r} />)}
      <button class="link-row" onClick={() => openSheet(() => <ProgramCatalog />)}>＋ {runs.length ? 'Ещё программа' : 'Выбрать программу'}</button>
      {finished.length > 0 && <span class="muted small">Пройдено: {finished.map((r) => programById(r.programId)?.title).filter(Boolean).join(', ')}</span>}
    </Card>
  )
}

function RunRow(props: { run: ProgramRun }) {
  const r = props.run
  const p = programById(r.programId)
  if (!p) return null
  const done = doneCount(r)
  const next = S.nextLesson(r)
  return (
    <div class="project tappable" onClick={() => openSheet(() => <ProgramInfo id={p.id} />)}>
      <div class="card-head"><span class="strong">{p.icon} {p.title}</span>
        {r.status === 'paused' ? <span class="tag warn">на паузе</span> : S.practiceFor(todayKey()).some((x) => x.run === r && x.status === 'doneToday') ? <span class="tag done">сегодня было</span> : null}
      </div>
      <progress value={done} max={p.lessons.length} />
      <span class="muted small">Занятие {Math.min(done + 1, p.lessons.length)} из {p.lessons.length}{next ? ` · дальше: ${next.title}` : ''}</span>
    </div>
  )
}

// MARK: Каталог

export function ProgramCatalog() {
  useStore()
  return (
    <Sheet title="Программы развития">
      <p class="muted small">Выбери навык. Занятия по 5–20 минут (у «Концентрации» дольше — это и есть тренировка). Лучше вести не больше {MAX_ACTIVE} программ сразу.</p>
      {programs.map((p) => {
        const run = S.runOf(p.id)
        const passed = S.getState().programRuns.some((r) => r.programId === p.id && r.status === 'done')
        return (
          <button class="card program-card" style={{ '--c': p.color } as never} onClick={() => openSheet(() => <ProgramInfo id={p.id} />)}>
            <div class="card-head"><b>{p.icon} {p.title}</b>{run ? <span class="tag done">идёт</span> : passed ? <span class="tag">пройдена</span> : null}</div>
            <span class="small">{p.summary}</span>
          </button>
        )
      })}
    </Sheet>
  )
}

// MARK: Программа

export function ProgramInfo(props: { id: string }) {
  useStore()
  const p = programById(props.id)
  const run = S.runOf(props.id)
  const past = run ? undefined : [...S.getState().programRuns].reverse().find((r) => r.programId === props.id && (r.status === 'done' || r.status === 'dropped') && r.log.length)
  const [days, setDays] = useState<number[]>(run?.weekdays ?? defaultWeekdays)
  const [openWeek, setOpenWeek] = useState<number | null>(null)
  if (!p) return <Sheet title="Программа"><p class="empty">Программа не найдена.</p></Sheet>

  const toggleDay = (id: number) => {
    const next = days.includes(id) ? days.filter((d) => d !== id) : [...days, id]
    if (!next.length) return
    setDays(next)
    if (run) S.setRunWeekdays(run, next)
  }
  const start = () => {
    const active = S.activeRuns().length
    if (active >= MAX_ACTIVE && !window.confirm(`У тебя уже ${active} ${plural(active, 'программа', 'программы', 'программ')}. Больше двух сразу обычно не тянется — всё равно начать?`)) return
    const r = S.startProgram(p.id, days)
    toast(`Программа начата. Первое занятие уже в плане на ${days.includes(new Date().getDay() + 1) ? 'сегодня' : 'ближайший день практики'}.`)
    if (extraOf(p.id).measures.length) openSheet(() => <MeasureSheet runId={r.id} phase="start" />)
  }
  const done = run ? new Set(run.log.map((l) => l.lessonId)) : new Set<string>()
  const next = run ? S.nextLesson(run) : undefined

  return (
    <Sheet title={p.title}>
      <Card class="program-head" style={{ '--c': p.color } as never}>
        <span class="program-icon">{p.icon}</span>
        <p>{p.why}</p>
        <p class="muted small"><b>На чём основано.</b> {p.basis}</p>
      </Card>

      <Card>
        <b>Результат</b>
        <ul class="effect-list">{p.effect.gains.map((g) => <li>{g}</li>)}</ul>
        <p class="muted small"><b>Границы:</b> {p.effect.limits}</p>
        <p class="muted small">Цифры — ориентир по исследованиям похожих методов, а не обещание. Твой реальный результат покажут замеры в начале, середине и конце программы.</p>
      </Card>

      {run && (
        <Card>
          <div class="card-head"><b>Прогресс</b><span class="muted small">{doneCount(run)} из {p.lessons.length}</span></div>
          <progress value={doneCount(run)} max={p.lessons.length} />
          {next && run.status === 'active' && <button class="primary" onClick={() => openSheet(() => <LessonSheet runId={run.id} lessonId={next.id} />)}>▶ Занятие {doneCount(run) + 1}: {next.title}</button>}
          {run.status === 'paused' && <button class="primary" onClick={() => S.setRunStatus(run, 'active')}>▶ Продолжить программу</button>}
        </Card>
      )}

      {(run ?? past) && nudgesFor((run ?? past)!, p).length > 0 && <Card><NudgeRows items={nudgesFor((run ?? past)!, p)} /></Card>}
      {(run ?? past) && <MeasuresCard run={(run ?? past)!} />}

      {(run || past) && (run ?? past)!.log.length + Object.keys((run ?? past)!.notes ?? {}).length > 0 && (
        <button class="card program-review-btn" onClick={() => openSheet(() => <ProgramReview runId={(run ?? past)!.id} />)}>
          <b>🤖 Разбор для нейросети</b>
          <span class="muted small">Все занятия, заметки и материалы {past ? `(программа ${past.status === 'done' ? 'пройдена' : 'завершена'})` : ''} — с готовым запросом. Скопировать текст и отправить файлы.</span>
        </button>
      )}

      <Group title="Дни практики" footer={run ? `Занятия появляются в плане: ${daysText(days)}.` : 'В эти дни занятие появится в плане. Можно поменять потом.'}>
        <div class="chips weekday-chips">
          {weekdayChips.map((c) => <button class={`chip ${days.includes(c.id) ? 'on' : ''}`} onClick={() => toggleDay(c.id)}>{c.title}</button>)}
        </div>
      </Group>

      {!run && <button class="primary wide" onClick={start}>Начать программу</button>}

      <Group title="План по неделям">
        {p.weeks.map((w, wi) => {
          const lessons = p.lessons.filter((l) => l.week === wi)
          const wDone = lessons.filter((l) => done.has(l.id)).length
          return (
            <>
              <div class="row tappable" onClick={() => setOpenWeek(openWeek === wi ? null : wi)}>
                <span class="row-label"><b>Неделя {wi + 1}.</b> {w.title}</span>
                <span class="row-value muted small">{run ? `${wDone}/${lessons.length}` : ''} {openWeek === wi ? '▴' : '▾'}</span>
              </div>
              {openWeek === wi && (
                <div class="week-body">
                  <p class="muted small">{w.intro}</p>
                  {lessons.map((l) => (
                    <div class={`lesson-row ${run ? 'tappable' : ''}`} onClick={() => { if (run) openSheet(() => <LessonSheet runId={run.id} lessonId={l.id} />) }}>
                      <span class={`check ${done.has(l.id) ? 'on' : ''}`}>{done.has(l.id) ? '✓' : p.lessons.indexOf(l) + 1}</span>
                      <span class="grow">{l.title} <span class="muted small">· {l.minutes} мин{run && S.lessonNote(run, l.id).trim() ? ' · 📝' : ''}{run && S.mediaOf({ kind: 'lesson', runId: run.id, lessonId: l.id }).length ? ' · 📎' : ''}{!run && mediaForLesson(l.id).length ? ` · ${mediaForLesson(l.id).map((k) => k === 'photo' ? '📷' : k === 'audio' ? '🎙️' : '🎥').join('')}` : ''}{hasMaterials(l.id) ? ' · 🤖' : ''}</span></span>
                    </div>
                  ))}
                </div>
              )}
            </>
          )
        })}
      </Group>

      {run && (
        <Group>
          {run.status === 'active'
            ? <button class="link-row" onClick={() => { S.setRunStatus(run, 'paused'); toast('Программа на паузе. Занятия не будут появляться в плане.') }}>⏸ Поставить на паузу</button>
            : <button class="link-row" onClick={() => S.setRunStatus(run, 'active')}>▶ Снять с паузы</button>}
          <button class="danger-row" onClick={() => { if (window.confirm('Завершить программу досрочно? Пройденные занятия и заметки сохранятся.')) { S.setRunStatus(run, 'dropped'); closeSheet() } }}>Завершить досрочно</button>
        </Group>
      )}
    </Sheet>
  )
}

// MARK: Занятие

export function LessonSheet(props: { runId: string; lessonId: string }) {
  useStore()
  const run = S.getState().programRuns.find((r) => r.id === props.runId)
  const p = run && programById(run.programId)
  const lesson: Lesson | undefined = p?.lessons.find((l) => l.id === props.lessonId)
  const entry = run?.log.find((l) => l.lessonId === props.lessonId)
  const [note, setNote] = useState(run ? S.lessonNote(run, props.lessonId) : '')
  if (!run || !p || !lesson) return <Sheet title="Занятие"><p class="empty">Занятие не найдено.</p></Sheet>
  const index = p.lessons.indexOf(lesson) + 1
  const finish = () => {
    S.completeLesson(run, lesson.id, note.trim())
    closeSheet()
    if (run.status === 'done') {
      toast(`Программа «${p.title}» пройдена! Сделай финальный замер — увидишь, что изменилось.`)
      if (extraOf(p.id).measures.length) openSheet(() => <MeasureSheet runId={run.id} phase="end" />)
    }
    else toast(`Занятие ${index} из ${p.lessons.length} сделано. Следующее — в ближайший день практики.`)
  }
  return (
    <Sheet title={`Занятие ${index}`}>
      <div>
        <span class="muted small">{p.icon} {p.title} · неделя {lesson.week + 1}: {p.weeks[lesson.week].title}</span>
        <h3 class="lesson-title">{lesson.title}</h3>
        <span class="muted small">⏱ около {lesson.minutes} мин</span>
      </div>
      <Card>
        {lesson.steps.map((s, i) => <p class="lesson-step">{lesson.steps.length > 1 && <b>{i + 1}. </b>}{s}</p>)}
      </Card>
      {hasMaterials(lesson.id) && (
        <button class="card materials-btn" onClick={() => {
          navigator.clipboard.writeText(materialsPrompt(p, lesson))
            .then(() => toast('Запрос скопирован — вставь его в чат с нейросетью'))
            .catch(() => toast('Не удалось скопировать'))
        }}>
          <b>🤖 Материалы для задания</b>
          <span class="muted small">Скопировать запрос: нейросеть подберёт тексты, темы или примеры для этого занятия. Само задание делаешь ты.</span>
        </button>
      )}
      <Group title="📝 Заметки" footer={`${lesson.reflect ? `Подсказка: ${lesson.reflect} ` : ''}Сохраняется само. Пиши сколько угодно — списки, ответы, наблюдения. Заметки попадут в отчёт для нейросети.`}>
        <textarea class="row-input lesson-notes" rows={6} value={note} placeholder={lesson.reflect ?? 'Как прошло?'}
          onInput={(e) => { const v = (e.target as HTMLTextAreaElement).value; setNote(v); S.setLessonNote(run, lesson.id, v) }} />
      </Group>
      {mediaForLesson(lesson.id).length > 0 && (
        <MediaAttach target={{ kind: 'lesson', runId: run.id, lessonId: lesson.id }} kinds={mediaForLesson(lesson.id)}
          hint={mediaForLesson(lesson.id).includes('photo') && !mediaForLesson(lesson.id).includes('audio') ? 'Сфотографируй схему или записи на бумаге — они попадут в разбор для нейросети.' : 'Запись можно прослушать, а потом отправить нейросети вместе с разбором программы.'} />
      )}
      {!entry && (
        <div class="mini-box">
          <b class="small">Тяжёлый день? Мини-версия на 2–5 минут:</b>
          <span class="small">{miniVersion(lesson.steps)}</span>
          <button class="link small" onClick={() => { S.completeLesson(run, lesson.id, note.trim(), todayKey(), true); closeSheet(); toast('Мини-версия засчитана. Полное занятие можно сделать потом — оно останется открытым.') }}>Сделал мини-версию</button>
        </div>
      )}
      {entry
        ? <div class="row-buttons">
            <span class="muted small">✓ Сделано {fmtDay(entry.day)}{entry.mini ? ' (мини-версия)' : ''}</span>
            {entry.mini && <button class="link small" onClick={() => { S.completeLesson(run, lesson.id, note.trim()); toast('Отмечено полное занятие') }}>Сделал полностью</button>}
            <button class="link small muted push" onClick={() => S.undoLesson(run, lesson.id)}>Снять отметку</button>
          </div>
        : <button class="primary wide" onClick={finish}>✓ Сделано</button>}
    </Sheet>
  )
}

// MARK: Карточка в плане дня

export function PracticeCard(props: { dayKey: DayKey }) {
  const key = props.dayKey
  const today = S.practiceFor(key)
  const extra = S.allRunsWithProgram().map(({ run, program }) => ({ run, program, nudges: nudgesFor(run, program, key) })).filter((x) => x.nudges.length)
  if (!today.length && !extra.length) return null
  return (
    <Fold id="practice" class="practice-card" title="🌱 Практика на сегодня" right={<span class="muted small">{today.filter((x) => x.status === 'doneToday').length}/{today.length}</span>}>
      {today.map(({ run, program, status }) => {
        if (status === 'doneToday') {
          const last = [...run.log].reverse().find((l) => l.day === key)
          const lesson = program.lessons.find((l) => l.id === last?.lessonId)
          return <div class="list-row tappable" onClick={() => openSheet(() => <ProgramInfo id={program.id} />)}>✓ {program.icon} {lesson?.title ?? program.title} <span class="muted small">· сделано{last?.mini ? ' (мини)' : ''}</span></div>
        }
        const next = S.nextLesson(run)
        if (!next) return null
        const missed = missedBefore(run, key)
        return (
          <div class="advice-item">
            <p><b>{program.icon} {next.title}</b> <span class="muted small">· {next.minutes} мин · {program.title}, {doneCount(run) + 1}/{program.lessons.length}</span></p>
            {missed >= 2 && <p class="small muted">Была пауза — это нормально. Продолжим с того же места, ничего наверстывать не нужно. Если тяжело — внутри есть мини-версия на 2–5 минут.</p>}
            <div class="row-buttons">
              <button class="primary small" onClick={() => openSheet(() => <LessonSheet runId={run.id} lessonId={next.id} />)}>Открыть занятие</button>
            </div>
          </div>
        )
      })}
      {extra.map(({ nudges }) => <NudgeRows items={nudges} />)}
    </Fold>
  )
}
