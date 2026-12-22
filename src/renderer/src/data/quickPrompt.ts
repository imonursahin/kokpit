import type { SessionIndexItem } from '@shared/sessionIndex'

export function findSessions(items: SessionIndexItem[], query: string, pinnedIds: string[] = [], limit = 8): { pinned: SessionIndexItem[]; recent: SessionIndexItem[] } {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const matches = (i: SessionIndexItem) => !i.headless && words.every((w) => `${i.title} ${i.repo} ${i.branch}`.toLowerCase().includes(w))
  const byId = new Map(items.map((i) => [i.id, i]))
  const pinned = pinnedIds.flatMap((id) => {
    const i = byId.get(id)
    return i && matches(i) ? [i] : []
  })
  const pinnedSet = new Set(pinned.map((i) => i.id))
  const recent = items
    .filter((i) => !pinnedSet.has(i.id) && matches(i))
    .sort((a, b) => Date.parse(b.lastAt) - Date.parse(a.lastAt))
    .slice(0, limit)
  return { pinned, recent }
}

export function readPinned(raw: string | null): string[] {
  try {
    const list: unknown = JSON.parse(raw ?? '[]')
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

export type QuickRepo = { name: string; root: string }

export function recentRepos(items: SessionIndexItem[], extra: QuickRepo[] = [], limit = 12): QuickRepo[] {
  const out: QuickRepo[] = []
  const seen = new Set<string>()
  const recent = items.filter((i) => !i.headless && i.cwd.startsWith('/')).sort((a, b) => Date.parse(b.lastAt) - Date.parse(a.lastAt))
  for (const r of [...recent.map((i) => ({ name: i.repo || i.cwd.split('/').pop() || i.cwd, root: i.cwd })), ...extra]) {
    if (seen.has(r.root)) continue
    seen.add(r.root)
    out.push(r)
    if (out.length === limit) break
  }
  return out
}
