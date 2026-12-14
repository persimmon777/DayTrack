import { describe, expect, it } from 'vitest'
import { emptyAnswers, hobbyFit, rankHobbies, riasecProfile, scoreHobby, trialScore, type HobbyTrial } from './hobbyMatch'
import { hobbies, hobbyById, riasecItems } from '../data/hobbies'

const t = (i: number, v: Partial<HobbyTrial>): HobbyTrial => ({ id: `t${i}`, hobbyId: 'x', day: 20261201 + i, at: i, minutes: 30, enjoy: 50, worth: 50, energy: 0, flow: 3, again: 3, challenge: 0, note: '', ...v })

describe('подбор хобби', () => {
  it('каталог корректный', () => {
    expect(hobbies.length >= 50).toBe(true)
    expect(new Set(hobbies.map((h) => h.id)).size).toBe(hobbies.length)
    for (const h of hobbies) expect(h.needs.length > 0 && h.riasec.length > 0 && h.tip.length > 10).toBe(true)
  })

  it('активному общительному человеку — спорт и команда, а не каллиграфия', () => {
    const a = emptyAnswers()
    a.needs = ['body', 'social']
    a.riasec = riasecItems.map((it) => (it.type === 'R' || it.type === 'S' ? 5 : it.type === 'C' ? 1 : 2))
    a.axes = { social: 2, active: 2, outdoor: 2 }
    const top = rankHobbies(a).map((c) => c.hobby.id)
    expect(top.slice(0, 3).some((id) => ['teamsport', 'dance', 'racket', 'bouldering'].includes(id))).toBe(true)
    expect(top.includes('lettering')).toBe(false)
  })

  it('спокойному творческому интроверту — рисование или музыка', () => {
    const a = emptyAnswers()
    a.needs = ['create', 'rest']
    a.riasec = riasecItems.map((it) => (it.type === 'A' ? 5 : it.type === 'S' || it.type === 'E' ? 1 : 3))
    a.axes = { social: 0, active: 0, outdoor: 0, create: 2 }
    const top = rankHobbies(a).slice(0, 4).map((c) => c.hobby.cluster)
    expect(top.some((c) => c === 'art' || c === 'music' || c === 'writing')).toBe(true)
  })

  it('«точно не подходит» исключает направление, а бюджет и время понижают', () => {
    const a = emptyAnswers()
    a.avoid = ['sport']
    expect(rankHobbies(a, {}, 50).some((c) => c.hobby.cluster === 'sport')).toBe(false)
    const cheap = { ...emptyAnswers(), budget: 0 }
    const rich = { ...emptyAnswers(), budget: 2 }
    expect(scoreHobby(hobbyById('woodwork')!, cheap)!.score < scoreHobby(hobbyById('woodwork')!, rich)!.score).toBe(true)
  })

  it('не больше двух вариантов из одного направления', () => {
    const counts = new Map<string, number>()
    for (const c of rankHobbies(emptyAnswers())) counts.set(c.hobby.cluster, (counts.get(c.hobby.cluster) ?? 0) + 1)
    expect(Math.max(...counts.values()) <= 2).toBe(true)
  })

  it('профиль интересов нормирован', () => {
    const p = riasecProfile(riasecItems.map((it) => (it.type === 'I' ? 5 : 1)))!
    expect(p.I).toBe(1)
    expect(p.R).toBe(0)
  })

  it('итог проб: мало попыток, «твоё», рост интереса, «отпустить»', () => {
    expect(hobbyFit([t(0, { enjoy: 90 })]).verdict).toBe('more')
    const great = [0, 1, 2].map((i) => t(i, { enjoy: 85, worth: 90, again: 5, flow: 5, energy: 1 }))
    expect(hobbyFit(great).verdict).toBe('yours')
    const growing = [t(0, { enjoy: 40, worth: 45, again: 2, flow: 2 }), t(1, { enjoy: 60, worth: 65, again: 3, flow: 3 }), t(2, { enjoy: 70, worth: 72, again: 4, flow: 4 })]
    expect(hobbyFit(growing).trend! > 0).toBe(true)
    expect(['chance', 'yours']).toContain(hobbyFit(growing).verdict)
    const bad = [0, 1, 2].map((i) => t(i, { enjoy: 20, worth: 15, again: 1, flow: 1, energy: -1 }))
    expect(hobbyFit(bad).verdict).toBe('release')
  })

  it('«стоило того» весит больше мимолётного удовольствия', () => {
    expect(trialScore(t(0, { enjoy: 90, worth: 30 })) < trialScore(t(0, { enjoy: 30, worth: 90 }))).toBe(true)
  })
})
