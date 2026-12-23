import { expect, test } from 'vitest'
import type { SessionSummary } from '@shared/types'
import type { PlanUsage } from '@shared/settings'
import { fiveHourLimit, liveLabel, liveSessions, parseClosed, resetClock } from './sidebarLive'

const s = (id: string, status: SessionSummary['status'], unread = false): SessionSummary => ({ id, status, unread, title: id, sub: '', repo: '', branch: '', jira: '', pr: '', time: '', cost: '' })

test('unread finished sessions come last and opened ones are left out', () => {
  const list = [s('u1', 'done', true), s('seen', 'done'), s('r', 'running'), s('w', 'waiting'), s('err', 'error', true)]
  expect(liveSessions(list).items.map((x) => x.id)).toEqual(['w', 'r', 'u1'])
})

test('waiting sessions come before running ones and the rest is counted', () => {
  const list = [s('r1', 'running'), s('d', 'done'), s('w1', 'waiting'), s('r2', 'running'), s('w2', 'waiting'), s('r3', 'running'), s('r4', 'running')]
  const { items, extra } = liveSessions(list, 4)
  expect(items.map((x) => x.id)).toEqual(['w1', 'w2', 'r1', 'r2'])
  expect(extra).toBe(2)
  expect(liveSessions([s('d', 'done'), s('e', 'error')])).toEqual({ items: [], extra: 0 })
})

test('the five hour bar turns amber at 70 and red at 90, and hides without data', () => {
  const usage = (utilization: number): PlanUsage => ({ available: true, plan: 'max', windows: [{ id: 'five_hour', label: '', utilization, resetsAt: 'x' }] })
  expect(fiveHourLimit(usage(40))).toEqual({ pct: 40, tone: 'ok', resetsAt: 'x' })
  expect(fiveHourLimit(usage(70))?.tone).toBe('wait')
  expect(fiveHourLimit(usage(98.4))).toEqual({ pct: 98, tone: 'err', resetsAt: 'x' })
  expect(fiveHourLimit(usage(140))?.pct).toBe(100)
  expect(fiveHourLimit(null)).toBeNull()
  expect(fiveHourLimit({ available: false, plan: null, windows: [] })).toBeNull()
  expect(fiveHourLimit({ available: true, plan: 'pro', windows: [{ id: 'seven_day', label: '', utilization: 5, resetsAt: '' }] })).toEqual({ pct: 0, tone: 'ok', resetsAt: '' })
})

test('the reset time is a clock time and a bad date gives nothing', () => {
  expect(resetClock('2026-12-22T14:00:00Z')).toMatch(/^\d\d:\d\d (AM|PM)$/)
  expect(resetClock('')).toBe('')
})

test('the closed groups are read back, and anything odd means everything is open', () => {
  expect(parseClosed('["Running"]')).toEqual(['Running'])
  expect(parseClosed(null)).toEqual([])
  expect(parseClosed('{bad')).toEqual([])
  expect(parseClosed('{"a":1}')).toEqual([])
  expect(parseClosed('["Unread", 3]')).toEqual(['Unread'])
})

test('the heading counts each kind separately and names only what is there', () => {
  expect(liveLabel([{ status: 'running' }, { status: 'waiting' }])).toBe('Running 2')
  expect(liveLabel([{ status: 'done' }])).toBe('Unread 1')
  expect(liveLabel([{ status: 'running' }, { status: 'done' }, { status: 'done' }])).toBe('Running 1 · Unread 2')
})

test('ten sessions are listed before the rest is folded into "more"', () => {
  const many = Array.from({ length: 12 }, (_, i) => s(`r${i}`, 'running'))
  const { items, extra } = liveSessions(many)
  expect(items).toHaveLength(10)
  expect(extra).toBe(2)
})
