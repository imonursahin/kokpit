import { describe, expect, it } from 'vitest'
import type { SessionSummary } from '@shared/types'
import { DEFAULT_SORT, nextSort, seenUpdates, sortSessions } from './sessionSort'

const s = (id: string, title: string, repo: string, pr: string, lastAt?: string) => ({ id, title, repo, pr, lastAt }) as SessionSummary
const list = [s('a', 'PA-10', 'web', '#20', '2026-12-01T10:00:00Z'), s('b', 'pa-9', 'api', '', '2026-12-03T10:00:00Z'), s('c', 'Alpha', 'Web', '#3')]
const ids = (l: SessionSummary[]) => l.map((x) => x.id)

describe('sortSessions', () => {
  it('sorts by activity, newest first, sessions without a time last', () => {
    expect(ids(sortSessions(list, DEFAULT_SORT))).toEqual(['b', 'a', 'c'])
  })
  it('sorts titles with numbers in natural order, ignoring case', () => {
    expect(ids(sortSessions(list, { key: 'title', dir: 'asc' }))).toEqual(['c', 'b', 'a'])
  })
  it('sorts by PR number and puts sessions without a PR last when descending', () => {
    expect(ids(sortSessions(list, { key: 'pr', dir: 'desc' }))).toEqual(['a', 'c', 'b'])
  })
  it('keeps the input list untouched', () => {
    const copy = [...list]
    sortSessions(list, { key: 'repo', dir: 'asc' })
    expect(list).toEqual(copy)
  })
})

describe('nextSort', () => {
  it('flips the direction on the same column and picks a default on a new one', () => {
    expect(nextSort(DEFAULT_SORT, 'activity')).toEqual({ key: 'activity', dir: 'asc' })
    expect(nextSort(DEFAULT_SORT, 'title')).toEqual({ key: 'title', dir: 'asc' })
    expect(nextSort(DEFAULT_SORT, 'pr')).toEqual({ key: 'pr', dir: 'desc' })
  })
})

describe('seenUpdates', () => {
  it('marks each session with its last activity, or now when it is unknown', () => {
    expect(seenUpdates(['a', 'x'], [{ id: 'a', lastAt: 'T1' }], 'NOW')).toEqual({ a: 'T1', x: 'NOW' })
    expect(seenUpdates([], [], 'NOW')).toEqual({})
  })
})
