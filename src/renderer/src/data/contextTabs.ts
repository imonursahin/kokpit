import type { Page } from '@shared/types'

export type ContextTab = { id: Page; label: string; hint: string; group: number; icon: string; hue: number }

export const CONTEXT_TABS: ContextTab[] = [
  { id: 'instructions', label: 'CLAUDE.md', hint: '⌘4', group: 0, icon: 'description', hue: 30 },
  { id: 'memory', label: 'Memory', hint: '⇧⌘M', group: 0, icon: 'psychology', hue: 330 },
  { id: 'skills', label: 'Skills', hint: '⌘5', group: 1, icon: 'bolt', hue: 75 },
  { id: 'agents', label: 'Agents', hint: '⌘6', group: 1, icon: 'smart_toy', hue: 285 },
  { id: 'commands', label: 'Commands', hint: '⌘7', group: 1, icon: 'terminal', hue: 150 },
  { id: 'hooks', label: 'Hooks', hint: '⌘8', group: 1, icon: 'webhook', hue: 200 },
  { id: 'mcp', label: 'MCP servers', hint: '⌘9', group: 2, icon: 'hub', hue: 255 },
  { id: 'plugins', label: 'Plugins', hint: '⇧⌘P', group: 2, icon: 'extension', hue: 0 }
]

export const CONTEXT_KEY = 'kokpit.contextTab'

export const isContextPage = (page: Page): boolean => CONTEXT_TABS.some((t) => t.id === page)

export function lastContextPage(saved: string | null): Page {
  return CONTEXT_TABS.find((t) => t.id === saved)?.id ?? 'instructions'
}
