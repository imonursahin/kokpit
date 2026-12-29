import { useEffect, useState } from 'react'
import type { CalendarEvent } from '@shared/integrations'
import { bannerMeeting, meetingState, type MeetingState } from '@shared/meetings'

export { meetingState }
import { LIBRARY_KINDS, type LibraryKind } from '@shared/library'

export type ConfigCounts = Record<LibraryKind, number> & { jira: number; prs: number | null; prReviews: number; connectionWarning: boolean; jiraConnected: boolean; githubConnected: boolean; calendar: boolean; plugins: number | null; meetings: number; meeting?: MeetingState; upcoming?: ReturnType<typeof bannerMeeting> }

export const PLUGINS_CHANGED = 'kokpit:plugins-active'

const MOCK: ConfigCounts = {
  instructions: 5,
  skills: 6,
  agents: 4,
  commands: 0,
  hooks: 0,
  mcp: 0,
  memory: 0,
  jira: 8,
  prs: 3,
  prReviews: 2,
  connectionWarning: true,
  jiraConnected: true,
  githubConnected: true,
  plugins: 5,
  calendar: false,
  meetings: 0
}

const EMPTY: ConfigCounts = {
  instructions: 0,
  skills: 0,
  agents: 0,
  commands: 0,
  hooks: 0,
  mcp: 0,
  memory: 0,
  jira: 0,
  prs: null,
  prReviews: 0,
  connectionWarning: false,
  jiraConnected: false,
  githubConnected: false,
  plugins: null,
  calendar: false,
  meetings: 0
}

export function meetingsLeft(events: CalendarEvent[], nowMs: number): number {
  return events.filter((e) => !e.allDay && e.response !== 'declined' && Date.parse(e.end) > nowMs).length
}

export function useConfigCounts(page: string, refreshMinutes = 1, includeDraftReviews = true, reminderMinutes = 5): ConfigCounts {
  const api = window.kokpit
  const [counts, setCounts] = useState<ConfigCounts>(api ? EMPTY : MOCK)
  const [today, setToday] = useState<CalendarEvent[]>([])
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 20_000)
    return () => window.clearInterval(t)
  }, [])

  const [tick, setTick] = useState(0)
  useEffect(() => {
    const t = window.setInterval(() => {
      if (document.visibilityState === 'visible') setTick((n) => n + 1)
    }, refreshMinutes * 60_000)
    return () => window.clearInterval(t)
  }, [refreshMinutes])

  useEffect(() => {
    if (!api) return
    let alive = true
    void Promise.allSettled([
      api.library.list(),
      api.integrations.status(),
      api.integrations.jiraIssues(),
      api.integrations.myPullRequestCounts(),
      api.integrations.calendarEvents('day')
    ]).then(([lib, conn, jira, prs, today]) => {
      if (!alive) return
      if (today.status === 'fulfilled') setToday(today.value)
      setCounts((prev) => {
        const next = { ...prev }
        if (lib.status === 'fulfilled')
          for (const kind of LIBRARY_KINDS) if (kind !== 'mcp') next[kind] = lib.value.entries.filter((e) => e.kind === kind && !e.parent && !(kind === 'memory' && e.name === 'MEMORY.md')).length
        if (conn.status === 'fulfilled') {
          next.connectionWarning = conn.value.some((c) => c.status === 'expired')
          next.jiraConnected = conn.value.some((c) => c.id === 'jira' && c.status !== 'disconnected')
          next.githubConnected = conn.value.some((c) => c.id === 'github' && c.status !== 'disconnected')
          next.calendar = conn.value.some((c) => c.id === 'google' && c.status !== 'disconnected')
        }
        if (jira.status === 'fulfilled') next.jira = jira.value.filter((i) => i.statusCategory !== 'done').length
        if (prs.status === 'fulfilled') {
          next.prs = prs.value.mine + prs.value.reviews
          next.prReviews = prs.value.reviews
        }
        return next
      })
    })
    return () => {
      alive = false
    }
  }, [api, page, tick, includeDraftReviews])

  const [mcpCheck, setMcpCheck] = useState(0)
  useEffect(() => {
    if (page === 'mcp') setMcpCheck((n) => n + 1)
  }, [page])
  useEffect(() => {
    if (!api) return
    let alive = true
    api.mcp
      .status()
      .then((list) => alive && setCounts((prev) => ({ ...prev, mcp: list.length })))
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [api, mcpCheck])

  useEffect(() => {
    if (!api) return
    let alive = true
    const set = (n: number) => alive && setCounts((prev) => ({ ...prev, plugins: n }))
    const onChange = (e: Event) => set((e as CustomEvent<number>).detail)
    window.addEventListener(PLUGINS_CHANGED, onChange)
    api.plugins
      .list()
      .then((list) => set(list.filter((p) => p.installs.some((i) => i.enabled)).length))
      .catch(() => undefined)
    return () => {
      alive = false
      window.removeEventListener(PLUGINS_CHANGED, onChange)
    }
  }, [api])

  return {
    ...counts,
    meetings: meetingsLeft(today, now),
    meeting: counts.calendar ? meetingState(today, now, reminderMinutes) : undefined,
    upcoming: counts.calendar ? bannerMeeting(today, now, reminderMinutes) : undefined
  }
}
