import { describe, expect, it } from 'vitest'
import { boosterDue, dayStatus, doneCount, isPracticeDay, measureDue, missedBefore, repeatCandidate, weekReviewDue } from './programs'
import { programs } from '../data/programs'
import { lessonMaterials } from '../data/lessonPrompts'
import { lessonMedia } from '../data/media'
import { extraOf, keyLessonIds } from '../data/programExtras'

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

  it('замеры: начало, середина, конец, через месяц', () => {
    const base = { ...run([]), finishedAt: null }
    expect(measureDue(base, 20, 20261201)).toBe('start')
    const started = { ...base, measures: [{ phase: 'start' as const, at: 0, answers: [] }] }
    expect(measureDue(started, 20, 20261201)).toBe(null)
    const log10 = Array.from({ length: 10 }, (_, i) => ({ lessonId: `l${i}`, day: 20261201 }))
    expect(measureDue({ ...started, log: log10 }, 20, 20261201)).toBe('mid')
    const log20 = Array.from({ length: 20 }, (_, i) => ({ lessonId: `l${i}`, day: 20261201 }))
    const fin = { ...started, log: log20, status: 'done' as const, finishedAt: new Date(2026, 11, 1, 12).getTime(), measures: [...started.measures, { phase: 'mid' as const, at: 0, answers: [] }] }
    expect(measureDue(fin, 20, 20261201)).toBe('end')
    const ended = { ...fin, measures: [...fin.measures, { phase: 'end' as const, at: 0, answers: [] }] }
    expect(measureDue(ended, 20, 20261215)).toBe(null)
    expect(measureDue(ended, 20, 20261229)).toBe('follow')
  })

  it('итог недели, повторы и закрепление', () => {
    const r = { ...run([{ lessonId: 'a', day: 20261123 }, { lessonId: 'b', day: 20261124 }]), finishedAt: null }
    expect(weekReviewDue(r, [['a', 'b'], ['c']])).toBe(0)
    expect(weekReviewDue({ ...r, weekReviews: { 0: {} } }, [['a', 'b'], ['c']])).toBe(null)
    expect(repeatCandidate(r, ['a', 'b'], 20261201)).toBe('a')
    expect(repeatCandidate(r, ['a', 'b'], 20261129)).toBe(null)
    expect(repeatCandidate({ ...r, repeats: [{ lessonId: 'a', day: 20261201 }] }, ['a', 'b'], 20261201)).toBe(null)
    const done = { ...r, status: 'done' as const, finishedAt: new Date(2026, 10, 1, 12).getTime() }
    expect(boosterDue(done, 20261116)).toBe(14)
    expect(boosterDue({ ...done, boosters: [14] }, 20261201)).toBe(28)
    expect(boosterDue({ ...done, boosters: [14, 28] }, 20261201)).toBe(null)
  })

  it('у каждой программы есть замеры и ключевые занятия', () => {
    const ids = new Set(programs.flatMap((p) => p.lessons.map((l) => l.id)))
    for (const p of programs) {
      expect(extraOf(p.id).measures.length >= 3).toBe(true)
      for (const k of keyLessonIds(p.id)) expect(ids.has(k)).toBe(true)
    }
  })
})
