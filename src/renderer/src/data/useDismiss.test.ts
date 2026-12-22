import { expect, test } from 'vitest'
import { popoverCounter } from './useDismiss'

test('the page stays in popover mode until the last open menu closes', () => {
  const c = popoverCounter()
  expect(c.open).toBe(false)
  c.acquire()
  c.acquire()
  expect(c.open).toBe(true)
  c.release()
  expect(c.open).toBe(true)
  c.release()
  expect(c.open).toBe(false)
  c.release()
  expect(c.open).toBe(false)
})
