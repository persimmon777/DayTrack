import { describe, expect, it } from 'vitest'
import { buildProgramReview } from './programReview'

describe('разбор программы для нейросети', () => {
  const run = {
    id: 'R', programId: 'speaking', startedAt: 0, startDay: 20261130, status: 'active' as const, weekdays: [2, 3, 4, 5, 6], finishedAt: null,
    log: [{ lessonId: 'speaking.1.1', day: 20261130, at: 0, note: '' }],
    notes: { 'speaking.1.1': 'Много «ну»', 'speaking.1.3': 'насчитал 14' },
    media: { 'speaking.1.1': [{ id: 'M1', kind: 'audio' as const, mime: 'audio/mp4', size: 1000, createdAt: Date.UTC(2026, 10, 30, 12), seconds: 95 }] },
  }
  const r = buildProgramReview(run)!
  it('текст содержит заметки, файлы и запрос', () => {
    expect(r.body).toContain('Мои заметки: Много «ну»')
    expect(r.body).toContain('lesson01_audio.m4a (аудио, 95 с')
    expect(r.body).toContain('3. Счёт паразитов — не отмечено')
    expect(r.body).toContain('ЕЩЁ ВПЕРЕДИ')
    expect(r.prompt).toContain('приложены файлы (1)')
    expect(r.prompt).toContain('оцени речь')
  })
  it('файлы получают понятные имена', () => {
    expect(r.files.map((f) => f.name)).toEqual(['lesson01_audio.m4a'])
  })
})
