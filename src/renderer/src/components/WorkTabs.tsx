import type { Page } from '@shared/types'
import { visibleWorkTabs } from '@/data/workTabs'
import { meetingPill } from '@/data/workAlerts'
import { PageTabs } from './PageTabs'
import type { SidebarCounts } from './Sidebar'

export function WorkTabs({ active, counts, onSelect }: { active: Page; counts: SidebarCounts; onSelect: (p: Page) => void }) {
  const tabs = visibleWorkTabs(counts, active).map((t) => ({
    ...t,
    count: t.id === 'jira' ? counts.jira : t.id === 'prs' ? counts.prs : counts.meetings ?? 0,
    badge: t.id === 'prs' ? counts.prReviews : undefined,
    pill: t.id === 'calendar' ? meetingPill(counts.meeting) : null
  }))
  return <PageTabs title="Workstation" active={active} onSelect={onSelect} tabs={tabs} />
}
