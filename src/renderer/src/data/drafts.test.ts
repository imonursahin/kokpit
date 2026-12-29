import { beforeEach, expect, test, vi } from 'vitest'
import { delivered, getDraft, lastUserUuid, resetDraftsForTest, setDraft } from './drafts'

beforeEach(() => resetDraftsForTest())

test('a half-written message is kept per session until it is sent or cleared', () => {
  vi.useFakeTimers()
  const saved = new Map<string, string>()
  const store = { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => void saved.set(k, v) }
  setDraft('a', 'fix the login bug', store)
  setDraft('b', 'other session', store)
  expect(getDraft('a', store)).toBe('fix the login bug')
  vi.advanceTimersByTime(400)
  resetDraftsForTest()
  expect(getDraft('a', store)).toBe('fix the login bug')
  setDraft('a', '   ', store)
  expect(getDraft('a', store)).toBe('')
  expect(getDraft('b', store)).toBe('other session')
  vi.useRealTimers()
})

const same = (a: string, b: string) => a.trim() === b.trim()

test('a queued message counts as delivered once the same text shows up after the last message seen when it was sent', () => {
  const before = [{ text: 'ok', uuid: 'u1' }, { text: 'look', uuid: 'u2' }]
  const m = { id: 1, text: 'ok', before: 1, after: lastUserUuid(before) }
  expect(delivered(m, before, same)).toBe(false)
  expect(delivered(m, [...before, { text: 'ok', uuid: 'u3' }], same)).toBe(true)
})

test('a queued message is seen as delivered even when an older copy of the same text slides out of the window', () => {
  const m = { id: 1, text: 'ok', before: 1, after: 'u2' }
  expect(delivered(m, [{ text: 'look', uuid: 'u2' }, { text: 'ok', uuid: 'u3' }], same)).toBe(true)
  expect(delivered(m, [{ text: 'ok', uuid: 'u4' }], same)).toBe(true)
})

test('a queued message saved before the anchor existed still uses the old count', () => {
  const m = { id: 1, text: 'ok', before: 1 }
  expect(delivered(m, [{ text: 'ok' }], same)).toBe(false)
  expect(delivered(m, [{ text: 'ok' }, { text: 'ok' }], same)).toBe(true)
})

test('two identical queued messages are delivered one at a time', () => {
  const first = { id: 1, text: 'ok', before: 0, after: 'u1', ahead: 0 }
  const second = { id: 2, text: 'ok', before: 1, after: 'u1', ahead: 1 }
  const oneArrived = [{ text: 'go', uuid: 'u1' }, { text: 'ok', uuid: 'u2' }]
  expect(delivered(first, oneArrived, same)).toBe(true)
  expect(delivered(second, oneArrived, same)).toBe(false)
  expect(delivered(second, [...oneArrived, { text: 'ok', uuid: 'u3' }], same)).toBe(true)
})
