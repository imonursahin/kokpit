import type { MeetingState } from '@shared/meetings'

export type AlertPill = { text: string; tone: 'ok' | 'wait'; title: string }

export function meetingPill(m: MeetingState | undefined): AlertPill | null {
  if (!m) return null
  return m.state === 'live' ? { text: 'Live', tone: 'ok', title: m.title } : { text: `${m.minutes}m`, tone: 'wait', title: m.title }
}
