type Listed = { id: string; name: string; desc: string; path: string; repo: string | null; parent?: string }

export type LibraryGroup<T extends Listed> = { key: string; label: string; items: T[] }

export const GLOBAL_LABEL = 'Personal'

export function matchesQuery(it: Listed, query: string): boolean {
  const q = query.trim().toLowerCase()
  if (!q) return true
  return [it.name, it.desc, it.path, it.repo ?? ''].some((v) => v.toLowerCase().includes(q))
}

export function groupLibrary<T extends Listed>(items: T[], query: string): LibraryGroup<T>[] {
  const roots = items.filter((it) => !it.parent)
  const byParent = new Map<string, T[]>()
  for (const it of items) if (it.parent) byParent.set(it.parent, [...(byParent.get(it.parent) ?? []), it])
  const groups = new Map<string, LibraryGroup<T>>()
  for (const it of roots) {
    const kids = byParent.get((it as T & { absPath?: string }).absPath ?? '') ?? []
    if (!matchesQuery(it, query) && !kids.some((k) => matchesQuery(k, query))) continue
    const key = it.repo ?? ''
    const group = groups.get(key) ?? { key, label: it.repo ?? GLOBAL_LABEL, items: [] }
    group.items.push(it)
    groups.set(key, group)
  }
  const list = [...groups.values()]
  return list.sort((a, b) => Number(b.key === '') - Number(a.key === '') || a.label.localeCompare(b.label))
}
