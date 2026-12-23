import type { SessionSummary } from '@shared/types'
import type { PlanUsage } from '@shared/settings'

export const LIVE_MAX = 10

export function liveSessions(sessions: SessionSummary[], max = LIVE_MAX): { items: SessionSummary[]; extra: number } {
  const waiting = sessions.filter((s) => s.status === 'waiting')
  const running = sessions.filter((s) => s.status === 'running')
  const unread = sessions.filter((s) => s.status === 'done' && s.unread)
  const all = [...waiting, ...running, ...unread]
  return { items: all.slice(0, max), extra: Math.max(0, all.length - max) }
}

export type LimitBarState = { pct: number; tone: 'ok' | 'wait' | 'err'; resetsAt: string }

export function fiveHourLimit(usage: PlanUsage | null): LimitBarState | null {
  if (!usage?.available) return null
  const w = usage.windows.find((x) => x.id === 'five_hour')
  if (!w) return { pct: 0, tone: 'ok', resetsAt: '' }
  const pct = Math.max(0, Math.min(100, Math.round(w.utilization)))
  return { pct, tone: pct >= 90 ? 'err' : pct >= 70 ? 'wait' : 'ok', resetsAt: w.resetsAt }
}

export function resetClock(iso: string): string {
  const t = Date.parse(iso)
  return Number.isFinite(t) ? new Date(t).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }) : ''
}

export const CLOSED_KEY = 'kokpit.sidebarClosed'

export function parseClosed(raw: string | null): string[] {
  try {
    const v: unknown = JSON.parse(raw ?? '[]')
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

export function liveLabel(items: { status: string }[]): string {
  const running = items.filter((s) => s.status !== 'done').length
  const unread = items.length - running
  return [running ? `Running ${running}` : '', unread ? `Unread ${unread}` : ''].filter(Boolean).join(' · ')
}
