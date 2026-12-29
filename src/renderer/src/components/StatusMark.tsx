import type { SessionSummary } from '@shared/types'
import { Spinner } from './primitives'

export function statusLabel(s: SessionSummary): { text: string; color: string } | null {
  if (s.status === 'running') return { text: 'Running', color: 'var(--run)' }
  if (s.status === 'waiting') return { text: 'Needs you', color: 'var(--wait-tx)' }
  if (s.status === 'error') return { text: 'Failed', color: 'var(--err)' }
  return null
}

export function StatusMark({ s }: { s: SessionSummary }) {
  if (s.status === 'running') return <Spinner size={10} />
  const color = s.status === 'waiting' ? 'var(--wait)' : s.status === 'error' ? 'var(--err)' : s.unread ? 'var(--ok)' : 'transparent'
  const label = s.status === 'waiting' ? 'Needs you' : s.status === 'error' ? 'Failed' : s.unread ? 'Not opened since it finished' : undefined
  return <span aria-label={label} title={label} style={{ width: 7, height: 7, borderRadius: '50%', background: color, flexShrink: 0 }} />
}
