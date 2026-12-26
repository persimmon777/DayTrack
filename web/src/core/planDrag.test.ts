import { describe, expect, it } from 'vitest'
import { snapDragStart, swapDragSpans, type PlanBlockSpan } from './planDrag'

const H = (h: number, m = 0) => (h * 60 + m) * 60000
const DAY = { start: 0, end: H(24) }
const block = (id: string, from: number, to: number): PlanBlockSpan => ({ id, start: H(from), end: H(to) })
const spans = (list: PlanBlockSpan[]) => Object.fromEntries(list.map((b) => [b.id, [b.start, b.end]]))

describe('swapDragSpans', () => {
  const day = [block('a', 9, 10), block('b', 10, 11), block('c', 11, 12), block('d', 12, 13)]

  it('при сдвиге вниз на занятое время сосед встаёт на место перетаскиваемого', () => {
    const res = swapDragSpans(day, 'b', H(11, 15), DAY)
    expect(spans(res)).toEqual({
      a: [H(9), H(10)],
      c: [H(10), H(11)],
      b: [H(11), H(12)],
      d: [H(12), H(13)],
    })
  })

  it('B, отпущенный на 12:00, меняется местами с соседним C, а D остаётся на месте', () => {
    const res = swapDragSpans(day, 'b', H(12), DAY)
    expect(spans(res)).toEqual({
      a: [H(9), H(10)],
      c: [H(10), H(11)],
      b: [H(11), H(12)],
      d: [H(12), H(13)],
    })
  })

  it('при движении дальше цепочка сдвигается на освободившиеся места, блок едет к цели', () => {
    const res = swapDragSpans(day, 'b', H(12, 15), DAY)
    expect(spans(res)).toEqual({
      a: [H(9), H(10)],
      c: [H(10), H(11)],
      d: [H(11), H(12)],
      b: [H(12, 15), H(13, 15)],
    })
  })

  it('свободное время — обычный перенос, соседи не двигаются', () => {
    const evening = swapDragSpans(day, 'b', H(18), DAY)
    expect(spans(evening)).toEqual({
      a: [H(9), H(10)],
      b: [H(18), H(19)],
      c: [H(11), H(12)],
      d: [H(12), H(13)],
    })
    const morning = swapDragSpans(day, 'b', H(8), DAY)
    expect(spans(morning).b).toEqual([H(8), H(9)])
    expect(spans(morning).a).toEqual([H(9), H(10)])
  })

  it('вверх — симметрично: сосед сверху встаёт на место перетаскиваемого', () => {
    const res = swapDragSpans(day, 'b', H(9), DAY)
    expect(spans(res)).toEqual({
      b: [H(9), H(10)],
      a: [H(10), H(11)],
      c: [H(11), H(12)],
      d: [H(12), H(13)],
    })
  })

  it('небольшой сдвиг, не освобождающий место, ничего не меняет', () => {
    const res = swapDragSpans(day, 'b', H(9, 15), DAY)
    expect(spans(res)).toEqual(spans(day))
  })

  it('в свободный промежуток блок переезжает целиком', () => {
    const blocks = [block('a', 9, 10), block('b', 10, 11), block('c', 13, 14)]
    const res = swapDragSpans(blocks, 'b', H(11), DAY)
    expect(spans(res)).toEqual({
      a: [H(9), H(10)],
      b: [H(11), H(12)],
      c: [H(13), H(14)],
    })
  })

  it('шаг переноса — 15 минут от исходного времени', () => {
    const blocks = [block('b', 10, 11)]
    expect(spans(swapDragSpans(blocks, 'b', H(10, 7), DAY)).b).toEqual([H(10), H(11)])
    expect(spans(swapDragSpans(blocks, 'b', H(10, 8), DAY)).b).toEqual([H(10, 15), H(11, 15)])
    expect(snapDragStart(H(10), H(10, 8), H(1), DAY)).toBe(H(10, 15))
  })

  it('перенос не выходит за границы дня', () => {
    const blocks = [block('b', 10, 11)]
    expect(spans(swapDragSpans(blocks, 'b', H(23, 58), DAY)).b).toEqual([H(23), H(24)])
    expect(spans(swapDragSpans(blocks, 'b', H(-2), DAY)).b).toEqual([H(0), H(1)])
  })

  it('длинный блок не влезает в место короткого — обмен не делается', () => {
    const blocks = [block('a', 9, 10), { id: 'b', start: H(10), end: H(12) }, block('c', 12, 13), block('d', 13, 14)]
    expect(spans(swapDragSpans(blocks, 'b', H(12, 15), DAY))).toEqual(spans(blocks))
    const far = swapDragSpans(blocks, 'b', H(13, 45), DAY)
    expect(spans(far)).toEqual({
      a: [H(9), H(10)],
      c: [H(10), H(11)],
      d: [H(12), H(13)],
      b: [H(13, 45), H(15, 45)],
    })
  })

  it('обмен, выходящий за конец дня, отклоняется', () => {
    const blocks = [block('a', 9, 10), { id: 'b', start: H(10), end: H(12) }, block('c', 23, 24)]
    expect(spans(swapDragSpans(blocks, 'b', H(23), DAY))).toEqual(spans(blocks))
  })

  it('не меняет исходный массив', () => {
    const copy = day.map((b) => ({ ...b }))
    swapDragSpans(day, 'b', H(12), DAY)
    expect(day).toEqual(copy)
  })
})
