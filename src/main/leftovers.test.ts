import { expect, test } from 'vitest'
import { leftoversCheck, parseLsof, parsePs, pickLeftovers } from './leftovers'

const TASK = '/private/tmp/claude-501/-Users-onur-Kokpit/af46c821/tasks/btfx5s5wf.output'

test('Doctor finds commands left running by a Claude task whose shell is gone', () => {
  const procs = parsePs(
    [
      '    1     0     1     0   0.0 /sbin/launchd',
      '  900     1   900   501   2.0 /Applications/Kokpit.app/Contents/MacOS/Kokpit',
      '  910   900   900   501   1.0 claude',
      // orphaned pipeline: its shell (pgid 42223) has exited
      '42224     1 42223   501  31.9 /Users/onur/.venv/bin/python -',
      '42226     1 42223   501   1.2 tail -40',
      // a task still owned by its shell: not a leftover
      '35422   910 35422   501   0.0 /bin/zsh -c sleep 300 | tail -1',
      '35423 35422 35422   501   0.0 sleep 300',
      // an app launched by launchd that shares nothing with a task
      '26257     1 26257   501   6.0 /Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      // same orphan shape but another user
      '50000     1 49999   502   9.0 python -'
    ].join('\n')
  )
  const files = parseLsof(['p42226', 'f1', `n${TASK}`, 'p35423', 'f2', `n${TASK.replace('btfx5s5wf', 'beyn0njdp')}`, 'p26257', 'f1', 'n/dev/null', 'p50000', 'f1', `n${TASK}`].join('\n'))

  const left = pickLeftovers(procs, files, 501, 900)
  expect(left.map((p) => p.pid)).toEqual([42224, 42226])
  expect(left[0]?.task).toBe(TASK)

  const check = leftoversCheck(left)
  expect(check.status).toBe('warn')
  expect(check.value).toBe('2 running · 33% CPU')
  expect(check.detail).toContain('python, tail')
  expect(check.action?.id).toBe('stopLeftovers')

  expect(leftoversCheck([]).status).toBe('ok')
  expect(leftoversCheck(null).value).toBe('Unknown')
})
