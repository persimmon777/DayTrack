import { describe, expect, it } from 'vitest'
import { likingShares, likingStats } from './liking'

const at = (h: number) => new Date(2026, 11, 3, h).getTime()

describe('нравится — не нравится', () => {
  it('доли считаются по времени, а не по числу дел', () => {
    const s = likingStats([
      { start: at(9), end: at(12), liking: 2 },
      { start: at(12), end: at(13), liking: -1 },
      { start: at(14), end: at(15) },
    ])
    expect(s.total).toBe(300)
    expect(s.rated).toBe(240)
    expect(likingShares(s)!.liked).toBe(0.75)
    expect(likingShares(s)!.disliked).toBe(0.25)
  })
  it('без оценок — нет долей', () => {
    expect(likingShares(likingStats([{ start: at(9), end: at(10) }]))).toBe(null)
  })
})
