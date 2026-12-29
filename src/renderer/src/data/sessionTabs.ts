import type { SessionSummary } from '@shared/types'

export type SessionTab = 'all' | 'active' | 'unread' | 'failed'

export const SESSION_TABS: { id: SessionTab; label: string; title: string }[] = [
  { id: 'all', label: 'All', title: 'Every session' },
  { id: 'active', label: 'Active', title: 'Waiting for you or running' },
  { id: 'unread', label: 'Unread', title: 'Finished, not opened yet' },
  { id: 'failed', label: 'Failed', title: 'Stopped with an error' }
]

export function inTab(s: SessionSummary, tab: SessionTab): boolean {
  if (tab === 'active') return s.status === 'waiting' || s.status === 'running'
  if (tab === 'unread') return !!s.unread && s.status !== 'waiting' && s.status !== 'running'
  if (tab === 'failed') return s.status === 'error'
  return true
}

export function tabCounts(list: SessionSummary[]): Record<SessionTab, number> & { waiting: number } {
  const c = { all: list.length, active: 0, unread: 0, failed: 0, waiting: 0 }
  for (const s of list) {
    if (inTab(s, 'active')) c.active += 1
    if (inTab(s, 'unread')) c.unread += 1
    if (inTab(s, 'failed')) c.failed += 1
    if (s.status === 'waiting') c.waiting += 1
  }
  return c
}
