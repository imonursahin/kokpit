import type { LimitInfo } from '../shared/runner'

export function toLimit(raw: unknown): LimitInfo | undefined | null {
  if (typeof raw !== 'object' || raw === null) return null
  const r = raw as Record<string, unknown>
  const status = r['status']
  if (status === 'allowed') return undefined
  if (status !== 'allowed_warning' && status !== 'rejected') return null
  return {
    status: status === 'rejected' ? 'rejected' : 'warning',
    type: typeof r['rateLimitType'] === 'string' ? r['rateLimitType'] : '',
    ...(typeof r['utilization'] === 'number' ? { utilization: r['utilization'] } : {}),
    ...(typeof r['resetsAt'] === 'number' ? { resetsAt: r['resetsAt'] } : {})
  }
}
