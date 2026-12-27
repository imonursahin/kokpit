import { existsSync } from 'node:fs'
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const MARKER = 'kokpit-quick-reply: true'
const MAX_NAME = 50

/** "Devam et, özet geç" becomes "devam-et-ozet-gec"; a title already written like "abc-abc" stays as it is. */
export function commandName(title: string): string {
  return title
    .replace(/ı/g, 'i')
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, MAX_NAME)
    .replace(/^-+|-+$/g, '')
}

const fileText = (title: string, message: string) => `---\ndescription: ${JSON.stringify(`Quick reply: ${title}`)}\ndisable-model-invocation: true\n${MARKER}\n---\n\n${message}\n`

let queue: Promise<void> = Promise.resolve()

/**
 * Keep one Claude Code command per quick reply in the Kokpit plugin's commands folder, so `/kokpit:<name>` sends the
 * reply from places Kokpit's buttons cannot reach, like Remote Control. Only files Kokpit wrote (they carry a marker)
 * are changed or removed; a command or skill of yours with the same name wins and that reply is skipped.
 */
export function syncReplyCommands(home: string, replies: { title: string; message: string }[]): Promise<void> {
  const run = queue.then(async () => {
    const dir = join(home, 'commands')
    await mkdir(dir, { recursive: true })
    const managed = new Set<string>()
    const taken = new Set<string>()
    for (const f of await readdir(dir)) {
      if (!f.endsWith('.md')) continue
      const name = f.slice(0, -3)
      const text = await readFile(join(dir, f), 'utf8').catch(() => '')
      ;(text.split('\n').includes(MARKER) ? managed : taken).add(name)
    }
    const wanted = new Map<string, string>()
    for (const r of replies) {
      const name = commandName(r.title)
      if (!name || wanted.has(name) || taken.has(name) || existsSync(join(home, 'skills', name))) continue
      wanted.set(name, fileText(r.title, r.message))
    }
    for (const name of managed) if (!wanted.has(name)) await rm(join(dir, `${name}.md`), { force: true })
    for (const [name, text] of wanted) {
      const file = join(dir, `${name}.md`)
      if ((await readFile(file, 'utf8').catch(() => '')) !== text) await writeFile(file, text)
    }
  })
  queue = run.catch(() => undefined)
  return run
}
