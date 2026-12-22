import type { SessionSummary } from '@shared/types'

const DAY_MS = 86_400_000

export type DateGroup = 'Today' | 'Yesterday' | 'This week' | 'Earlier'

export function dateGroup(s: Pick<SessionSummary, 'lastAt' | 'status'>, nowMs: number): DateGroup {
  if (s.status === 'running' || s.status === 'waiting') return 'Today'
  const t = Date.parse(s.lastAt ?? '')
  if (!Number.isFinite(t)) return 'Earlier'
  const today = new Date(nowMs).setHours(0, 0, 0, 0)
  if (t >= today) return 'Today'
  if (t >= today - DAY_MS) return 'Yesterday'
  if (t >= today - 6 * DAY_MS) return 'This week'
  return 'Earlier'
}

export function matchesSession(s: Pick<SessionSummary, 'title' | 'repo' | 'branch'>, query: string): boolean {
  const q = query.trim().toLowerCase()
  if (!q) return true
  return [s.title, s.repo, s.branch].some((v) => v.toLowerCase().includes(q))
}
