// Лист мыслей: чистая логика без хранилища, чтобы её можно было проверить тестами.
import { bestMatch, parseKeywords, words } from './keywords'

export type ThoughtKind = 'task' | 'idea' | 'worry' | 'other'

export const thoughtKinds: { id: ThoughtKind; title: string; icon: string }[] = [
  { id: 'task', title: 'Дело', icon: '📌' },
  { id: 'idea', title: 'Идея', icon: '💡' },
  { id: 'worry', title: 'Беспокойство', icon: '🌧️' },
  { id: 'other', title: 'Мысль', icon: '💭' },
]
export const kindInfo = (k: ThoughtKind) => thoughtKinds.find((x) => x.id === k) ?? thoughtKinds[3]

/** Мысль считается «возвращающейся», если за HOT_DAYS дней о ней подумали HOT_HITS раз и больше (первая запись тоже считается). */
export const HOT_DAYS = 7
export const HOT_HITS = 3
/** Мысль без повторов столько дней уходит в «давние», чтобы список не разрастался. */
export const FADE_DAYS = 30

const DAY = 86400000

const kindKeywords: [ThoughtKind, string][] = [
  ['worry', 'боюсь, страшно, страх, тревож, вдруг, а если, переживаю, волнуюсь, волнует, не успею, не успеваю, провал, завалю, не сдам, не получится, стыдно, обидно, злюсь, бесит, плохо, устал'],
  ['task', 'надо, нужно, сделать, сделай, купить, позвонить, написать, ответить, отправить, сдать, записаться, оплатить, не забыть, забрать, починить, договориться, спросить, узнать, доделать'],
  ['idea', 'идея, придумал, а что если, что если, можно было бы, было бы круто, хочу, попробовать, завести, начать, сделать бы, проект, приложение'],
]
const kindLists = kindKeywords.map(([, raw]) => parseKeywords(raw))

/** Тип мысли по ключевым словам; если ничего не подошло — «просто мысль». */
export function guessKind(text: string): ThoughtKind {
  const i = bestMatch(text, kindLists)
  return i === null ? 'other' : kindKeywords[i][0]
}

/** Сколько раз о мысли думали за последние `days` дней. */
export function hitsWithin(hits: number[], now: number, days: number): number {
  const from = now - days * DAY
  return hits.filter((t) => t > from && t <= now).length
}

export interface ThoughtLike { hits: number[]; status: 'active' | 'done' | 'released'; snoozedUntil: number | null }

export const lastHit = (t: ThoughtLike) => Math.max(0, ...t.hits)

export function isHot(t: ThoughtLike, now: number): boolean {
  if (t.status !== 'active') return false
  if (t.snoozedUntil !== null && t.snoozedUntil > now) return false
  return hitsWithin(t.hits, now, HOT_DAYS) >= HOT_HITS
}

export const isFaded = (t: ThoughtLike, now: number) => t.status === 'active' && now - lastHit(t) > FADE_DAYS * DAY

// Похожие мысли: сравниваем основы слов (первые 4 буквы), чтобы «не успею курсовую» и «не успеть с курсовой» совпали.
const stop = new Set(['и', 'в', 'во', 'на', 'не', 'что', 'как', 'а', 'но', 'с', 'со', 'к', 'по', 'у', 'о', 'об', 'за', 'из', 'от', 'до', 'же', 'ли', 'бы', 'то', 'это', 'я', 'мне', 'меня', 'мой', 'моя', 'мои', 'ты', 'он', 'она', 'мы', 'они', 'надо', 'нужно', 'очень', 'просто', 'ещё', 'еще', 'уже'])
const stems = (text: string) => new Set(words(text).filter((w) => !stop.has(w) && w.length > 1).map((w) => w.slice(0, 4)))

/** Похожесть двух мыслей от 0 до 1. */
export function similarity(a: string, b: string): number {
  const x = stems(a), y = stems(b)
  if (!x.size || !y.size) return 0
  let common = 0
  for (const s of x) if (y.has(s)) common++
  return common / Math.min(x.size, y.size) * (common / Math.max(x.size, y.size)) ** 0.5
}

/** Индексы похожих мыслей, самые похожие первыми. */
export function findSimilar(text: string, others: string[], threshold = 0.5): number[] {
  return others.map((o, i) => ({ i, s: similarity(text, o) })).filter((x) => x.s >= threshold).sort((a, b) => b.s - a.s).map((x) => x.i)
}

/** «3 раза за неделю», «впервые сегодня» и т. п. */
export function frequencyText(hits: number[], now: number): string {
  const week = hitsWithin(hits, now, 7)
  const total = hits.length
  if (total === 1) return 'один раз'
  const times = (n: number) => `${n} раз${n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? 'а' : ''}`
  return week === total ? `${times(total)} за неделю` : week ? `${times(week)} за неделю, всего ${total}` : `всего ${times(total)}`
}
