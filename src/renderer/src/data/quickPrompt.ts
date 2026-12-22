import type { SessionIndexItem } from '@shared/sessionIndex'

export function findSessions(items: SessionIndexItem[], query: string, limit = 8): SessionIndexItem[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  return items
    .filter((i) => !i.headless)
    .filter((i) => {
      const hay = `${i.title} ${i.repo} ${i.branch}`.toLowerCase()
      return words.every((w) => hay.includes(w))
    })
    .sort((a, b) => Date.parse(b.lastAt) - Date.parse(a.lastAt))
    .slice(0, limit)
}

const inside = (cwd: string, root: string) => cwd === root || cwd.startsWith(`${root}/`)

export function defaultRepo(items: SessionIndexItem[], roots: string[]): string {
  const recent = [...items].filter((i) => !i.headless).sort((a, b) => Date.parse(b.lastAt) - Date.parse(a.lastAt))
  for (const i of recent) {
    const root = roots.filter((r) => inside(i.cwd, r)).sort((a, b) => b.length - a.length)[0]
    if (root) return root
  }
  return roots[0] ?? ''
}
