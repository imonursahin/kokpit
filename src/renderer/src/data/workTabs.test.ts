import { expect, test } from 'vitest'
import { isWorkPage, lastWorkPage, visibleWorkTabs } from './workTabs'

test('only connected services get a tab, plus the page that is open', () => {
  expect(visibleWorkTabs({ jiraConnected: true, calendar: true }).map((t) => t.id)).toEqual(['jira', 'calendar'])
  expect(visibleWorkTabs({}).map((t) => t.id)).toEqual([])
  expect(visibleWorkTabs({}, 'prs').map((t) => t.id)).toEqual(['prs'])
})

test('the remembered tab is used only while it is still visible', () => {
  const v = visibleWorkTabs({ jiraConnected: true, githubConnected: true })
  expect(lastWorkPage('prs', v)).toBe('prs')
  expect(lastWorkPage('calendar', v)).toBe('jira')
  expect(lastWorkPage(null, v)).toBe('jira')
  expect(lastWorkPage('jira', [])).toBeNull()
})

test('work pages are exactly Jira, Pull requests and Calendar', () => {
  expect(['jira', 'prs', 'calendar'].every((p) => isWorkPage(p as never))).toBe(true)
  expect(isWorkPage('sessions')).toBe(false)
  expect(isWorkPage('skills')).toBe(false)
})
