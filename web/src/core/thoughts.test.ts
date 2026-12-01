import { describe, expect, it } from 'vitest'
import { findSimilar, frequencyText, guessKind, isFaded, isHot, similarity } from './thoughts'

const DAY = 86400000
const now = Date.UTC(2026, 11, 1, 12)
const t = (daysAgo: number[], extra: Partial<{ status: 'active' | 'done' | 'released'; snoozedUntil: number | null }> = {}) =>
  ({ hits: daysAgo.map((d) => now - d * DAY), status: 'active' as const, snoozedUntil: null, ...extra })

describe('лист мыслей', () => {
  it('тип угадывается по словам', () => {
    expect(guessKind('Боюсь не сдать матан')).toBe('worry')
    expect(guessKind('Надо купить зарядку')).toBe('task')
    expect(guessKind('Идея: приложение для заметок')).toBe('idea')
    expect(guessKind('Какое красивое небо')).toBe('other')
  })

  it('мысль становится горячей после 3 повторов за 7 дней', () => {
    expect(isHot(t([0, 1]), now)).toBe(false)
    expect(isHot(t([0, 1, 6]), now)).toBe(true)
    expect(isHot(t([0, 1, 8]), now)).toBe(false)
    expect(isHot(t([0, 1, 2], { status: 'released' }), now)).toBe(false)
    expect(isHot(t([0, 1, 2], { snoozedUntil: now + DAY }), now)).toBe(false)
    expect(isHot(t([0, 1, 2], { snoozedUntil: now - DAY }), now)).toBe(true)
  })

  it('давние мысли уходят вниз через 30 дней', () => {
    expect(isFaded(t([31, 40]), now)).toBe(true)
    expect(isFaded(t([29]), now)).toBe(false)
  })

  it('похожие формулировки находятся', () => {
    expect(similarity('экзамен по матану', 'Экзамена по матану!')).toBe(1)
    expect(findSimilar('боюсь экзамена по матану', ['купить хлеб', 'экзамен по матану', 'матан'])).toEqual([1, 2])
    expect(findSimilar('боюсь что не успею курсовую', ['Боюсь не успеть с курсовой по ООПиП'])).toEqual([0])
    expect(findSimilar('купить молоко', ['позвонить маме'])).toEqual([])
  })

  it('частота пишется по-человечески', () => {
    expect(frequencyText([now], now)).toBe('один раз')
    expect(frequencyText([now, now - DAY, now - 2 * DAY], now)).toBe('3 раза за неделю')
    expect(frequencyText([now, now - 20 * DAY], now)).toBe('1 раз за неделю, всего 2')
    expect(frequencyText(Array.from({ length: 5 }, (_, i) => now - (10 + i) * DAY), now)).toBe('всего 5 раз')
  })
})
