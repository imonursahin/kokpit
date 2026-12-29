import type { Turn } from '@/mock/sessionDetail'

const REMOTE_NOTE = /remote control/i

export function markResolved(turns: Turn[], phoneSince?: string): Turn[] {
  let laterWork = false
  const out = [...turns]
  for (let i = out.length - 1; i >= 0; i--) {
    const t = out[i]
    if (!t) continue
    if (t.kind === 'user' || t.kind === 'claude') {
      laterWork = true
      continue
    }
    if (t.kind !== 'earlier' || t.tone !== 'error') continue
    const reconnected = !!phoneSince && !!t.at && REMOTE_NOTE.test(t.text) && t.at < phoneSince
    if (laterWork || reconnected) out[i] = { ...t, resolved: true }
  }
  return out
}
