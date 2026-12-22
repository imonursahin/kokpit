import { homedir, tmpdir } from 'node:os'
import { expect, test } from 'vitest'
import { checkValues, marketplaceAddArgs, toOptions, parseOutcome, pluginActionArgs, pluginInstallArgs, toAvailable, toMarketplaces, toPlugins } from './plugins'

test('installs of the same plugin are grouped under one row, user first, then by project', () => {
  const list = toPlugins([
    { id: 'zeus@zeus', version: '1.0.5', scope: 'project', enabled: false, projectPath: '/b' },
    { id: 'zeus@zeus', version: '1.0.5', scope: 'user', enabled: true },
    { id: 'zeus@zeus', version: '1.0.4', scope: 'project', enabled: true, projectPath: '/a' },
    { id: 'ponytail@ponytail', version: '2.0.0', scope: 'managed', enabled: true },
    { id: 'bad id', scope: 'user' },
    { id: 'x@y', scope: 'galaxy' }
  ])
  expect(list.map((p) => p.id)).toEqual(['ponytail@ponytail', 'zeus@zeus'])
  expect(list[1]).toMatchObject({ name: 'zeus', marketplace: 'zeus' })
  expect(list[1]?.installs.map((i) => [i.scope, i.projectPath, i.enabled])).toEqual([
    ['user', '', true],
    ['project', '/a', true],
    ['project', '/b', false]
  ])
})

test('a plugin action runs with its scope, in the project folder for a project install, and rejects bad input', () => {
  expect(pluginActionArgs('disable', 'zeus@zeus', 'user', '')).toEqual({ args: ['disable', 'zeus@zeus', '--scope', 'user'], cwd: homedir() })
  expect(pluginActionArgs('enable', 'zeus@zeus', 'project', tmpdir())).toEqual({ args: ['enable', 'zeus@zeus', '--scope', 'project'], cwd: tmpdir() })
  expect(pluginActionArgs('update', 'p@m', 'managed', '')).toEqual({ args: ['update', 'p@m', '--scope', 'managed'], cwd: homedir() })
  expect(() => pluginActionArgs('install', 'zeus@zeus', 'user', '')).toThrow('Invalid plugin action')
  expect(() => pluginActionArgs('enable', 'zeus@zeus', 'galaxy', '')).toThrow('Invalid plugin scope')
  expect(() => pluginActionArgs('enable', '--all', 'user', '')).toThrow('Invalid plugin id')
  expect(() => pluginActionArgs('enable', 'zeus@zeus', 'project', 'relative/path')).toThrow('Project folder not found')
})

test('an install is up to date when its version or pinned commit matches what the marketplace now offers', async () => {
  const { computeUpdates, updateState } = await import('./plugins')
  const entry = (e: Partial<{ version: string; sha: string; pluginJsonVersion: string }>) => ({ version: '', sha: '', pluginJsonVersion: '', ...e })
  expect(updateState({ version: '1.1.1', gitCommitSha: 'x' }, entry({ pluginJsonVersion: '1.1.1' }), 'abc')).toEqual({ state: 'current', latest: '1.1.1' })
  expect(updateState({ version: '1.0.0', gitCommitSha: 'x' }, entry({ pluginJsonVersion: '1.1.1' }), 'abc')).toEqual({ state: 'outdated', latest: '1.1.1' })
  expect(updateState({ version: 'dceb15d50832', gitCommitSha: 'x' }, entry({}), 'f75f5b25ae94f433')).toEqual({ state: 'outdated', latest: 'f75f5b25ae94' })
  expect(updateState({ version: '7.0.0', gitCommitSha: 'aaa' }, entry({ sha: 'aaa' }), 'm')).toMatchObject({ state: 'current' })
  expect(updateState({ version: '7.0.0', gitCommitSha: 'aaa' }, entry({ sha: 'bbb' }), 'm')).toMatchObject({ state: 'outdated' })
  expect(updateState({ version: '1.0.0', gitCommitSha: '' }, undefined, 'm')).toEqual({ state: 'unknown', latest: '' })
  const installed = { plugins: { 'a@m': [{ scope: 'user', version: '1.0.0' }, { scope: 'project', projectPath: '/p', version: '0.9.0' }], 'b@gone': [{ scope: 'user', version: '1' }], bad: [] } }
  const known = { m: { installLocation: '/markets/m' } }
  const items = computeUpdates(installed, known, () => ({ commit: 'c', entries: new Map([['a', entry({ pluginJsonVersion: '1.0.0' })]]) }))
  expect(items.map((i) => [i.id, i.scope, i.state, i.latest])).toEqual([
    ['a@m', 'user', 'current', '1.0.0'],
    ['a@m', 'project', 'outdated', '1.0.0'],
    ['b@gone', 'user', 'unknown', '']
  ])
})

test('available plugins skip installed and duplicate ids and sort by name', () => {
  const raw = {
    available: [
      { pluginId: 'zed@m', description: 'Z', marketplaceName: 'm', version: '1' },
      { pluginId: 'abc@m', description: 'A', marketplaceName: 'm', version: '2' },
      { pluginId: 'abc@m', description: 'dup' },
      { pluginId: 'have@m' },
      { pluginId: 'bad id' }
    ]
  }
  expect(toAvailable(raw, new Set(['have@m'])).map((p) => [p.id, p.description])).toEqual([
    ['abc@m', 'A'],
    ['zed@m', 'Z']
  ])
  expect(toAvailable(null, new Set())).toEqual([])
})

test('the CLI result line decides whether an install worked', () => {
  expect(parseOutcome('noise\n{"outcome":"ok","message":"Installed"}')).toEqual({ ok: true, message: 'Installed' })
  expect(parseOutcome('{"outcome":"failed","message":"Not found"}')).toEqual({ ok: false, message: 'Not found' })
  expect(parseOutcome('plain text')).toEqual({ ok: true, message: 'plain text' })
})

test('install arguments check id and scope, and project scope needs a real folder', () => {
  expect(pluginInstallArgs('a@m', 'user', '')).toEqual({ args: ['install', 'a@m', '--scope', 'user', '--json'], cwd: homedir() })
  expect(pluginInstallArgs('a@m', 'project', tmpdir()).cwd).toBe(tmpdir())
  expect(() => pluginInstallArgs('a@m', 'managed', '')).toThrow('Invalid plugin scope')
  expect(() => pluginInstallArgs('--evil', 'user', '')).toThrow('Invalid plugin id')
  expect(() => pluginInstallArgs('a@m', 'project', '/definitely/not/here')).toThrow('Project folder not found')
})

test('marketplace sources cannot smuggle a flag or a blank', () => {
  expect(marketplaceAddArgs(' owner/repo ')).toEqual(['marketplace', 'add', 'owner/repo', '--scope', 'user', '--json'])
  expect(() => marketplaceAddArgs('--scope=local')).toThrow()
  expect(() => marketplaceAddArgs('two words')).toThrow()
  expect(() => marketplaceAddArgs('')).toThrow()
  expect(() => marketplaceAddArgs(5)).toThrow()
})

test('marketplace list keeps valid names and shows where each comes from', () => {
  expect(
    toMarketplaces([
      { name: 'b', source: 'github', repo: 'o/r', installLocation: '/x' },
      { name: 'a', source: 'directory', path: '/p' },
      { name: 'bad name', source: 'x' }
    ])
  ).toEqual([
    { name: 'a', source: 'directory · /p', location: '' },
    { name: 'b', source: 'github · o/r', location: '/x' }
  ])
})

test('plugin options come from the schema, and a secret value is never shown back', () => {
  const opts = toOptions({
    schema: { host: { type: 'string', title: 'Host', required: true }, key: { type: 'string', sensitive: true }, n: { type: 'number', description: 'How many' } },
    inputs: { host: 'a.test', key: 'hunter2', n: 5 },
    configured: ['host', 'key']
  })
  expect(opts.map((o) => [o.key, o.value, o.configured, o.sensitive, o.required])).toEqual([
    ['host', 'a.test', true, false, true],
    ['key', '', true, true, false],
    ['n', '5', false, false, false]
  ])
  expect(toOptions(null)).toEqual([])
})

test('saved values must be known single-line strings', () => {
  const allowed = new Set(['host'])
  expect(checkValues({ host: 'a.test' }, allowed)).toEqual({ host: 'a.test' })
  expect(() => checkValues({ other: 'x' }, allowed)).toThrow('Unknown option')
  expect(() => checkValues({ host: 'a\nb' }, allowed)).toThrow('single line')
  expect(() => checkValues({ host: 5 }, allowed)).toThrow('single line')
  expect(() => checkValues('x', allowed)).toThrow('Invalid values')
})
