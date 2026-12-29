import { ConnectionsPanel } from './ConnectionsPage'
import { PageHeader } from '@/components/PageHeader'
import { QuickRepliesSettings } from './QuickRepliesSettings'
import { Fragment, useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { Banner, Toast } from '@/components/Banner'
import {
  DEFAULT_SETTINGS,
  EFFORT_CHOICES,
  GITHUB_REFRESH_CHOICES,
  MEETING_REMINDER_CHOICES,
  MAX_SESSION_TAGS,
  NOTIFY_EVENTS,
  TAG_COLORS,
  type AppInfo,
  type SessionTag,
  type DoctorCheck,
  type KokpitSettings,
  type NotifyEvent
} from '@shared/settings'
import type { ThemePref } from '@/data/theme'
import { MODE_LABELS, MODES } from '@shared/runner'
import { Icon, Spinner } from '@/components/primitives'
import { Markdown } from '@/components/Markdown'
import { TerminalModal } from '@/components/TerminalModal'
import { useUpdate } from '@/data/useUpdate'
import { useModels } from '@/data/useModels'
import { TAG_HEX } from '@/components/TagChip'
import { shortcutFromKey, shortcutLabel, type QuickStatus } from '@shared/shortcut'
import { loadReplies, repliesFromUnknown, saveReplies } from '@/data/quickReplies'
import { CopyLink } from '@/components/CopyLink'
import QRCode from 'qrcode'
import type { MobileStatus } from '@shared/mobile'

const BACKUP_BUTTON = { display: 'inline-flex', alignItems: 'center', gap: 6, height: 30, padding: '0 12px', borderRadius: 7, border: '1px solid var(--line)', fontSize: 12.5, fontWeight: 500, background: 'var(--panel)', color: 'var(--tx)' } as const

const MONO = "'Geist Mono',monospace"

type SectionId = 'general' | 'connections' | 'quickReplies' | 'quickPrompt' | 'phone' | 'claude' | 'notifications' | 'sessions' | 'doctor' | 'about'

const SECTIONS: { id: SectionId; icon: string; hue: number; label: string; sub: string; group: string }[] = [
  { id: 'general', icon: 'contrast', hue: 30, label: 'General', sub: 'Theme, menu bar and backups', group: 'Kokpit' },
  { id: 'notifications', icon: 'notifications', hue: 0, label: 'Notifications', sub: 'macOS alerts for sessions, pull requests and meetings', group: 'Kokpit' },
  { id: 'sessions', icon: 'forum', hue: 200, label: 'Sessions', sub: 'Tags, automated runs and where Kokpit reads your sessions', group: 'Kokpit' },
  { id: 'claude', icon: 'bolt', hue: 75, label: 'Claude', sub: 'Defaults for new sessions and which Claude Code runs them', group: 'Claude' },
  { id: 'quickReplies', icon: 'quickreply', hue: 150, label: 'Quick replies', sub: 'Ready messages you can drop into the message box from the button next to the paperclip', group: 'Claude' },
  { id: 'quickPrompt', icon: 'keyboard_command_key', hue: 285, label: 'Quick prompt', sub: 'Send a screenshot and a message to Claude from any app', group: 'Claude' },
  { id: 'connections', icon: 'cable', hue: 255, label: 'Connections', sub: 'Jira, GitHub and Google, and how often GitHub is checked', group: 'Connections' },
  { id: 'phone', icon: 'smartphone', hue: 330, label: 'Phone access', sub: 'Use your sessions from your phone over your own Tailscale network', group: 'Connections' },
  { id: 'doctor', icon: 'stethoscope', hue: 150, label: 'Doctor', sub: 'What Kokpit needs on this machine, and whether it is there', group: 'Help' },
  { id: 'about', icon: 'info', hue: 255, label: 'About', sub: 'Version, updates and where Kokpit keeps its data', group: 'Help' }
]

const MOVED: Record<string, SectionId> = { github: 'connections' }

const SESSION_EVENTS: NotifyEvent[] = ['sessionWaiting', 'sessionDone', 'sessionError']
const PR_EVENTS: NotifyEvent[] = ['prChecksFailed', 'prChangesRequested', 'prReviewRequested']
const MEETING_EVENTS: NotifyEvent[] = ['meetingSoon']

function Group({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {title && <span style={{ fontSize: 12, fontWeight: 500, color: 'var(--tx3)', padding: '0 4px' }}>{title}</span>}
      <div style={{ border: '1px solid var(--line)', borderRadius: 8, padding: '0 18px', display: 'flex', flexDirection: 'column' }}>
        {children}
      </div>
    </section>
  )
}

function Row({ label, hint, children, dim }: { label: string; hint?: string; children: ReactNode; dim?: boolean }) {
  return (
    <div
      className="settings-row"
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 24,
        padding: '13px 0',
        minHeight: 52,
        opacity: dim ? 0.45 : 1,
        transition: 'opacity .12s'
      }}
    >
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
        <span style={{ fontSize: 13, color: 'var(--tx)' }}>{label}</span>
        {hint && <span style={{ fontSize: 11.5, lineHeight: 1.4, color: 'var(--tx3)' }}>{hint}</span>}
      </div>
      <div
        style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 8, minWidth: 0, flexShrink: 0, maxWidth: '62%' }}
      >
        {children}
      </div>
    </div>
  )
}

function Segmented<T extends string>({
  value,
  options,
  onChange
}: {
  value: T
  options: { id: T; label: string }[]
  onChange: (v: T) => void
}) {
  return (
    <div style={{ display: 'flex', gap: 2, padding: 2, background: 'var(--hover)', borderRadius: 8, fontSize: 12.5, color: 'var(--tx2)' }}>
      {options.map((o) => {
        const on = o.id === value
        return (
          <button
            key={o.id}
            onClick={() => onChange(o.id)}
            style={{
              height: 26,
              padding: '0 10px',
              borderRadius: 6,
              whiteSpace: 'nowrap',
              ...(on ? { background: 'var(--panel)', boxShadow: '0 0 0 1px var(--line)', fontWeight: 500, color: 'var(--tx)' } : {})
            }}
          >
            {o.label}
          </button>
        )
      })}
    </div>
  )
}

function QuickPromptSettings({ settings, save }: { settings: KokpitSettings | null; save: (patch: Partial<KokpitSettings>) => Promise<unknown> }) {
  const api = window.kokpit
  const [status, setStatus] = useState<QuickStatus | null>(null)
  const [recording, setRecording] = useState(false)
  const enabled = settings?.quickPrompt ?? true
  const shortcut = settings?.quickShotShortcut ?? ''

  useEffect(() => {
    let alive = true
    void api?.quick.status().then((s) => alive && setStatus(s))
    return () => {
      alive = false
    }
  }, [api, enabled, shortcut])

  useEffect(() => {
    if (!recording) return
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault()
      e.stopPropagation()
      if (e.key === 'Escape') return setRecording(false)
      const next = shortcutFromKey(e)
      if (!next) return
      setRecording(false)
      void save({ quickShotShortcut: next })
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [recording, save])

  const failed = enabled && !!status && status.shortcut === shortcut && !status.registered

  return (
    <Group>
      <Row label="Quick prompt" hint="Pick an area of the screen from any app. A small box opens with it attached: write your message and send it to a new session or one you already have.">
        <Toggle label="Quick prompt" on={enabled} onChange={(v) => void save({ quickPrompt: v })} />
      </Row>
      <Row
        label="Shortcut"
        hint={recording ? 'Press the new shortcut: one or two of ⌘ ⌥ ⌃ ⇧ and one key, at most three keys. Esc cancels.' : failed ? 'Another app already uses this shortcut. Pick a different one.' : 'Works while Kokpit is running, even with its window closed'}
        dim={!enabled}
      >
        <button
          onClick={() => setRecording((v) => !v)}
          disabled={!enabled}
          style={{
            minWidth: 96,
            height: 30,
            padding: '0 12px',
            borderRadius: 7,
            border: `1px solid ${recording ? 'var(--pri)' : failed ? 'var(--err)' : 'var(--line)'}`,
            font: "500 13px 'Geist Mono',monospace",
            color: failed ? 'var(--err)' : 'var(--tx)',
            background: 'var(--panel)'
          }}
        >
          {recording ? 'Press keys…' : shortcut ? shortcutLabel(shortcut) : 'Set'}
        </button>
      </Row>
    </Group>
  )
}

function PhoneAccessSettings({ settings, save }: { settings: KokpitSettings | null; save: (patch: Partial<KokpitSettings>) => Promise<unknown> }) {
  const api = window.kokpit
  const enabled = settings?.mobileAccess ?? false
  const [status, setStatus] = useState<MobileStatus | null>(null)
  const [qr, setQr] = useState('')
  const [confirmReset, setConfirmReset] = useState(false)

  useEffect(() => {
    if (!api) return
    let alive = true
    const load = () => void api.mobile.status().then((s) => alive && setStatus(s))
    load()
    // Tailscale can come up while this screen is open, and phones connect and leave.
    const t = setInterval(load, 3000)
    return () => {
      alive = false
      clearInterval(t)
    }
  }, [api, enabled])

  useEffect(() => {
    if (!status?.url) return setQr('')
    let alive = true
    void QRCode.toDataURL(status.url, { margin: 1, width: 360 }).then((d) => alive && setQr(d))
    return () => {
      alive = false
    }
  }, [status?.url])

  return (
    <>
      <Group>
        <Row
          label="Phone access"
          hint="Open Kokpit on your phone: see your sessions, answer Claude, approve requests and start new sessions. It only works over your Tailscale network, and only phones that scanned the code below can connect."
        >
          <Toggle label="Phone access" on={enabled} onChange={(v) => void save({ mobileAccess: v })} />
        </Row>
      </Group>
      {enabled && status && !status.running && (
        <Group>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: '14px 0', fontSize: 12.5, lineHeight: 1.55, color: 'var(--tx2)' }}>
            <span style={{ color: 'var(--wait-tx)', fontWeight: 500 }}>{status.reason || 'Starting…'}</span>
            <span>
              Phone access needs Tailscale, a free private network between your own devices. Install it on this Mac and on your phone from tailscale.com/download, sign in
              with the same account on both, and this screen shows the code within a few seconds.
            </span>
          </div>
        </Group>
      )}
      {enabled && status?.running && (
        <Group title="Pair a phone">
          <div style={{ display: 'flex', alignItems: 'center', gap: 20, padding: '16px 0' }}>
            {qr && <img src={qr} alt="Pairing code for Kokpit on your phone" width={180} height={180} style={{ borderRadius: 8, background: '#fff', flexShrink: 0 }} />}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12.5, lineHeight: 1.55, color: 'var(--tx2)', minWidth: 0 }}>
              <span style={{ color: 'var(--tx)', fontWeight: 500 }}>Scan this with your phone&apos;s camera</span>
              <span>
                Tailscale has to be on on the phone. To keep it like an app, use Share → Add to Home Screen, open it, and paste this link there (copy it here, paste on the
                phone).
              </span>
              <span>Anyone with this code can run Claude on this Mac in any folder, and Claude can run commands, so do not share it.</span>
              <span>
                <CopyLink url={status.url} boxed />
              </span>
              <span style={pathStyle}>
                {status.address} · {status.clients === 1 ? '1 phone connected' : `${status.clients} phones connected`}
              </span>
            </div>
          </div>
          <Row label="New pairing code" hint="Makes a new code and signs out every phone that is paired now">
            {confirmReset ? (
              <>
                <Action onClick={() => setConfirmReset(false)}>Cancel</Action>
                <Action
                  onClick={() => {
                    setConfirmReset(false)
                    void api?.mobile.resetToken().then(setStatus)
                  }}
                >
                  Sign out phones
                </Action>
              </>
            ) : (
              <Action onClick={() => setConfirmReset(true)}>New code</Action>
            )}
          </Row>
        </Group>
      )}
    </>
  )
}

function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} style={{ display: 'flex' }}>
      <span
        style={{
          width: 32,
          height: 18,
          borderRadius: 9,
          background: on ? 'var(--pri)' : 'var(--line)',
          position: 'relative',
          display: 'inline-block'
        }}
      >
        <span
          style={{
            position: 'absolute',
            left: on ? 16 : 2,
            top: 2,
            width: 14,
            height: 14,
            borderRadius: '50%',
            background: 'var(--panel)',
            boxShadow: '0 1px 2px rgba(0,0,0,.2)',
            transition: 'left .12s'
          }}
        />
      </span>
    </button>
  )
}

function TagEditor({ tags, onChange }: { tags: SessionTag[]; onChange: (tags: SessionTag[]) => void }) {
  const update = (id: string, patch: Partial<SessionTag>) => onChange(tags.map((t) => (t.id === id ? { ...t, ...patch } : t)))
  const add = () => {
    const color = TAG_COLORS.find((c) => !tags.some((t) => t.color === c)) ?? 'gray'
    onChange([...tags, { id: `tag-${Date.now().toString(36)}`, name: 'New tag', color }])
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: '14px 0' }}>
      {tags.length === 0 && <span style={{ fontSize: 12.5, color: 'var(--tx3)' }}>No tags yet. Add one, for example “Waiting for deploy”.</span>}
      {tags.map((t) => (
        <div key={t.id} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span role="radiogroup" aria-label={`Colour of ${t.name}`} style={{ display: 'flex', gap: 5 }}>
            {TAG_COLORS.map((c) => (
              <button
                key={c}
                role="radio"
                aria-checked={t.color === c}
                aria-label={c}
                title={c}
                onClick={() => update(t.id, { color: c })}
                style={{ width: 18, height: 18, borderRadius: '50%', background: TAG_HEX[c], cursor: 'pointer', boxShadow: t.color === c ? '0 0 0 2px var(--panel), 0 0 0 4px var(--tx2)' : 'none' }}
              />
            ))}
          </span>
          <input
            key={`${t.id}-${t.name}`}
            aria-label="Tag name"
            defaultValue={t.name}
            maxLength={24}
            onBlur={(e) => {
              const name = e.target.value.trim()
              if (name && name !== t.name) update(t.id, { name })
              else e.target.value = t.name
            }}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
            style={{ flex: 1, minWidth: 0, height: 30, padding: '0 10px', borderRadius: 7, border: '1px solid var(--line)', background: 'var(--panel)', color: 'var(--tx)', font: 'inherit', fontSize: 13 }}
          />
          <button aria-label={`Delete ${t.name}`} title="Delete tag" onClick={() => onChange(tags.filter((x) => x.id !== t.id))} style={{ display: 'flex', padding: 4, borderRadius: 6, cursor: 'pointer' }}>
            <Icon name="delete" size={17} color="var(--tx3)" />
          </button>
        </div>
      ))}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <Action onClick={add} disabled={tags.length >= MAX_SESSION_TAGS}>
          <Icon name="add" size={16} /> Add tag
        </Action>
        <span style={{ fontSize: 12, color: 'var(--tx3)' }}>
          {tags.length}/{MAX_SESSION_TAGS} · Deleting a tag removes it from its sessions
        </span>
      </div>
    </div>
  )
}

function Action({ children, onClick, disabled }: { children: ReactNode; onClick: () => void; disabled?: boolean }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className="menu-item"
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        height: 30,
        padding: '0 12px',
        border: '1px solid var(--line)',
        borderRadius: 7,
        fontSize: 12.5,
        fontWeight: 500,
        whiteSpace: 'nowrap',
        cursor: disabled ? 'default' : 'pointer'
      }}
    >
      {children}
    </button>
  )
}

const pathStyle = {
  font: `12px ${MONO}`,
  color: 'var(--tx2)',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
  minWidth: 0
} as const

const DOCTOR_ICON: Record<DoctorCheck['status'], [string, string]> = {
  ok: ['check_circle', 'var(--ok)'],
  warn: ['error', 'var(--wait-tx)'],
  err: ['cancel', 'var(--err)']
}

function Doctor() {
  const api = window.kokpit
  const [checks, setChecks] = useState<DoctorCheck[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const load = () => {
    if (!api) return
    setBusy(true)
    setError('')
    api
      .doctor()
      .then(setChecks)
      .catch((err: Error) => setError(err.message))
      .finally(() => setBusy(false))
  }
  useEffect(load, [api])
  const act = (id: NonNullable<DoctorCheck['action']>['id']) => {
    if (!api || id !== 'stopLeftovers') return
    setBusy(true)
    api
      .stopLeftovers()
      .then(load)
      .catch((err: Error) => {
        setError(err.message)
        setBusy(false)
      })
  }
  const problems = checks?.filter((c) => c.status !== 'ok').length ?? 0
  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <span style={{ flex: 1, fontSize: 13, color: problems ? 'var(--wait-tx)' : 'var(--tx2)' }}>
          {busy
            ? 'Checking…'
            : checks
              ? problems
                ? `${problems} thing${problems === 1 ? '' : 's'} to look at`
                : 'Everything Kokpit needs is in place'
              : ''}
        </span>
        <Action disabled={busy} onClick={load}>
          {busy ? <Spinner size={12} /> : <Icon name="refresh" size={16} color="var(--tx2)" />}
          Check again
        </Action>
      </div>
      {error && <div style={{ fontSize: 12.5, color: 'var(--err)' }}>{error}</div>}
      {checks && (
        <Group>
          {checks.map((c) => {
            const [icon, color] = DOCTOR_ICON[c.status]
            return (
              <div
                key={c.id}
                className="settings-row"
                style={{
                  display: 'grid',
                  gridTemplateColumns: c.action ? '20px 150px minmax(0,1fr) auto' : '20px 150px minmax(0,1fr)',
                  alignItems: 'center',
                  gap: 12,
                  padding: '11px 0'
                }}
              >
                <Icon name={icon} size={18} color={color} />
                <span style={{ fontSize: 13 }}>{c.label}</span>
                <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                  <span className="selectable" style={{ ...pathStyle, color: c.status === 'ok' ? 'var(--tx)' : color }}>
                    {c.value}
                  </span>
                  {c.detail && (
                    <span
                      className="selectable"
                      style={{ fontSize: 11.5, color: 'var(--tx3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                    >
                      {c.detail}
                    </span>
                  )}
                </div>
                {c.action && (
                  <Action disabled={busy} onClick={() => act(c.action!.id)}>
                    {c.action.label}
                  </Action>
                )}
              </div>
            )
          })}
        </Group>
      )}
    </>
  )
}

function Updates({ version, packaged }: { version: string; packaged: boolean }) {
  const api = window.kokpit
  const status = useUpdate()
  const [checking, setChecking] = useState(false)
  const [updating, setUpdating] = useState(false)
  const [finished, setFinished] = useState(false)
  const check = () => {
    if (!api) return
    setChecking(true)
    void api.updates.check().finally(() => setChecking(false))
  }
  const line = !status
    ? 'Checking for updates…'
    : status.error
      ? `Could not check: ${status.error}`
      : status.hasUpdate
        ? `Kokpit ${status.latest} is available`
        : `You have the latest version`
  return (
    <>
      <Group title="Updates">
        <Row label={`Kokpit ${version}`} hint={line + (packaged ? '' : ' · development build')}>
          <Action disabled={checking} onClick={check}>
            {checking ? <Spinner size={12} /> : <Icon name="refresh" size={16} color="var(--tx2)" />}
            Check for updates
          </Action>
          {status?.hasUpdate &&
            (finished ? (
              <button
                onClick={() => void api?.relaunch()}
                style={{
                  height: 30,
                  padding: '0 12px',
                  borderRadius: 7,
                  background: 'var(--pri)',
                  color: 'var(--panel)',
                  fontSize: 12.5,
                  fontWeight: 500
                }}
              >
                Restart Kokpit
              </button>
            ) : status.canUpdate ? (
              <button
                onClick={() => setUpdating(true)}
                style={{
                  height: 30,
                  padding: '0 12px',
                  borderRadius: 7,
                  background: 'var(--pri)',
                  color: 'var(--panel)',
                  fontSize: 12.5,
                  fontWeight: 500,
                  whiteSpace: 'nowrap'
                }}
              >
                Update to {status.latest}
              </button>
            ) : null)}
        </Row>
        {status?.hasUpdate && !status.canUpdate && (
          <Row label="How to update" hint="This copy was not installed with Homebrew, so Kokpit cannot update itself">
            <span style={{ font: `12px ${MONO}`, color: 'var(--tx2)' }} className="selectable">
              brew install --cask imonursahin/tap/kokpit
            </span>
          </Row>
        )}
      </Group>
      {status?.hasUpdate && status.notes && (
        <Group title={(status.newVersions?.length ?? 0) > 1 ? `What’s new since ${status.current} · ${status.newVersions?.length} releases` : `What’s new in ${status.latest}`}>
          <div style={{ padding: '14px 0' }}>
            <Markdown source={status.notes} size={13} />
          </div>
        </Group>
      )}
      {updating && api && (
        <TerminalModal
          title={`Updating Kokpit to ${status?.latest ?? ''}`}
          start={(cols, rows) => api.terminal.update(cols, rows)}
          hint="Homebrew downloads the new version and replaces Kokpit.app. Restart Kokpit when it finishes."
          onClose={(code) => {
            setUpdating(false)
            if (code === 0) setFinished(true)
          }}
        />
      )}
    </>
  )
}

function initialSection(): SectionId {
  const saved = localStorage.getItem('kokpit.settingsSection') ?? ''
  const id = MOVED[saved] ?? saved
  return SECTIONS.find((s) => s.id === id)?.id ?? 'general'
}

export function SettingsPage({
  theme,
  onTheme,
  settings,
  onSettings
}: {
  theme: ThemePref
  onTheme: (t: ThemePref) => void
  settings: KokpitSettings | null
  onSettings: (patch: Partial<KokpitSettings>) => Promise<void>
}) {
  const models = useModels()
  const api = window.kokpit
  const [section, setSection] = useState<SectionId>(initialSection)
  const [info, setInfo] = useState<AppInfo | null>(null)
  const [exe, setExe] = useState(settings?.claudeExecutable ?? '')
  const [msg, setMsg] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null)
  const [rebuild, setRebuild] = useState<'idle' | 'busy' | 'done'>('idle')

  useEffect(() => {
    void api?.info().then(setInfo)
  }, [api])
  useEffect(() => setExe(settings?.claudeExecutable ?? ''), [settings?.claudeExecutable])
  useEffect(() => {
    if (rebuild !== 'done') return
    const id = setTimeout(() => setRebuild('idle'), 5000)
    return () => clearTimeout(id)
  }, [rebuild])

  const pick = (id: SectionId) => {
    setSection(id)
    setMsg(null)
    localStorage.setItem('kokpit.settingsSection', id)
  }

  const runRebuild = () => {
    if (!api) return
    setRebuild('busy')
    setMsg(null)
    api
      .rebuildIndex()
      .then(() => setRebuild('done'))
      .catch((err: Error) => {
        setRebuild('idle')
        setMsg({ tone: 'err', text: err.message })
      })
  }

  const exportSettings = () => {
    if (!window.kokpit) return
    window.kokpit.settings
      .export({ theme, quickReplies: loadReplies() })
      .then((path) => path && setMsg({ tone: 'ok', text: `Settings saved to ${path}` }))
      .catch((err: Error) => setMsg({ tone: 'err', text: err.message }))
  }
  const importSettings = () => {
    if (!window.kokpit) return
    window.kokpit.settings
      .import()
      .then(async (r) => {
        if (!r) return
        await onSettings({})
        if (r.ui.theme === 'light' || r.ui.theme === 'dark' || r.ui.theme === 'system') onTheme(r.ui.theme)
        const replies = repliesFromUnknown(r.ui.quickReplies)
        if (replies) saveReplies(replies)
        setMsg({ tone: 'ok', text: r.skipped.length ? `Settings imported. Skipped because they do not fit this Mac: ${r.skipped.join(', ')}` : 'Settings imported' })
      })
      .catch((err: Error) => setMsg({ tone: 'err', text: err.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') }))
  }

  const save = (patch: Partial<KokpitSettings>, ok?: string) =>
    onSettings(patch)
      .then(() => ok && setMsg({ tone: 'ok', text: ok }))
      .catch((err: Error) => setMsg({ tone: 'err', text: err.message }))

  const notifyOn = settings?.notifyEnabled ?? true
  const eventRow = (id: NotifyEvent) => {
    const e = NOTIFY_EVENTS.find((x) => x.id === id)
    if (!e) return null
    return (
      <Row key={id} label={e.label} hint={e.hint || undefined} dim={!notifyOn}>
        <Toggle
          label={e.label}
          on={notifyOn && (settings?.notify[id] ?? false)}
          onChange={(v) => void save({ notify: { ...(settings?.notify ?? DEFAULT_SETTINGS.notify), [id]: v } })}
        />
      </Row>
    )
  }

  const current = SECTIONS.find((s) => s.id === section) ?? SECTIONS[0]!

  return (
    <main style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', background: 'var(--panel)', overflow: 'hidden' }}>
      <PageHeader title="Settings" />
      <div style={{ flex: 1, minHeight: 0, display: 'flex' }}>
        <nav
          aria-label="Settings sections"
          style={{
            width: 210,
            flexShrink: 0,
            padding: '14px 10px',
            borderRight: '1px solid var(--line)',
            display: 'flex',
            flexDirection: 'column',
            gap: 1
          }}
        >
          {SECTIONS.map((s, i) => {
            const on = s.id === section
            const heading = s.group !== SECTIONS[i - 1]?.group ? s.group : ''
            return (
              <Fragment key={s.id}>
                {heading && <span style={{ padding: i ? '14px 10px 4px' : '2px 10px 4px', fontSize: 11, fontWeight: 600, color: 'var(--tx3)' }}>{heading}</span>}
                <button
                  onClick={() => pick(s.id)}
                  aria-current={on ? 'page' : undefined}
                  className={on ? undefined : 'menu-item'}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    height: 32,
                    padding: '0 10px',
                    borderRadius: 7,
                    textAlign: 'left',
                    fontSize: 13,
                    fontWeight: on ? 500 : 400,
                    color: on ? 'var(--tx)' : 'var(--tx2)',
                    background: on ? 'var(--sel)' : undefined
                  }}
                >
                  <Icon name={s.icon} size={17} color={on ? 'var(--tx)' : 'var(--tx3)'} />
                  {s.label}
                </button>
              </Fragment>
            )
          })}
        </nav>

        <div style={{ flex: 1, minWidth: 0, overflow: 'auto' }}>
          <div style={{ maxWidth: 760, padding: '24px 32px 40px', display: 'flex', flexDirection: 'column', gap: 22 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <span className="tint-tile" style={{ '--h': current.hue, width: 36, height: 36, borderRadius: 10, display: 'grid', placeItems: 'center', flexShrink: 0 } as CSSProperties}>
                <Icon name={current.icon} size={20} />
              </span>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
                <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600, letterSpacing: '-.01em' }}>{current.label}</h2>
                <span style={{ fontSize: 12.5, color: 'var(--tx2)' }}>{current.sub}</span>
              </div>
            </div>
            {msg?.tone === 'err' && <Banner tone="error" onDismiss={() => setMsg(null)}>{msg.text}</Banner>}

            {section === 'general' && (
              <Group>
                <Row label="Theme" hint="Light, dark, or follow macOS">
                  <Segmented
                    value={theme}
                    onChange={onTheme}
                    options={[
                      { id: 'light', label: 'Light' },
                      { id: 'dark', label: 'Dark' },
                      { id: 'system', label: 'System' }
                    ]}
                  />
                </Row>
                <Row label="Show in menu bar" hint="A Kokpit icon in the macOS menu bar with running sessions and the ones waiting for you">
                  <Toggle label="Show in menu bar" on={settings?.menuBar ?? true} onChange={(v) => void save({ menuBar: v })} />
                </Row>
                <Row label="Today’s meetings in the menu bar" hint="Lists the meetings left today from Google Calendar, with a Join button" dim={settings?.menuBar === false}>
                  <Toggle label="Today’s meetings in the menu bar" on={!!settings?.menuBarMeetings} onChange={(v) => void save({ menuBarMeetings: v })} />
                </Row>
              </Group>
            )}

            {section === 'general' && (
              <Group title="Backup">
                <Row label="Export settings" hint="Saves every setting on these pages, the theme and your quick replies to a JSON file. Connections are not included, you sign in again after an import.">
                  <button onClick={exportSettings} style={BACKUP_BUTTON}>
                    <Icon name="download" size={15} color="var(--tx2)" />
                    Export
                  </button>
                </Row>
                <Row label="Import settings" hint="Pick a file you exported. Its settings apply right away. Values that do not fit this Mac, such as a missing folder, are skipped.">
                  <button onClick={importSettings} style={BACKUP_BUTTON}>
                    <Icon name="upload" size={15} color="var(--tx2)" />
                    Import
                  </button>
                </Row>
              </Group>
            )}

            {section === 'connections' && <ConnectionsPanel />}

            {section === 'connections' && (
              <Group title="GitHub pull requests">
                <Row label="Check every" hint="How often Kokpit asks GitHub for new pull requests">
                  <Segmented
                    value={String(settings?.githubRefreshMinutes ?? 1)}
                    onChange={(v) => void save({ githubRefreshMinutes: Number(v) })}
                    options={GITHUB_REFRESH_CHOICES.map((m) => ({ id: String(m), label: `${m} min` }))}
                  />
                </Row>
                <Row label="Include draft PRs" hint="Only affects “Waiting for your review”. Your own drafts always show.">
                  <Toggle
                    label="Include draft PRs waiting for your review"
                    on={settings?.includeDraftReviews ?? true}
                    onChange={(v) => void save({ includeDraftReviews: v })}
                  />
                </Row>
              </Group>
            )}

            {section === 'quickReplies' && <QuickRepliesSettings />}

            {section === 'quickPrompt' && <QuickPromptSettings settings={settings} save={save} />}

            {section === 'phone' && <PhoneAccessSettings settings={settings} save={save} />}

            {section === 'claude' && (
              <>
                <Group title="New sessions">
                  <Row label="Model" hint="Used by the new session dialog and when you continue a session">
                    <select
                      aria-label="Default model"
                      value={settings?.defaultModel ?? 'claude-opus-5-5'}
                      onChange={(e) => void save({ defaultModel: e.target.value })}
                      style={{ height: 32, padding: '0 8px', borderRadius: 7, border: '1px solid var(--line)', background: 'var(--panel)', color: 'var(--tx)', font: 'inherit', fontSize: 13 }}
                    >
                      {models.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.label}
                        </option>
                      ))}
                    </select>
                  </Row>
                  <Row label="Effort" hint="Higher effort thinks longer and costs more">
                    <Segmented
                      value={settings?.defaultEffort ?? 'high'}
                      onChange={(v) => void save({ defaultEffort: v })}
                      options={EFFORT_CHOICES.map((e) => ({ id: e, label: e[0]?.toUpperCase() + e.slice(1) }))}
                    />
                  </Row>
                  <Row label="Permission mode" hint="Ask stops for every command. Auto runs safe actions without asking. Bypass never asks.">
                    <Segmented
                      value={settings?.defaultMode ?? 'default'}
                      onChange={(v) => void save({ defaultMode: v })}
                      options={MODES.map((m) => ({ id: m, label: MODE_LABELS[m] }))}
                    />
                  </Row>
                </Group>
                <Group title="Claude Code">
                  <Row label="Claude executable" hint="Empty uses the one bundled with Kokpit">
                    <input
                      className="bare"
                      value={exe}
                      placeholder={info?.bundledClaude || 'Bundled Claude Code'}
                      onChange={(e) => setExe(e.target.value)}
                      onBlur={() => exe !== (settings?.claudeExecutable ?? '') && void save({ claudeExecutable: exe }, 'Saved')}
                      style={{
                        width: 320,
                        height: 32,
                        padding: '0 10px',
                        border: '1px solid var(--line)',
                        borderRadius: 7,
                        font: `12.5px ${MONO}`
                      }}
                    />
                  </Row>
                  <Row label="Claude in Chrome" hint="Lets Claude use your Chrome through the Claude in Chrome extension. New and restarted sessions get it.">
                    <Toggle label="Claude in Chrome" on={!!settings?.claudeInChrome} onChange={(v) => void save({ claudeInChrome: v })} />
                  </Row>
                </Group>
              </>
            )}

            {section === 'notifications' && (
              <>
                <Group>
                  <Row label="Notifications" hint="Turn every Kokpit alert on or off">
                    <Action onClick={() => void api?.testNotification()}>Send a test</Action>
                    <Toggle label="Notifications" on={notifyOn} onChange={(v) => void save({ notifyEnabled: v })} />
                  </Row>
                  <Row label="Also when Kokpit is in front" hint="Off: alerts only while you work in another app" dim={!notifyOn}>
                    <Toggle
                      label="Also when Kokpit is in front"
                      on={!!settings?.notifyWhenFocused}
                      onChange={(v) => void save({ notifyWhenFocused: v })}
                    />
                  </Row>
                </Group>
                <Group title="Sessions">
                  {SESSION_EVENTS.map(eventRow)}
                  <Row label="Play a sound when a session finishes" hint="A short Kokpit chime when Claude is done, even with notifications off">
                    <Action onClick={() => void api?.testSound()}>Play</Action>
                    <Toggle label="Play a sound when a session finishes" on={settings?.doneSound ?? true} onChange={(v) => void save({ doneSound: v })} />
                  </Row>
                </Group>
                <Group title="Pull requests">{PR_EVENTS.map(eventRow)}</Group>
                <Group title="Meetings">
                  {MEETING_EVENTS.map(eventRow)}
                  <Row label="Remind me" hint="How long before a meeting starts" dim={!notifyOn || settings?.notify.meetingSoon === false}>
                    <Segmented
                      value={String(settings?.meetingReminderMinutes ?? 5)}
                      onChange={(v) => void save({ meetingReminderMinutes: Number(v) })}
                      options={MEETING_REMINDER_CHOICES.map((m) => ({ id: String(m), label: `${m} min` }))}
                    />
                  </Row>
                </Group>
              </>
            )}


            {section === 'sessions' && (
              <Group title="Session tags">
                <TagEditor tags={settings?.sessionTags ?? []} onChange={(sessionTags) => void save({ sessionTags })} />
              </Group>
            )}

            {section === 'sessions' && (
              <Group>
                <Row label="Show automated sessions" hint="Plugin and pipeline runs started without a terminal">
                  <Toggle label="Show automated sessions" on={!!settings?.showHeadless} onChange={(v) => void save({ showHeadless: v })} />
                </Row>
                <Row label="Session folder" hint="Claude Code writes every session here, from the terminal or from Kokpit">
                  <span style={pathStyle}>{info?.projectsDir ?? '~/.claude/projects'}</span>
                  <Action onClick={() => void api?.openFolder('projects')}>Open</Action>
                </Row>
                <Row label="Session index" hint="Rebuild if counts or costs look wrong">
                  <Action disabled={rebuild === 'busy'} onClick={runRebuild}>
                    {rebuild === 'busy' ? (
                      <>
                        <Spinner size={12} /> Rebuilding…
                      </>
                    ) : rebuild === 'done' ? (
                      <>
                        <Icon name="check" size={16} color="var(--ok)" /> Done
                      </>
                    ) : (
                      'Rebuild index'
                    )}
                  </Action>
                </Row>
              </Group>
            )}

            {section === 'doctor' && <Doctor />}

            {section === 'about' && (
              <>
                <Updates version={info?.version ?? ''} packaged={!!info?.packaged} />
                <Group title="Folders">
                  <Row label="Data folder" hint="Index, settings and encrypted tokens">
                    <span style={pathStyle}>{info?.dataDir ?? ''}</span>
                    <Action onClick={() => void api?.openFolder('data')}>Open</Action>
                  </Row>
                  <Row label="Kokpit folder" hint="CLAUDE.md, skills, agents, commands, hooks and memory">
                    <span style={pathStyle}>{info?.assistantHome ?? '~/Kokpit'}</span>
                    <Action onClick={() => void api?.openFolder('assistant')}>Open</Action>
                  </Row>
                </Group>
              </>
            )}

          </div>
          {msg?.tone === 'ok' && (
            <div style={{ position: 'sticky', bottom: 0 }}>
              <Toast text={msg.text} onDone={() => setMsg(null)} />
            </div>
          )}
        </div>
      </div>
    </main>
  )
}
