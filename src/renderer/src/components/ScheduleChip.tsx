import { Icon } from './primitives'

export const SCHEDULED_BG = 'color-mix(in oklab, var(--run) 7%, transparent)'

export function ScheduleChip({ name }: { name: string }) {
  return (
    <span
      title={`Started by the schedule "${name}"`}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 3,
        height: 16,
        padding: '0 6px 0 4px',
        borderRadius: 8,
        flexShrink: 0,
        maxWidth: 140,
        fontSize: 10.5,
        fontWeight: 500,
        color: 'var(--run)',
        background: 'color-mix(in oklab, var(--run) 12%, transparent)'
      }}
    >
      <Icon name="schedule" size={11} color="var(--run)" />
      <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{name}</span>
    </span>
  )
}
