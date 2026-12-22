import { expect, test } from 'vitest'
import { isLimitText, limitBanner } from './banners'

test('a warning names the window, the share used and the reset time', () => {
  const b = limitBanner({ status: 'warning', type: 'five_hour', utilization: 0.98, resetsAt: Math.floor(Date.parse('2026-12-22T14:00:00Z') / 1000) })
  expect(b?.tone).toBe('warn')
  expect(b?.text).toMatch(/^You have used 98% of your 5-hour limit\. It resets at \d\d:\d\d (AM|PM)\.$/)
})

test('a rejection is an error and works without a reset time', () => {
  expect(limitBanner({ status: 'rejected', type: 'seven_day' })).toEqual({ tone: 'error', text: 'You reached your weekly limit.' })
  expect(limitBanner(undefined)).toBeNull()
})

test('utilization given as a whole percent is not multiplied again', () => {
  expect(limitBanner({ status: 'warning', type: 'five_hour', utilization: 91 })?.text).toBe('You have used 91% of your 5-hour limit.')
})

test('the plain limit sentence Claude writes into the chat is recognised', () => {
  expect(isLimitText("You've hit your 5-hour limit · resets 5pm (Europe/Istanbul)")).toBe(true)
  expect(isLimitText('You’ve hit your weekly limit · resets Mon')).toBe(true)
  expect(isLimitText('The tests hit the limit of the rate')).toBe(false)
})
