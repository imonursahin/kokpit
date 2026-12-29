import type { LibraryKind } from '@shared/library'
import type { AgentModel, AgentTools } from '@shared/libraryBody'

export type Starter = { label: string; name: string; desc: string; args?: string; model?: AgentModel | ''; tools?: AgentTools }

export const STARTERS: Partial<Record<LibraryKind, Starter[]>> = {
  skills: [
    { label: 'Release notes', name: 'release-notes', desc: 'Write release notes from the commits since the last tag. Use when preparing a release.' },
    { label: 'Debug a flaky test', name: 'flaky-test', desc: 'Find why a test passes and fails at random and fix the cause. Use when a test is flaky.' },
    { label: 'Deploy preview', name: 'deploy-preview', desc: 'Deploy the current branch to a preview environment and post the URL.' }
  ],
  agents: [
    { label: 'Code reviewer', name: 'code-reviewer', desc: 'Reviews the current diff for bugs, missed edge cases and broken conventions. Use after code changes.', model: '', tools: 'read' },
    { label: 'Test writer', name: 'test-writer', desc: 'Writes and runs unit tests for changed code. Use when a change has no tests.', model: '', tools: 'all' },
    { label: 'Researcher', name: 'researcher', desc: 'Searches the code and docs to answer a question and cites file and line. Use for broad lookups.', model: 'haiku', tools: 'read' }
  ],
  commands: [
    { label: 'Review a PR', name: 'review-pr', desc: 'Review a pull request and list blocking issues first.', args: '<pr-url>' },
    { label: 'Fix an issue', name: 'fix-issue', desc: 'Read a ticket, find the cause and fix it.', args: '<ticket>' },
    { label: 'Explain code', name: 'explain', desc: 'Explain how a file or folder works, with its main flows.', args: '<path>' }
  ]
}

export const SUBTITLE: Partial<Record<LibraryKind, string>> = {
  skills: 'A procedure Claude loads by itself when the task matches its description.',
  agents: 'A specialist Claude hands work to, with its own instructions, model and tools.',
  commands: 'A prompt you run by typing / and its name.',
  memory: 'A fact Claude remembers across sessions.',
  hooks: 'A script that runs on a Claude Code event.',
  instructions: 'An instructions file loaded into every session.'
}
