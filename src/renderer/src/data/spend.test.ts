import { expect, test } from 'vitest'
import { weekDelta, weekTotals } from './spend'

const noon = (iso: string) => new Date(`${iso}T12:00:00`).toISOString()
const now = Date.parse('2026-12-22T15:00:00')

test('this week covers the last seven days and the week before is counted apart', () => {
  const items = [
    { lastAt: noon('2026-12-22'), costUsd: 10 },
    { lastAt: noon('2026-12-16'), costUsd: 5 },
    { lastAt: noon('2026-12-15'), costUsd: 20 },
    { lastAt: noon('2026-12-09'), costUsd: 4 },
    { lastAt: noon('2026-12-01'), costUsd: 99 },
    { lastAt: 'nope', costUsd: 50 }
  ]
  expect(weekTotals(items, now)).toEqual({ current: 15, previous: 24 })
})

test('the change is a rounded share, and tiny or missing history says nothing', () => {
  expect(weekDelta(150, 100)).toEqual({ text: '50% more than the week before', dir: 'up' })
  expect(weekDelta(75, 100)).toEqual({ text: '25% less than the week before', dir: 'down' })
  expect(weekDelta(100, 100)).toEqual({ text: 'same as the week before', dir: 'flat' })
  expect(weekDelta(10, 0)).toBeNull()
  expect(weekDelta(10, 0.2)).toBeNull()
})
