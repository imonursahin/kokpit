import type { DetailTurn, SessionDetailData } from '@shared/sessionDetail'
import type { DetailView, Rich, TextBlock, Turn } from '@/mock/sessionDetail'


export function toRich(text: string): Rich {
  return text
    .split(/`([^`\n]+)`/)
    .map((p, i) => (i % 2 ? { code: p } : p))
    .filter((p) => p !== '')
}

export function toBlocks(text: string): TextBlock[] {
  const out: TextBlock[] = []
  text
    .replace(/\r\n?/g, '\n')
    .split(/^[ \t]*```[^\n]*$/m)
    .forEach((part, i) => {
      if (i % 2) out.push({ kind: 'pre', text: part.replace(/^\n/, '').replace(/\n$/, '') })
      else for (const p of part.split(/\n[ \t]*\n/)) if (p.trim()) out.push({ kind: 'p', text: toRich(p.trim()) })
    })
  return out
}

export function toTurns(turns: DetailTurn[], earlierCount: number): Turn[] {
  const shown = turns
  const earlier = earlierCount
  const out: Turn[] = earlier > 0 ? [{ kind: 'earlier', text: `${earlier} earlier turn${earlier === 1 ? '' : 's'}`, more: true }] : []
  shown.forEach((t, i) => {
    if (t.kind === 'user') out.push({ kind: 'user', text: toRich(t.text), uuid: t.uuid, parentUuid: t.parentUuid })
    else if (t.kind === 'note') out.push({ kind: 'earlier', text: t.text, tone: t.tone, ...(t.at ? { at: t.at } : {}) })
    else
      out.push({
        kind: 'claude',
        name: shown[i - 1]?.kind !== 'claude',
        steps: t.steps,
        markdown: t.text || undefined,
        output: t.output || undefined,
        parts: t.parts,
        meta: t.meta
      })
  })
  return out
}

export function toDetailView(data: SessionDetailData, nowMs: number): DetailView {
  const h = data.header
  const hasChanges = data.files.length > 0
  return {
    header: {
      title: h.title,
      status: h.status,
      elapsed: h.elapsed,
      cost: h.cost,
      repo: h.repo,
      branch: h.branch,
      jira: h.jira,
      pr: h.pr && { number: h.pr.number, url: h.pr.url },
      context: h.context
    },
    turns: toTurns(data.turns, data.earlierCount),
    placeholder: data.running ? 'Claude is working — type to queue a message…' : 'Reply to Claude…',
    model: data.model,
    thinking: 'Medium',
    running: data.running,
    activeSince: data.activeSince,
    tab: 'terminal',
    hasChanges,
    files: data.files.map((f, i) => ({
      path: f.path,
      change: f.change,
      add: f.add,
      del: f.del,
      test: f.test,
      included: false,
      active: i === 0
    })),
    diff: Object.fromEntries(data.files.map((f) => [f.path, f.lines])),
    filesNote:
      data.filesSource === 'git'
        ? 'not pushed yet'
        : data.filesSource === 'transcript'
          ? "from the session's edits"
          : data.filesSource === 'worktree'
            ? 'every uncommitted change in this folder, not only this session’s'
            : undefined,
    linkPlaceholders: false,
    selectableFiles: true,
    diffRoot: data.diffRoot,
    diffSource: data.diffSource
  }
}
