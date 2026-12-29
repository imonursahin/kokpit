const JIRA_SITE = 'acme.atlassian.net'

function iso(nowMs, minutes) {
  return new Date(nowMs + minutes * 60_000).toISOString()
}

function at(nowMs, dayOffset, hour, minute = 0) {
  const d = new Date(nowMs)
  d.setDate(d.getDate() + dayOffset)
  d.setHours(hour, minute, 0, 0)
  return d.toISOString()
}

const issue = (key, title, status, statusCategory, priority, points, updated, description) => ({
  key,
  title,
  status,
  statusCategory,
  priority,
  sprint: 'Sprint 42',
  reporter: 'Priya Shah',
  points,
  updated,
  description,
  url: `https://${JIRA_SITE}/browse/${key}`
})

const pr = (nowMs, number, repo, title, branch, state, checks, reviews, author, updatedMin) => ({
  number,
  repo: `acme/${repo}`,
  title,
  url: `https://github.com/acme/${repo}/pull/${number}`,
  branch,
  base: 'main',
  state,
  checks,
  reviews,
  author,
  updatedAt: iso(nowMs, -updatedMin)
})

const green = (total) => ({ total, passed: total, failed: 0, pending: 0, failedNames: [] })

export function demoData(nowMs, info) {
  const issues = [
    issue('PAY-1284', 'Retry failed webhook deliveries with backoff', 'In Progress', 'indeterminate', 'High', 5, '5 minutes ago', 'Failed webhook deliveries are dropped today. Retry them with exponential backoff, at most 5 attempts, and keep a record of each attempt.\n\nAcceptance criteria\n- A failed delivery is retried after 1, 2, 4, 8 and 16 minutes\n- Every attempt is stored with its status code\n- After the fifth failure the event is marked dead and shows in the admin'),
    issue('WEB-902', 'Keep invoice filters in the URL', 'In Review', 'indeterminate', 'Medium', 3, '12 minutes ago', 'Invoice filters reset on reload. Keep status and search in the query string so a link can be shared.'),
    issue('WEB-877', 'CartSummary snapshot test is flaky on CI', 'In Progress', 'indeterminate', 'Medium', 2, '3 minutes ago', 'Fails about one run in five on CI.'),
    issue('OPS-233', 'Read replica for the orders database', 'To Do', 'new', 'High', 5, '48 minutes ago', 'Add a read replica in eu-west-1 and point the reporting service at it.'),
    issue('PAY-1290', 'Show the last four card digits on receipts', 'To Do', 'new', 'Low', 1, '2 days ago', 'Receipts should show the card brand and the last four digits.'),
    issue('WEB-910', 'Evaluate Stripe Payment Element', 'Done', 'done', 'Medium', 3, '1 hour ago', 'Compare Payment Element and Checkout and recommend one.'),
    issue('NOT-58', 'Turkish locale for email templates', 'In Review', 'indeterminate', 'Medium', 3, 'yesterday', 'Translate the 12 transactional email templates.'),
    issue('WEB-899', 'Upgrade Next.js to 15.2', 'Done', 'done', 'Low', 2, 'yesterday', 'Upgrade and fix the type errors.')
  ]
  const prs = {
    'PAY-1284': [pr(nowMs, 412, 'checkout-service', 'PAY-1284 | Retry failed webhook deliveries', 'feat/PAY-1284-webhook-retries', 'Draft', { total: 9, passed: 7, failed: 0, pending: 2, failedNames: [] }, { approved: 0, changesRequested: 0 }, 'alex-morgan', 6)],
    'WEB-902': [pr(nowMs, 1187, 'web', 'WEB-902 | Keep invoice filters in the URL', 'refactor/WEB-902-invoice-filters', 'Open', green(14), { approved: 1, changesRequested: 0 }, 'alex-morgan', 12)],
    'NOT-58': [pr(nowMs, 88, 'notifications', 'NOT-58 | Turkish locale for email templates', 'feat/NOT-58-turkish-locale', 'Open', green(6), { approved: 2, changesRequested: 0 }, 'alex-morgan', 26 * 60)],
    'WEB-899': [pr(nowMs, 1179, 'web', 'WEB-899 | Upgrade Next.js to 15.2', 'chore/WEB-899-next-15-2', 'Merged', green(14), { approved: 2, changesRequested: 0 }, 'alex-morgan', 28 * 60)]
  }
  const mine = [
    prs['PAY-1284'][0],
    prs['WEB-902'][0],
    pr(nowMs, 1192, 'web', 'WEB-905 | Lazy load the order history table', 'feat/WEB-905-lazy-history', 'Open', { total: 14, passed: 12, failed: 2, pending: 0, failedNames: ['e2e (chromium)', 'lighthouse'] }, { approved: 0, changesRequested: 0 }, 'alex-morgan', 40),
    prs['NOT-58'][0],
    pr(nowMs, 415, 'checkout-service', 'PAY-1290 | Card digits on receipts', 'feat/PAY-1290-receipt-digits', 'Open', green(9), { approved: 0, changesRequested: 1 }, 'alex-morgan', 3 * 60)
  ]
  const reviews = [
    pr(nowMs, 409, 'checkout-service', 'PAY-1277 | Idempotency keys for charges', 'feat/PAY-1277-idempotency', 'Open', green(9), { approved: 0, changesRequested: 1 }, 'sam-lee', 90),
    pr(nowMs, 233, 'infra', 'OPS-229 | Tighten the staging security groups', 'chore/OPS-229-staging-sg', 'Open', { total: 4, passed: 3, failed: 0, pending: 1, failedNames: [] }, { approved: 0, changesRequested: 0 }, 'jordan-kim', 25)
  ]
  const day = (offset) => [
    { id: `standup-${offset}`, title: 'Payments standup', start: at(nowMs, offset, 9, 30), end: at(nowMs, offset, 9, 45), allDay: false, meetUrl: 'https://meet.google.com/abc-defg-hij', url: '', location: '', response: 'accepted' },
    { id: `review-${offset}`, title: 'Checkout design review', start: at(nowMs, offset, 11, 0), end: at(nowMs, offset, 12, 0), allDay: false, meetUrl: 'https://meet.google.com/klm-nopq-rst', url: '', location: '', response: 'accepted' },
    { id: `lunch-${offset}`, title: 'Lunch with the platform team', start: at(nowMs, offset, 12, 30), end: at(nowMs, offset, 13, 30), allDay: false, meetUrl: '', url: '', location: 'Kitchen', response: 'tentative' },
    { id: `incident-${offset}`, title: 'Incident review: webhook outage', start: at(nowMs, offset, 15, 0), end: at(nowMs, offset, 15, 45), allDay: false, meetUrl: 'https://zoom.us/j/123456789', url: '', location: '', response: 'accepted' },
    { id: `oneone-${offset}`, title: '1:1 with Priya', start: at(nowMs, offset, 16, 30), end: at(nowMs, offset, 17, 0), allDay: false, meetUrl: 'https://meet.google.com/uvw-xyza-bcd', url: '', location: '', response: 'accepted' }
  ]
  const now = new Date(nowMs)
  const live = { id: 'live', title: 'Sprint 42 planning', start: iso(nowMs, -20), end: iso(nowMs, 25), allDay: false, meetUrl: 'https://meet.google.com/efg-hijk-lmn', url: '', location: '', response: 'accepted' }
  const events = (range, offset = 0) => {
    if (range === 'week') {
      const monday = (now.getDay() + 6) % 7
      return Array.from({ length: 5 }, (_, i) => i - monday + offset * 7).flatMap((d) => (d === 0 ? [...day(0), live] : day(d)))
    }
    return offset === 0 ? [...day(0), live].sort((a, b) => a.start.localeCompare(b.start)) : day(offset)
  }
  const plan = {
    available: true,
    plan: 'max',
    windows: [
      { id: 'five_hour', label: 'Current session (5 hours)', utilization: 34, resetsAt: iso(nowMs, 128) },
      { id: 'seven_day', label: 'Weekly · all models', utilization: 41, resetsAt: iso(nowMs, 3 * 24 * 60 + 300) },
      { id: 'model:Fable', label: 'Weekly · Fable', utilization: 12, resetsAt: iso(nowMs, 3 * 24 * 60 + 300) }
    ]
  }
  const connections = [
    { id: 'github', status: 'connected', account: 'alex-morgan', site: 'github.com', org: 'acme', projects: [], lastSync: 'just now', warning: '' },
    { id: 'jira', status: 'connected', account: 'alex@acme.com', site: JIRA_SITE, org: '', projects: ['PAY', 'WEB', 'OPS', 'NOT'], lastSync: '2 minutes ago', warning: '' },
    { id: 'google', status: 'connected', account: 'alex@acme.com', site: 'calendar.google.com', org: '', projects: [], lastSync: '5 minutes ago', warning: '' }
  ]
  const checks = [
    ['claude', 'Claude Code', '2.1.0 (bundled)'],
    ['login', 'Claude login', 'Max plan · alex@acme.com'],
    ['remote', 'Remote Control', 'Available'],
    ['git', 'git', '2.47.1'],
    ['node', 'node', '22.12.0'],
    ['python', 'python3', '3.12.8'],
    ['connections', 'Connections', 'GitHub, Jira and Google Calendar connected']
  ].map(([id, label, value]) => ({ id, label, status: 'ok', value, detail: '' }))
  const mcp = [
    { name: 'github', status: 'connected', scope: 'user', source: 'user', error: '', target: 'https://api.githubcopilot.com/mcp/', transport: 'http', tools: 38, version: '1.4.0', removable: true, canLogin: true, toolNames: ['create_pull_request', 'get_issue', 'list_commits', 'search_code'] },
    { name: 'linear', status: 'needs-auth', scope: 'user', source: 'user', error: '', target: 'https://mcp.linear.app/mcp', transport: 'http', tools: 0, version: '', removable: true, canLogin: true, toolNames: [] },
    { name: 'postgres', status: 'connected', scope: 'project', source: 'project', error: '', target: 'npx -y @modelcontextprotocol/server-postgres', transport: 'stdio', tools: 3, version: '0.6.2', removable: true, canLogin: false, toolNames: ['query', 'list_tables', 'describe_table'] },
    { name: 'sentry', status: 'failed', scope: 'user', source: 'user', error: 'Connection refused', target: 'https://mcp.sentry.dev/mcp', transport: 'http', tools: 0, version: '', removable: true, canLogin: true, toolNames: [] }
  ]
  const install = (version, days) => [{ scope: 'user', enabled: true, projectPath: '', version, lastUpdated: iso(nowMs, -days * 24 * 60) }]
  const plugins = [
    { id: 'code-review@claude-plugins', name: 'code-review', marketplace: 'claude-plugins', installs: install('1.6.0', 3) },
    { id: 'commit-commands@claude-plugins', name: 'commit-commands', marketplace: 'claude-plugins', installs: install('1.2.1', 12) },
    { id: 'frontend-design@claude-plugins', name: 'frontend-design', marketplace: 'claude-plugins', installs: install('0.9.0', 20) },
    { id: 'release-tools@acme-tools', name: 'release-tools', marketplace: 'acme-tools', installs: [{ scope: 'user', enabled: false, projectPath: '', version: '0.3.0', lastUpdated: iso(nowMs, -40 * 24 * 60) }] }
  ]
  const available = [
    { id: 'security-guidance@claude-plugins', name: 'security-guidance', description: 'Warns about risky patterns while Claude edits code', marketplace: 'claude-plugins', version: '1.0.2' },
    { id: 'pr-review-toolkit@claude-plugins', name: 'pr-review-toolkit', description: 'Specialised review agents for tests, types and error handling', marketplace: 'claude-plugins', version: '2.1.0' },
    { id: 'feature-dev@claude-plugins', name: 'feature-dev', description: 'A guided workflow from exploration to a reviewed change', marketplace: 'claude-plugins', version: '1.3.0' },
    { id: 'incident-kit@acme-tools', name: 'incident-kit', description: 'Runbooks and status update templates for on-call', marketplace: 'acme-tools', version: '0.5.1' }
  ]
  const marketplaces = [
    { name: 'claude-plugins', source: 'github', location: 'anthropics/claude-plugins' },
    { name: 'acme-tools', source: 'github', location: 'acme/claude-tools' }
  ]
  const traySession = (id, title, sub, status) => ({ id, title, sub, status })
  const tray = {
    waiting: [traySession(info.sessions.retry, 'Retry logic for failed webhook deliveries', 'Wants to run pnpm prisma migrate dev', 'waiting')],
    running: [traySession(info.sessions.flaky, 'Fix flaky CartSummary snapshot tests', 'Running pnpm vitest run --repeat 14', 'running')],
    unread: [traySession(info.sessions.refactor, 'Refactor useInvoiceFilters hook', 'Status and search now live in the URL', 'done')],
    usage: plan,
    usageAt: new Date(nowMs).toISOString(),
    meetings: events('day').filter((e) => e.end > new Date(nowMs).toISOString())
  }
  const untilAt = (iso) => (new Date(iso).getTime() - nowMs) / 60_000
  const nextDay = (days, hour) => {
    for (let offset = 0; offset <= 7; offset++) {
      const at = new Date(nowMs)
      at.setDate(at.getDate() + offset)
      at.setHours(hour, 0, 0, 0)
      if (days.includes(at.getDay()) && at.getTime() > nowMs) return untilAt(at.toISOString())
    }
    return null
  }
  const run = (scheduleId, minutes, extra = {}) => ({ scheduleId, at: iso(nowMs, -minutes), sessionId: `00000000-0000-4000-8000-${String(minutes).padStart(12, '0')}`, ...extra })
  const schedule = (id, name, prompt, cwd, repeat, extra, runs, nextMin) => ({ id, name, prompt, cwd, repeat, enabled: true, reuse: false, updatedAt: iso(nowMs, -7 * 24 * 60), runs, nextAt: nextMin === null ? null : iso(nowMs, nextMin), running: false, ...extra })
  const schedules = [
    schedule('pr-reviews', 'Review requests', 'Review this pull request with the review skill. Post the review and approve it when nothing blocks, request changes when something does.', info.kokpit ?? info.web, { kind: 'every', seconds: 60 }, { check: { kind: 'command', command: "gh search prs --review-requested=@me --state=open --json url -q '.[].url'" }, lastCheck: { at: iso(nowMs, -0.4), found: 2, fresh: 0 } }, [run('pr-reviews', 18, { item: 'https://github.com/acme/web/pull/1192' }), run('pr-reviews', 95, { item: 'https://github.com/acme/checkout-service/pull/415' })], 0.6),
    schedule('alerts', 'Alert triage', 'Find the cause of this alert from the logs and metrics and write a short summary with the next step. Do not change anything.', info.infra, { kind: 'every', seconds: 300 }, { check: { kind: 'claude', prompt: 'List the alerts firing now in production, one per line with the alert name and its target.' }, lastCheck: { at: iso(nowMs, -3), found: 1, fresh: 1 } }, [run('alerts', 3, { item: 'HighErrorRate@checkout-api 5xx above 2% for 10 minutes' })], 2),
    schedule('sentry', 'Morning Sentry summary', 'Check new Sentry errors since yesterday and summarize the top 3 with their likely cause. Do not change any code.', info.checkout, { kind: 'days', days: [1, 2, 3, 4, 5], time: '09:00' }, { reuse: true }, [run('sentry', 6 * 60)], nextDay([1, 2, 3, 4, 5], 9)),
    { ...schedule('deps', 'Weekly dependency check', 'List outdated dependencies and open a draft pull request for the safe minor updates.', info.web, { kind: 'days', days: [1], time: '10:00' }, {}, [], null), enabled: false }
  ]
  const byKey = (key) => issues.find((i) => i.key === key) ?? null
  const status = { current: '0.1.60', checkedAt: new Date(nowMs).toISOString(), hasUpdate: false, canUpdate: true }
  return {
    'integrations:status': () => connections,
    'jira:issues': () => issues,
    'jira:issue': (key) => byKey(key),
    'github:prs': (key) => prs[key] ?? [],
    'github:prsByUrl': (urls) => [...mine, ...reviews].filter((p) => Array.isArray(urls) && urls.includes(p.url)),
    'github:mine': () => ({ mine, reviews, fetchedAt: new Date(nowMs).toISOString() }),
    'github:counts': () => ({ mine: mine.length, reviews: reviews.length }),
    'calendar:events': (range, offset) => events(range, typeof offset === 'number' ? offset : 0),
    'app:planUsage': () => plan,
    'tray:refreshUsage': () => plan,
    'tray:getState': () => tray,
    'app:doctor': () => checks,
    'app:user': () => ({ name: 'Alex Morgan', email: 'alex@acme.com' }),
    'update:get': () => status,
    'update:check': () => status,
    'mcp:status': () => mcp,
    'mcp:desktopServers': () => [],
    'plugins:list': () => plugins,
    'plugins:available': () => available,
    'plugins:marketplaces': () => marketplaces,
    'plugins:updates': () => ({ checkedAt: new Date(nowMs).toISOString(), refreshError: '', items: plugins.map((p) => ({ id: p.id, scope: 'user', projectPath: '', state: p.name === 'code-review' ? 'outdated' : 'current', installed: p.installs[0].version, latest: p.name === 'code-review' ? '1.7.0' : p.installs[0].version })) }),
    'plugins:details': () => null,
    'plugins:options': () => [],
    'runner:models': () => [],
    'runner:commands': () => [],
    'remote:list': () => [],
    'schedules:list': () => schedules
  }
}
