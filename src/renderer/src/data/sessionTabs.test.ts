import { describe, expect, it } from 'vitest'
import type { SessionSummary } from '@shared/types'
import { inTab, tabCounts } from './sessionTabs'

const s = (id: string, status: SessionSummary['status'], unread = false) => ({ id, status, unread }) as SessionSummary

describe('session tabs', () => {
  const list = [s('w', 'waiting'), s('r', 'running'), s('u', 'done', true), s('d', 'done'), s('e', 'error'), s('eu', 'error', true)]

  it('active holds waiting and running sessions', () => {
    expect(list.filter((x) => inTab(x, 'active')).map((x) => x.id)).toEqual(['w', 'r'])
  })
  it('unread holds finished sessions not opened yet, failed ones included', () => {
    expect(list.filter((x) => inTab(x, 'unread')).map((x) => x.id)).toEqual(['u', 'eu'])
  })
  it('failed holds sessions that stopped with an error', () => {
    expect(list.filter((x) => inTab(x, 'failed')).map((x) => x.id)).toEqual(['e', 'eu'])
  })
  it('counts every tab and the waiting ones separately', () => {
    expect(tabCounts(list)).toEqual({ all: 6, active: 2, unread: 2, failed: 2, waiting: 1 })
    expect(tabCounts([])).toEqual({ all: 0, active: 0, unread: 0, failed: 0, waiting: 0 })
  })
})
