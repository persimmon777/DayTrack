import { describe, expect, it } from 'vitest'
import { daySatisfaction, fromOldLiking, likingShares, likingStats } from './liking'

const at = (h: number, m = 0) => new Date(2026, 11, 3, h, m).getTime()

describe('удовлетворённость', () => {
  it('среднее взвешено по времени', () => {
    const s = likingStats([{ start: at(9), end: at(10), liking: 80 }, { start: at(10), end: at(10, 30), liking: 20 }])
    expect(s.average).toBe(60)
    expect(daySatisfaction(s)).toBe(60)
  })
  it('зоны: 61–100 нравилось, 41–60 нейтрально, 1–40 не нравилось', () => {
    const s = likingStats([{ start: at(9), end: at(12), liking: 90 }, { start: at(12), end: at(13), liking: 30 }, { start: at(13), end: at(14), liking: 50 }])
    expect(likingShares(s)).toEqual({ liked: 0.6, neutral: 0.2, disliked: 0.2 })
  })
  it('если оценено меньше 30% времени — оценки дня нет', () => {
    const s = likingStats([{ start: at(9), end: at(10), liking: 90 }, { start: at(10), end: at(14) }])
    expect(daySatisfaction(s)).toBe(null)
  })
  it('старые оценки переводятся в 1–100', () => {
    expect([-2, -1, 0, 1, 2].map(fromOldLiking)).toEqual([10, 30, 50, 75, 95])
  })
})
