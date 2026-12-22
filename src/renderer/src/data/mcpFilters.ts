import type { McpServerInfo } from '@shared/mcp'

export type McpFilter = 'all' | 'attention' | 'user' | 'plugin' | 'claudeai'

export function sourceGroup(s: Pick<McpServerInfo, 'source' | 'scope'>): 'user' | 'plugin' | 'claudeai' | 'other' {
  const key = s.source || s.scope
  if (key === 'user' || key === 'local' || key === 'project') return 'user'
  if (key === 'plugin' || key === 'dynamic') return 'plugin'
  if (key === 'claudeai') return 'claudeai'
  return 'other'
}

export const needsAttention = (s: Pick<McpServerInfo, 'status'>): boolean => s.status === 'failed' || s.status === 'needs-auth'

export function filterServers(list: McpServerInfo[], filter: McpFilter, query: string): McpServerInfo[] {
  const q = query.trim().toLowerCase()
  return list.filter((s) => {
    if (filter === 'attention' && !needsAttention(s)) return false
    if (filter !== 'all' && filter !== 'attention' && sourceGroup(s) !== filter) return false
    return !q || s.name.toLowerCase().includes(q) || s.target.toLowerCase().includes(q) || s.toolNames.some((t) => t.toLowerCase().includes(q))
  })
}

export function filterCounts(list: McpServerInfo[]): Record<McpFilter, number> {
  return {
    all: list.length,
    attention: list.filter(needsAttention).length,
    user: list.filter((s) => sourceGroup(s) === 'user').length,
    plugin: list.filter((s) => sourceGroup(s) === 'plugin').length,
    claudeai: list.filter((s) => sourceGroup(s) === 'claudeai').length
  }
}
