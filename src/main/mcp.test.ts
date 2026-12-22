import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { buildServerConfig, readDesktopServers, splitCommand, toInfo } from './mcp'

test('splits a stdio command with quotes', () => {
  expect(splitCommand('npx -y "my server" --flag')).toEqual(['npx', '-y', 'my server', '--flag'])
})

test('claude.ai connectors cannot log in or be removed here', () => {
  const s = toInfo({ name: 'docs', status: 'connected', scope: 'claudeai', source: 'claudeai', config: { type: 'claudeai-proxy', url: 'https://x' } })
  expect(s?.canLogin).toBe(false)
  expect(s?.removable).toBe(false)
  const h = toInfo({ name: 'sentry', status: 'needs-auth', scope: 'user', source: 'user', config: { type: 'http', url: 'https://mcp.sentry.dev/mcp' } })
  expect(h?.canLogin).toBe(true)
  expect(h?.removable).toBe(true)
})


test('server config keeps secrets in headers and env, and plain adds need no config', () => {
  expect(buildServerConfig({ transport: 'http', target: 'https://x.test/mcp', headers: { 'X-Api-Key': 'abc' } })).toEqual({ type: 'http', url: 'https://x.test/mcp', headers: { 'X-Api-Key': 'abc' } })
  expect(buildServerConfig({ transport: 'stdio', target: 'node "my server.js" --x', env: { API_KEY: 'k' } })).toEqual({ type: 'stdio', command: 'node', args: ['my server.js', '--x'], env: { API_KEY: 'k' } })
  expect(buildServerConfig({ transport: 'http', target: 'https://x.test/mcp' })).toBeNull()
})

test('server config rejects bad names, multi-line values and bad urls', () => {
  expect(() => buildServerConfig({ transport: 'stdio', target: 'node', env: { 'BAD NAME': 'x' } })).toThrow('Invalid variable name')
  expect(() => buildServerConfig({ transport: 'http', target: 'https://x.test', headers: { 'X-A': 'a\nb' } })).toThrow('single line')
  expect(() => buildServerConfig({ transport: 'http', target: 'ftp://x', headers: { 'X-A': 'a' } })).toThrow('http')
  expect(() => buildServerConfig({ transport: 'stdio', target: ' ', env: { A: 'b' } })).toThrow('Enter a URL or a command')
})

test('pasted JSON must be an object with a command or a url', () => {
  expect(buildServerConfig({ json: '{"type":"http","url":"https://x.test"}' })).toEqual({ type: 'http', url: 'https://x.test' })
  expect(() => buildServerConfig({ json: '{nope' })).toThrow('not valid')
  expect(() => buildServerConfig({ json: '[1]' })).toThrow('needs a')
  expect(() => buildServerConfig({ json: '{"type":"http"}' })).toThrow('needs a')
})

test('Claude Desktop servers list env variable names only, never values', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kokpit-desktop-'))
  const file = join(dir, 'claude_desktop_config.json')
  writeFileSync(file, JSON.stringify({ mcpServers: { gh: { command: 'npx', args: ['-y', 'srv'], env: { TOKEN: 'secret-value', 'BAD KEY': 'x' } }, 'bad name': { command: 'x' }, nocmd: {} } }))
  const { servers, configs } = readDesktopServers(file)
  expect(servers).toEqual([{ name: 'gh', target: 'npx -y srv', envKeys: ['TOKEN'] }])
  expect(JSON.stringify(servers)).not.toContain('secret-value')
  expect(configs.get('gh')).toEqual({ type: 'stdio', command: 'npx', args: ['-y', 'srv'], env: { TOKEN: 'secret-value' } })
  expect(readDesktopServers(join(dir, 'missing.json')).servers).toEqual([])
})

test('tool names are listed sorted, and blank ones are dropped', () => {
  const s = toInfo({ name: 'docs', status: 'connected', scope: 'user', source: 'user', config: { type: 'http', url: 'https://x' }, tools: [{ name: 'b' }, { name: 'a' }, { name: '' }, 'junk'] })
  expect(s?.toolNames).toEqual(['a', 'b'])
  expect(s?.tools).toBe(4)
})
