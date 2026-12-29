import { useState } from 'react'
import type { CalendarEvent } from '@shared/integrations'
import { Icon, PrimaryButton } from './primitives'

export type UpcomingMeeting = { event: CalendarEvent; minutes: number; live: boolean }

const DISMISSED_KEY = 'kokpit.meetingBannerDismissed'
const clock = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
const duration = (min: number) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)}h${min % 60 ? ` ${min % 60}m` : ''}`)

export function MeetingBanner({ meeting }: { meeting: UpcomingMeeting }) {
  const { event, minutes, live } = meeting
  const key = `${event.id}:${event.start}:${live ? 'live' : 'soon'}`
  const [dismissed, setDismissed] = useState(() => localStorage.getItem(DISMISSED_KEY))
  if (dismissed === key) return null
  const dismiss = () => {
    localStorage.setItem(DISMISSED_KEY, key)
    setDismissed(key)
  }
  return (
    <div
      role="status"
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        margin: '16px 28px 0',
        minHeight: 40,
        padding: '5px 8px 5px 12px',
        borderLeft: `2px solid ${live ? 'var(--ok)' : 'var(--wait-tx)'}`,
        borderRadius: '2px 8px 8px 2px',
        background: 'var(--hover)',
        fontSize: 12.5
      }}
    >
      <Icon name="videocam" size={16} color={live ? 'var(--ok)' : 'var(--wait-tx)'} />
      <span style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'baseline', gap: 8 }}>
        <span style={{ fontWeight: 600, whiteSpace: 'nowrap', color: live ? 'var(--ok)' : 'var(--wait-tx)' }}>{live ? `${duration(minutes)} left` : minutes <= 1 ? 'Starting now' : `In ${duration(minutes)}`}</span>
        <span className="selectable" style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: 500, color: 'var(--tx)' }}>
          {event.title}
        </span>
        <span style={{ color: 'var(--tx3)', whiteSpace: 'nowrap' }}>
          {clock(event.start)}–{clock(event.end)}
        </span>
      </span>
      {event.meetUrl && (
        <PrimaryButton small onClick={() => window.open(event.meetUrl, '_blank')}>
          Join
        </PrimaryButton>
      )}
      <button aria-label="Dismiss" title="Hide until the next meeting" className="menu-item" onClick={dismiss} style={{ display: 'flex', padding: 3, borderRadius: 6, cursor: 'pointer' }}>
        <Icon name="close" size={16} color="var(--tx3)" />
      </button>
    </div>
  )
}
