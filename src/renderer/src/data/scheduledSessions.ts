import type { ScheduleView } from '@shared/schedules'
import type { SessionSummary } from '@shared/types'

export function scheduleNames(schedules: ScheduleView[]): Map<string, string> {
  const names = new Map<string, string>()
  for (const s of schedules) for (const r of s.runs) if (r.sessionId) names.set(r.sessionId, s.name)
  return names
}

export function withScheduled(sessions: SessionSummary[], names: Map<string, string>): SessionSummary[] {
  return sessions.flatMap((s) => {
    const name = names.get(s.id)
    if (name === undefined) return [s]
    return s.status === 'running' || s.status === 'waiting' || s.unread ? [{ ...s, scheduled: name }] : []
  })
}
