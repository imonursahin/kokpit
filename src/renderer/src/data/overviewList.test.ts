import { describe, expect, it } from 'vitest'
import type { SessionSummary } from '@shared/types'
import { overviewRecent } from './overviewList'

const s = (id: string, status: SessionSummary['status']) => ({ id, status }) as SessionSummary

describe('overviewRecent', () => {
  it('puts waiting and running first and keeps only the latest others', () => {
    const list = [s('d1', 'done'), s('r1', 'running'), s('d2', 'done'), s('w1', 'waiting'), s('e1', 'error'), s('d3', 'done')]
    const { shown, rest } = overviewRecent(list, 2)
    expect(shown.map((x) => x.id)).toEqual(['w1', 'r1', 'd1', 'd2'])
    expect(rest.map((x) => x.id)).toEqual(['e1', 'd3'])
  })
  it('keeps every active session even past the limit', () => {
    const list = [s('r1', 'running'), s('r2', 'running'), s('w1', 'waiting')]
    expect(overviewRecent(list, 0).shown).toHaveLength(3)
  })
  it('handles an empty list', () => {
    expect(overviewRecent([], 5)).toEqual({ shown: [], rest: [] })
  })
})
