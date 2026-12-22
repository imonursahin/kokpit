import type { Page } from '@shared/types'
import { CONTEXT_TABS } from '@/data/contextTabs'
import { PageTabs } from './PageTabs'
import type { SidebarCounts } from './Sidebar'

function countOf(id: Page, counts: SidebarCounts): number | null {
  if (id === 'plugins') return counts.plugins ?? null
  if (id === 'instructions' || id === 'memory' || id === 'skills' || id === 'agents' || id === 'commands' || id === 'hooks' || id === 'mcp') return counts[id]
  return null
}

export function ContextTabs({ active, counts, onSelect }: { active: Page; counts: SidebarCounts; onSelect: (p: Page) => void }) {
  return <PageTabs title="Context" icon="tune" active={active} onSelect={onSelect} tabs={CONTEXT_TABS.map((t) => ({ ...t, count: countOf(t.id, counts) }))} />
}
