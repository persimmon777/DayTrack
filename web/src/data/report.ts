import { activeBlocks, category, daysInRange, focusProgress, focusRange, getState, summary } from './store'
import { groupMinutes, periodData } from './analytics'
import { todayKey, DayKey, duration, fmtDayLong, fmtDayTiny, fmtRange, fmtTime, minutesBetween, percent } from '../core/time'
import { periodRange, PeriodKind, shiftPeriod } from '../core/periods'
import { balanceGroups, groupOf, reasonTitle } from '../core/kinds'
import { defaultPrompt } from './defaults'
import type { Focus } from './model'
import { kindInfo } from '../core/thoughts'
import { programById } from './programs'
import { allocate, mixLabel, unionMinutes } from '../core/alloc'
import { daySatisfaction, likingStats, likingTitle } from '../core/liking'
import type { CategoryMix } from './model'
import { mediaKinds, type MediaRef } from './media'
import { dateOfKey } from '../core/time'

export const promptText = () => getState().settings.prompt?.trim() || defaultPrompt

/** Категория для отчёта: «Учёба» или «Быт 60% · Отдых 40%». */
function catLabel(id: string | null, mix?: CategoryMix | null): string {
  const c = category(id)
  const m = mix ? category(mix.categoryId) : undefined
  if (mix && m && mix.categoryId !== id) return mixLabel(c?.name ?? 'без категории', m.name, mix.share)
  return c?.name ?? 'без категории'
}

function focusLines(focuses: Focus[], from: DayKey, to: DayKey): string[] {
  const progress = focusProgress(focuses, daysInRange(from, to))
  return focuses.map((f) => {
    const p = progress.get(f.id) ?? { minutes: 0, done: 0, total: 0 }
    const parent = focuses.find((x) => x.id === f.parentId)
    let line = `- ${f.title} (${f.period === 'week' ? 'неделя' : 'месяц'})`
    if (parent) line += `, шаг к «${parent.title}»`
    line += `: ${p.minutes ? duration(p.minutes) : '0 ч'}${p.total ? `, дел ${p.done} из ${p.total}` : ''}`
    if (f.status !== 'active') line += `, итог: ${f.status === 'done' ? 'получилось' : 'отложено'}`
    if (f.why) line += `. Зачем: ${f.why}`
    if (f.result) line += `. Итог своими словами: ${f.result}`
    return line
  })
}

const overlapping = (range: [DayKey, DayKey]) => getState().focuses.filter((f) => {
  const [a, b] = focusRange(f)
  return f.status !== 'dropped' && a <= range[1] && b >= range[0]
})

export function buildReport(kind: PeriodKind, anchor: DayKey): string {
  return kind === 'day' ? dayReport(anchor) : periodReport(kind, periodRange(kind, anchor))
}

function dayReport(key: DayKey): string {
  const st = getState()
  const d = st.days[key]
  const s = summary(d)
  const lines = [`ОТЧЁТ ЗА ДЕНЬ: ${fmtDayLong(key)}`, '']
  const focuses = overlapping([key, key])
  if (focuses.length) {
    const w = periodRange('week', key), m = periodRange('month', key)
    lines.push('ФОКУСЫ', ...focusLines(focuses, Math.min(w[0], m[0]), Math.max(w[1], m[1])), '')
  }
  const blocks = activeBlocks(d).sort((a, b) => a.start - b.start)
  const facts = [...(d?.facts ?? [])].sort((a, b) => a.start - b.start || a.end - b.end)

  // 1. Что было запланировано — как есть.
  if (!blocks.length) lines.push('ПЛАН: на этот день ничего не планировалось')
  else {
    lines.push('ПЛАН (что было запланировано)')
    for (const b of blocks) {
      const extra: string[] = []
      if (b.isFrog) extra.push('самое сложное дело дня')
      const fid = b.focusId; const focus = fid ? st.focuses.find((x) => x.id === fid) : undefined
      if (focus) extra.push(`фокус: ${focus.title}`)
      if (b.addedAfterLock) extra.push('добавлено после фиксации плана')
      if (b.note.trim()) extra.push(`заметка: ${b.note.trim()}`)
      lines.push(`${fmtRange(b.start, b.end)} ${b.title} [${catLabel(b.categoryId, b.mix)}]${extra.length ? ` — ${extra.join('; ')}` : ''}`)
    }
  }

  // 2. Что было на самом деле — как записано, со смежными категориями.
  lines.push('')
  if (!facts.length) lines.push('ФАКТ: записей нет')
  else {
    lines.push('ФАКТ (что было на самом деле)')
    for (const f of facts) {
      const extra: string[] = []
      const b = blocks.find((x) => x.id === f.blockId)
      if (b) extra.push(`по плану «${b.title}»${f.complete ? ', сделано полностью' : ''}`)
      else extra.push(`вне плана${f.reason ? `, причина: ${reasonTitle(f.reason).toLowerCase()}` : ''}`)
      if (typeof f.liking === 'number') extra.push(`нравилось на ${f.liking}/100 (${likingTitle(f.liking)})`)
      if (f.note.trim()) extra.push(`заметка: ${f.note.trim()}`)
      lines.push(`${fmtRange(f.start, f.end)} ${f.title} [${catLabel(f.categoryId, f.mix)}] — ${extra.join('; ')}`)
    }
    if (unionMinutes(facts) < facts.reduce((a, f) => a + minutesBetween(f.start, f.end), 0)) lines.push('Некоторые записи шли одновременно: в итогах время пересечения поделено между ними поровну.')
  }

  // 3. Как план соотносится с фактом.
  if (blocks.length) {
    lines.push('', 'ВЫПОЛНЕНИЕ ПЛАНА')
    if (s.current.completion !== null) {
      let line = `Выполнено: ${percent(s.current.completion)} запланированного времени`
      if (s.planWasEdited && s.baseline?.completion != null) line += ` (к исходному плану без правок: ${percent(s.baseline.completion)})`
      lines.push(line)
    }
    const by = (st0: string) => blocks.filter((b) => s.status(b.id)?.status === st0)
    const describe = (b: typeof blocks[number]) => {
      const r = s.status(b.id)!
      let t = b.title
      if (r.status === 'done' && r.factMinutes > 0 && r.plannedMinutes - r.factMinutes > 5) t += ` (быстрее плана на ${duration(r.plannedMinutes - r.factMinutes)})`
      else if (r.status === 'done' && r.factMinutes - r.plannedMinutes > 15) t += ` (дольше плана на ${duration(r.factMinutes - r.plannedMinutes)})`
      if (r.status === 'partial') t += ` (${duration(r.factMinutes)} из ${duration(r.plannedMinutes)})`
      if (r.status === 'missed' && b.missReason) t += ` (причина: ${reasonTitle(b.missReason).toLowerCase()})`
      return t
    }
    const groups: [string, string][] = [['done', 'Сделано'], ['partial', 'Частично'], ['missed', 'Не сделано'], ['pending', 'Ещё не наступило']]
    for (const [k, title] of groups) { const list = by(k); if (list.length) lines.push(`${title}: ${list.map(describe).join('; ')}`) }
  }

  if (d?.changes.length) {
    lines.push('', 'ПРАВКИ ПЛАНА ПОСЛЕ ФИКСАЦИИ')
    for (const c of [...d.changes].sort((a, b) => a.at - b.at)) lines.push(`${fmtTime(c.at)} ${c.text}`)
  }

  const totalsAt = lines.length
  const planned: Record<string, number> = {}, fact: Record<string, number> = {}
  for (const p of allocate(blocks.map((b) => ({ ...b, mix: b.mix ?? null })))) { const g = groupOf(category(p.categoryId)?.kind ?? 'other'); planned[g] = (planned[g] ?? 0) + p.minutes }
  for (const p of allocate(facts)) { const g = groupOf(category(p.categoryId)?.kind ?? 'other'); fact[g] = (fact[g] ?? 0) + p.minutes }
  for (const g of balanceGroups) if (planned[g.id] || fact[g.id]) lines.push(`${g.title}: план ${duration(Math.round(planned[g.id] ?? 0))}, факт ${duration(Math.round(fact[g.id] ?? 0))}`)
  const lk = likingStats(facts)
  if (lk.rated) lines.push(`Удовлетворённость днём: ${daySatisfaction(lk) ?? `${lk.average} (оценено мало времени)`} из 100 — среднее моих оценок дел (1–100), взвешенное по времени. Нравилось (61–100) ${percent(lk.liked / lk.rated)} оценённого времени, нейтрально (41–60) ${percent(lk.neutral / lk.rated)}, не нравилось (1–40) ${percent(lk.disliked / lk.rated)}; оценено ${duration(lk.rated)} из ${duration(lk.total)}`)
  if (lines.length > totalsAt) lines.splice(totalsAt, 0, '', 'ИТОГИ ПО ВРЕМЕНИ (смежные категории разделены по долям)')
  const tasks = [...(d?.tasks ?? [])].sort((a, b) => a.order - b.order)
  if (tasks.length) {
    const own = tasks.filter((t) => t.carriedTo === undefined)
    const moved = tasks.filter((t) => t.carriedTo !== undefined)
    const label = (t: typeof tasks[number]) => `${t.done ? '✓' : '✗'} ${t.title}${t.carriedFrom ? ` (перенесена с ${fmtDayTiny(t.carriedFrom)}${(t.carryCount ?? 1) > 1 ? `, переносится ${t.carryCount}-й раз` : ''})` : ''}`
    if (own.length) lines.push(`Задачи без времени: сделано ${own.filter((t) => t.done).length} из ${own.length}: ${own.map(label).join('; ')}`)
    if (moved.length) lines.push(`Не сделаны и перенесены на следующий день: ${moved.map((t) => t.title).join('; ')}`)
  }
  const marks = st.energy.filter((m) => m.day === key).sort((a, b) => a.at - b.at)
  if (marks.length) lines.push(`Энергия и настроение (из 5): ${marks.map((m) => `${fmtTime(m.at)} — энергия ${m.energy}, настроение ${m.mood}`).join('; ')}`)
  const r = st.reflections[key]
  if (r && (r.wentWell || r.hindered || r.changeTomorrow || r.rating)) {
    lines.push('', 'РЕФЛЕКСИЯ')
    if (r.wentWell) lines.push(`Получилось: ${r.wentWell}`)
    if (r.hindered) lines.push(`Помешало: ${r.hindered}`)
    if (r.changeTomorrow) lines.push(`Завтра изменю: ${r.changeTomorrow}`)
    if (r.rating) lines.push(`Оценка дня: ${r.rating} из 5`)
  }
  const media = st.reflectionMedia[key] ?? []
  if (media.length) lines.push(`К разбору дня приложены материалы: ${mediaSummary(media)} (в текст отчёта не входят)`)
  return lines.join('\n')
}

function periodReport(kind: PeriodKind, range: [DayKey, DayKey]): string {
  const st = getState()
  const data = periodData(range, kind)
  const lines = [`ОТЧЁТ ЗА ${kind === 'week' ? 'НЕДЕЛЮ' : 'МЕСЯЦ'}: ${fmtDayLong(range[0], false)} – ${fmtDayLong(range[1], false)}`, '']
  const focuses = overlapping(range)
  if (focuses.length) lines.push('ФОКУСЫ', ...focusLines(focuses, range[0], range[1]), '')
  lines.push('ПО ДНЯМ')
  const today = todayKey()
  for (const p of data.days.filter((x) => x.key <= today)) {
    const parts = [p.completion !== null ? `план ${duration(p.planned)}, выполнено ${percent(p.completion)}` : 'плана не было']
    const g = groupMinutes(p.byKind)
    for (const b of balanceGroups) if (g[b.id]) parts.push(`${b.title.toLowerCase()} ${duration(g[b.id])}`)
    if (p.unplanned) parts.push(`вне плана ${duration(p.unplanned)}`)
    if (!p.fact) parts.push('факт не внесён')
    lines.push(`${fmtDayTiny(p.key)}: ${parts.join(', ')}`)
  }
  lines.push('', 'ИТОГИ')
  if (data.completion !== null) {
    const prevRange = periodRange(kind, shiftPeriod(range[0], kind, -1))
    const prev = periodData(prevRange, kind)
    lines.push(`Выполнение плана за период: ${percent(data.completion)}${prev.completion !== null ? ` (в прошлом периоде: ${percent(prev.completion)})` : ''}`)
  }
  lines.push(`Дней с планом: ${data.days.filter((d) => d.planned > 0).length} из ${data.days.length}`)
  const g = groupMinutes(data.byKind)
  const withFact = Math.max(data.days.filter((d) => d.fact > 0).length, 1)
  for (const b of balanceGroups) if (g[b.id]) lines.push(`${b.title}: всего ${duration(g[b.id])}, в среднем ${duration(g[b.id] / withFact)} в день`)
  if (data.reasons.length) { lines.push('', 'ЧТО СБИВАЛО С ПЛАНА'); for (const r of data.reasons) lines.push(`${reasonTitle(r.reason)}: ${r.count}`) }
  const est = data.categories.filter((c) => c.ratio && c.ratio > 0)
  if (est.length) {
    lines.push('', 'ТОЧНОСТЬ ОЦЕНОК ВРЕМЕНИ (факт к плану по выполненным блокам)')
    for (const c of est) { const p = Math.round((c.ratio! - 1) * 100); lines.push(`${c.name}: ${p === 0 ? 'точно' : p > 0 ? `дольше на ${p}%` : `быстрее на ${-p}%`}`) }
  }
  if (data.liking.rated) {
    const L = data.liking
    lines.push('', 'УДОВЛЕТВОРЁННОСТЬ (мои оценки дел 1–100, среднее взвешено по времени)')
    lines.push(`За период: ${L.average} из 100; нравилось (61–100) ${percent(L.liked / L.rated)}, нейтрально ${percent(L.neutral / L.rated)}, не нравилось (1–40) ${percent(L.disliked / L.rated)}; оценено ${duration(L.rated)} из ${duration(L.total)}`)
    const byDay = data.days.filter((x) => x.satisfaction !== null)
    if (byDay.length) lines.push(`По дням: ${byDay.map((x) => `${fmtDayTiny(x.key)} — ${x.satisfaction}`).join(', ')}`)
    for (const c of data.likingByCategory.slice(0, 10)) lines.push(`${c.name}: ${c.stats.average} из 100 (оценено ${duration(c.stats.rated)})`)
  }
  if (data.bestEnergyHours.length) lines.push('', `Больше всего энергии в часы: ${data.bestEnergyHours.map((h) => `${h}:00`).join(', ')}`)
  const refl = Object.values(st.reflections).filter((r) => r.day >= range[0] && r.day <= range[1] && (r.wentWell || r.hindered || r.changeTomorrow || r.rating)).sort((a, b) => a.day - b.day)
  if (refl.length) {
    lines.push('', 'РЕФЛЕКСИЯ ПО ДНЯМ')
    for (const r of refl) {
      const parts: string[] = []
      if (r.wentWell) parts.push(`получилось: ${r.wentWell}`)
      if (r.hindered) parts.push(`помешало: ${r.hindered}`)
      if (r.changeTomorrow) parts.push(`изменю: ${r.changeTomorrow}`)
      if (r.rating) parts.push(`оценка ${r.rating}/5`)
      lines.push(`${fmtDayTiny(r.day)}: ${parts.join('; ')}`)
    }
  }
  const games = st.categories.find((c) => c.name.toLowerCase() === 'игры')
  if (games) {
    const played = Math.round(daysInRange(range[0], range[1]).flatMap((d) => allocate(d.facts)).filter((p) => p.categoryId === games.id).reduce((a, p) => a + p.minutes, 0))
    if (played) lines.push('', `Игры за период: ${duration(played)}`)
  }
  lines.push(...programLines(range))
  lines.push(...thoughtLines(range))
  return lines.join('\n')
}

/** Мысли, к которым возвращался в этот период: сначала самые частые. */
function thoughtLines(range: [DayKey, DayKey]): string[] {
  const from = dateOfKey(range[0]).getTime()
  const to = dateOfKey(range[1]).getTime() + 86400000
  const list = getState().thoughts.map((t) => ({ t, n: t.hits.filter((h) => h >= from && h < to).length }))
    .filter((x) => x.n > 0).sort((a, b) => b.n - a.n).slice(0, 12)
  if (!list.length) return []
  const lines = ['', 'МЫСЛИ, КОТОРЫЕ ВОЗВРАЩАЛИСЬ (сколько раз думал о них за период)']
  for (const { t, n } of list) {
    let line = `- ${t.text} [${kindInfo(t.kind).title.toLowerCase()}]: ${n}`
    if (t.status === 'released') line += ', отпустил'
    else if (t.status === 'done') line += `, решено${t.outcome ? ` (${t.outcome})` : ''}`
    if (t.breakdown?.can) line += `. Что могу сделать: ${t.breakdown.can}`
    lines.push(line)
  }
  return lines
}

/** Занятия программ развития за период и заметки к ним. */
function programLines(range: [DayKey, DayKey]): string[] {
  const out: string[] = []
  for (const r of getState().programRuns) {
    const p = programById(r.programId)
    if (!p) continue
    const entries = r.log.filter((l) => l.day >= range[0] && l.day <= range[1]).sort((a, b) => a.day - b.day)
    if (!entries.length) continue
    const total = new Set(r.log.map((l) => l.lessonId)).size
    out.push(`- ${p.title}: занятий за период ${entries.length}, всего пройдено ${total} из ${p.lessons.length}`)
    for (const e of entries) {
      const lesson = p.lessons.find((l) => l.id === e.lessonId)
      const note = (r.notes?.[e.lessonId] ?? e.note).trim()
      out.push(`  ${fmtDayTiny(e.day)}: ${lesson?.title ?? e.lessonId}${note ? ` — ${note}` : ''}`)
    }
  }
  return out.length ? ['', 'ПРОГРАММЫ РАЗВИТИЯ', ...out] : []
}

export function mediaSummary(list: MediaRef[]): string {
  const n = (k: MediaRef['kind']) => list.filter((m) => m.kind === k).length
  return (['photo', 'audio', 'video'] as const).filter((k) => n(k)).map((k) => `${mediaKinds[k].accusative} — ${n(k)}`).join(', ')
}
