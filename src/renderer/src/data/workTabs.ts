import type { Page } from '@shared/types'

export type WorkTab = { id: Page; label: string; hint: string; icon: string; hue: number }

export const WORK_TABS: WorkTab[] = [
  { id: 'jira', label: 'Jira tasks', hint: '⌘2', icon: 'task_alt', hue: 255 },
  { id: 'prs', label: 'Pull requests', hint: '⌘3', icon: 'merge', hue: 150 },
  { id: 'calendar', label: 'Calendar', hint: '⇧⌘C', icon: 'event', hue: 30 }
]

export const WORK_KEY = 'kokpit.workTab'

export type WorkFlags = { jiraConnected?: boolean; githubConnected?: boolean; calendar?: boolean }

export const isWorkPage = (page: Page): boolean => WORK_TABS.some((t) => t.id === page)

export function visibleWorkTabs(flags: WorkFlags, active?: Page): WorkTab[] {
  const on: Record<string, boolean> = { jira: !!flags.jiraConnected, prs: !!flags.githubConnected, calendar: !!flags.calendar }
  return WORK_TABS.filter((t) => on[t.id] || t.id === active)
}

export function lastWorkPage(saved: string | null, visible: WorkTab[]): Page | null {
  return visible.find((t) => t.id === saved)?.id ?? visible[0]?.id ?? null
}
