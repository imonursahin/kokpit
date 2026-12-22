import { expect, test } from 'vitest'
import { toLimit } from './rateLimit'

test('a warning and a rejection keep their window and reset time, allowed clears the banner', () => {
  expect(toLimit({ status: 'allowed_warning', rateLimitType: 'five_hour', utilization: 0.98, resetsAt: 1_800_000_000 })).toEqual({ status: 'warning', type: 'five_hour', utilization: 0.98, resetsAt: 1_800_000_000 })
  expect(toLimit({ status: 'rejected', rateLimitType: 'seven_day' })).toEqual({ status: 'rejected', type: 'seven_day' })
  expect(toLimit({ status: 'allowed' })).toBeUndefined()
})

test('unknown shapes change nothing', () => {
  expect(toLimit(null)).toBeNull()
  expect(toLimit({ status: 'weird' })).toBeNull()
  expect(toLimit('x')).toBeNull()
})
