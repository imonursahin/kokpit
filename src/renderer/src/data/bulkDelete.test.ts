import { expect, test } from 'vitest'
import { canDelete, deleteMany, rangeBetween } from './bulkDelete'

test('every session is tried in order, a failure does not stop the rest and is reported with its reason', async () => {
  const seen: string[] = []
  const progress: number[] = []
  const res = await deleteMany(
    ['a', 'b', 'c', 'd'],
    async (id) => {
      seen.push(id)
      if (id === 'b') throw new Error("Error invoking remote method 'sessions:delete': Error: Claude is still working in this session. Stop it first.")
      if (id === 'd') throw 'plain failure'
    },
    (n) => progress.push(n)
  )
  expect(seen).toEqual(['a', 'b', 'c', 'd'])
  expect(res.deleted).toEqual(['a', 'c'])
  expect(res.failed).toEqual([{ id: 'b', message: 'Claude is still working in this session. Stop it first.' }, { id: 'd', message: 'plain failure' }])
  expect(progress).toEqual([1, 2, 3, 4])
  expect(await deleteMany([], async () => undefined)).toEqual({ deleted: [], failed: [] })
})

test('running and waiting sessions cannot be picked, a shift range covers both ends in either direction', () => {
  expect(['running', 'waiting'].some(canDelete)).toBe(false)
  expect(['done', 'error'].every(canDelete)).toBe(true)
  const order = ['a', 'b', 'c', 'd', 'e']
  expect(rangeBetween(order, 'b', 'd')).toEqual(['b', 'c', 'd'])
  expect(rangeBetween(order, 'd', 'b')).toEqual(['b', 'c', 'd'])
  expect(rangeBetween(order, 'x', 'c')).toEqual(['c'])
})
