import { extraOf, phaseTitle, type MeasurePhase } from './programExtras'
// Разбор программы развития для нейросети: запрос + все занятия, заметки и список приложенных файлов.
import type { ProgramRun } from './model'
import { programById } from './programs'
import { extOf, type MediaRef } from './media'
import { weekdayChips } from '../core/programs'
import { fmtDayLong, keyOf } from '../core/time'

export interface ReviewFile { name: string; ref: MediaRef; lesson: number }
export interface ProgramReviewData { prompt: string; body: string; files: ReviewFile[] }

const kindWord = { photo: 'photo', audio: 'audio', video: 'video' } as const
const kindRu = { photo: 'фото', audio: 'аудио', video: 'видео' } as const

export function buildProgramReview(run: ProgramRun): ProgramReviewData | null {
  const p = programById(run.programId)
  if (!p) return null
  const done = new Map(run.log.map((l) => [l.lessonId, l]))
  const note = (id: string) => (run.notes?.[id] ?? done.get(id)?.note ?? '').trim()
  const media = (id: string) => run.media?.[id] ?? []
  const files: ReviewFile[] = []

  // Показываем занятия до последнего, к которому есть хоть что-то (отметка, заметка, файл); остальные — одной строкой.
  const touched = (i: number) => { const l = p.lessons[i]; return done.has(l.id) || !!note(l.id) || media(l.id).length > 0 }
  let last = -1
  p.lessons.forEach((_, i) => { if (touched(i)) last = i })

  const statusText = run.status === 'done' ? 'пройдена полностью' : run.status === 'dropped' ? 'завершена досрочно' : run.status === 'paused' ? 'на паузе' : 'идёт'
  const lines: string[] = [
    `ПРОГРАММА: «${p.title}» — ${p.weeks.length} нед., ${p.lessons.length} занятий`,
    `Зачем: ${p.why}`,
    `На чём основана: ${p.basis}`,
    `Ожидаемый результат: ${p.effect.gains.join(' ')} Границы: ${p.effect.limits}`,
    `Начата: ${fmtDayLong(run.startDay, false)}. Дни практики: ${weekdayChips.filter((c) => run.weekdays.includes(c.id)).map((c) => c.title).join(', ')}. Статус: ${statusText}. Пройдено занятий: ${done.size} из ${p.lessons.length}.`,
    '',
    'ЗАНЯТИЯ',
  ]
  let week = -1
  for (let i = 0; i <= last; i++) {
    const l = p.lessons[i]
    if (l.week !== week) { week = l.week; lines.push('', `Неделя ${week + 1}. ${p.weeks[week].title}`) }
    const entry = done.get(l.id)
    const reps = (run.repeats ?? []).filter((r) => r.lessonId === l.id && !r.skipped)
    lines.push(`${i + 1}. ${l.title} — ${entry ? `сделано ${fmtDayLong(entry.day, false)}${entry.mini ? ' (мини-версия на тяжёлый день)' : ''}` : 'не отмечено'}${reps.length ? `; повторено ${reps.length} раз` : ''}`)
    for (const r of reps) if (r.note) lines.push(`   Заметка к повтору ${fmtDayLong(r.day, false)}: ${r.note.replace(/\n+/g, ' / ')}`)
    lines.push(`   Задание: ${l.steps.join(' ')}`)
    if (l.reflect) lines.push(`   Вопрос к занятию: ${l.reflect}`)
    lines.push(`   Мои заметки: ${note(l.id) ? note(l.id).replace(/\n+/g, ' / ') : '—'}`)
    const list = media(l.id)
    if (list.length) {
      const names = list.map((m, j) => {
        const name = `lesson${String(i + 1).padStart(2, '0')}_${kindWord[m.kind]}${list.filter((x) => x.kind === m.kind).length > 1 ? j + 1 : ''}.${extOf(m.mime, m.kind)}`
        files.push({ name, ref: m, lesson: i + 1 })
        return `${name} (${kindRu[m.kind]}${m.seconds ? `, ${Math.round(m.seconds)} с` : ''}, ${fmtDayLong(keyOf(m.createdAt), false)})`
      })
      lines.push(`   Приложенные файлы: ${names.join(', ')}`)
    }
  }
  const reviews = Object.entries(run.weekReviews ?? {}).sort((a, b) => Number(a[0]) - Number(b[0]))
  if (reviews.length) {
    lines.push('', 'МОИ ИТОГИ НЕДЕЛЬ')
    for (const [w, r] of reviews) lines.push(`Неделя ${Number(w) + 1}: получилось — ${r.good || '—'}; трудно — ${r.hard || '—'}; сделаю иначе — ${r.next || '—'}`)
  }
  const ml = measureLines(run)
  if (ml.length) lines.push('', 'ЗАМЕРЫ (мои самооценки в разные моменты программы)', ...ml)
  if (run.boosters?.length) lines.push('', `Закрепление после программы пройдено: через ${run.boosters.sort((a, b) => a - b).join(' и ')} дней`)
  if (last < p.lessons.length - 1) lines.push('', `ЕЩЁ ВПЕРЕДИ: ${p.lessons.slice(last + 1).map((l) => l.title).join(', ')}`)

  const kinds = new Set(files.map((f) => f.ref.kind))
  const filesPart = files.length
    ? `К сообщению приложены файлы (${files.length}): ${[...kinds].map((k) => kindRu[k]).join(', ')}. Имя каждого файла указано у того занятия, к которому он относится, — используй их как часть разбора.${kinds.has('photo') ? ' На фото обычно мои схемы и записи от руки — прочитай и учти их.' : ''}${kinds.has('audio') || kinds.has('video') ? ' На аудио и видео — мои упражнения: оцени речь (темп, паузы, слова-паразиты, структуру, интонацию) и, где видно, подачу, и сравни ранние записи с поздними.' : ''} Если какой-то файл не открывается, скажи об этом и разбери остальное.`
    : 'Файлов нет — только текст.'

  const prompt = [
    `Ты опытный психолог и тренер навыков, работаешь в подходе когнитивно-поведенческой терапии и доказательной психологии. Я прохожу программу саморазвития «${p.title}» в приложении для планирования DayTrack. Ниже — описание программы и мои занятия по порядку: задание, дата выполнения, мои заметки и приложенные материалы.`,
    filesPart,
    'Сделай разбор:',
    '1) Что у меня получается и какой прогресс видно от первых занятий к последним — опирайся на конкретные цитаты из заметок и материалов.',
    '2) Какие закономерности ты замечаешь: повторяющиеся мысли, трудности, избегание, где я застреваю.',
    '3) Где я, возможно, обесцениваю себя или попадаю в ловушки мышления — мягко покажи это.',
    `4) 3–5 конкретных шагов дальше: ${run.status === 'done' ? 'как закрепить результат после программы' : 'как пройти оставшиеся занятия и что усилить'}.`,
    'Если есть замеры — опирайся на них: сравни начало и конец, скажи, где прогресс заметный, а где нет. Сравни мой результат с ожидаемым результатом программы честно и реалистично. Будь доброжелательным и конкретным, без пустых похвал и без упрёков. Если для выводов не хватает данных, скажи, что стоит записывать.',
  ].join('\n')

  return { prompt, body: lines.join('\n'), files }
}

// MARK: Замеры и недельный разбор в тексте


const phases: MeasurePhase[] = ['start', 'mid', 'end', 'follow']

/** Таблица замеров строками: «Вопрос: начало 7 → середина 5 → конец 3 (лучше ниже)». */
export function measureLines(run: ProgramRun): string[] {
  const items = extraOf(run.programId).measures
  const ms = phases.map((ph) => run.measures?.find((m) => m.phase === ph)).filter((m): m is NonNullable<typeof m> => !!m)
  if (!items.length || !ms.length) return []
  return items.map((it, i) => {
    const vals = ms.map((m) => `${phaseTitle[m.phase].toLowerCase()} ${m.answers[i] ?? '—'}${it.kind === 'minutes' ? ' мин' : ''}`).join(' → ')
    return `- ${it.q} ${vals}${it.kind === 'scale' ? ` (шкала 0–10, лучше ${it.better === 'higher' ? 'выше' : 'ниже'})` : ''}`
  })
}

export function weekReviewPrompt(run: ProgramRun, week: number): string | null {
  const p = programById(run.programId)
  if (!p) return null
  const w = p.weeks[week]
  const lessons = p.lessons.filter((l) => l.week === week)
  const note = (id: string) => (run.notes?.[id] ?? run.log.find((l) => l.lessonId === id)?.note ?? '').trim()
  const review = run.weekReviews?.[week]
  const lines = [
    `Ты опытный психолог и тренер навыков (КПТ, доказательная психология). Я прохожу программу «${p.title}» и закончил неделю ${week + 1} из ${p.weeks.length}: «${w.title}». Ниже — задания недели, мои заметки, мой итог недели и замеры. Дай короткий разбор: 1) что получилось и чем это важно; 2) где я застреваю или избегаю; 3) как лучше пройти следующую неделю${week + 1 < p.weeks.length ? ` («${p.weeks[week + 1].title}»)` : ''} — 2–3 конкретных совета под мои трудности. Будь доброжелательным и конкретным, без пустых похвал.`,
    '',
    `НЕДЕЛЯ ${week + 1}. ${w.title}. ${w.intro}`,
    ...lessons.map((l) => {
      const e = run.log.find((x) => x.lessonId === l.id)
      return `- ${l.title}${e?.mini ? ' (мини-версия)' : ''}: ${l.steps.join(' ')}\n  Мои заметки: ${note(l.id).replace(/\n+/g, ' / ') || '—'}`
    }),
  ]
  if (review) lines.push('', 'МОЙ ИТОГ НЕДЕЛИ', `Получилось: ${review.good || '—'}`, `Было трудно: ${review.hard || '—'}`, `Сделаю иначе: ${review.next || '—'}`)
  const m = measureLines(run)
  if (m.length) lines.push('', 'ЗАМЕРЫ', ...m)
  return lines.join('\n')
}
