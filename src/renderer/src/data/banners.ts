import type { LimitInfo } from '@shared/runner'

export type BannerTone = 'warn' | 'error' | 'ok'

const WINDOW: Record<string, string> = {
  five_hour: '5-hour',
  seven_day: 'weekly',
  seven_day_opus: 'weekly Opus',
  seven_day_sonnet: 'weekly Sonnet',
  seven_day_overage_included: 'weekly',
  overage: 'extra usage'
}

const clock = (unixSeconds: number) => new Date(unixSeconds * 1000).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })

export function limitBanner(limit: LimitInfo | undefined): { tone: BannerTone; text: string } | null {
  if (!limit) return null
  const name = WINDOW[limit.type] ?? 'usage'
  const resets = limit.resetsAt ? ` It resets at ${clock(limit.resetsAt)}.` : ''
  if (limit.status === 'rejected') return { tone: 'error', text: `You reached your ${name} limit.${resets}` }
  const pct = limit.utilization === undefined ? '' : `${Math.round(limit.utilization <= 1 ? limit.utilization * 100 : limit.utilization)}% of `
  return { tone: 'warn', text: `You have used ${pct}your ${name} limit.${resets}` }
}

export const isLimitText = (text: string): boolean => /^you['’]ve hit your .{0,40}limit\b/i.test(text.trim())
