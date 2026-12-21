import type { CalendarRange } from './integrations'

export function calendarRange(range: CalendarRange, now = new Date(), offset = 0): { from: Date; to: Date } {
  const step = range === 'week' ? 7 : 1
  const from = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  if (range === 'week') from.setDate(from.getDate() - ((from.getDay() + 6) % 7))
  from.setDate(from.getDate() + offset * step)
  const to = new Date(from)
  to.setDate(to.getDate() + step)
  return { from, to }
}
