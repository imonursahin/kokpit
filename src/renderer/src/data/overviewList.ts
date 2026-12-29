import type { SessionSummary } from '@shared/types'

export function overviewRecent(sessions: SessionSummary[], recentLimit: number): { shown: SessionSummary[]; rest: SessionSummary[] } {
  const waiting = sessions.filter((s) => s.status === 'waiting')
  const running = sessions.filter((s) => s.status === 'running')
  const others = sessions.filter((s) => s.status !== 'waiting' && s.status !== 'running')
  return { shown: [...waiting, ...running, ...others.slice(0, recentLimit)], rest: others.slice(recentLimit) }
}
