import { rename, writeFile } from 'node:fs/promises'
import type { SessionIndexItem } from '../shared/sessionIndex'

const MAX_SESSIONS = 100

export type SessionStateFile = {
  updatedAt: string
  sessions: { name: string; id: string; status: string; unread: boolean; pinned: boolean; onPhone: boolean; summary: string; repo: string; branch: string; jira: string; lastAt: string }[]
}

export function sessionState(items: SessionIndexItem[], unread: Set<string>, pinned: Set<string> = new Set(), now = new Date()): SessionStateFile {
  return {
    updatedAt: now.toISOString(),
    sessions: items
      .filter((i) => !i.headless)
      .sort((a, b) => Number(pinned.has(b.id)) - Number(pinned.has(a.id)) || b.lastAt.localeCompare(a.lastAt))
      .slice(0, MAX_SESSIONS)
      .map((i) => ({
        name: i.title,
        id: i.id,
        status: i.status,
        unread: unread.has(i.id),
        pinned: pinned.has(i.id),
        onPhone: !!i.onPhone,
        summary: i.sub,
        repo: i.repo,
        branch: i.branch,
        jira: i.jira,
        lastAt: i.lastAt
      }))
  }
}

export function sessionStateNote(file: string, control: string): string {
  return `Kokpit keeps the live list of the user's sessions in ${file}: each session's name, id, status (waiting, running, done, error), whether the user has not read it yet (unread), whether the user pinned it (pinned, listed first), and its last summary. Read that file when the user asks about their other sessions, and use a session's name there when messaging it with SendMessage. When the user asks to move a session to their phone (for example one waiting for an approval that a message cannot give), run: curl -s -X POST --unix-socket '${control}' http://kokpit/remote/<session id>. Kokpit stops that session, reopens it with Remote Control and tells it to continue, so its approvals show up in the user's Claude app. The reply has the claude.ai link or an error. The same socket also takes: POST /send/<session id> with {"message":"..."} to send a message to a session as the user (a finished session is reopened and continues); POST /new with {"name":"...","message":"...","repo":"<optional folder path or repo name, default the Kokpit folder>"} to open a new session, which replies {"id","name"}; GET /sessions for the same list as that file. Errors come back as {"error":"..."}.`
}

let writing: Promise<void> = Promise.resolve()

export function writeSessionState(file: string, state: SessionStateFile): Promise<void> {
  const run = writing.then(async () => {
    const tmp = `${file}.tmp`
    await writeFile(tmp, `${JSON.stringify(state, null, 2)}\n`)
    await rename(tmp, file)
  })
  writing = run.catch(() => undefined)
  return run
}
