import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import type { SessionIndexItem } from '../shared/sessionIndex'
import { SearchIndex } from './search'

test('sessions whose name matches come before newer sessions that only match in a message', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'kokpit-search-'))
  const item = (id: string, title: string, text: string, lastAt: string): SessionIndexItem => {
    const file = join(dir, `${id}.jsonl`)
    writeFileSync(file, `${JSON.stringify({ type: 'user', message: { content: text } })}\n`)
    return { id, file, title, cwd: dir, repo: '', branch: '', jira: '', prNumber: null, prUrl: '', startedAt: lastAt, lastAt, costUsd: 0, costComplete: true, model: '', mode: '', status: 'done', sub: '', headless: false }
  }
  const items = [
    ...Array.from({ length: 60 }, (_, i) => item(`new${i}`, `task ${i}`, 'please send feedback', `2026-12-03T10:${String(i).padStart(2, '0')}:00Z`)),
    item('old', 'plugin-feedback', 'unrelated', '2026-11-01T10:00:00Z')
  ]
  try {
    const index = new SearchIndex()
    await index.sync(items)
    const res = index.search('Feedback', items, [], () => '')
    expect(res.counts.session).toBe(61)
    expect(res.hits[0]).toMatchObject({ sessionId: 'old', where: 'title' })
    expect(res.hits.filter((h) => h.type === 'session')).toHaveLength(50)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
