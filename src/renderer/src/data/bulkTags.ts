import { MAX_TAGS_PER_SESSION } from '@shared/settings'

export type TagCoverage = 'all' | 'some' | 'none'

export function tagCoverage(tagOf: Record<string, string[]>, ids: string[], tagId: string): TagCoverage {
  const n = ids.filter((id) => tagOf[id]?.includes(tagId)).length
  return n === 0 ? 'none' : n === ids.length ? 'all' : 'some'
}

export function toggleBulkTag(tagOf: Record<string, string[]>, ids: string[], tagId: string): { next: Record<string, string[]>; full: number } {
  const remove = ids.length > 0 && tagCoverage(tagOf, ids, tagId) === 'all'
  const next = { ...tagOf }
  let full = 0
  for (const id of ids) {
    const cur = next[id] ?? []
    if (remove) {
      const left = cur.filter((t) => t !== tagId)
      if (left.length) next[id] = left
      else delete next[id]
    } else if (!cur.includes(tagId)) {
      if (cur.length >= MAX_TAGS_PER_SESSION) full += 1
      else next[id] = [...cur, tagId]
    }
  }
  return { next, full }
}

export function clearTags(tagOf: Record<string, string[]>, ids: string[]): Record<string, string[]> {
  const next = { ...tagOf }
  for (const id of ids) delete next[id]
  return next
}
