import { describe, expect, it } from 'vitest'
import { plainSummary, shortActivity } from './plainSummary'

describe('plainSummary', () => {
  it('keeps link text and drops the url', () => {
    expect(plainSummary('See [PR #12](https://github.com/a/b/pull/12) now')).toBe('See PR #12 now')
  })
  it('strips code ticks, bold, quotes and headings', () => {
    expect(plainSummary('> **Done:** ran `npm test`')).toBe('Done: ran npm test')
    expect(plainSummary('## Result\n- all green')).toBe('Result all green')
  })
  it('handles empty text', () => {
    expect(plainSummary('')).toBe('')
  })
})

describe('shortActivity', () => {
  it('hides long shell commands', () => {
    expect(shortActivity('Running cd /a && npm run build -- --watch')).toBe('Running a command')
  })
  it('keeps other activities', () => {
    expect(shortActivity('Reading src/app.ts')).toBe('Reading src/app.ts')
  })
})
