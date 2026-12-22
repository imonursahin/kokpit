import { expect, test } from 'vitest'
import { CONTEXT_TABS, isContextPage, lastContextPage } from './contextTabs'

test('every Configure page is a Context tab and nothing else is', () => {
  expect(CONTEXT_TABS.map((t) => t.id).sort()).toEqual(['agents', 'commands', 'hooks', 'instructions', 'mcp', 'memory', 'plugins', 'skills'])
  expect(isContextPage('skills')).toBe(true)
  expect(isContextPage('sessions')).toBe(false)
  expect(isContextPage('connections')).toBe(false)
})

test('the remembered tab falls back to CLAUDE.md when it is missing or unknown', () => {
  expect(lastContextPage('hooks')).toBe('hooks')
  expect(lastContextPage('sessions')).toBe('instructions')
  expect(lastContextPage(null)).toBe('instructions')
})
