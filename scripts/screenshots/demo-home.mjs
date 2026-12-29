import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

const MODEL = 'claude-opus-5-5'

function write(file, body) {
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, body.endsWith('\n') ? body : `${body}\n`)
}

function git(repo, ...args) {
  execFileSync('git', ['-C', repo, '-c', 'user.email=demo@example.com', '-c', 'user.name=Demo', '-c', 'commit.gpgsign=false', ...args], { stdio: 'ignore' })
}

function repo(root, name, files, changes) {
  const dir = join(root, 'code', name)
  for (const [path, body] of Object.entries(files)) write(join(dir, path), body)
  git(dir, 'init', '-q', '-b', 'main')
  git(dir, 'add', '-A')
  git(dir, 'commit', '-q', '-m', 'Initial commit')
  for (const [path, body] of Object.entries(changes)) write(join(dir, path), body)
  return dir
}

const OLD_HOOK = `import { useMemo, useState } from 'react'
import type { Invoice } from '../types'

export function useInvoiceFilters(invoices: Invoice[]) {
  const [status, setStatus] = useState('all')
  const [query, setQuery] = useState('')

  const visible = useMemo(() => {
    let list = invoices
    if (status !== 'all') list = list.filter((i) => i.status === status)
    if (query) list = list.filter((i) => i.customer.toLowerCase().includes(query.toLowerCase()))
    return list
  }, [invoices, status, query])

  return { status, setStatus, query, setQuery, visible }
}
`

const NEW_HOOK = `import { useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import type { Invoice, InvoiceStatus } from '../types'

const STATUSES: InvoiceStatus[] = ['draft', 'open', 'paid', 'overdue']

export function useInvoiceFilters(invoices: Invoice[]) {
  const [params, setParams] = useSearchParams()
  const status = STATUSES.find((s) => s === params.get('status')) ?? 'all'
  const query = params.get('q')?.trim() ?? ''

  const visible = useMemo(() => {
    const needle = query.toLowerCase()
    return invoices.filter((i) => (status === 'all' || i.status === status) && (!needle || i.customer.toLowerCase().includes(needle)))
  }, [invoices, status, query])

  const update = (key: 'status' | 'q', value: string) =>
    setParams((p) => {
      if (value && value !== 'all') p.set(key, value)
      else p.delete(key)
      return p
    })

  return { status, query, visible, setStatus: (v: string) => update('status', v), setQuery: (v: string) => update('q', v) }
}
`

const OLD_TEST = `import { renderHook } from '@testing-library/react'
import { useInvoiceFilters } from './useInvoiceFilters'

test('shows every invoice by default', () => {
  const { result } = renderHook(() => useInvoiceFilters([]))
  expect(result.current.visible).toEqual([])
})
`

const NEW_TEST = `import { renderHook } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { useInvoiceFilters } from './useInvoiceFilters'

const wrap = (url: string) => ({ wrapper: ({ children }) => <MemoryRouter initialEntries={[url]}>{children}</MemoryRouter> })
const invoices = [
  { id: '1', customer: 'Acme', status: 'paid' },
  { id: '2', customer: 'Globex', status: 'overdue' }
]

test('shows every invoice by default', () => {
  const { result } = renderHook(() => useInvoiceFilters(invoices), wrap('/invoices'))
  expect(result.current.visible).toHaveLength(2)
})

test('reads the filters from the URL', () => {
  const { result } = renderHook(() => useInvoiceFilters(invoices), wrap('/invoices?status=overdue&q=glo'))
  expect(result.current.visible.map((i) => i.id)).toEqual(['2'])
})
`

const TYPES_OLD = `export type Invoice = { id: string; customer: string; status: string }
`
const TYPES_NEW = `export type InvoiceStatus = 'draft' | 'open' | 'paid' | 'overdue'

export type Invoice = { id: string; customer: string; status: InvoiceStatus }
`

function at(nowMs, minutesAgo, seconds = 0) {
  return new Date(nowMs - minutesAgo * 60_000 + seconds * 1000).toISOString()
}

function transcript({ id, cwd, branch, title, startMin, nowMs, turns, pr, extra = [] }) {
  const lines = []
  let n = 0
  const base = (min, sec) => ({ sessionId: id, cwd, gitBranch: branch, entrypoint: 'cli', version: '2.1.0', permissionMode: 'default', timestamp: at(nowMs, min, sec) })
  lines.push({ type: 'ai-title', aiTitle: title, sessionId: id })
  let min = startMin
  for (const t of turns) {
    min = t.min ?? min
    if (t.user) lines.push({ ...base(min, 0), type: 'user', message: { role: 'user', content: t.user } })
    let sec = 5
    for (const step of t.steps ?? []) {
      n += 1
      const usage = { input_tokens: step.input ?? 4000, output_tokens: step.output ?? 900, cache_read_input_tokens: step.cache ?? 180_000, cache_creation_input_tokens: step.create ?? 6000 }
      const msgId = `msg_${id.slice(0, 8)}_${n}`
      if (step.text) {
        lines.push({ ...base(min, sec), type: 'assistant', ...(step.apiError ? { isApiErrorMessage: true } : {}), message: { id: msgId, model: MODEL, role: 'assistant', content: [{ type: 'text', text: step.text }], stop_reason: step.end ? 'end_turn' : null, usage } })
      } else if (step.tool) {
        const toolId = `toolu_${id.slice(0, 6)}_${n}`
        lines.push({ ...base(min, sec), type: 'assistant', message: { id: msgId, model: MODEL, role: 'assistant', content: [{ type: 'tool_use', id: toolId, name: step.tool, input: step.input_ }], stop_reason: 'tool_use', usage } })
        if (step.result !== undefined) lines.push({ ...base(min, sec + 3), type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolId, content: step.result, ...(step.isError ? { is_error: true } : {}) }] } })
      }
      sec += 9
    }
  }
  if (pr) lines.push({ type: 'pr-link', sessionId: id, prNumber: pr.number, prUrl: pr.url, timestamp: at(nowMs, min, 50) })
  return `${[...lines, ...extra].map((l) => JSON.stringify(l)).join('\n')}\n`
}

export function buildDemoHome(root, nowMs = Date.now(), livePid = process.pid) {
  const web = repo(
    root,
    'web',
    {
      'package.json': '{ "name": "web", "private": true }',
      'CLAUDE.md': '# web\n\nNext.js storefront. Run `pnpm test` before you hand anything over.\n',
      'src/hooks/useInvoiceFilters.ts': OLD_HOOK,
      'src/hooks/useInvoiceFilters.test.tsx': OLD_TEST,
      'src/types.ts': TYPES_OLD
    },
    { 'src/hooks/useInvoiceFilters.ts': NEW_HOOK, 'src/hooks/useInvoiceFilters.test.tsx': NEW_TEST, 'src/types.ts': TYPES_NEW }
  )
  const checkout = repo(root, 'checkout-service', { 'package.json': '{ "name": "checkout-service" }', 'CLAUDE.md': '# checkout-service\n\nPayments API. Every write must be idempotent.\n', 'src/webhooks/deliver.ts': 'export async function deliver() {}\n' }, {})
  const infra = repo(root, 'infra', { 'main.tf': 'terraform {}\n' }, {})
  const notifications = repo(root, 'notifications', { 'package.json': '{ "name": "notifications" }' }, {})

  const projects = join(root, '.claude', 'projects')
  const save = (cwd, id, body) => write(join(projects, cwd.replace(/[^a-zA-Z0-9]/g, '-'), `${id}.jsonl`), body)

  const refactor = '7f3c2a10-1b2c-4d5e-8f90-a1b2c3d4e5f6'
  save(
    web,
    refactor,
    transcript({
      id: refactor,
      cwd: web,
      branch: 'refactor/WEB-902-invoice-filters',
      title: 'Refactor useInvoiceFilters hook',
      startMin: 26,
      nowMs,
      pr: { number: 1187, url: 'https://github.com/acme/web/pull/1187' },
      turns: [
        {
          user: 'The invoice filters reset when you reload the page. Keep status and search in the URL so links can be shared, and type the status properly.',
          steps: [
            { text: 'I will read the hook and its test first, then move the two filters into the query string.' },
            { tool: 'Read', input_: { file_path: `${web}/src/hooks/useInvoiceFilters.ts` }, result: OLD_HOOK },
            { tool: 'Grep', input_: { pattern: 'useInvoiceFilters', path: `${web}/src` }, result: 'src/hooks/useInvoiceFilters.ts\nsrc/hooks/useInvoiceFilters.test.tsx\nsrc/pages/Invoices.tsx' },
            { tool: 'Edit', input_: { file_path: `${web}/src/types.ts`, old_string: TYPES_OLD.trim(), new_string: TYPES_NEW.trim() }, result: 'The file has been updated.' },
            { tool: 'Write', input_: { file_path: `${web}/src/hooks/useInvoiceFilters.ts`, content: NEW_HOOK }, result: 'The file has been updated.' },
            { tool: 'Write', input_: { file_path: `${web}/src/hooks/useInvoiceFilters.test.tsx`, content: NEW_TEST }, result: 'The file has been updated.' },
            { tool: 'Bash', input_: { command: 'pnpm vitest run src/hooks/useInvoiceFilters.test.tsx', description: 'Run the hook tests' }, result: ' ✓ src/hooks/useInvoiceFilters.test.tsx (2 tests) 41ms\n\n Test Files  1 passed (1)\n      Tests  2 passed (2)' },
            {
              text: 'Done. Status and search now live in the URL (`?status=overdue&q=glo`), so a reload or a shared link keeps them. `InvoiceStatus` is a union type now, and an unknown status in the URL falls back to **all**.\n\nTwo tests cover the default view and reading the filters from the URL. Both pass.',
              end: true,
              cache: 412_000
            }
          ]
        }
      ]
    })
  )

  const retry = '2a9d4e11-7c3b-4f2a-9e10-b2c3d4e5f6a7'
  save(
    checkout,
    retry,
    transcript({
      id: retry,
      cwd: checkout,
      branch: 'feat/PAY-1284-webhook-retries',
      title: 'Retry logic for failed webhook deliveries',
      startMin: 5,
      nowMs,
      pr: { number: 412, url: 'https://github.com/acme/checkout-service/pull/412' },
      turns: [
        {
          user: 'PAY-1284: failed webhook deliveries are dropped. Retry them with exponential backoff, at most 5 attempts, and keep a record of each attempt.',
          steps: [
            { tool: 'Read', input_: { file_path: `${checkout}/src/webhooks/deliver.ts` }, result: 'export async function deliver() {}' },
            { tool: 'Edit', input_: { file_path: `${checkout}/src/webhooks/deliver.ts`, old_string: 'export async function deliver() {}', new_string: 'export async function deliver(event, attempt = 1) {\n  // retry with backoff\n}' }, result: 'The file has been updated.' },
            { text: 'The retry loop is in place. It needs a table for the attempts, so I will add a migration.' },
            { tool: 'Bash', input_: { command: 'pnpm prisma migrate dev --name add_webhook_attempts', description: 'Create the webhook_attempts migration' } }
          ]
        }
      ]
    })
  )

  const flaky = '5b8e7f22-3d4c-4e5f-a6b7-c3d4e5f6a7b8'
  save(
    web,
    flaky,
    transcript({
      id: flaky,
      cwd: web,
      branch: 'fix/WEB-877-cart-snapshot',
      title: 'Fix flaky CartSummary snapshot tests',
      startMin: 2,
      nowMs,
      turns: [
        {
          user: 'CartSummary snapshot tests fail about one run in five on CI. Find out why and fix it.',
          steps: [
            { text: 'The snapshot includes a formatted date, so it depends on the time zone of the runner. I will pin the time zone and the clock in the test.' },
            { tool: 'Bash', input_: { command: 'pnpm vitest run --repeat 14 src/components/CartSummary.test.tsx', description: 'Run the snapshot test 14 times' } }
          ]
        }
      ]
    })
  )
  write(join(root, '.claude', 'sessions', `${flaky}.json`), JSON.stringify({ sessionId: flaky, status: 'busy', pid: livePid }))

  const terraform = '9c1f8a33-4e5d-4f6a-b7c8-d4e5f6a7b8c9'
  save(
    infra,
    terraform,
    transcript({
      id: terraform,
      cwd: infra,
      branch: 'feat/OPS-233-orders-replica',
      title: 'Terraform: add read replica for orders DB',
      startMin: 52,
      nowMs,
      turns: [
        {
          user: 'OPS-233: add a read replica for the orders database in eu-west-1 and point the reporting service at it.',
          steps: [
            { tool: 'Bash', input_: { command: 'terraform plan -out=replica.tfplan', description: 'Plan the replica' }, result: 'Error: error configuring Terraform AWS Provider: no valid credential sources found', isError: true },
            { text: 'API Error: terraform plan exited with code 1. AWS credentials expired, run `aws sso login` and ask me to continue.', apiError: true }
          ]
        }
      ]
    })
  )

  const done = [
    { id: '1d2e3f44-5a6b-4c7d-8e9f-e5f6a7b8c9d0', cwd: web, branch: 'main', title: 'Research: Stripe Payment Element vs Checkout', min: 70, user: 'Compare Stripe Payment Element with Stripe Checkout for our storefront and recommend one.', answer: 'Payment Element fits better: it keeps customers on our page and supports the saved cards we already store. Checkout is faster to ship but sends people to a Stripe page. I wrote a one-page comparison with the trade-offs.' },
    { id: '3f4a5b55-6c7d-4e8f-9a0b-f6a7b8c9d0e1', cwd: checkout, branch: 'review/409', title: 'Review PR #409 — idempotency keys', min: 130, pr: 409, user: 'Review PR #409, the idempotency keys change.', answer: 'Requested changes: a replayed POST can create a second charge when the first request is still running. The key is stored after the charge, it should be stored before.' },
    { id: '4a5b6c66-7d8e-4f9a-0b1c-a7b8c9d0e1f2', cwd: notifications, branch: 'feat/NOT-58-turkish-locale', title: 'Add Turkish locale to email templates', min: 26 * 60, pr: 88, user: 'NOT-58: add Turkish to the email templates.', answer: '12 templates translated and checked against the copy deck. Pull request #88 is open.' },
    { id: '5b6c7d77-8e9f-4a0b-1c2d-b8c9d0e1f2a3', cwd: web, branch: 'chore/WEB-899-next-15-2', title: 'Bump Next.js to 15.2 and fix type errors', min: 29 * 60, pr: 1179, user: 'WEB-899: upgrade Next.js to 15.2.', answer: 'Upgraded, fixed 23 type errors, CI is green.' },
    { id: '6c7d8e88-9f0a-4b1c-2d3e-c9d0e1f2a3b4', cwd: checkout, branch: 'main', title: 'Explain the refund flow', min: 3 * 24 * 60, user: 'How does a refund move through the checkout service?', answer: 'A refund starts in the admin API, is queued, and the worker calls Stripe and writes the ledger entry in one transaction.' },
    { id: '7d8e9f99-0a1b-4c2d-3e4f-d0e1f2a3b4c5', cwd: infra, branch: 'main', title: 'Rotate the staging database password', min: 4 * 24 * 60, user: 'Rotate the staging database password and update the secret.', answer: 'Rotated, the secret is updated, and the services restarted without errors.' },
    { id: '8e9fa0aa-1b2c-4d3e-4f5a-e1f2a3b4c5d6', cwd: web, branch: 'fix/WEB-861-dark-mode', title: 'Dark mode contrast on the checkout page', min: 5 * 24 * 60 + 200, user: 'The checkout page fails contrast checks in dark mode.', answer: 'Raised the muted text and border colours to reach 4.5:1. Every checked element passes now.' }
  ]
  for (const d of done) {
    const repoName = d.cwd.split('/').pop()
    save(
      d.cwd,
      d.id,
      transcript({
        id: d.id,
        cwd: d.cwd,
        branch: d.branch,
        title: d.title,
        startMin: d.min,
        nowMs,
        pr: d.pr ? { number: d.pr, url: `https://github.com/acme/${repoName}/pull/${d.pr}` } : undefined,
        turns: [
          { user: d.user, steps: [{ tool: 'Read', input_: { file_path: `${d.cwd}/README.md` }, result: '' }, { text: d.answer, end: true, output: 2400, cache: 240_000 }] }
        ]
      })
    )
  }

  const kokpit = join(root, 'Kokpit')
  write(join(kokpit, 'CLAUDE.md'), `# Team assistant

Rules every session follows, in any repository.

## How we work
- Read the code before changing it. Say what you verified and what you assume.
- Keep the change to what the task asks. Note anything else you see separately.
- Run the tests that cover your change before you say it works.

## Git
- Never commit or push unless I ask with those words.
- Branch names start with the ticket key: \`feat/PAY-1284-webhook-retries\`.

## Writing
- Pull request titles and commit messages in English, starting with the ticket key.
- Lead with the result, then the reason. No filler.
`)
  write(join(kokpit, 'skills', 'release-notes', 'SKILL.md'), `---
name: release-notes
description: Write release notes from the merged pull requests since the last tag. Use when someone asks for release notes or a changelog.
---

# Release notes

1. List the pull requests merged since the last tag.
2. Group them into Added, Changed and Fixed.
3. Write one line per change, for users, not for engineers.

See \`references/style.md\` for the tone.
`)
  write(join(kokpit, 'skills', 'release-notes', 'references', 'style.md'), '# Style\n\nShort lines, present tense, no ticket keys.\n')
  write(join(kokpit, 'skills', 'incident-summary', 'SKILL.md'), `---
name: incident-summary
description: Summarise an incident from the alert, the logs and the Slack thread into a short status update.
---

# Incident summary

Start with impact and status, then the cause if it is known, then the next step and who owns it.
`)
  write(join(kokpit, 'skills', 'pr-review', 'SKILL.md'), `---
name: pr-review
description: Review a pull request for correctness, tests and the acceptance criteria of its ticket.
---

# PR review

Lead with blocking findings. Every blocking finding cites the line and the reason.
`)
  write(join(kokpit, 'agents', 'test-writer.md'), `---
name: test-writer
description: Writes focused unit tests for a changed function, following the repository's test conventions.
tools: Read, Grep, Glob, Edit, Bash
---

You write the smallest set of tests that pins the changed behaviour. Run them and report the result.
`)
  write(join(kokpit, 'agents', 'migration-checker.md'), `---
name: migration-checker
description: Checks a database migration for locking, backfill and rollback risks before it ships.
tools: Read, Grep, Bash
---

Report each risk with the statement that causes it and a safer alternative.
`)
  write(join(kokpit, 'commands', 'standup.md'), `---
description: Draft today's standup from yesterday's sessions and pull requests
---

Summarise what I did yesterday, what I do today and what blocks me, in at most six lines.
`)
  write(join(kokpit, 'commands', 'review.md'), `---
description: Review a pull request
argument-hint: <pr-url>
---

Review the pull request at $ARGUMENTS with the pr-review skill.
`)
  write(join(kokpit, 'hooks', 'hooks.json'), JSON.stringify({ hooks: { PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: '~/Kokpit/hooks/block-force-push.sh' }] }], Stop: [{ hooks: [{ type: 'command', command: '~/Kokpit/hooks/notify.sh' }] }] } }, null, 2))
  write(join(kokpit, 'hooks', 'block-force-push.sh'), '#!/bin/sh\ngrep -q -- "--force" && { echo "Force push is blocked" >&2; exit 2; }\nexit 0\n')
  write(join(kokpit, 'hooks', 'notify.sh'), '#!/bin/sh\nosascript -e \'display notification "Claude is done" with title "Kokpit"\'\n')
  write(join(kokpit, '.mcp.json'), JSON.stringify({ mcpServers: { github: { type: 'http', url: 'https://api.githubcopilot.com/mcp/' }, linear: { type: 'http', url: 'https://mcp.linear.app/mcp' }, postgres: { command: 'npx', args: ['-y', '@modelcontextprotocol/server-postgres', 'postgresql://localhost/orders'] } } }, null, 2))
  write(join(kokpit, 'memory', 'MEMORY.md'), '- [Test command](test-command.md) — web runs tests with pnpm vitest, not npm test\n- [Deploy freeze](deploy-freeze.md) — no production deploys on Fridays after 15:00\n- [Staging data](staging-data.md) — staging is reset every Monday at 06:00\n')
  write(join(kokpit, 'memory', 'test-command.md'), '---\nname: test-command\ndescription: web runs tests with pnpm vitest\n---\n\nIn the web repo, run tests with `pnpm vitest run`. `npm test` starts the watcher and never exits.\n')
  write(join(kokpit, 'memory', 'deploy-freeze.md'), '---\nname: deploy-freeze\ndescription: No production deploys on Fridays after 15:00\n---\n\nNo production deploys on Fridays after 15:00 local time. Staging is fine.\n')
  write(join(kokpit, 'memory', 'staging-data.md'), '---\nname: staging-data\ndescription: Staging is reset every Monday\n---\n\nStaging data is reset every Monday at 06:00. Do not rely on rows created before that.\n')
  write(join(root, '.claude', 'CLAUDE.md'), '# Global rules\n\nReply in English. Keep answers short.\n')

  return { web, checkout, infra, notifications, kokpit, sessions: { refactor, retry, flaky, terraform } }
}
