export type QuickReply = { title: string; message: string }

export const QUICK_KEY = 'kokpit.quickReplies2'
const LEGACY_KEY = 'kokpit.quickReplies'

export const DEFAULT_REPLIES: QuickReply[] = ['ilerle', 'önizle', 'yap', 'komutu ver', 'ne durumdayız'].map((t) => ({ title: t, message: t }))

export const MAX_REPLIES = 12
export const MAX_TITLE = 30
export const MAX_MESSAGE = 4000

export function cleanReplies(list: QuickReply[]): QuickReply[] {
  const seen = new Set<string>()
  const out: QuickReply[] = []
  for (const r of list) {
    const message = r.message.trim().slice(0, MAX_MESSAGE)
    if (!message) continue
    const title = (r.title.trim() || message.split('\n')[0] || '').slice(0, MAX_TITLE)
    if (!title || seen.has(title)) continue
    seen.add(title)
    out.push({ title, message })
    if (out.length === MAX_REPLIES) break
  }
  return out
}

export function repliesFromUnknown(v: unknown): QuickReply[] | null {
  if (!Array.isArray(v)) return null
  return cleanReplies(
    v.flatMap((x): QuickReply[] => {
      if (typeof x === 'string') return [{ title: x, message: x }]
      if (typeof x === 'object' && x !== null) {
        const o = x as Record<string, unknown>
        if (typeof o['message'] === 'string') return [{ title: typeof o['title'] === 'string' ? o['title'] : '', message: o['message'] }]
      }
      return []
    })
  )
}

export function parseReplies(raw: string | null, legacy: string | null = null): QuickReply[] {
  for (const text of [raw, legacy]) {
    if (text === null) continue
    try {
      const list = repliesFromUnknown(JSON.parse(text))
      if (list) return list
    } catch {
      continue
    }
  }
  return DEFAULT_REPLIES
}

export const loadReplies = (): QuickReply[] => parseReplies(localStorage.getItem(QUICK_KEY), localStorage.getItem(LEGACY_KEY))

export const saveReplies = (list: QuickReply[]): QuickReply[] => {
  const clean = cleanReplies(list)
  localStorage.setItem(QUICK_KEY, JSON.stringify(clean))
  return clean
}
