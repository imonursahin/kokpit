import { expect, test } from 'vitest'
import { meetingPill } from './workAlerts'

test('a live meeting shows Live and an upcoming one shows the minutes left', () => {
  expect(meetingPill({ state: 'live', title: 'In a meeting · Sync', minutes: 0 })).toEqual({ text: 'Live', tone: 'ok', title: 'In a meeting · Sync' })
  expect(meetingPill({ state: 'soon', title: 'Review starts in 4 min', minutes: 4 })).toEqual({ text: '4m', tone: 'wait', title: 'Review starts in 4 min' })
  expect(meetingPill(undefined)).toBeNull()
})
