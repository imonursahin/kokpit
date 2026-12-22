import { expect, test } from 'vitest'
import { DEFAULT_SETTINGS } from '../shared/settings'
import { buildExport, parseImport } from './settingsBackup'

const current = { ...DEFAULT_SETTINGS, sessionTags: [{ id: 't1', name: 'Bug', color: 'red' as const }], sessionTagOf: { s1: ['t1'] } }

test('the export carries the settings and the ui choices, never session data or connection secrets', () => {
  const text = buildExport({ ...current, defaultModel: 'claude-sonnet-5-5' }, { theme: 'dark', quickReplies: [{ title: 'a', message: 'b' }], token: 'x' }, new Date('2026-01-01T00:00:00Z'))
  const data = JSON.parse(text)
  expect(data).toMatchObject({ app: 'kokpit', kind: 'settings', version: 1, exportedAt: '2026-01-01T00:00:00.000Z' })
  expect(data.settings.defaultModel).toBe('claude-sonnet-5-5')
  expect(data.settings.sessionTagOf).toBeUndefined()
  expect(data.ui).toEqual({ theme: 'dark', quickReplies: [{ title: 'a', message: 'b' }] })
  expect(text).not.toMatch(/token|secret|password/i)
  expect(text.endsWith('\n')).toBe(true)
})

test('an export imports back to the same settings', () => {
  const changed = { ...current, defaultModel: 'claude-sonnet-5-5', menuBar: false, quickShotShortcut: 'Alt+Command+J' }
  const back = parseImport(buildExport(changed, {}), current)
  expect(back.skipped).toEqual([])
  expect(back.settings).toEqual({ ...changed, sessionTagOf: current.sessionTagOf })
})

test('values that do not fit this machine are skipped, the rest still import', () => {
  const file = JSON.stringify({ app: 'kokpit', kind: 'settings', settings: { claudeExecutable: '/no/such/claude', assistantHome: '/no/such/folder', defaultMode: 'auto', defaultEffort: 'nope', unknownField: 1, sessionTagOf: { x: ['y'] } } })
  const r = parseImport(file, current)
  expect(r.skipped.sort()).toEqual(['assistantHome', 'claudeExecutable', 'defaultEffort'])
  expect(r.settings.defaultMode).toBe('auto')
  expect(r.settings.claudeExecutable).toBe(current.claudeExecutable)
  expect(r.settings.sessionTagOf).toEqual(current.sessionTagOf)
})

test('other files are refused without touching anything', () => {
  expect(() => parseImport('not json', current)).toThrow('not valid JSON')
  expect(() => parseImport('{"name":"package"}', current)).toThrow('not a Kokpit settings file')
  expect(() => parseImport('{"app":"kokpit","kind":"settings","settings":null}', current)).toThrow('not a Kokpit settings file')
})
