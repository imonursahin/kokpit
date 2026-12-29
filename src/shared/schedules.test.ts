import { expect, test } from 'vitest'
import { describeRepeat, isDue, isReadOnlyTool, itemLabel, itemPrompt, itemTitle, nextFor, nextRun, parseItems, reusableSession, runLabel, sanitizeSchedule, type Repeat, type Schedule } from './schedules'

const at = (y: number, mo: number, d: number, h = 0, mi = 0) => new Date(y, mo - 1, d, h, mi)

test('a days schedule runs on the next picked day after the given time', () => {
  const weekdays: Repeat = { kind: 'days', days: [1, 2, 3, 4, 5], time: '09:00' }
  expect(nextRun(weekdays, at(2026, 12, 29, 8, 0))).toEqual(at(2026, 12, 29, 9, 0))
  expect(nextRun(weekdays, at(2026, 12, 29, 9, 0))).toEqual(at(2026, 12, 30, 9, 0))
  expect(nextRun(weekdays, at(2027, 1, 1, 10, 0))).toEqual(at(2027, 1, 4, 9, 0))
  expect(nextRun({ kind: 'days', days: [2], time: '09:00' }, at(2026, 12, 29, 9, 30))).toEqual(at(2027, 1, 5, 9, 0))
})

test('an hours schedule steps inside its window and moves to the next day after it', () => {
  const every2: Repeat = { kind: 'hours', every: 2, from: '10:00', to: '18:00' }
  expect(nextRun(every2, at(2026, 12, 29, 7, 0))).toEqual(at(2026, 12, 29, 10, 0))
  expect(nextRun(every2, at(2026, 12, 29, 12, 0))).toEqual(at(2026, 12, 29, 14, 0))
  expect(nextRun(every2, at(2026, 12, 29, 18, 0))).toEqual(at(2026, 12, 30, 10, 0))
})

test('an interval schedule runs again after its seconds and counts from the last check', () => {
  const s: Schedule = { id: 'a', name: 'PRs', prompt: 'Review', cwd: '/r', repeat: { kind: 'every', seconds: 30 }, enabled: true, reuse: false, updatedAt: new Date(2026, 11, 29, 8, 0).toISOString() }
  expect(nextFor(s, [])?.toISOString()).toBe(new Date(2026, 11, 29, 8, 0, 30).toISOString())
  const checkedAt = new Date(2026, 11, 29, 8, 0, 40).toISOString()
  expect(isDue(s, [], new Date(2026, 11, 29, 8, 1, 0), checkedAt)).toBe(false)
  expect(isDue(s, [], new Date(2026, 11, 29, 8, 1, 10), checkedAt)).toBe(true)
})

test('check output becomes unique item lines and NONE means nothing', () => {
  expect(parseItems('  pr/1 Fix login \n\npr/1 Fix the login page\r\npr/2\n')).toEqual(['pr/1 Fix login', 'pr/2'])
  expect(parseItems('NONE')).toEqual([])
  expect(parseItems('x'.repeat(400))[0]).toHaveLength(300)
  expect(itemLabel('https://github.com/org/web-app/pull/561')).toBe('web-app #561')
  expect(itemPrompt('Review', ['pr/1'])).toBe('Review\n\nItem: pr/1')
  expect(itemPrompt('Review', ['pr/1', 'pr/2'])).toBe('Review\n\nItems:\n- pr/1\n- pr/2')
  expect(runLabel({ scheduleId: 'a', at: '', items: ['https://github.com/o/web/pull/1', 'https://github.com/o/api/pull/2'] })).toBe('2 items: web #1, api #2')
  expect(runLabel({ scheduleId: 'a', at: '' })).toBeUndefined()
  expect(itemLabel('HighErrorRate@checkout-api firing')).toBe('HighErrorRate@checkout-api firing')
  expect(itemTitle('PR reviews', 'https://github.com/org/repo/pull/12345')).toBe('PR reviews · repo #12345')
  expect(itemTitle('Alerts', `alert-1 ${'x'.repeat(100)}`)).toHaveLength(80)
})

test('a check may only use tools that read', () => {
  expect(isReadOnlyTool('Read')).toBe(true)
  expect(isReadOnlyTool('mcp__mindbehind__alerts_active')).toBe(true)
  expect(isReadOnlyTool('mcp__plugin_zoe_zoe__jira')).toBe(true)
  expect(isReadOnlyTool('mcp__plugin_zoe_zoe__jira_write')).toBe(false)
  expect(isReadOnlyTool('mcp__mindbehind__k8s_delete_pod')).toBe(false)
  expect(isReadOnlyTool('mcp__mindbehind__rabbitmq_purge_queue')).toBe(false)
  expect(isReadOnlyTool('Bash')).toBe(false)
  expect(isReadOnlyTool('Write')).toBe(false)
})

test('a once schedule has no next run after its time', () => {
  const once: Repeat = { kind: 'once', at: at(2026, 12, 30, 9, 0).toISOString() }
  expect(nextRun(once, at(2026, 12, 29))).toEqual(at(2026, 12, 30, 9, 0))
  expect(nextRun(once, at(2026, 12, 30, 9, 0))).toBeNull()
})

test('a missed run is due once, then the next one counts from that run', () => {
  const s: Schedule = { id: 'a', name: 'n', prompt: 'p', cwd: '/r', repeat: { kind: 'days', days: [0, 1, 2, 3, 4, 5, 6], time: '09:00' }, enabled: true, reuse: true, updatedAt: at(2026, 12, 20, 12).toISOString() }
  const now = at(2026, 12, 29, 15)
  expect(isDue(s, [], now)).toBe(true)
  const runs = [{ scheduleId: 'a', at: now.toISOString() }]
  expect(isDue(s, runs, now)).toBe(false)
  expect(nextFor(s, runs)).toEqual(at(2026, 12, 30, 9))
  expect(isDue({ ...s, enabled: false }, [], now)).toBe(false)
})

test('a manual run does not move the schedule, an edit does', () => {
  const s: Schedule = { id: 'a', name: 'n', prompt: 'p', cwd: '/r', repeat: { kind: 'days', days: [0, 1, 2, 3, 4, 5, 6], time: '09:00' }, enabled: true, reuse: true, updatedAt: at(2026, 12, 29, 8).toISOString() }
  expect(nextFor(s, [{ scheduleId: 'a', at: at(2026, 12, 29, 8, 30).toISOString(), manual: true }])).toEqual(at(2026, 12, 29, 9))
  expect(nextFor({ ...s, updatedAt: at(2026, 12, 29, 9, 30).toISOString() }, [])).toEqual(at(2026, 12, 30, 9))
})

test('the newest run with a real session id is the one to continue', () => {
  expect(reusableSession([])).toBeUndefined()
  expect(
    reusableSession([
      { scheduleId: 'a', at: '2026-12-29T08:00:00.000Z', sessionId: 'old' },
      { scheduleId: 'a', at: '2026-12-29T10:00:00.000Z', sessionId: 'pending-1' },
      { scheduleId: 'a', at: '2026-12-29T09:00:00.000Z', sessionId: 'new' },
      { scheduleId: 'a', at: '2026-12-29T11:00:00.000Z', error: 'Folder not found' }
    ])
  ).toBe('new')
})

test('repeats read as short labels', () => {
  expect(describeRepeat({ kind: 'days', days: [5, 1, 2, 3, 4], time: '09:00' })).toBe('Weekdays · 09:00')
  expect(describeRepeat({ kind: 'days', days: [0, 1, 2, 3, 4, 5, 6], time: '08:30' })).toBe('Every day · 08:30')
  expect(describeRepeat({ kind: 'days', days: [5], time: '17:00' })).toBe('Fridays · 17:00')
  expect(describeRepeat({ kind: 'days', days: [0, 1, 3], time: '07:00' })).toBe('Mon, Wed, Sun · 07:00')
  expect(describeRepeat({ kind: 'hours', every: 2, from: '10:00', to: '18:00' })).toBe('Every 2 hours · 10:00–18:00')
  expect(describeRepeat({ kind: 'hours', every: 1, from: '10:00', to: '18:00' })).toBe('Every hour · 10:00–18:00')
})

test('a short interval needs a check that can run that often', () => {
  const base = { name: 'PRs', prompt: 'Review', cwd: '/r' }
  expect(() => sanitizeSchedule({ ...base, repeat: { kind: 'every', seconds: 30 } })).toThrow('at most every 5 minutes')
  expect(() => sanitizeSchedule({ ...base, repeat: { kind: 'every', seconds: 30 }, check: { kind: 'claude', prompt: 'List alerts' } })).toThrow('every minute')
  expect(sanitizeSchedule({ ...base, repeat: { kind: 'every', seconds: 30 }, check: { kind: 'command', command: ' gh pr list ' } }).check).toEqual({ kind: 'command', command: 'gh pr list' })
  expect(() => sanitizeSchedule({ ...base, repeat: { kind: 'every', seconds: 10 }, check: { kind: 'command', command: 'x' } })).toThrow('30 seconds')
  expect(() => sanitizeSchedule({ ...base, repeat: { kind: 'every', seconds: 300 }, check: { kind: 'command', command: ' ' } })).toThrow('Write the command')
  expect(describeRepeat({ kind: 'every', seconds: 30 })).toBe('Every 30s')
  expect(describeRepeat({ kind: 'every', seconds: 300 })).toBe('Every 5 min')
})

test('a schedule from the page is checked before it is saved', () => {
  const ok = { name: '  Morning   check ', prompt: ' Look at Sentry ', cwd: '/repo', repeat: { kind: 'days', days: [1, 1, 9, 2], time: '09:00' }, model: 'claude-opus-5-5', effort: 'high', mode: 'nope' }
  expect(sanitizeSchedule(ok)).toEqual({ name: 'Morning check', prompt: 'Look at Sentry', cwd: '/repo', repeat: { kind: 'days', days: [1, 2], time: '09:00' }, enabled: true, reuse: true, model: 'claude-opus-5-5', effort: 'high' })
  expect(sanitizeSchedule({ ...ok, reuse: false }).reuse).toBe(false)
  expect(() => sanitizeSchedule({ ...ok, name: '' })).toThrow('name')
  expect(() => sanitizeSchedule({ ...ok, prompt: ' ' })).toThrow('message')
  expect(() => sanitizeSchedule({ ...ok, cwd: 'repo' })).toThrow('folder')
  expect(() => sanitizeSchedule({ ...ok, repeat: { kind: 'days', days: [], time: '09:00' } })).toThrow('day')
  expect(() => sanitizeSchedule({ ...ok, repeat: { kind: 'days', days: [1], time: '9am' } })).toThrow('time')
  expect(() => sanitizeSchedule({ ...ok, repeat: { kind: 'hours', every: 0, from: '10:00', to: '18:00' } })).toThrow('between')
  expect(() => sanitizeSchedule({ ...ok, repeat: { kind: 'hours', every: 2, from: '18:00', to: '10:00' } })).toThrow('after')
  expect(() => sanitizeSchedule({ ...ok, repeat: { kind: 'once', at: 'soon' } })).toThrow('date')
  expect(() => sanitizeSchedule({ ...ok, repeat: {} })).toThrow('repeats')
})
