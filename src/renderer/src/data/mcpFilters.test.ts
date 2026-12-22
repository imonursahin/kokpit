import { expect, test } from 'vitest'
import type { McpServerInfo } from '@shared/mcp'
import { filterCounts, filterServers, sourceGroup } from './mcpFilters'

const srv = (name: string, over: Partial<McpServerInfo> = {}): McpServerInfo => ({
  name, status: 'connected', scope: 'user', source: 'user', error: '', target: `https://${name}.test`, transport: 'http', tools: 0, version: '', removable: true, canLogin: false, toolNames: [], ...over
})

const list = [
  srv('alpha', { toolNames: ['search_docs'] }),
  srv('beta', { status: 'needs-auth', source: 'claudeai', scope: 'claudeai' }),
  srv('gamma', { status: 'failed', source: 'plugin', scope: 'dynamic' }),
  srv('delta', { source: 'project', scope: 'project' })
]

test('sources collapse to user, plugin and claude.ai', () => {
  expect(list.map((s) => sourceGroup(s))).toEqual(['user', 'claudeai', 'plugin', 'user'])
  expect(sourceGroup({ source: '', scope: 'managed' })).toBe('other')
})

test('the attention filter keeps failed and sign-in servers', () => {
  expect(filterServers(list, 'attention', '').map((s) => s.name)).toEqual(['beta', 'gamma'])
})

test('search matches name, target and tool names, and combines with a source filter', () => {
  expect(filterServers(list, 'all', 'search_docs').map((s) => s.name)).toEqual(['alpha'])
  expect(filterServers(list, 'all', 'GAMMA.test').map((s) => s.name)).toEqual(['gamma'])
  expect(filterServers(list, 'user', 'a').map((s) => s.name)).toEqual(['alpha', 'delta'])
})

test('filter counts cover every chip', () => {
  expect(filterCounts(list)).toEqual({ all: 4, attention: 2, user: 2, plugin: 1, claudeai: 1 })
})
