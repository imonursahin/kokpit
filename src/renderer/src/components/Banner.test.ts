import { expect, test } from 'vitest'
import { toastDuration } from './Banner'

test('a short toast closes after three seconds and a longer one after five', () => {
  expect(toastDuration('Saved')).toBe(3000)
  expect(toastDuration('')).toBe(3000)
  expect(toastDuration('word '.repeat(10))).toBe(3000)
  expect(toastDuration('Session restarted. Claude read its settings, MCP servers and CLAUDE.md again.')).toBe(3000)
  expect(toastDuration('Forked into a new session. It is working in the background, find it in Sessions.')).toBe(5000)
})
