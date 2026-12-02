import { describe, expect, it } from 'vitest'
import { allocate, effectiveMinutes, unionMinutes } from './alloc'
import { evaluate } from './comparison'

const at = (h: number, m = 0) => new Date(2026, 11, 2, h, m).getTime()

describe('пересечения и смежные категории', () => {
  it('два дела в одно время — час, а не два', () => {
    const two = [{ start: at(10), end: at(11) }, { start: at(10), end: at(11) }]
    expect(unionMinutes(two)).toBe(60)
    expect(effectiveMinutes(two)).toEqual([30, 30])
  })
  it('частичное пересечение делится поровну только на общем участке', () => {
    const r = effectiveMinutes([{ start: at(10), end: at(11) }, { start: at(10, 30), end: at(12) }])
    expect(r[0]).toBe(45)
    expect(r[1]).toBe(75)
    expect(unionMinutes([{ start: at(10), end: at(11) }, { start: at(10, 30), end: at(12) }])).toBe(120)
  })
  it('без пересечений ничего не меняется', () => {
    expect(effectiveMinutes([{ start: at(9), end: at(10) }, { start: at(11), end: at(11, 20) }])).toEqual([60, 20])
  })
  it('смежная категория получает свою долю', () => {
    const parts = allocate([{ start: at(18), end: at(19), categoryId: 'home', mix: { categoryId: 'rest', share: 0.4 } }])
    expect(parts.map((p) => [p.categoryId, Math.round(p.minutes)])).toEqual([['home', 36], ['rest', 24]])
  })
  it('сделано быстрее плана засчитывается полностью', () => {
    const plan = [{ id: 'a', start: at(9), end: at(11) }]
    const partial = evaluate(plan, [{ id: 'f', planId: 'a', start: at(9), end: at(10) }], at(12))
    expect(partial.blocks[0].status).toBe('partial')
    const full = evaluate(plan, [{ id: 'f', planId: 'a', start: at(9), end: at(10), complete: true }], at(12))
    expect(full.blocks[0].status).toBe('done')
    expect(full.completion).toBe(1)
  })
  it('две пересекающиеся записи к одному блоку считаются один раз', () => {
    const r = evaluate([{ id: 'a', start: at(9), end: at(10) }], [{ id: '1', planId: 'a', start: at(9), end: at(10) }, { id: '2', planId: 'a', start: at(9), end: at(10) }], at(12))
    expect(r.blocks[0].factMinutes).toBe(60)
  })
})
