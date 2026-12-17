import { expect, test } from 'vitest'
import { movePin, moveTags } from './replaced'

test('a cleared session hands its pin spot and tags to the new session', () => {
  expect(movePin(['a', 'old', 'b'], 'old', 'new')).toEqual(['a', 'new', 'b'])
  const same = ['a', 'b']
  expect(movePin(same, 'old', 'new')).toBe(same)
  expect(moveTags({ old: ['t1'], other: ['t2'] }, 'old', 'new')).toEqual({ other: ['t2'], new: ['t1'] })
  expect(moveTags({ other: ['t2'] }, 'old', 'new')).toBeNull()
  expect(moveTags(undefined, 'old', 'new')).toBeNull()
})
