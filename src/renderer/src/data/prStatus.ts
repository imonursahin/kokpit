import type { PullRequestInfo } from '@shared/integrations'
import { jiraKeyFrom } from '@shared/sessionIndex'

export type PrTone = 'failing' | 'changes' | 'ready' | 'running' | 'open' | 'draft'
export type PrFilter = 'all' | 'attention' | 'ready' | 'draft'

const LABEL: Record<PrTone, string> = { failing: 'CI failing', changes: 'Changes requested', ready: 'Ready', running: 'Checks running', open: 'Open', draft: 'Draft' }
const ORDER: Record<PrTone, number> = { failing: 0, changes: 0, ready: 1, running: 2, open: 3, draft: 4 }

export function prStatus(pr: PullRequestInfo): { tone: PrTone; label: string } {
  const tone: PrTone =
    pr.state === 'Draft'
      ? 'draft'
      : pr.checks.failed > 0
        ? 'failing'
        : pr.reviews.changesRequested > 0
          ? 'changes'
          : pr.checks.pending > 0
            ? 'running'
            : pr.checks.total > 0 && pr.checks.passed === pr.checks.total && pr.reviews.approved > 0
              ? 'ready'
              : 'open'
  return { tone, label: LABEL[tone] }
}

export function sortPrs(list: PullRequestInfo[]): PullRequestInfo[] {
  return [...list].sort((a, b) => ORDER[prStatus(a).tone] - ORDER[prStatus(b).tone])
}

export function filterPrs(list: PullRequestInfo[], filter: PrFilter, query: string): PullRequestInfo[] {
  const q = query.trim().toLowerCase().replace(/^#/, '')
  return list.filter((pr) => {
    const tone = prStatus(pr).tone
    if (filter === 'attention' && tone !== 'failing' && tone !== 'changes') return false
    if (filter === 'ready' && tone !== 'ready') return false
    if (filter === 'draft' && tone !== 'draft') return false
    if (!q) return true
    return [pr.title, pr.repo, pr.branch, String(pr.number), jiraKeyFrom(pr.branch, pr.title)].some((f) => f.toLowerCase().includes(q))
  })
}
