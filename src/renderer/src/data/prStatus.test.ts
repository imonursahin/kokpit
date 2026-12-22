import { expect, test } from 'vitest'
import type { PullRequestInfo } from '@shared/integrations'
import { filterPrs, prStatus, sortPrs } from './prStatus'

const pr = (number: number, extra: Omit<Partial<PullRequestInfo>, 'checks' | 'reviews'> & { checks?: Partial<PullRequestInfo['checks']>; reviews?: Partial<PullRequestInfo['reviews']> } = {}): PullRequestInfo => ({
  number,
  repo: 'acme/web',
  title: `PR ${number}`,
  url: `https://x/${number}`,
  branch: `feature/PA-${number}`,
  base: 'develop',
  state: 'Open',
  author: 'onur',
  updatedAt: '',
  ...extra,
  checks: { total: 3, passed: 3, failed: 0, pending: 0, failedNames: [], ...extra.checks },
  reviews: { approved: 0, changesRequested: 0, ...extra.reviews }
})

test('a pull request is named by what it asks of you, a draft never asks', () => {
  expect(prStatus(pr(1, { checks: { failed: 1, passed: 2 } })).tone).toBe('failing')
  expect(prStatus(pr(2, { reviews: { changesRequested: 1 } })).tone).toBe('changes')
  expect(prStatus(pr(3, { checks: { pending: 1, passed: 2 } })).tone).toBe('running')
  expect(prStatus(pr(4, { reviews: { approved: 1 } })).tone).toBe('ready')
  expect(prStatus(pr(5)).tone).toBe('open')
  expect(prStatus(pr(6, { checks: { total: 0, passed: 0 }, reviews: { approved: 1 } })).tone).toBe('open')
  expect(prStatus(pr(7, { state: 'Draft', checks: { failed: 1 } })).tone).toBe('draft')
})

test('pull requests that need action come first, drafts last, the rest keep their order', () => {
  const list = [pr(1, { state: 'Draft' }), pr(2), pr(3, { reviews: { approved: 1 } }), pr(4, { checks: { failed: 1 } }), pr(5, { checks: { pending: 1 } }), pr(6, { reviews: { changesRequested: 1 } }), pr(7)]
  expect(sortPrs(list).map((p) => p.number)).toEqual([4, 6, 3, 5, 2, 7, 1])
})

test('the filter and the search narrow the list by status, title, repo, branch, number and Jira key', () => {
  const list = [pr(10, { checks: { failed: 1 } }), pr(11, { reviews: { approved: 1 } }), pr(12, { state: 'Draft', repo: 'acme/api', title: 'Fix payment retry' })]
  expect(filterPrs(list, 'attention', '').map((p) => p.number)).toEqual([10])
  expect(filterPrs(list, 'ready', '').map((p) => p.number)).toEqual([11])
  expect(filterPrs(list, 'draft', '').map((p) => p.number)).toEqual([12])
  expect(filterPrs(list, 'all', 'payment').map((p) => p.number)).toEqual([12])
  expect(filterPrs(list, 'all', 'ACME/API').map((p) => p.number)).toEqual([12])
  expect(filterPrs(list, 'all', '#11').map((p) => p.number)).toEqual([11])
  expect(filterPrs(list, 'all', 'pa-10').map((p) => p.number)).toEqual([10])
  expect(filterPrs(list, 'ready', 'payment')).toEqual([])
})
