import { describe, expect, it } from 'vitest'
import { dayStatus, doneCount, isPracticeDay, missedBefore } from './programs'
import { programs } from '../data/programs'
import { lessonMaterials } from '../data/lessonPrompts'
import { lessonMedia } from '../data/media'

// 30.11.2026 — понедельник.
const run = (log: { lessonId: string; day: number }[], extra = {}) => ({ status: 'active' as const, startDay: 20261130, weekdays: [2, 3, 4, 5, 6], log, ...extra })

describe('программы развития', () => {
  it('дни практики по дням недели', () => {
    expect(isPracticeDay([2, 3, 4, 5, 6], 20261130)).toBe(true)
    expect(isPracticeDay([2, 3, 4, 5, 6], 20261205)).toBe(false)
  })

  it('статус дня', () => {
    expect(dayStatus(run([]), 20261201, 20)).toBe('due')
    expect(dayStatus(run([{ lessonId: 'a', day: 20261201 }]), 20261201, 20)).toBe('doneToday')
    expect(dayStatus(run([]), 20261205, 20)).toBe('restDay')
    expect(dayStatus(run([], { status: 'paused' }), 20261201, 20)).toBe('paused')
    expect(dayStatus(run([{ lessonId: 'a', day: 20261130 }, { lessonId: 'b', day: 20261201 }]), 20261202, 2)).toBe('finished')
  })

  it('повторное занятие не считается дважды', () => {
    expect(doneCount(run([{ lessonId: 'a', day: 20261130 }, { lessonId: 'a', day: 20261201 }]))).toBe(1)
  })

  it('пропуски считаются только по дням практики', () => {
    expect(missedBefore(run([]), 20261130)).toBe(0)
    expect(missedBefore(run([{ lessonId: 'a', day: 20261130 }]), 20261208)).toBe(5)
  })

  it('в программах целые недели по 5 занятий, id уникальны, текст есть', () => {
    const ids = new Set<string>()
    for (const p of programs) {
      expect(p.lessons.length % 5).toBe(0)
      expect(p.lessons.length >= 20).toBe(true)
      expect(p.effect.gains.length >= 3 && p.effect.limits.length > 20).toBe(true)
      for (const l of p.lessons) { expect(ids.has(l.id)).toBe(false); ids.add(l.id); expect(l.steps[0].length > 10).toBe(true); expect(l.minutes > 0).toBe(true) }
    }
  })

  it('запросы за материалами и вложения привязаны к существующим занятиям', () => {
    const ids = new Set(programs.flatMap((p) => p.lessons.map((l) => l.id)))
    for (const k of [...Object.keys(lessonMaterials), ...Object.keys(lessonMedia)]) expect(ids.has(k)).toBe(true)
  })
})
