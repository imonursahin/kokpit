const DAY_MS = 86_400_000

export type Spend = { lastAt: string; costUsd: number }

function startOfDay(ms: number): number {
  const d = new Date(ms)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

export function weekTotals(items: Spend[], nowMs: number): { current: number; previous: number } {
  const today = startOfDay(nowMs)
  const from = today - 6 * DAY_MS
  const before = from - 7 * DAY_MS
  let current = 0
  let previous = 0
  for (const it of items) {
    const t = Date.parse(it.lastAt)
    if (!Number.isFinite(t)) continue
    if (t >= from && t < today + DAY_MS) current += it.costUsd
    else if (t >= before && t < from) previous += it.costUsd
  }
  return { current, previous }
}

export function weekDelta(current: number, previous: number): { text: string; dir: 'up' | 'down' | 'flat' } | null {
  if (previous < 0.5) return null
  const pct = Math.round(((current - previous) / previous) * 100)
  if (Math.abs(pct) < 1) return { text: 'same as the week before', dir: 'flat' }
  return { text: `${Math.abs(pct)}% ${pct > 0 ? 'more' : 'less'} than the week before`, dir: pct > 0 ? 'up' : 'down' }
}
