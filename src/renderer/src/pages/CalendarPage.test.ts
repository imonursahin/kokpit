import { expect, test } from 'vitest'
import { meetingState, meetingsLeft } from '@/data/useCounts'
import { groupByDay, nextMeeting, nowInEvent, nowLineIndex, todayFirst, whenLabel, withEmptyDays } from './CalendarPage'

const ev = (id: string, start: string, end: string, extra: Record<string, unknown> = {}) => ({ id, title: id, start, end, allDay: false, meetUrl: '', url: '', location: '', response: 'accepted' as const, ...extra })

test('meetings are grouped by day, all-day ones first, then by start time', () => {
  const groups = groupByDay([
    ev('late', '2026-11-11T15:00:00', '2026-11-11T16:00:00'),
    ev('next-day', '2026-11-12T09:00:00', '2026-11-12T09:30:00'),
    ev('early', '2026-11-11T09:00:00', '2026-11-11T09:30:00'),
    ev('holiday', '2026-11-11', '2026-11-12', { allDay: true })
  ])
  expect(groups.map((g) => g.events.map((e) => e.id))).toEqual([['holiday', 'early', 'late'], ['next-day']])
})

test('a meeting says when it starts and which ones are left today', () => {
  const now = Date.parse('2026-11-11T10:00:00Z')
  expect(whenLabel(ev('a', '2026-11-11T10:12:00Z', '2026-11-11T10:30:00Z'), now)).toEqual({ text: 'in 12 min', tone: 'soon' })
  expect(whenLabel(ev('b', '2026-11-11T09:50:00Z', '2026-11-11T10:20:00Z'), now)).toEqual({ text: 'Now', tone: 'now' })
  expect(whenLabel(ev('c', '2026-11-11T09:00:00Z', '2026-11-11T09:30:00Z'), now).tone).toBe('past')
  expect(whenLabel(ev('d', '2026-11-11T13:00:00Z', '2026-11-11T14:00:00Z'), now)).toEqual({ text: '', tone: '' })
  expect(
    meetingsLeft(
      [ev('past', '2026-11-11T09:00:00Z', '2026-11-11T09:30:00Z'), ev('now', '2026-11-11T09:50:00Z', '2026-11-11T10:20:00Z'), ev('no', '2026-11-11T11:00:00Z', '2026-11-11T12:00:00Z', { response: 'declined' }), ev('all', '2026-11-11', '2026-11-12', { allDay: true })],
      now
    )
  ).toBe(1)
})

test('the sidebar marks a meeting in progress, and the next one once it is close', () => {
  const now = Date.parse('2026-11-11T10:00:00Z')
  const live = ev('Daily', '2026-11-11T09:55:00Z', '2026-11-11T10:15:00Z')
  const soon = ev('Review', '2026-11-11T10:03:00Z', '2026-11-11T10:30:00Z')
  const later = ev('Planning', '2026-11-11T10:20:00Z', '2026-11-11T11:00:00Z')
  expect(meetingState([live, soon], now, 5)).toEqual({ state: 'soon', title: 'Review starts in 3 min', minutes: 3 })
  expect(meetingState([live, later], now, 5)).toEqual({ state: 'live', title: 'In a meeting · Daily', minutes: 0 })
  expect(meetingState([soon, later], now, 5)).toEqual({ state: 'soon', title: 'Review starts in 3 min', minutes: 3 })
  expect(meetingState([soon, later], now, 1)).toBeUndefined()
  expect(meetingState([ev('No', '2026-11-11T09:55:00Z', '2026-11-11T10:15:00Z', { response: 'declined' })], now, 5)).toBeUndefined()
})

test('the week view lists today first, then the other days in order', () => {
  const now = new Date(2026, 10, 12, 13, 0).getTime()
  const day = (d: number) => ({ day: new Date(2026, 10, d) })
  expect(todayFirst([day(9), day(11), day(12), day(13)], now).map((g) => g.day.getDate())).toEqual([12, 9, 11, 13])
  expect(todayFirst([day(13), day(14)], now).map((g) => g.day.getDate())).toEqual([13, 14])
})

test('the week view lists all seven days, empty ones too, for any week', () => {
  const now = new Date(2026, 10, 12, 13, 0).getTime()
  const groups = groupByDay([ev('a', '2026-11-12T09:00:00', '2026-11-12T10:00:00')])
  expect(withEmptyDays(groups, 'week', 0, now).map((g) => [g.day.getDate(), g.events.length])).toEqual([[9, 0], [10, 0], [11, 0], [12, 1], [13, 0], [14, 0], [15, 0]])
  expect(withEmptyDays([], 'week', 1, now).map((g) => g.day.getDate())).toEqual([16, 17, 18, 19, 20, 21, 22])
  expect(withEmptyDays([], 'week', -2, new Date(2026, 0, 6).getTime()).map((g) => g.day.getDate())).toEqual([22, 23, 24, 25, 26, 27, 28])
  expect(withEmptyDays(groups, 'day', 0, now)).toBe(groups)
})

test('the up next strip picks the meeting in progress or the next one, never a declined or all-day one', () => {
  const now = Date.parse('2026-11-11T10:00:00Z')
  const live = ev('live', '2026-11-11T09:50:00Z', '2026-11-11T10:20:00Z')
  const soon = ev('soon', '2026-11-11T10:30:00Z', '2026-11-11T11:00:00Z')
  expect(nextMeeting([soon, live], now)?.id).toBe('live')
  expect(nextMeeting([soon, ev('no', '2026-11-11T10:10:00Z', '2026-11-11T10:20:00Z', { response: 'declined' }), ev('all', '2026-11-11', '2026-11-12', { allDay: true })], now)?.id).toBe('soon')
  expect(nextMeeting([ev('past', '2026-11-11T08:00:00Z', '2026-11-11T09:00:00Z')], now)).toBeUndefined()
})

test('the current time line sits before the first meeting that has not started, or at the end', () => {
  const now = Date.parse('2026-11-11T10:00:00Z')
  const events = [ev('holiday', '2026-11-11', '2026-11-12', { allDay: true }), ev('past', '2026-11-11T08:00:00Z', '2026-11-11T09:00:00Z'), ev('live', '2026-11-11T09:50:00Z', '2026-11-11T10:20:00Z'), ev('soon', '2026-11-11T11:00:00Z', '2026-11-11T11:30:00Z')]
  expect(nowLineIndex(events, now)).toBe(3)
  expect(nowLineIndex(events.slice(0, 3), now)).toBe(3)
  expect(nowLineIndex([events[0]!], now)).toBe(-1)
  expect(nowLineIndex([], now)).toBe(-1)
})

test('during a meeting the current time line sits inside that meeting at the elapsed share of it', () => {
  const now = Date.parse('2026-11-11T12:30:00Z')
  const lunch = ev('lunch', '2026-11-11T12:00:00Z', '2026-11-11T13:00:00Z')
  const focus = ev('focus', '2026-11-11T13:00:00Z', '2026-11-11T18:00:00Z')
  expect(nowInEvent([ev('all', '2026-11-11', '2026-11-12', { allDay: true }), lunch, focus], now)).toEqual({ index: 1, fraction: 0.5 })
  expect(nowInEvent([ev('long', '2026-11-11T09:00:00Z', '2026-11-11T17:00:00Z'), lunch], now)?.index).toBe(1)
  expect(nowInEvent([lunch, focus], Date.parse('2026-11-11T13:00:00Z'))).toEqual({ index: 1, fraction: 0 })
  expect(nowInEvent([focus], now)).toBeNull()
  expect(nowInEvent([ev('zero', '2026-11-11T12:30:00Z', '2026-11-11T12:30:00Z')], now)).toBeNull()
})
