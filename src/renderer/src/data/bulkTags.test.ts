import { expect, test } from 'vitest'
import { clearTags, tagCoverage, toggleBulkTag } from './bulkTags'

test('a tag on some of the picked sessions is added to the rest, a tag on all of them is removed', () => {
  const tagOf = { a: ['t1'], b: [] as string[] }
  expect(tagCoverage(tagOf, ['a', 'b', 'c'], 't1')).toBe('some')
  const added = toggleBulkTag(tagOf, ['a', 'b', 'c'], 't1')
  expect(added).toEqual({ next: { a: ['t1'], b: ['t1'], c: ['t1'] }, full: 0 })
  expect(tagCoverage(added.next, ['a', 'b', 'c'], 't1')).toBe('all')
  expect(toggleBulkTag(added.next, ['a', 'b'], 't1').next).toEqual({ c: ['t1'] })
  expect(tagOf).toEqual({ a: ['t1'], b: [] })
})

test('sessions that already have the most tags are skipped and counted, other tags stay', () => {
  const tagOf = { a: ['x', 'y', 'z'], b: ['x'] }
  expect(toggleBulkTag(tagOf, ['a', 'b'], 't1')).toEqual({ next: { a: ['x', 'y', 'z'], b: ['x', 't1'] }, full: 1 })
  expect(toggleBulkTag(tagOf, [], 't1')).toEqual({ next: tagOf, full: 0 })
  expect(tagCoverage(tagOf, [], 't1')).toBe('none')
})

test('clearing removes every tag from the picked sessions only', () => {
  expect(clearTags({ a: ['x'], b: ['y'], c: ['z'] }, ['a', 'b'])).toEqual({ c: ['z'] })
})
