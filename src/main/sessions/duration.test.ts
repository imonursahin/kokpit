import { expect, test } from 'vitest'
import { formatDuration } from './detail'

test('short spans keep minutes, long ones switch to days', () => {
  expect(formatDuration(30_000)).toBe('30s')
  expect(formatDuration(25 * 60_000)).toBe('25 min')
  expect(formatDuration((5 * 60 + 12) * 60_000)).toBe('5h 12m')
  expect(formatDuration((47 * 60 + 59) * 60_000)).toBe('47h 59m')
  expect(formatDuration((477 * 60 + 42) * 60_000)).toBe('19d 21h')
  expect(formatDuration(Number.NaN)).toBe('')
})
