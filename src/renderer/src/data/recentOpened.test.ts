import { describe, expect, it } from 'vitest'
import { parseRecentOpened, previousOpened, pushRecentOpened } from './recentOpened'

describe('pushRecentOpened', () => {
  it('moves the id to the front without duplicates', () => {
    expect(pushRecentOpened(['a', 'b', 'c'], 'c')).toEqual(['c', 'a', 'b'])
  })
  it('ignores pending and empty ids', () => {
    const list = ['a']
    expect(pushRecentOpened(list, 'pending-1')).toBe(list)
    expect(pushRecentOpened(list, '')).toBe(list)
  })
  it('keeps the same list when the id is already first', () => {
    const list = ['a', 'b']
    expect(pushRecentOpened(list, 'a')).toBe(list)
  })
  it('caps the list', () => {
    const list = Array.from({ length: 20 }, (_, i) => `s${i}`)
    expect(pushRecentOpened(list, 'new')).toHaveLength(20)
  })
})

describe('previousOpened', () => {
  it('skips the current and deleted sessions', () => {
    expect(previousOpened(['a', 'gone', 'b'], 'a', new Set(['a', 'b']))).toBe('b')
  })
  it('returns the latest when nothing is open', () => {
    expect(previousOpened(['a', 'b'], null, new Set(['a', 'b']))).toBe('a')
  })
  it('returns null when there is nothing else', () => {
    expect(previousOpened(['a'], 'a', new Set(['a']))).toBeNull()
  })
})

describe('parseRecentOpened', () => {
  it('accepts only string arrays', () => {
    expect(parseRecentOpened('["a",1,""]')).toEqual(['a'])
    expect(parseRecentOpened('{"a":1}')).toEqual([])
    expect(parseRecentOpened('nope')).toEqual([])
    expect(parseRecentOpened(null)).toEqual([])
  })
})
