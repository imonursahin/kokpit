export const RECENT_OPENED_KEY = 'kokpit.recentOpened'
const MAX_KEPT = 20

export function parseRecentOpened(raw: string | null): string[] {
  try {
    const v: unknown = JSON.parse(raw ?? '[]')
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && !!x).slice(0, MAX_KEPT) : []
  } catch {
    return []
  }
}

export function pushRecentOpened(list: string[], id: string): string[] {
  if (!id || id.startsWith('pending-')) return list
  if (list[0] === id) return list
  return [id, ...list.filter((x) => x !== id)].slice(0, MAX_KEPT)
}

export function previousOpened(list: string[], currentId: string | null, existing: Set<string>): string | null {
  return list.find((id) => id !== currentId && existing.has(id)) ?? null
}
