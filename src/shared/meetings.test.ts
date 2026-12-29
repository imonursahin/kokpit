import { expect, test } from 'vitest'
import { bannerMeeting, meetingSoon, menuBarMeeting } from './meetings'

const ev = (id: string, start: string, end: string, extra: Record<string, unknown> = {}) => ({ id, title: id, start, end, allDay: false, meetUrl: '', url: '', location: '', response: 'accepted' as const, ...extra })

test('the menu bar shows the next meeting only inside the reminder time, even during another meeting', () => {
  const now = Date.parse('2026-11-12T13:57:00Z')
  const live = ev('Focus', '2026-11-12T13:00:00Z', '2026-11-12T18:00:00Z')
  const next = ev('Ferdie', '2026-11-12T14:00:00Z', '2026-11-12T14:30:00Z')
  expect(meetingSoon([live, next], now, 3)).toEqual({ event: next, minutes: 3 })
  expect(meetingSoon([live, next], now, 1)).toBeUndefined()
  expect(meetingSoon([ev('No', '2026-11-12T14:00:00Z', '2026-11-12T15:00:00Z', { response: 'declined' })], now, 5)).toBeUndefined()
  expect(meetingSoon([next], Date.parse('2026-11-12T14:00:30Z'), 5)).toBeUndefined()
})

test('the menu bar shows the reminder meeting first, then the live one, then the next within an hour', () => {
  const now = Date.parse('2026-11-12T12:02:00Z')
  const lunch = ev('Lunch', '2026-11-12T12:00:00Z', '2026-11-12T13:00:00Z')
  const focus = ev('Focus', '2026-11-12T13:00:00Z', '2026-11-12T15:00:00Z')
  expect(menuBarMeeting([lunch, focus], now, 5)).toEqual({ event: lunch, minutes: 0, live: true, alert: true })
  expect(menuBarMeeting([focus], now, 5)).toEqual({ event: focus, minutes: 58, live: false, alert: false })
  expect(menuBarMeeting([lunch, focus], Date.parse('2026-11-12T12:57:00Z'), 5)).toEqual({ event: focus, minutes: 3, live: false, alert: true })
  expect(menuBarMeeting([focus], Date.parse('2026-11-12T11:30:00Z'), 5)).toBeUndefined()
})

test('inside a long meeting, the menu bar moves to the next one 10 minutes before it, and to the latest one once both are on', () => {
  const focus = ev('Focus Time', '2026-11-13T13:00:00Z', '2026-11-13T18:00:00Z')
  const review = ev('Sprint Review', '2026-11-13T16:30:00Z', '2026-11-13T17:20:00Z')
  const at = (t: string) => menuBarMeeting([focus, review], Date.parse(`2026-11-13T${t}:00Z`), 5)
  expect(at('16:00')).toMatchObject({ event: focus, live: true })
  expect(at('16:21')).toEqual({ event: review, minutes: 9, live: false, alert: true })
  expect(at('16:35')).toMatchObject({ event: review, live: true, alert: true })
  expect(at('17:25')).toMatchObject({ event: focus, live: true })
  expect(menuBarMeeting([review], Date.parse('2026-11-13T16:21:00Z'), 5)).toEqual({ event: review, minutes: 9, live: false, alert: false })
})

test('the sidebar calendar icon follows the same meeting as the menu bar', async () => {
  const { meetingState } = await import('./meetings')
  const focus = ev('Focus Time', '2026-11-13T13:00:00Z', '2026-11-13T18:00:00Z')
  const review = ev('Sprint Review', '2026-11-13T16:30:00Z', '2026-11-13T17:20:00Z')
  const at = (t: string) => meetingState([focus, review], Date.parse(`2026-11-13T${t}:00Z`), 5)
  expect(at('16:00')).toEqual({ state: 'live', title: 'In a meeting · Focus Time', minutes: 0 })
  expect(at('16:21')).toEqual({ state: 'soon', title: 'Sprint Review starts in 9 min', minutes: 9 })
  expect(at('16:35')).toEqual({ state: 'live', title: 'In a meeting · Sprint Review', minutes: 0 })
  expect(meetingState([review], Date.parse('2026-11-13T16:00:00Z'), 5)).toBeUndefined()
})

const NOW = Date.parse('2026-11-12T10:00:00Z')
const at = (id: string, startMin: number, endMin: number, extra: Record<string, unknown> = {}) =>
  ev(id, new Date(NOW + startMin * 60_000).toISOString(), new Date(NOW + endMin * 60_000).toISOString(), extra)

test('the overview banner announces a meeting ten minutes ahead, or later when the reminder is longer', () => {
  expect(bannerMeeting([at('a', 8, 30)], NOW, 5)).toMatchObject({ minutes: 8, live: false, event: { id: 'a' } })
  expect(bannerMeeting([at('a', 11, 30)], NOW, 5)).toBeUndefined()
  expect(bannerMeeting([at('a', 14, 30)], NOW, 15)?.minutes).toBe(14)
})

test('the overview banner shows the meeting in progress with the minutes left, and a close next meeting wins', () => {
  expect(bannerMeeting([at('now', -10, 20)], NOW, 5)).toMatchObject({ live: true, minutes: 20 })
  expect(bannerMeeting([at('now', -10, 20), at('next', 3, 30)], NOW, 5)?.event.id).toBe('next')
})

test('the overview banner skips declined and all-day events', () => {
  expect(bannerMeeting([at('x', 3, 30, { response: 'declined' }), at('y', 3, 30, { allDay: true })], NOW, 5)).toBeUndefined()
  expect(bannerMeeting([], NOW, 5)).toBeUndefined()
})
