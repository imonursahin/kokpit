import type { SessionSummary } from '@shared/types'
import type { PlanUsage } from '@shared/settings'

export function sidebarList(sessions: SessionSummary[]): SessionSummary[] {
  const waiting = sessions.filter((s) => s.status === 'waiting')
  const rest = sessions.filter((s) => s.status === 'running' || (s.status !== 'waiting' && s.unread))
  return [...waiting, ...rest]
}

export type LimitBarState = { pct: number; tone: 'ok' | 'wait' | 'err'; resetsAt: string }

export function fiveHourLimit(usage: PlanUsage | null): LimitBarState | null {
  if (!usage?.available) return null
  const w = usage.windows.find((x) => x.id === 'five_hour')
  if (!w) return null
  const pct = Math.max(0, Math.min(100, Math.round(w.utilization)))
  return { pct, tone: pct >= 90 ? 'err' : pct >= 70 ? 'wait' : 'ok', resetsAt: w.resetsAt }
}

export function resetClock(iso: string): string {
  const t = Date.parse(iso)
  return Number.isFinite(t) ? new Date(t).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }) : ''
}

