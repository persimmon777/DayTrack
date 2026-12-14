// Подбор хобби: расчёт совпадения и оценка проб. Чистая логика без хранилища — проверяется тестами.
import { clusters, hobbies, hobbyKeywords, needs as needList, riasecItems, type Axis, type Cluster, type Hobby, type Need, type Riasec } from '../data/hobbies'
import { words } from './keywords'

export interface HobbyAnswers {
  /** Что хобби должно давать — до трёх, по важности. */
  needs: Need[]
  /** Ответы на утверждения об интересах, 1–5 (0 — не отвечено), в порядке riasecItems. */
  riasec: number[]
  /** Стиль по осям: 0, 1, 2 или null («не важно»). */
  axes: Partial<Record<Axis, number | null>>
  /** Часов в неделю, которые готов выделять. */
  hours: number
  /** 0 — почти бесплатно, 1 — немного, 2 — готов вложиться. */
  budget: number
  /** Где реально можно заниматься. */
  places: ('home' | 'city' | 'nature')[]
  /** Что точно не подходит. */
  avoid: Cluster[]
  /** Что нравилось раньше (детство, школа). */
  past: Cluster[]
  /** Когда время летит незаметно — свободный текст. */
  flowText: string
  /** Чему хочется научиться, кому немного завидуешь — свободный текст. */
  wishText: string
}

export const emptyAnswers = (): HobbyAnswers => ({ needs: [], riasec: riasecItems.map(() => 0), axes: {}, hours: 3, budget: 1, places: ['home', 'city'], avoid: [], past: [], flowText: '', wishText: '' })

/** Сигналы из приложения: средняя оценка «нравилось» (1–100) по типам уже знакомых занятий. */
export interface AppSignal { body?: number; learn?: number; rest?: number }

export interface Candidate { hobby: Hobby; score: number; reasons: string[]; warnings: string[] }

/** Профиль интересов: доля по каждому типу 0…1 относительно самого сильного и слабого (чтобы различия были видны). */
export function riasecProfile(answers: number[]): Record<Riasec, number> | null {
  const sum: Record<Riasec, number[]> = { R: [], I: [], A: [], S: [], E: [], C: [] }
  riasecItems.forEach((it, i) => { if (answers[i] > 0) sum[it.type].push(answers[i]) })
  const raw = Object.fromEntries(Object.entries(sum).map(([k, v]) => [k, v.length ? v.reduce((a, b) => a + b, 0) / v.length : null])) as Record<Riasec, number | null>
  const vals = Object.values(raw).filter((v): v is number => v !== null)
  if (vals.length < 3) return null
  const lo = Math.min(...vals), hi = Math.max(...vals)
  return Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, v === null ? 0.5 : hi === lo ? 0.5 : (v - lo) / (hi - lo)])) as Record<Riasec, number>
}

export const topRiasec = (p: Record<Riasec, number>, n = 2) => (Object.entries(p) as [Riasec, number][]).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k]) => k)

const riasecInstr: Record<Riasec, string> = { R: 'практическим', I: 'исследовательским', A: 'творческим', S: 'социальным', E: 'предприимчивым', C: 'упорядоченным' }

const stem = (w: string) => w.slice(0, 5)
const stems = (t: string) => new Set(words(t).filter((w) => w.length >= 4).map(stem))

export function scoreHobby(h: Hobby, a: HobbyAnswers, app: AppSignal = {}): Candidate | null {
  if (a.avoid.includes(h.cluster)) return null
  const reasons: string[] = [], warnings: string[] = []

  // 1. Потребности: самая важная весит 3, вторая 2, третья 1.
  let needScore = 0.5
  if (a.needs.length) {
    const w = [3, 2, 1]
    const total = a.needs.reduce((s, _, i) => s + w[i], 0)
    const hit = a.needs.filter((n) => h.needs.includes(n))
    needScore = a.needs.reduce((s, n, i) => s + (h.needs.includes(n) ? w[i] : 0), 0) / total
    if (hit.length) reasons.push(`даёт то, что тебе важно: ${hit.map((n) => needList.find((x) => x.id === n)!.title.toLowerCase()).join(', ')}`)
  }

  // 2. Интересы по Холланду.
  const prof = riasecProfile(a.riasec)
  let riasecScore = 0.5
  if (prof) {
    riasecScore = h.riasec.reduce((s, t) => s + prof[t], 0) / h.riasec.length
    const strong = h.riasec.filter((t) => prof[t] >= 0.75)
    if (strong.length) reasons.push(`совпадает с твоим ${strong.map((t) => riasecInstr[t]).join(' и ')} типом интересов`)
  }

  // 3. Стиль: близость по каждой оси, где ты указал предпочтение.
  const axScores: number[] = []
  const styleHits: string[] = []
  for (const [axis, u] of Object.entries(a.axes) as [Axis, number | null][]) {
    if (u === null || u === undefined) continue
    const v = h.axes[axis]
    const sim = axis === 'compete' && u === 1 ? 1 : 1 - Math.abs(u - v) / 2
    axScores.push(sim)
    if (sim === 1 && u !== 1) styleHits.push(axisWord(axis, u))
  }
  const axesScore = axScores.length ? axScores.reduce((x, y) => x + y, 0) / axScores.length : 0.5
  if (styleHits.length) reasons.push(`в твоём стиле: ${styleHits.slice(0, 3).join(', ')}`)

  // 4. Прошлое и собственные слова: что нравилось раньше и что ты сам назвал.
  const past = a.past.includes(h.cluster) ? 1 : 0
  if (past) reasons.push(`раньше тебе нравилось направление «${clusters.find((c) => c.id === h.cluster)!.title.toLowerCase()}»`)
  const ownWords = words(`${a.flowText} ${a.wishText}`)
  const own = stems(`${a.flowText} ${a.wishText}`)
  const kw = hobbyKeywords[h.id] ?? []
  const mentioned = kw.some((k) => ownWords.some((w) => w.startsWith(k))) || [...stems(h.title)].some((s) => own.has(s)) ? 1 : 0
  if (mentioned) reasons.push('похоже на то, что ты сам написал о себе')

  // 5. Данные приложения: как тебе уже нравятся похожие занятия.
  const appParts: number[] = []
  const map: [Need, keyof AppSignal, string][] = [['body', 'body', 'спорт'], ['learn', 'learn', 'учёба и познание'], ['rest', 'rest', 'отдых']]
  for (const [need, key, title] of map) {
    const v = app[key]
    if (v === undefined || !h.needs.includes(need)) continue
    appParts.push((v - 50) / 50)
    if (v >= 70) reasons.push(`по твоим оценкам тебе нравится ${title} (${v}/100)`)
  }
  const appScore = appParts.length ? 0.5 + Math.max(-1, Math.min(1, appParts.reduce((x, y) => x + y, 0) / appParts.length)) / 2 : 0.5

  let score = 0.35 * needScore + 0.25 * riasecScore + 0.25 * axesScore + 0.10 * Math.max(past, mentioned) + 0.05 * appScore

  // Ограничения не исключают занятие, но сильно снижают его место.
  if (h.cost > a.budget) { score *= 0.6; warnings.push(h.cost === 2 ? 'нужны заметные вложения' : 'нужны небольшие траты') }
  if (h.hours > a.hours) { score *= 0.8; warnings.push(`для прогресса нужно около ${h.hours} ч в неделю`) }
  if (!h.home && !a.places.includes('city') && !a.places.includes('nature')) { score *= 0.6; warnings.push('нужно выходить из дома') }
  else if (h.axes.outdoor === 2 && !h.home && !a.places.includes('nature') && h.cluster === 'outdoor') { score *= 0.85; warnings.push('лучше, когда рядом природа') }

  return { hobby: h, score, reasons, warnings }
}

function axisWord(axis: Axis, v: number): string {
  const words: Record<Axis, [string, string, string]> = {
    social: ['можно одному', 'иногда с людьми', 'в компании'], active: ['спокойно', 'умеренно', 'активно'], outdoor: ['дома', 'где угодно', 'на улице'],
    create: ['узнавать новое', 'и то и другое', 'создавать своё'], structure: ['свободно', 'по-разному', 'с правилами и уровнями'], compete: ['без соревнований', 'можно', 'с соревнованием'],
  }
  return words[axis][v]
}

/**
 * Кандидаты для проб: лучшие по совпадению, но не больше двух из одного направления —
 * чтобы проверить разные стороны себя, а не пять вариантов одного и того же.
 */
export function rankHobbies(a: HobbyAnswers, app: AppSignal = {}, limit = 8, perCluster = 2): Candidate[] {
  const all = hobbies.map((h) => scoreHobby(h, a, app)).filter((c): c is Candidate => !!c).sort((x, y) => y.score - x.score)
  const out: Candidate[] = []
  const used = new Map<Cluster, number>()
  for (const c of all) {
    if ((used.get(c.hobby.cluster) ?? 0) >= perCluster) continue
    out.push(c)
    used.set(c.hobby.cluster, (used.get(c.hobby.cluster) ?? 0) + 1)
    if (out.length >= limit) break
  }
  return out
}

/** Насколько анкета заполнена (0…1): без этого рекомендации будут грубыми. */
export function answersCompleteness(a: HobbyAnswers): number {
  const parts = [a.needs.length > 0, a.riasec.filter((x) => x > 0).length >= 8, Object.values(a.axes).filter((v) => v !== undefined).length >= 4, a.places.length > 0]
  return parts.filter(Boolean).length / parts.length
}

// MARK: Пробы

export interface HobbyTrial {
  id: string; hobbyId: string; day: number; at: number; minutes: number
  /** Удовольствие в моменте 1–100. */
  enjoy: number
  /** Стоило ли потраченного времени 1–100. */
  worth: number
  /** Сил после: −1 меньше, 0 так же, 1 больше. */
  energy: number
  /** Время пролетело незаметно: 1–5. */
  flow: number
  /** Хочется повторить: 1–5. */
  again: number
  /** Сложность: −1 слишком легко, 0 в самый раз, 1 слишком трудно. */
  challenge: number
  note: string
}

/** Сводная оценка одной попытки 0–100: «стоило того» и «хочу ещё» важнее мимолётного удовольствия. */
export const trialScore = (t: HobbyTrial) =>
  0.30 * t.worth + 0.25 * t.enjoy + 0.20 * ((t.again - 1) / 4) * 100 + 0.15 * ((t.flow - 1) / 4) * 100 + 0.10 * (t.energy + 1) * 50

export const MIN_TRIALS = 3

export type Verdict = 'more' | 'yours' | 'chance' | 'release'
export interface Fit { trials: number; score: number | null; trend: number | null; verdict: Verdict; challenge: number; text: string }

/**
 * Итог по занятию. Поздние попытки весят больше первой: в начале почти всё даётся хуже,
 * и интерес обычно растёт вместе с умением.
 */
export function hobbyFit(trials: HobbyTrial[]): Fit {
  const list = [...trials].sort((a, b) => a.at - b.at)
  const n = list.length
  const challenge = n ? list.reduce((s, t) => s + t.challenge, 0) / n : 0
  if (!n) return { trials: 0, score: null, trend: null, verdict: 'more', challenge, text: `Попробуй минимум ${MIN_TRIALS} раза — по одной попытке судить рано.` }
  const scores = list.map(trialScore)
  const weights = scores.map((_, i) => 1 + i * 0.5)
  const score = Math.round(scores.reduce((s, v, i) => s + v * weights[i], 0) / weights.reduce((a, b) => a + b, 0))
  const trend = n > 1 ? Math.round(scores[n - 1] - scores[0]) : null
  const hint = challenge >= 0.5 ? ' Было слишком трудно — попробуй формат попроще или с наставником.' : challenge <= -0.5 ? ' Было слишком легко — возьми задачу посложнее, иначе станет скучно.' : ''
  if (n < MIN_TRIALS) return { trials: n, score, trend, verdict: 'more', challenge, text: `Ещё ${MIN_TRIALS - n} ${MIN_TRIALS - n === 1 ? 'попытка' : 'попытки'}, тогда можно делать выводы.${hint}` }
  if (score >= 70 && (trend === null || trend > -10)) return { trials: n, score, trend, verdict: 'yours', challenge, text: `Похоже на твоё: стабильно высокие оценки. Закрепи — 1–2 раза в неделю ещё месяц.${hint}` }
  if (score >= 55 && (trend ?? 0) > 0) return { trials: n, score, trend, verdict: 'chance', challenge, text: `Интерес растёт — дай ещё 2–3 попытки.${hint}` }
  if (score >= 55) return { trials: n, score, trend, verdict: 'chance', challenge, text: `Средне. Можно дать ещё шанс в другом формате или отпустить.${hint}` }
  return { trials: n, score, trend, verdict: 'release', challenge, text: 'Не откликается — смело отпускай: это тоже результат.' }
}

export const verdictTitle: Record<Verdict, string> = { more: 'Нужны ещё попытки', yours: 'Твоё', chance: 'Дать ещё шанс', release: 'Отпустить' }
