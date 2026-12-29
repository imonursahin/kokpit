import type { SessionSummary } from '@shared/types'

export type SortKey = 'activity' | 'title' | 'repo' | 'pr'
export type Sort = { key: SortKey; dir: 'asc' | 'desc' }

export const DEFAULT_SORT: Sort = { key: 'activity', dir: 'desc' }

const prNumber = (pr: string) => {
  const n = Number(pr.replace(/\D/g, ''))
  return pr && Number.isFinite(n) ? n : -1
}

const compare: Record<SortKey, (a: SessionSummary, b: SessionSummary) => number> = {
  activity: (a, b) => (a.lastAt ?? '').localeCompare(b.lastAt ?? ''),
  title: (a, b) => a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: 'base' }),
  repo: (a, b) => a.repo.localeCompare(b.repo, undefined, { sensitivity: 'base' }),
  pr: (a, b) => prNumber(a.pr) - prNumber(b.pr)
}

export function sortSessions(list: SessionSummary[], sort: Sort): SessionSummary[] {
  const sign = sort.dir === 'asc' ? 1 : -1
  return [...list].sort((a, b) => compare[sort.key](a, b) * sign)
}

export function nextSort(current: Sort, key: SortKey): Sort {
  if (current.key !== key) return { key, dir: key === 'activity' || key === 'pr' ? 'desc' : 'asc' }
  return { key, dir: current.dir === 'asc' ? 'desc' : 'asc' }
}

export function seenUpdates(ids: string[], items: { id: string; lastAt: string }[], now: string): Record<string, string> {
  const at = new Map(items.map((i) => [i.id, i.lastAt]))
  return Object.fromEntries(ids.map((id) => [id, at.get(id) ?? now]))
}
