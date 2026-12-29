import { expect, test } from 'vitest'
import type { SessionSummary } from '@shared/types'
import type { PlanUsage } from '@shared/settings'
import { fiveHourLimit, resetClock, sidebarList } from './sidebarLive'

const s = (id: string, status: SessionSummary['status'], unread = false): SessionSummary => ({ id, status, unread, title: id, sub: '', repo: '', branch: '', jira: '', pr: '', time: '', cost: '' })

test('the sidebar lists waiting sessions first, then running and unread ones in activity order', () => {
  const list = [s('u1', 'done', true), s('seen', 'done'), s('r', 'running'), s('w', 'waiting'), s('err', 'error', true)]
  expect(sidebarList(list).map((x) => x.id)).toEqual(['w', 'u1', 'r', 'err'])
  expect(sidebarList([s('seen', 'done'), s('e', 'error')])).toEqual([])
})

test('the five hour bar turns amber at 70 and red at 90, and hides without data', () => {
  const usage = (utilization: number): PlanUsage => ({ available: true, plan: 'max', windows: [{ id: 'five_hour', label: '', utilization, resetsAt: 'x' }] })
  expect(fiveHourLimit(usage(40))).toEqual({ pct: 40, tone: 'ok', resetsAt: 'x' })
  expect(fiveHourLimit(usage(70))?.tone).toBe('wait')
  expect(fiveHourLimit(usage(98.4))).toEqual({ pct: 98, tone: 'err', resetsAt: 'x' })
  expect(fiveHourLimit(usage(140))?.pct).toBe(100)
  expect(fiveHourLimit(null)).toBeNull()
  expect(fiveHourLimit({ available: false, plan: null, windows: [] })).toBeNull()
  expect(fiveHourLimit({ available: true, plan: 'pro', windows: [{ id: 'seven_day', label: '', utilization: 5, resetsAt: '' }] })).toBeNull()
})

test('the reset time is a clock time and a bad date gives nothing', () => {
  expect(resetClock('2026-12-22T14:00:00Z')).toMatch(/^\d\d:\d\d (AM|PM)$/)
  expect(resetClock('')).toBe('')
})

