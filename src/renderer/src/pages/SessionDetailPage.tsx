import { createContext, Fragment, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { POPOVER } from '@/components/Menu'
import { MODE_LABELS, MODES, claudeStillWorking, type Activity, type AskDecision, type BackgroundTask, type ImageInput, type LiveSession, type LiveState, type PendingAsk, type RewindResult, type RunnerMode } from '@shared/runner'
import type { DetailFile, GateAsk, GateHold, SessionDetailData, SubagentDetail, WorkflowRun, WorkflowStep } from '@shared/sessionDetail'
import type { SessionStatus } from '@shared/types'
import { relativeTime } from '@shared/time'
import { ApprovalCard, type ApprovalRequest } from '@/components/ApprovalCard'
import { QuestionCard } from '@/components/QuestionCard'
import { DiffFileHeader, type DiffFile } from '@/components/DiffFileHeader'
import { Icon, Spinner, Tip } from '@/components/primitives'
import { Status } from '@/components/Status'
import { Markdown } from '@/components/Markdown'
import { JiraChip, openJiraIssue, PrChip } from '@/components/LinkChips'
import { diffSegments, type Segment } from '@/data/diffHighlight'
import { redirectTarget } from '@shared/shellRedirect'
import { TagPicker } from '@/components/TagChip'
import { delivered, getDraft, getQueued, lastUserUuid, setDraft, setQueued, type QueuedMessage } from '@/data/drafts'
import type { SessionTag } from '@shared/settings'
import { isPinnedStep, StepRow, SubagentOpen, type Step } from '@/components/StepRow'
import { SessionIdContext, ToolImages } from '@/components/ToolImages'
import { phaseName, summarizeWorkflow } from '@/data/workflowSummary'
import { markResolved } from '@/data/noteState'
import { useSlashCommands } from '@/components/SlashCommands'
import { Banner, Toast } from '@/components/Banner'
import { QuickReplies } from '@/components/QuickReplies'
import { useDismiss } from '@/data/useDismiss'
import { editorLine, indexOfKey, lineKey } from '@/data/diffKeys'
import { modelFamily } from '@/data/modelSort'
import { isLimitText, limitBanner } from '@/data/banners'
import { useFileMentions } from '@/components/FileMentions'
import { usePastedImages, withImageMarkers } from '@/components/PastedImages'
import { toDetailView, toRich } from '@/data/detailAdapter'
import { fileDropProps } from '@/data/dropPaths'
import { useRemoteSessions } from '@/data/useRemote'
import { PhoneBanner, PhoneLink } from '@/components/PhoneLink'
import { TerminalModal, TerminalView } from '@/components/TerminalModal'
import { ActivityPanel } from '@/components/ActivityPanel'
import type { RemoteSession } from '@shared/remote'
import {
  DIFF_FILES,
  DIFF_LINES,
  MODELS,
  SESSION_DETAIL,
  THINKING,
  type DetailMode,
  type DetailView,
  type DiffLine,
  type Rich, type TurnPart,
  type RightTab,
  type SessionHeader,
  type Turn
} from '@/mock/sessionDetail'

const MONO = "'Geist Mono',monospace"
const CODE: CSSProperties = { font: `12.5px ${MONO}`, background: 'var(--hover)', padding: '1px 5px', borderRadius: 4 }
const PRE: CSSProperties = {
  margin: 0,
  padding: '10px 12px',
  background: 'var(--code)',
  border: '1px solid var(--line-soft)',
  borderRadius: 7,
  font: `12px/1.6 ${MONO}`,
  color: 'var(--tx2)',
  whiteSpace: 'pre-wrap',
  overflowWrap: 'anywhere'
}

const TABS: { id: RightTab; label: string; code: string }[] = [
  { id: 'terminal', label: 'Terminal', code: 'Digit1' },
  { id: 'activity', label: 'Activity', code: 'Digit2' }
]

const LINE_BG = { '+': 'var(--add-bg)', '-': 'var(--del-bg)', '@': 'var(--hover)', ' ': 'transparent' } as const
const SIGN_FG = { '+': 'var(--ok)', '-': 'var(--err)', '@': 'var(--tx3)', ' ': 'var(--tx3)' } as const

function isTyping(e: KeyboardEvent) {
  const t = e.target as HTMLElement
  return t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable
}

function RichText({ parts, code }: { parts: Rich; code?: CSSProperties }) {
  return (
    <>
      {parts.map((p, i) =>
        typeof p === 'string' ? (
          <Fragment key={i}>{p}</Fragment>
        ) : (
          <span key={i} style={{ ...CODE, ...code }}>
            {p.code}
          </span>
        )
      )}
    </>
  )
}

function IconButton({ icon, label, onClick, size = 18 }: { icon: string; label: string; onClick?: () => void; size?: number }) {
  return (
    <Tip label={label} side="bottom">
      <button aria-label={label} onClick={onClick} style={{ display: 'flex', alignItems: 'center' }}>
        <Icon name={icon} size={size} color="var(--tx3)" />
      </button>
    </Tip>
  )
}

const HEADER_BUTTON: CSSProperties = { width: 28, height: 28, borderRadius: 7, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }

function HeaderButton({ icon, label, color = 'var(--tx3)', onClick }: { icon: string; label: string; color?: string; onClick?: () => void }) {
  return (
    <Tip label={label} side="bottom">
      <button aria-label={label} onClick={onClick} className="menu-item" style={HEADER_BUTTON}>
        <Icon name={icon} size={18} color={color} />
      </button>
    </Tip>
  )
}

type HeaderAction = { blocked: string | null; busy: boolean; onClick: () => void }

function SessionMenu({ onDelete, restart, phone }: { onDelete?: () => void; restart?: HeaderAction; phone?: { active: boolean; onClick: () => void } }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useDismiss(open, ref, () => setOpen(false))
  const item: CSSProperties = { display: 'flex', alignItems: 'center', gap: 8, width: '100%', minHeight: 30, padding: '5px 8px', borderRadius: 6, fontSize: 12.5, textAlign: 'left' }
  const restartOff = !!restart && (!!restart.blocked || restart.busy)
  return (
    <div ref={ref} style={{ position: 'relative', display: 'flex' }}>
      <button aria-label={phone?.active ? 'More, Remote Control is on' : 'More'} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="menu-item" style={{ ...HEADER_BUTTON, position: 'relative', background: open ? 'var(--hover)' : undefined }}>
        <Icon name="more_horiz" size={18} color="var(--tx3)" />
        {phone?.active && <span style={{ position: 'absolute', top: 4, right: 4, width: 6, height: 6, borderRadius: '50%', background: 'var(--ok)' }} />}
      </button>
      {open && (
        <div role="menu" style={{ position: 'absolute', top: 32, right: 0, minWidth: 220, ...POPOVER, zIndex: 30 }}>
          {phone && (
            <button
              role="menuitem"
              className="menu-item"
              onClick={() => {
                setOpen(false)
                phone.onClick()
              }}
              style={{ ...item, alignItems: 'flex-start' }}
            >
              <Icon name={phone.active ? 'mobile_friendly' : 'smartphone'} size={16} color={phone.active ? 'var(--ok)' : 'var(--tx2)'} style={{ marginTop: 1 }} />
              <span style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                {phone.active ? 'Remote Control is on' : 'Continue on phone'}
                <span style={{ fontSize: 11.5, color: 'var(--tx3)', lineHeight: 1.35 }}>{phone.active ? 'This session is open on your phone.' : 'Opens this session on your phone with Remote Control.'}</span>
              </span>
            </button>
          )}
          {restart && (
            <button
              role="menuitem"
              className={restartOff ? undefined : 'menu-item'}
              disabled={restartOff}
              onClick={() => {
                setOpen(false)
                restart.onClick()
              }}
              style={{ ...item, alignItems: 'flex-start', opacity: restartOff ? 0.5 : 1, cursor: restartOff ? 'default' : 'pointer' }}
            >
              <Icon name="restart_alt" size={16} color="var(--tx2)" style={{ marginTop: 1, ...(restart.busy ? { animation: 'dcspin .9s linear infinite' } : {}) }} />
              <span style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                {restart.busy ? 'Restarting…' : 'Restart session'}
                <span style={{ fontSize: 11.5, color: 'var(--tx3)', lineHeight: 1.35 }}>{restart.blocked ?? 'Reloads settings, MCP servers and CLAUDE.md. Keeps the conversation.'}</span>
              </span>
            </button>
          )}
          {restart && onDelete && <div style={{ height: 1, background: 'var(--line-soft)', margin: '4px 2px' }} />}
          {onDelete && (
            <button
              role="menuitem"
              className="menu-item"
              onClick={() => {
                setOpen(false)
                onDelete()
              }}
              style={{ ...item, color: 'var(--err)' }}
            >
              <Icon name="delete" size={16} color="var(--err)" />
              Delete session…
            </button>
          )}
        </div>
      )}
    </div>
  )
}

function PanelButton({
  icon,
  primary,
  disabled,
  onClick,
  children
}: {
  icon?: string
  primary?: boolean
  disabled?: boolean
  onClick?: () => void
  children: ReactNode
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      style={{
        opacity: disabled ? 0.45 : 1,
        cursor: disabled ? 'default' : 'pointer',
        display: 'inline-flex',
        alignItems: 'center',
        gap: primary ? 8 : 7,
        height: 32,
        padding: primary ? '0 10px 0 12px' : '0 9px 0 10px',
        borderRadius: 7,
        fontSize: 12.5,
        fontWeight: 500,
        whiteSpace: 'nowrap',
        ...(primary ? { background: 'var(--pri)', color: 'var(--inv)' } : { border: '1px solid var(--line)' })
      }}
    >
      {icon && <Icon name={icon} size={16} color="var(--tx2)" />}
      {children}
    </button>
  )
}

function PanelFooter({ children }: { children: ReactNode }) {
  return (
    <div
      style={{
        flexShrink: 0,
        borderTop: '1px solid var(--line)',
        padding: '12px 18px',
        display: 'flex',
        alignItems: 'center',
        gap: 8
      }}
    >
      {children}
    </div>
  )
}

function Avatar({ initials }: { initials: string }) {
  return (
    <span
      style={{
        width: 20,
        height: 20,
        borderRadius: '50%',
        background: 'var(--hover)',
        border: '1px solid var(--line)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontSize: 9,
        fontWeight: 600,
        color: 'var(--tx2)',
        flexShrink: 0
      }}
    >
      {initials}
    </span>
  )
}

function Pill({ children }: { children: ReactNode }) {
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 5,
        height: 20,
        padding: '0 7px',
        border: '1px solid var(--line)',
        borderRadius: 10,
        color: 'var(--tx2)'
      }}
    >
      {children}
    </span>
  )
}

function ExternalLink({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button onClick={onClick} style={{ color: 'var(--tx3)', display: 'flex', alignItems: 'center', gap: 4, fontSize: 12 }}>
      {label}
      <Icon name="open_in_new" size={14} />
    </button>
  )
}

type Choice = { label?: string; value: string; options: string[]; onChange: (v: string) => void; groupOf?: (option: string) => string }

function ChoiceGroup({ title, choice, open, onToggle }: { title: string; choice: Choice; open: boolean; onToggle: () => void }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column' }}>
      <button
        onClick={onToggle}
        aria-expanded={open}
        className="menu-item"
        style={{ display: 'flex', alignItems: 'center', gap: 8, height: 32, padding: '0 8px', borderRadius: 6, textAlign: 'left', cursor: 'pointer' }}
      >
        <Icon name={open ? 'expand_more' : 'chevron_right'} size={16} color="var(--tx3)" />
        <span style={{ fontSize: 12.5, fontWeight: 500 }}>{title}</span>
        <span style={{ flex: 1 }} />
        <span style={{ fontSize: 12, color: 'var(--tx3)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 120 }}>{choice.value}</span>
      </button>
      {open &&
        choice.options.map((o, i) => {
          const on = o === choice.value
          const split = !!choice.groupOf && i > 0 && choice.groupOf(o) !== choice.groupOf(choice.options[i - 1] ?? '')
          return (
            <Fragment key={o}>
            {split && <span aria-hidden style={{ height: 1, background: 'var(--line-soft)', margin: '4px 8px 4px 26px' }} />}
            <button
              role="menuitemradio"
              aria-checked={on}
              className="menu-item"
              onClick={() => {
                choice.onChange(o)
                onToggle()
              }}
              style={{ display: 'flex', alignItems: 'center', gap: 8, height: 28, padding: '0 8px 0 26px', borderRadius: 6, fontSize: 12.5, textAlign: 'left', cursor: 'pointer', fontWeight: on ? 500 : 400 }}
            >
              <span style={{ width: 16, display: 'flex' }}>{on && <Icon name="check" size={15} />}</span>
              {o}
            </button>
            </Fragment>
          )
        })}
    </div>
  )
}

function ComposerSettings({ model, effort, mode }: { model: Choice; effort: Choice; mode?: Choice }) {
  const [open, setOpen] = useState(false)
  const [group, setGroup] = useState<string | null>(null)
  const ref = useRef<HTMLDivElement>(null)
  useDismiss(open, ref, () => setOpen(false))
  const summary = [model.value, effort.value.toLowerCase(), mode?.value].filter(Boolean).join(' · ')
  return (
    <div ref={ref} style={{ position: 'relative', display: 'flex', minWidth: 0 }}>
      <button
        onClick={() => {
          setOpen((v) => !v)
          setGroup(null)
        }}
        aria-haspopup="menu"
        aria-expanded={open}
        title={`Model: ${model.value} · ${effort.label}: ${effort.value}${mode ? ` · Mode: ${mode.value}` : ''}`}
        className="composer-settings"
        style={{ display: 'flex', alignItems: 'center', gap: 6, height: 28, maxWidth: 260, padding: '0 8px 0 10px', border: '1px solid var(--line)', borderRadius: 8, fontSize: 12, color: 'var(--tx2)', background: open ? 'var(--hover)' : 'var(--panel)', cursor: 'pointer' }}
      >
        <Icon name="tune" size={15} color="var(--tx3)" />
        <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{summary}</span>
        <Icon name="expand_less" size={16} color="var(--tx3)" />
      </button>
      {open && (
        <div role="menu" style={{ position: 'absolute', right: 0, bottom: 'calc(100% + 8px)', width: 250, maxHeight: 460, overflow: 'auto', zIndex: 40, display: 'flex', flexDirection: 'column', gap: 2, ...POPOVER }}>
          <ChoiceGroup title="Model" choice={model} open={group === 'model'} onToggle={() => setGroup((g) => (g === 'model' ? null : 'model'))} />
          <ChoiceGroup title={effort.label ?? 'Effort'} choice={effort} open={group === 'effort'} onToggle={() => setGroup((g) => (g === 'effort' ? null : 'effort'))} />
          {mode && <ChoiceGroup title="Mode" choice={mode} open={group === 'mode'} onToggle={() => setGroup((g) => (g === 'mode' ? null : 'mode'))} />}
        </div>
      )}
    </div>
  )
}

function EditableTitle({ title, onRename }: { title: string; onRename?: (t: string) => Promise<void> }) {
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState(title)
  const [error, setError] = useState<string | null>(null)
  const style: CSSProperties = { fontSize: 15, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }
  const startEditing = () => {
    setValue(title)
    setError(null)
    setEditing(true)
  }
  if (!editing || !onRename)
    return (
      <span className="no-drag title-edit-wrap" style={{ display: 'flex', alignItems: 'center', gap: 4, minWidth: 80 }}>
        <span
          style={{ ...style, cursor: onRename ? 'text' : undefined }}
          title={onRename ? 'Double-click to rename' : undefined}
          onDoubleClick={() => onRename && startEditing()}
        >
          {title}
        </span>
        {onRename && (
          <button
            className="title-edit"
            aria-label="Rename session"
            title="Rename"
            onClick={startEditing}
            style={{ display: 'flex', flexShrink: 0, padding: 3, borderRadius: 5, cursor: 'pointer' }}
          >
            <Icon name="edit" size={15} color="var(--tx3)" />
          </button>
        )}
      </span>
    )
  const commit = () => {
    const t = value.trim()
    if (!t || t === title) return setEditing(false)
    onRename(t)
      .then(() => setEditing(false))
      .catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)))
  }
  return (
    <span className="no-drag" style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, flex: '0 1 520px' }}>
      <input
        autoFocus
        aria-label="Session title"
        value={value}
        maxLength={120}
        onChange={(e) => setValue(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          e.stopPropagation()
          if (e.key === 'Enter') commit()
          if (e.key === 'Escape') setEditing(false)
        }}
        style={{ ...style, flex: 1, minWidth: 0, height: 28, padding: '0 8px', border: '1px solid var(--line)', borderRadius: 6, background: 'var(--panel)', color: 'var(--tx)', font: 'inherit', fontSize: 15, fontWeight: 600 }}
      />
      {error && <span style={{ fontSize: 12, color: 'var(--err)', whiteSpace: 'nowrap' }}>{error}</span>}
    </span>
  )
}

function Header({
  h,
  linkPlaceholders,
  panelOpen,
  onBack,
  onTogglePanel,
  onRename,
  onDelete,
  tags,
  tagIds,
  onTags,
  phone,
  onPhone,
  restart,
  compact,
  diff
}: {
  h: SessionHeader
  linkPlaceholders: boolean
  panelOpen: boolean
  onBack: () => void
  onTogglePanel: () => void
  onRename?: (t: string) => Promise<void>
  onDelete?: () => void
  tags?: SessionTag[]
  tagIds?: string[]
  onTags?: (tagIds: string[]) => void
  phone?: RemoteSession
  onPhone?: () => void
  restart?: { blocked: string | null; busy: boolean; onClick: () => void }
  compact?: { blocked: string | null; busy: boolean; onClick: () => void }
  diff?: { count: number; add: number; del: number; onClick: () => void }
}) {
  const chip: CSSProperties = {
    flexShrink: 0,
    whiteSpace: 'nowrap',
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    height: 24,
    padding: '0 8px',
    border: '1px solid var(--line)',
    borderRadius: 6,
    background: 'var(--panel)'
  }
  return (
    <header
      className="drag"
      style={{
        flexShrink: 0,
        height: 52,
        padding: '0 16px 0 20px',
        borderBottom: '1px solid var(--line)',
        background: 'var(--panel)',
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        minWidth: 0,
        containerType: 'inline-size',
        containerName: 'session-header'
      }}
    >
      <IconButton icon="arrow_back" label="Back" onClick={onBack} />
      <EditableTitle key={h.title} title={h.title} onRename={onRename} />
      <Status status={h.status} label />
      {onTags && <TagPicker tags={tags ?? []} tagIds={tagIds ?? []} onTags={onTags} />}
      <span style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, fontSize: 12, color: 'var(--tx2)' }}>
        <span style={{ display: 'flex', alignItems: 'center', gap: 5, minWidth: 0, fontFamily: MONO }}>
          <Icon name="folder" size={15} color="var(--tx3)" />
          <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {h.repo}
            <span style={{ color: 'var(--tx3)' }}> / </span>
            {h.branch}
          </span>
        </span>
        {(linkPlaceholders || h.jira || h.pr) && <span style={{ color: 'var(--line)' }}>|</span>}
        {h.jira ? (
          <JiraChip jiraKey={h.jira.key} align="left">
            <span role="button" tabIndex={0} aria-label={`Open ${h.jira.key} in Jira`} onKeyDown={(e) => e.key === 'Enter' && h.jira && openJiraIssue(h.jira.key)} style={{ ...chip, cursor: 'pointer' }}>
              <Icon name="task_alt" size={14} color="var(--run)" />
              <span style={{ font: `500 11.5px/1 ${MONO}`, color: 'var(--tx)' }}>{h.jira.key}</span>
              {h.jira.title && (
                <span style={{ maxWidth: 300, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{h.jira.title}</span>
              )}
            </span>
          </JiraChip>
        ) : null}
        {h.pr ? (
          <span style={chip}>
            {h.pr.url || h.jira ? (
              <PrChip label={h.pr.number} url={h.pr.url ?? ''} jiraKey={h.jira?.key ?? ''} align="left" />
            ) : (
              <>
                <Icon name="merge" size={14} color="var(--tx3)" />
                <span style={{ font: `500 11.5px/1 ${MONO}`, color: 'var(--tx)' }}>{h.pr.number}</span>
              </>
            )}
            {h.pr.state}
            {h.pr.checks && (
              <>
                <span style={{ color: 'var(--tx3)' }}>·</span>
                <span style={{ color: 'var(--ok)' }}>{h.pr.checks}</span>
              </>
            )}
          </span>
        ) : (
          linkPlaceholders && <span style={{ color: 'var(--tx3)' }}>No PR yet</span>
        )}
      </span>
      <span style={{ flex: 1 }} />
      <span style={{ display: 'inline-flex', alignItems: 'center', height: 28, padding: '0 10px', borderRadius: 7, background: 'var(--hover)', fontSize: 12, whiteSpace: 'nowrap', flexShrink: 0 }}>
        {h.context && <ContextMeter used={h.context.used} window={h.context.window} compact={compact} />}
        {h.elapsed && (
          <span className="hdr-elapsed" title="Time from the first message to the last one" style={{ display: 'inline-flex', alignItems: 'center', color: 'var(--tx3)', cursor: 'default' }}>
            {h.context && <HeaderDivider />}
            {h.elapsed}
          </span>
        )}
        {h.cost && (
          <span className="hdr-cost" title="Cost of this session so far" style={{ display: 'inline-flex', alignItems: 'center', font: `12px/1 ${MONO}`, color: 'var(--tx2)', cursor: 'default' }}>
            {(h.context || h.elapsed) && <HeaderDivider />}
            {h.cost}
          </span>
        )}
      </span>
      {diff && diff.count > 0 && (
        <Tip label={`Show diff · ${diff.count} file${diff.count === 1 ? '' : 's'} changed`} side="bottom">
          <button
            aria-label="Show diff"
            onClick={diff.onClick}
            className="diff-button"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 7, height: 28, padding: '0 10px', borderRadius: 7, background: 'var(--hover)', cursor: 'pointer', flexShrink: 0 }}
          >
            <Icon name="difference" size={16} color="var(--tx2)" />
            <span style={{ font: `12px/1 ${MONO}`, color: 'var(--ok)' }}>+{diff.add}</span>
            <span style={{ font: `12px/1 ${MONO}`, color: 'var(--err)' }}>−{diff.del}</span>
          </button>
        </Tip>
      )}
      <span style={{ display: 'flex', alignItems: 'center', gap: 2, paddingLeft: 6, marginLeft: 2, borderLeft: '1px solid var(--line)', flexShrink: 0 }}>
          <HeaderButton icon={panelOpen ? 'right_panel_close' : 'right_panel_open'} label={panelOpen ? 'Hide panel' : 'Show panel'} color={panelOpen ? 'var(--tx)' : 'var(--tx3)'} onClick={onTogglePanel} />
          {(onDelete || restart || onPhone) && <SessionMenu onDelete={onDelete} restart={restart} phone={onPhone ? { active: !!phone, onClick: onPhone } : undefined} />}
      </span>
    </header>
  )
}

const richToText = (r: Rich) => r.map((p) => (typeof p === 'string' ? p : `\`${p.code}\``)).join('')
const messageKey = (t: string) => t.trim().replace(/^\/[\w.-]+:(?=[\w.-])/, '/').slice(0, 200)
export const sameMessage = (a: string, b: string) => messageKey(a) === messageKey(b)

function HeaderDivider() {
  return <span aria-hidden style={{ width: 1, height: 12, background: 'var(--line)', margin: '0 10px', flexShrink: 0 }} />
}

const tokens = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(n % 1_000_000 ? 1 : 0)}M` : `${Math.round(n / 1000)}k`)

function ContextMeter({ used, window, compact }: { used: number; window: number; compact?: { blocked: string | null; busy: boolean; onClick: () => void } }) {
  const pct = Math.min(100, Math.round((used / window) * 100))
  const color = pct >= 90 ? 'var(--err)' : pct >= 80 ? 'var(--wait-tx)' : 'var(--tx2)'
  const tip = `Context: about ${tokens(used)} of ${tokens(window)} tokens. Claude compacts on its own when it fills up; send /compact to free space now.`
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, whiteSpace: 'nowrap' }}>
      <span title={tip} aria-label={tip} style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 12, color, cursor: 'default' }}>
        <span className="hdr-ctx-bar" style={{ width: 40, height: 4, borderRadius: 2, background: 'var(--line)', overflow: 'hidden', display: 'inline-block' }}>
          <span style={{ display: 'block', width: `${pct}%`, height: '100%', borderRadius: 2, background: pct >= 80 ? color : 'var(--tx2)' }} />
        </span>
        <span className="hdr-ctx-label">Context</span> {pct}%
      </span>
      {compact && pct >= 80 && (
        <button
          onClick={compact.onClick}
          disabled={!!compact.blocked || compact.busy}
          title={compact.blocked ?? 'Summarize the conversation to free context space (/compact)'}
          style={{ height: 20, padding: '0 8px', borderRadius: 5, border: `1px solid ${color}`, fontSize: 11.5, fontWeight: 500, color, opacity: compact.blocked || compact.busy ? 0.5 : 1, cursor: compact.blocked || compact.busy ? 'default' : 'pointer' }}
        >
          {compact.busy ? 'Compacting…' : 'Compact now'}
        </button>
      )}
    </span>
  )
}

function elapsedLabel(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000))
  if (s < 60) return `${s}s`
  const m = Math.floor(s / 60)
  return m < 60 ? `${m}m ${s % 60}s` : `${Math.floor(m / 60)}h ${m % 60}m`
}

export function liveBackground(fromTranscript: BackgroundTask[], live: BackgroundTask[]): BackgroundTask[] {
  const isLive = (t: BackgroundTask) => live.some((b) => (b.toolUseId && b.toolUseId === t.id) || (b.taskId && b.taskId === t.taskId))
  const shown = fromTranscript.filter(isLive)
  return [...shown, ...live.filter((b) => !fromTranscript.some((t) => (b.toolUseId && b.toolUseId === t.id) || (b.taskId && b.taskId === t.taskId)))]
}

function kindIcon(kind: string): string {
  return /workflow/i.test(kind) ? 'account_tree' : /agent/i.test(kind) ? 'smart_toy' : 'terminal'
}

function dockLabel(tasks: BackgroundTask[]): string {
  const n = tasks.length
  const all = (re: RegExp) => tasks.every((t) => re.test(t.kind))
  const noun = all(/workflow/i) ? 'workflow' : all(/agent/i) ? 'agent' : 'background task'
  return `${n} ${noun}${n === 1 ? '' : 's'} running`
}

function useWorkflowRun(sessionId: string | null, runId: string | null): { run: WorkflowRun | null; error: string | null } {
  const [run, setRun] = useState<WorkflowRun | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    setRun(null)
    setError(null)
    if (!sessionId || !runId) return
    let alive = true
    let timer: ReturnType<typeof setTimeout> | undefined
    const load = () => {
      const api = window.kokpit
      if (!api) return
      api
        .workflowRun(sessionId, runId)
        .then((r) => {
          if (!alive) return
          setRun(r)
          setError(null)
        })
        .catch((err: unknown) => alive && setError(err instanceof Error ? err.message : String(err)))
        .finally(() => {
          if (alive) timer = setTimeout(load, 2500)
        })
    }
    load()
    return () => {
      alive = false
      if (timer) clearTimeout(timer)
    }
  }, [sessionId, runId])
  return { run, error }
}

function StepBar({ steps, height = 4 }: { steps: WorkflowStep[]; height?: number }) {
  if (!steps.length) return null
  return (
    <span aria-hidden style={{ display: 'flex', gap: 2, flex: 1, minWidth: 40 }}>
      {steps.map((st) => (
        <span
          key={st.agentId}
          className={st.state === 'running' ? 'step-seg-run' : undefined}
          style={{ flex: 1, height, borderRadius: height, background: st.state === 'error' ? 'var(--err)' : st.state === 'running' ? 'var(--run)' : 'var(--ok)' }}
        />
      ))}
    </span>
  )
}

function WorkflowProgress({ runId }: { runId: string }) {
  const sessionId = useContext(SessionIdContext)
  const { run } = useWorkflowRun(sessionId ?? null, runId)
  const sum = summarizeWorkflow(run)
  if (!run || !sum.total) return null
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, paddingLeft: 32, minWidth: 0, fontSize: 12, color: 'var(--tx3)' }}>
      <span style={{ display: 'flex', width: 120, flexShrink: 0 }}>
        <StepBar steps={run.steps} />
      </span>
      <span style={{ flexShrink: 0, fontVariantNumeric: 'tabular-nums' }}>
        {sum.done + sum.failed}/{sum.total}
      </span>
      {sum.failed > 0 && <span style={{ flexShrink: 0, color: 'var(--err)' }}>{sum.failed} failed</span>}
      {sum.running.length > 0 && (
        <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          <span style={{ color: 'var(--run)' }}>●</span> {sum.running.join(', ')}
        </span>
      )}
    </div>
  )
}

function AgentDock({ tasks, onStop }: { tasks: BackgroundTask[]; onStop?: (taskId: string) => Promise<void> }) {
  const [stopping, setStopping] = useState<Set<string>>(() => new Set())
  const [open, setOpen] = useState(true)
  const openTask = useContext(SubagentOpen)
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(t)
  }, [])
  const stop = (id: string) => {
    if (!onStop) return
    setStopping((cur) => new Set(cur).add(id))
    onStop(id).catch(() =>
      setStopping((cur) => {
        const next = new Set(cur)
        next.delete(id)
        return next
      })
    )
  }
  return (
    <div role="status" aria-live="polite" style={{ border: '1px solid var(--line)', borderRadius: 8, background: 'var(--panel)', overflow: 'hidden', flexShrink: 0 }}>
      <button
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', padding: '10px 14px', fontSize: 13, fontWeight: 500, textAlign: 'left', cursor: 'pointer', minWidth: 0 }}
      >
        <Spinner size={13} />
        <span style={{ flexShrink: 0 }}>{dockLabel(tasks)}</span>
        {!open && (
          <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: 400, color: 'var(--tx3)' }}>
            {tasks.map((t) => t.description).join(' · ')}
          </span>
        )}
        <span style={{ flex: 1 }} />
        <Icon name={open ? 'expand_less' : 'expand_more'} size={18} color="var(--tx3)" />
      </button>
      {open &&
        tasks.map((t) => {
          const clickable = !!(t.ref && openTask)
          const runId = t.ref?.startsWith('workflow:') ? t.ref.slice(9) : null
          const busy = !!t.taskId && stopping.has(t.taskId)
          return (
            <div
              key={t.id}
              role={clickable ? 'button' : undefined}
              tabIndex={clickable ? 0 : undefined}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && e.target === e.currentTarget && t.ref) openTask?.(t.ref)
              }}
              onClick={() => t.ref && openTask?.(t.ref)}
              className={clickable ? 'step-row hover-row' : 'hover-row'}
              title={clickable ? 'Open details' : undefined}
              style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: '9px 14px', borderTop: '1px solid var(--line-soft)', fontSize: 13, minWidth: 0, cursor: clickable ? 'pointer' : undefined }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                <span style={{ width: 22, height: 22, borderRadius: 6, background: 'var(--hover)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <Icon name={kindIcon(t.kind)} size={14} color="var(--tx2)" />
                </span>
                <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: 500 }}>{t.description}</span>
                <span style={{ flexShrink: 0, fontSize: 11.5, color: 'var(--tx3)' }}>{t.kind.toLowerCase()}</span>
                <span style={{ flex: 1 }} />
                {t.lastTool && <span style={{ flexShrink: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', font: `11.5px ${MONO}`, color: 'var(--tx3)' }}>{t.lastTool}</span>}
                <span style={{ flexShrink: 0, color: 'var(--tx3)', fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>{t.startedAt ? elapsedLabel(now - Date.parse(t.startedAt)) : ''}</span>
                {onStop && t.taskId && (
                  <button
                    aria-label={`Stop ${t.description}`}
                    title="Stop this task"
                    disabled={busy}
                    className={busy ? undefined : 'row-actions'}
                    onClick={(e) => {
                      e.stopPropagation()
                      if (t.taskId) stop(t.taskId)
                    }}
                    style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0, height: 24, padding: '0 8px', border: '1px solid var(--line)', borderRadius: 6, fontSize: 11.5, color: 'var(--tx2)', cursor: 'pointer', opacity: busy ? 0.5 : undefined }}
                  >
                    <Icon name="stop" size={13} color="var(--tx3)" />
                    {busy ? 'Stopping…' : 'Stop'}
                  </button>
                )}
                {clickable && <Icon name="chevron_right" size={16} color="var(--tx3)" />}
              </div>
              {runId && <WorkflowProgress runId={runId} />}
            </div>
          )
        })}
    </div>
  )
}

const KIND_LABEL: Record<string, string> = { defer: 'Defer', dispute: 'Dispute', evidence: 'Add evidence', accept: 'Accept', fix: 'Fix' }

export function gateReply(hold: GateHold, kind: string): string {
  const ref = hold.target === 'finding' ? `finding ${hold.id.replace(/^finding:/, '').slice(0, 12)}` : hold.id.replace(/:.*/, '').toUpperCase() + ' ' + hold.id.replace(/^[^:]*:/, '').slice(0, 12)
  return `Gate ${ref} ("${hold.text}"): ${kind}. Gerekçe: `
}

function useGateAsk(sessionId: string | null): GateAsk | null {
  const [ask, setAsk] = useState<GateAsk | null>(null)
  useEffect(() => {
    setAsk(null)
    const api = window.kokpit
    if (!sessionId || !api?.gateAsk) return
    let alive = true
    let timer: ReturnType<typeof setTimeout> | undefined
    const load = () => {
      api
        .gateAsk(sessionId)
        .then((a) => alive && setAsk(a))
        .catch(() => alive && setAsk(null))
        .finally(() => {
          if (alive) timer = setTimeout(load, 8000)
        })
    }
    load()
    return () => {
      alive = false
      if (timer) clearTimeout(timer)
    }
  }, [sessionId])
  return ask
}

function GateCard({ ask, onReply }: { ask: GateAsk; onReply: (text: string) => void }) {
  const [index, setIndex] = useState(0)
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 30_000)
    return () => window.clearInterval(t)
  }, [])
  const at = Math.min(index, ask.holds.length - 1)
  const hold = ask.holds[at]
  if (!hold) return null
  const left = Math.max(0, Math.round((Date.parse(ask.deadline) - now) / 60_000))
  const step = (d: number) => setIndex((at + d + ask.holds.length) % ask.holds.length)
  return (
    <div role="region" aria-label="Gate decision" style={{ border: '1px solid var(--line)', borderRadius: 8, background: 'var(--panel)', boxShadow: 'var(--shadow)', flexShrink: 0 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 14px 0' }}>
        <span className="tint-tile" style={{ '--h': 75, width: 26, height: 26, borderRadius: 7, display: 'grid', placeItems: 'center', flexShrink: 0 } as CSSProperties}>
          <Icon name="gavel" size={16} />
        </span>
        <span style={{ fontSize: 13, fontWeight: 600 }}>Gate is waiting for you</span>
        <span style={{ fontSize: 12, color: 'var(--tx3)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0 }}>
          {[hold.seat?.replace(/^core:/, ''), hold.severity, `${at + 1} of ${ask.holds.length}`].filter(Boolean).join(' · ')}
        </span>
        <span style={{ flex: 1 }} />
        {ask.holds.length > 1 && (
          <span style={{ display: 'flex', gap: 2 }}>
            <button aria-label="Previous" className="menu-item" onClick={() => step(-1)} style={{ display: 'flex', padding: 2, borderRadius: 5, cursor: 'pointer' }}>
              <Icon name="chevron_left" size={18} color="var(--tx3)" />
            </button>
            <button aria-label="Next" className="menu-item" onClick={() => step(1)} style={{ display: 'flex', padding: 2, borderRadius: 5, cursor: 'pointer' }}>
              <Icon name="chevron_right" size={18} color="var(--tx3)" />
            </button>
          </span>
        )}
        <span style={{ fontSize: 12, color: 'var(--tx3)', whiteSpace: 'nowrap' }}>{left ? `waits ${left} min` : 'ends now'}</span>
      </div>
      <div className="selectable" style={{ padding: '8px 14px 0 50px', fontSize: 13, lineHeight: 1.55, color: 'var(--tx)' }}>
        {hold.text}
        {hold.place && <span style={{ marginLeft: 8, font: `11.5px ${MONO}`, color: 'var(--tx3)' }}>{hold.place}</span>}
      </div>
      {hold.consequence && <div style={{ padding: '4px 14px 0 50px', fontSize: 12, color: 'var(--tx3)' }}>{hold.consequence}</div>}
      <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8, padding: '10px 14px 12px 50px' }}>
        {hold.kinds.map((k, i) => (
          <button
            key={k}
            onClick={() => onReply(gateReply(hold, k))}
            style={{ height: 30, padding: '0 12px', borderRadius: 7, fontSize: 12.5, fontWeight: 500, cursor: 'pointer', ...(i === 0 ? { background: 'var(--pri)', color: 'var(--inv)' } : { border: '1px solid var(--line)', color: 'var(--tx)' }) }}
          >
            {KIND_LABEL[k] ?? k}
          </button>
        ))}
        <span style={{ flex: 1 }} />
        <span style={{ fontSize: 12, color: 'var(--tx3)' }}>A button fills the message box. Add the reason and send it to Claude.</span>
      </div>
    </div>
  )
}

function lastRunningStep(turns: { kind: string; steps?: Step[] }[]): Step | undefined {
  const last = turns[turns.length - 1]
  return last?.kind === 'claude' ? [...(last.steps ?? [])].reverse().find((st) => st.state === 'running' && st.meta !== 'in background') : undefined
}

const TOOL_VERBS: Record<string, string> = {
  Bash: 'Running',
  Read: 'Reading',
  Edit: 'Editing',
  MultiEdit: 'Editing',
  Write: 'Writing',
  Grep: 'Searching',
  Glob: 'Searching',
  WebFetch: 'Fetching',
  WebSearch: 'Searching the web',
  Agent: 'Starting a subagent',
  Task: 'Starting a subagent',
  Workflow: 'Starting a workflow',
  TodoWrite: 'Updating the todo list',
  Skill: 'Loading a skill',
  ToolSearch: 'Looking up tools'
}

const STEP_VERBS: Partial<Record<Step['kind'], string>> = {
  command: 'Running',
  read: 'Reading',
  edit: 'Editing',
  create: 'Writing',
  search: 'Searching',
  fetch: 'Fetching',
  jira: 'Calling Jira',
  todo: 'Updating the todo list'
}

export function activityLabel(activity: Activity | undefined, step?: Step): { label: string; detail?: string } {
  if (activity?.kind === 'retry') return { label: 'Retrying…', detail: activity.detail }
  if (activity?.kind === 'compacting') return { label: 'Compacting conversation…' }
  if (activity?.kind === 'writing') return { label: 'Writing…' }
  if (activity?.kind === 'tool' && activity.tool) {
    const mcp = activity.tool.startsWith('mcp__') ? activity.tool.split('__').slice(1).join(' · ') : ''
    return { label: mcp ? `Calling ${mcp}` : `${TOOL_VERBS[activity.tool] ?? `Using ${activity.tool}`}…`, detail: activity.detail }
  }
  if (activity?.kind === 'thinking') return { label: 'Thinking…' }
  if (step) return { label: `${STEP_VERBS[step.kind] ?? step.label}…`, detail: step.target }
  return { label: 'Working…' }
}

function WorkingRow({ since, label, detail }: { since?: string; label: string; detail?: string }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(t)
  }, [])
  const start = since ? Date.parse(since) : NaN
  return (
    <div role="status" aria-live="polite" style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, color: 'var(--tx2)', flexShrink: 0 }}>
      <Spinner size={12} />
      <span style={{ flexShrink: 0 }}>{label}</span>
      {detail && <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'var(--tx3)', font: `12px ${MONO}` }}>{detail}</span>}
      {Number.isFinite(start) && <span style={{ color: 'var(--tx3)', fontVariantNumeric: 'tabular-nums' }}>{elapsedLabel(now - start)}</span>}
    </div>
  )
}

const WorkOpenDefault = createContext(false)

function TaskCard({ items }: { items: Rich[] }) {
  const [open, setOpen] = useState(false)
  const main = items[items.length - 1] ?? []
  const plain = richToText(main)
  const long = items.length > 1 || plain.length > 420 || plain.split('\n').length > 6
  const shown = open ? items : [main]
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '12px 14px', border: '1px solid var(--line)', borderRadius: 8, background: 'var(--bg)', flexShrink: 0 }}>
      <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 600, color: 'var(--tx3)' }}>
        <Icon name="assignment" size={15} color="var(--tx3)" />
        Task
        {items.length > 1 && <span style={{ fontWeight: 400 }}>· {items.length} messages</span>}
      </span>
      {shown.map((text, i) => (
        <div
          key={i}
          className="selectable"
          style={{
            fontSize: 13,
            lineHeight: 1.55,
            color: 'var(--tx2)',
            whiteSpace: 'pre-wrap',
            overflowWrap: 'anywhere',
            ...(i > 0 ? { paddingTop: 8, borderTop: '1px solid var(--line-soft)' } : {}),
            ...(long && !open ? { display: '-webkit-box', WebkitLineClamp: 5, WebkitBoxOrient: 'vertical', overflow: 'hidden' } : {})
          }}
        >
          <RichText parts={text} />
        </div>
      ))}
      {long && (
        <button onClick={() => setOpen((v) => !v)} style={{ alignSelf: 'flex-start', display: 'flex', alignItems: 'center', gap: 4, fontSize: 12.5, fontWeight: 500, color: 'var(--tx2)', cursor: 'pointer' }}>
          {open ? 'Show less' : 'Show full task'}
          <Icon name={open ? 'expand_less' : 'expand_more'} size={16} color="var(--tx3)" />
        </button>
      )}
    </div>
  )
}

function SubagentModal({ sessionId, agentId, onBack, onClose }: { sessionId: string; agentId: string; onBack?: () => void; onClose: () => void }) {
  const [detail, setDetail] = useState<SubagentDetail | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const bodyRef = useRef<HTMLDivElement>(null)
  const pinned = useRef(true)
  const [runId, stepId] = agentId.includes('/') ? agentId.split('/') : [null, null]
  const { run } = useWorkflowRun(runId ? sessionId : null, runId)
  const step = run?.steps.find((s) => s.agentId === stepId)

  useEffect(() => {
    let alive = true
    let timer: ReturnType<typeof setTimeout> | undefined
    const load = () => {
      const api = window.kokpit
      if (!api) return
      api
        .subagentDetail(sessionId, agentId)
        .then((d) => {
          if (!alive) return
          setDetail(d)
          setError(null)
          if (!d.agent.finished) timer = setTimeout(load, 2000)
        })
        .catch((err: unknown) => {
          if (!alive) return
          setError(err instanceof Error ? err.message : String(err))
          timer = setTimeout(load, 4000)
        })
    }
    load()
    return () => {
      alive = false
      if (timer) clearTimeout(timer)
    }
  }, [sessionId, agentId])

  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000)
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      ;(onBack ?? onClose)()
    }
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.clearInterval(t)
      window.removeEventListener('keydown', onKey, true)
    }
  }, [onBack, onClose])

  const view = useMemo(() => (detail ? toDetailView(detail, Date.now()) : null), [detail])
  useEffect(() => {
    const el = bodyRef.current
    if (el && pinned.current) el.scrollTop = el.scrollHeight
  }, [view])

  const running = step ? step.state === 'running' : detail ? !detail.agent.finished : false
  const failed = step?.state === 'error'
  const turns = view?.turns ?? []
  const firstReply = turns.findIndex(
    (t) => t.kind === 'ask' || (t.kind === 'claude' && !!(t.parts?.length || t.steps.length || t.output || t.markdown || t.blocks?.length))
  )
  const leadEnd = firstReply === -1 ? turns.length : firstReply
  const inTask = (t: Turn, i: number) => i < leadEnd && (t.kind === 'user' || (t.kind === 'earlier' && !!t.tone))
  const taskItems = turns.flatMap((t, i): Rich[] => (!inTask(t, i) ? [] : t.kind === 'user' ? [t.text] : t.kind === 'earlier' ? [[t.text]] : []))
  const rest = turns.filter((t, i) => !inTask(t, i))
  const steps = turns.reduce((n, t) => n + (t.kind === 'claude' ? (t.parts?.length ? t.parts.flatMap((p) => (p.kind === 'steps' ? p.steps : [])).length : t.steps.length) : 0), 0)
  const took = step?.startedAt ? elapsedLabel((step.endedAt ? Date.parse(step.endedAt) : now) - Date.parse(step.startedAt)) : ''
  const sub = [step ? phaseName(step.phase) : detail?.agent.type, steps ? plural(steps, 'step') : '', took].filter(Boolean).join(' · ')

  return (
    <div
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
      className="overlay"
      style={{ position: 'fixed', inset: 0, zIndex: 60, background: 'var(--scrim)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 40 }}
    >
      <div
        role="dialog"
        aria-modal
        aria-label="Subagent"
        style={{ width: 860, maxWidth: '100%', height: '84vh', display: 'flex', flexDirection: 'column', background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 14, boxShadow: 'var(--pop)', overflow: 'hidden' }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 18px', borderBottom: '1px solid var(--line)' }}>
          {onBack ? (
            <button onClick={onBack} aria-label="Back to workflow run" title="Back to workflow run" className="menu-item" style={{ width: 30, height: 30, borderRadius: 8, display: 'grid', placeItems: 'center', flexShrink: 0, cursor: 'pointer' }}>
              <Icon name="arrow_back" size={18} color="var(--tx2)" />
            </button>
          ) : (
            <span style={{ width: 30, height: 30, borderRadius: 8, background: 'var(--hover)', display: 'grid', placeItems: 'center', flexShrink: 0 }}>
              <Icon name="smart_toy" size={17} color="var(--tx2)" />
            </span>
          )}
          <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0, flex: 1 }}>
            <span style={{ fontSize: 14, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {step?.label || detail?.agent.description || 'Subagent'}
            </span>
            <span style={{ fontSize: 12, color: 'var(--tx3)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', fontVariantNumeric: 'tabular-nums' }}>{detail || step ? sub : 'Loading…'}</span>
          </div>
          {(detail || step) && (
            <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 500, color: running ? 'var(--run)' : failed ? 'var(--err)' : 'var(--ok)' }}>
              {running ? <Spinner size={11} /> : <Icon name={failed ? 'error' : 'check_circle'} size={16} color={failed ? 'var(--err)' : 'var(--ok)'} />}
              {running ? 'Running' : failed ? 'Failed' : 'Done'}
            </span>
          )}
          <button onClick={onClose} aria-label="Close" className="menu-item" style={{ display: 'flex', padding: 4, borderRadius: 6, cursor: 'pointer' }}>
            <Icon name="close" size={18} color="var(--tx2)" />
          </button>
        </div>
        <div
          ref={bodyRef}
          onScroll={(e) => {
            const el = e.currentTarget
            pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40
          }}
          style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: '18px 24px 22px', display: 'flex', flexDirection: 'column', gap: 18 }}
        >
          {error && <span style={{ fontSize: 12.5, color: 'var(--err)' }}>{error}</span>}
          {!view && !error && (
            <span style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, color: 'var(--tx3)' }}>
              <Spinner size={11} /> Loading…
            </span>
          )}
          {taskItems.length > 0 && <TaskCard items={taskItems} />}
          <WorkOpenDefault.Provider value>
            {rest.map((t, i) => (
              <TurnView key={i} turn={t} />
            ))}
          </WorkOpenDefault.Provider>
          {view && !rest.length && running && <span style={{ fontSize: 12.5, color: 'var(--tx3)' }}>No activity yet.</span>}
          {running && <WorkingRow since={detail?.activeSince} {...activityLabel(undefined, lastRunningStep(turns))} />}
        </div>
      </div>
    </div>
  )
}

function emptyShellNote(command: string): string {
  const target = redirectTarget(command)
  if (target === '/dev/null') return 'No output. The command throws its output away.'
  return target ? `No output here. The command writes its output to ${target}` : 'No output yet.'
}

function CommandModal({ icon, title, sub, onClose, children, wide, fill }: { icon: string; title: string; sub?: string; onClose: () => void; children: ReactNode; wide?: boolean; fill?: boolean }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      onClose()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose])
  return (
    <div
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
      className="overlay"
      style={{ position: 'fixed', inset: 0, zIndex: 60, background: 'var(--scrim)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 40 }}
    >
      <div
        role="dialog"
        aria-modal
        aria-label={title}
        style={{ width: wide ? 1240 : 860, maxWidth: '100%', maxHeight: wide ? '90vh' : '80vh', height: wide ? '90vh' : undefined, display: 'flex', flexDirection: 'column', background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 14, boxShadow: 'var(--pop)', overflow: 'hidden' }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '14px 18px', borderBottom: '1px solid var(--line)' }}>
          <Icon name={icon} size={20} color="var(--tx2)" />
          <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0, flex: 1 }}>
            <span style={{ fontSize: 14, fontWeight: 600 }}>{title}</span>
            {sub && <span style={{ fontSize: 12, color: 'var(--tx3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{sub}</span>}
          </div>
          <button onClick={onClose} aria-label="Close" style={{ display: 'flex', padding: 4, borderRadius: 6, cursor: 'pointer' }}>
            <Icon name="close" size={18} color="var(--tx2)" />
          </button>
        </div>
        <div className="selectable" style={{ flex: 1, minHeight: 0, overflow: fill ? 'hidden' : 'auto', display: fill ? 'flex' : undefined, flexDirection: fill ? 'column' : undefined }}>
          {children}
        </div>
      </div>
    </div>
  )
}

function WorkingTreeDiff({ files }: { files: DetailFile[] }) {
  if (!files.length) return <div style={{ padding: '16px 20px', fontSize: 13, color: 'var(--tx3)' }}>No changes in the working tree.</div>
  return (
    <>
      {files.map((f) => (
        <div key={f.path} style={{ borderBottom: '1px solid var(--line)' }}>
          <DiffFileHeader f={{ ...f, included: true }} />
          {f.lines.map((l, i) => (
            <DiffRow key={i} l={l} />
          ))}
        </div>
      ))}
    </>
  )
}

function ShellOutputModal({ sessionId, taskId, command, onClose }: { sessionId: string; taskId: string; command: string; onClose: () => void }) {
  const [out, setOut] = useState<{ text: string; truncated: boolean; missing: boolean; source?: string } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const bodyRef = useRef<HTMLPreElement>(null)
  const pinned = useRef(true)

  useEffect(() => {
    let alive = true
    let timer: ReturnType<typeof setTimeout> | undefined
    const load = () => {
      window.kokpit
        ?.taskOutput(sessionId, taskId)
        .then((o) => alive && (setOut(o), setError(null)))
        .catch((err: unknown) => alive && setError(err instanceof Error ? err.message : String(err)))
        .finally(() => {
          if (alive) timer = setTimeout(load, 1500)
        })
    }
    load()
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      onClose()
    }
    window.addEventListener('keydown', onKey, true)
    return () => {
      alive = false
      if (timer) clearTimeout(timer)
      window.removeEventListener('keydown', onKey, true)
    }
  }, [sessionId, taskId, onClose])

  useEffect(() => {
    const el = bodyRef.current
    if (el && pinned.current) el.scrollTop = el.scrollHeight
  }, [out])

  return (
    <div
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
      className="overlay"
      style={{ position: 'fixed', inset: 0, zIndex: 60, background: 'var(--scrim)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 40 }}
    >
      <div
        role="dialog"
        aria-modal
        aria-label="Shell output"
        style={{ width: 820, maxWidth: '100%', height: '70vh', display: 'flex', flexDirection: 'column', background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 14, boxShadow: 'var(--pop)', overflow: 'hidden' }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '14px 18px', borderBottom: '1px solid var(--line)' }}>
          <Icon name="terminal" size={20} color="var(--tx2)" />
          <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0, flex: 1 }}>
            <span style={{ fontSize: 14, fontWeight: 600 }}>Background shell</span>
            <span style={{ fontSize: 12, color: 'var(--tx3)', fontFamily: MONO }}>{out?.source ? `${taskId} · from ${out.source}` : taskId}{out?.truncated ? ' · showing the end' : ''}</span>
          </div>
          <button onClick={onClose} aria-label="Close" style={{ display: 'flex', padding: 4, borderRadius: 6, cursor: 'pointer' }}>
            <Icon name="close" size={18} color="var(--tx2)" />
          </button>
        </div>
        <pre
          ref={bodyRef}
          className="selectable"
          onScroll={(e) => {
            const el = e.currentTarget
            pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40
          }}
          style={{ flex: 1, minHeight: 0, margin: 0, overflow: 'auto', padding: '16px 20px', font: `12px/1.55 ${MONO}`, color: 'var(--tx)', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}
        >
          {error ? error : !out ? 'Loading…' : out.missing ? 'No output file yet.' : out.text || emptyShellNote(command)}
        </pre>
      </div>
    </div>
  )
}

function WorkflowModal({ sessionId, runId, onOpenStep, onClose }: { sessionId: string; runId: string; onOpenStep: (ref: string) => void; onClose: () => void }) {
  const { run, error } = useWorkflowRun(sessionId, runId)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000)
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      onClose()
    }
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.clearInterval(t)
      window.removeEventListener('keydown', onKey, true)
    }
  }, [onClose])

  const sum = useMemo(() => summarizeWorkflow(run), [run])
  const running = sum.running.length > 0
  const first = run?.steps.find((st) => st.startedAt)?.startedAt
  const lastEnd = run?.steps.reduce((m, st) => (st.endedAt && st.endedAt > m ? st.endedAt : m), '') ?? ''
  const total = first ? (running ? now : Date.parse(lastEnd || first)) - Date.parse(first) : 0
  const took = (st: WorkflowStep) => (st.startedAt ? elapsedLabel((st.endedAt ? Date.parse(st.endedAt) : now) - Date.parse(st.startedAt)) : '')
  const stateIcon = (state: WorkflowStep['state'], size = 16) =>
    state === 'running' ? <Spinner size={size - 5} width={1.75} /> : <Icon name={state === 'error' ? 'error' : 'check_circle'} size={size} color={state === 'error' ? 'var(--err)' : 'var(--ok)'} />

  return (
    <div
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
      className="overlay"
      style={{ position: 'fixed', inset: 0, zIndex: 60, background: 'var(--scrim)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 40 }}
    >
      <div
        role="dialog"
        aria-modal
        aria-label="Workflow run"
        style={{ width: 720, maxWidth: '100%', maxHeight: '82vh', display: 'flex', flexDirection: 'column', background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 14, boxShadow: 'var(--pop)', overflow: 'hidden' }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: '14px 18px', borderBottom: '1px solid var(--line)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ width: 30, height: 30, borderRadius: 8, background: 'var(--hover)', display: 'grid', placeItems: 'center', flexShrink: 0 }}>
              <Icon name="account_tree" size={17} color="var(--tx2)" />
            </span>
            <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0, flex: 1 }}>
              <span style={{ fontSize: 14, fontWeight: 600 }}>Workflow run</span>
              <span style={{ fontSize: 12, color: 'var(--tx3)', fontFamily: MONO, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{runId}</span>
            </div>
            {run && (
              <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 500, color: running ? 'var(--run)' : sum.failed ? 'var(--err)' : 'var(--ok)' }}>
                {stateIcon(running ? 'running' : sum.failed ? 'error' : 'done', 15)}
                {running ? 'Running' : sum.failed ? `${sum.failed} failed` : 'Done'}
              </span>
            )}
            <button onClick={onClose} aria-label="Close" className="menu-item" style={{ display: 'flex', padding: 4, borderRadius: 6, cursor: 'pointer' }}>
              <Icon name="close" size={18} color="var(--tx2)" />
            </button>
          </div>
          {run && sum.total > 0 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, fontSize: 12, color: 'var(--tx3)' }}>
              <StepBar steps={run.steps} height={5} />
              <span style={{ flexShrink: 0, fontVariantNumeric: 'tabular-nums' }}>
                {sum.done + sum.failed} of {sum.total} steps · {elapsedLabel(total)}
              </span>
            </div>
          )}
        </div>
        <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: '6px 18px 16px' }}>
          {error && <div style={{ padding: '10px 0', fontSize: 12.5, color: 'var(--err)' }}>{error}</div>}
          {!run && !error && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 0', fontSize: 12.5, color: 'var(--tx3)' }}>
              <Spinner size={11} /> Loading…
            </div>
          )}
          {run && !run.steps.length && <div style={{ padding: '10px 0', fontSize: 12.5, color: 'var(--tx3)' }}>No steps have started yet.</div>}
          {sum.phases.map((ph, i) => (
            <div key={`${ph.name}-${i}`} style={{ display: 'flex', flexDirection: 'column' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '14px 0 6px', fontSize: 12.5, fontWeight: 600, color: 'var(--tx2)' }}>
                <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{ph.name}</span>
                <span style={{ fontWeight: 400, fontSize: 12, color: 'var(--tx3)', fontVariantNumeric: 'tabular-nums' }}>
                  {ph.done}/{ph.steps.length}
                </span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', borderLeft: '1px solid var(--line)', marginLeft: 7, paddingLeft: 10 }}>
                {ph.steps.map((st) => (
                  <button
                    key={st.agentId}
                    className="menu-item"
                    onClick={() => onOpenStep(`${runId}/${st.agentId}`)}
                    title="Open this step"
                    style={{ display: 'flex', alignItems: 'center', gap: 10, height: 32, padding: '0 8px', borderRadius: 6, fontSize: 13, textAlign: 'left', cursor: 'pointer' }}
                  >
                    <span style={{ width: 16, display: 'flex', justifyContent: 'center', flexShrink: 0 }}>{stateIcon(st.state)}</span>
                    <span
                      style={{
                        flex: 1,
                        minWidth: 0,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                        color: st.state === 'error' ? 'var(--err)' : 'var(--tx)',
                        fontWeight: st.state === 'running' ? 500 : 400
                      }}
                    >
                      {st.label}
                    </span>
                    <span style={{ flexShrink: 0, fontSize: 12, color: st.state === 'running' ? 'var(--run)' : 'var(--tx3)', fontVariantNumeric: 'tabular-nums' }}>{took(st)}</span>
                    <Icon name="chevron_right" size={16} color="var(--tx3)" />
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

export function turnKeys(turns: Turn[]): [Turn, string][] {
  let anchor = 'start'
  let n = 0
  return turns.map((t) => {
    if (t.kind === 'earlier') return [t, 'earlier']
    if (t.kind === 'user' && t.uuid) {
      anchor = t.uuid
      n = 0
      return [t, t.uuid]
    }
    n += 1
    return [t, `${anchor}:${n}`]
  })
}

export const PANEL_MIN = 600
const PANEL_RESERVE = 780

export function clampPanelWidth(width: number, viewport: number): number {
  return Math.round(Math.max(PANEL_MIN, Math.min(width, viewport - PANEL_RESERVE)))
}

function PanelResizer({ width, onWidth }: { width: number; onWidth: (w: number) => void }) {
  const drag = useRef<{ x: number; w: number } | null>(null)
  const set = (w: number) => onWidth(clampPanelWidth(w, window.innerWidth))
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize panel"
      aria-valuenow={width}
      aria-valuemin={PANEL_MIN}
      tabIndex={0}
      title="Drag to resize · double-click to reset"
      onPointerDown={(e) => {
        e.preventDefault()
        e.currentTarget.setPointerCapture(e.pointerId)
        drag.current = { x: e.clientX, w: width }
      }}
      onPointerMove={(e) => drag.current && set(drag.current.w + drag.current.x - e.clientX)}
      onPointerUp={(e) => {
        drag.current = null
        e.currentTarget.releasePointerCapture(e.pointerId)
      }}
      onDoubleClick={() => set(PANEL_MIN)}
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft') set(width + 40)
        else if (e.key === 'ArrowRight') set(width - 40)
        else return
        e.preventDefault()
      }}
      className="panel-resizer"
      style={{ position: 'absolute', top: 0, bottom: 0, left: 0, width: 6, cursor: 'col-resize', zIndex: 5 }}
    />
  )
}

const CONTEXT_LINES = 3

export function diffContext(lines: DiffLine[], index: number): string {
  const from = Math.max(0, index - CONTEXT_LINES)
  const to = Math.min(lines.length, index + CONTEXT_LINES + 1)
  return lines
    .slice(from, to)
    .filter((l) => l.sign !== '@')
    .map((l) => `${l.sign}${l.t}`)
    .join('\n')
}

export function reviewMessage(selected: string[], notes: Record<string, Record<string, string>>, diff: Record<string, DiffLine[]>): string {
  const comments: string[] = []
  const quiet: string[] = []
  for (const path of selected) {
    const lines = diff[path] ?? []
    const m = Object.entries(notes[path] ?? {}).filter(([, t]) => t.trim())
    if (!m.length) quiet.push(path)
    for (const [key, t] of m) {
      if (key === 'file') comments.push(`- ${path}: ${t}`)
      else {
        const index = indexOfKey(lines, key)
        const l = lines[index]
        const at = l ? ` line ${l.n || l.o}` : ''
        const code = l ? diffContext(lines, index) : ''
        const block = code ? `\n  \`\`\`diff\n${code.split('\n').map((x) => `  ${x}`).join('\n')}\n  \`\`\`` : ''
        comments.push(`- ${path}${at}: ${t}${block}`)
      }
    }
  }
  const parts = ['Review of your changes:']
  if (comments.length) parts.push('Comments:', ...comments)
  if (quiet.length) parts.push(`Looks good: ${quiet.join(', ')}`)
  if (!selected.length) parts.push('Looks good, continue.')
  return parts.join('\n')
}

export function unansweredPrompt(turns: Turn[]): number {
  const last = turns[turns.length - 1]
  const onlyHooks =
    last?.kind === 'claude' &&
    !last.markdown &&
    !last.output &&
    !last.text &&
    !last.parts?.some((p) => p.kind !== 'steps') &&
    last.steps.every((s) => s.label.startsWith('Hook · '))
  const at = onlyHooks ? turns.length - 2 : turns.length - 1
  return turns[at]?.kind === 'user' ? at : -1
}

export const stripImageMarkers = (text: string) => text.replace(/^(\[Image #\d+\]\s*)+/, '')

function lastClaudeText(turns: Turn[]): string {
  const last = [...turns].reverse().find((t) => t.kind === 'claude')
  if (!last || last.kind !== 'claude') return ''
  return [last.markdown ?? '', ...(last.parts ?? []).map((p) => (p.kind === 'text' ? p.text : ''))].join('\n')
}

function ThinkingPart({ text }: { text: string }) {
  const [open, setOpen] = useState(false)
  return (
    <div style={{ display: 'flex', flexDirection: 'column' }}>
      <button
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="step-row"
        style={{ display: 'flex', alignItems: 'center', gap: 8, height: 28, padding: '0 8px', margin: '0 -8px', borderRadius: 6, fontSize: 12.5, color: 'var(--tx3)', textAlign: 'left', cursor: 'pointer' }}
      >
        <Icon name="psychology" size={16} color="var(--tx3)" />
        <span style={{ fontStyle: 'italic' }}>Thinking</span>
        <span style={{ flex: 1 }} />
        <Icon name={open ? 'expand_less' : 'expand_more'} size={18} color="var(--tx3)" />
      </button>
      {open && (
        <div style={{ margin: '2px 0 4px 24px', paddingLeft: 12, borderLeft: '2px solid var(--line)' }}>
          <Markdown source={text} size={12.5} muted />
        </div>
      )}
    </div>
  )
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

const EDIT_TOOLS = new Set(['Edit', 'MultiEdit', 'Write'])

export function approvalRequest(p: PendingAsk, cwd: string): ApprovalRequest {
  const waited = relativeTime(p.createdAt, Date.now())
  if (EDIT_TOOLS.has(p.toolName)) {
    const s = (v: unknown) => (typeof v === 'string' ? v : '')
    const pairs: [string, string][] =
      p.toolName === 'Write'
        ? [['', s(p.input['content'])]]
        : p.toolName === 'MultiEdit'
          ? (Array.isArray(p.input['edits']) ? p.input['edits'] : []).map((e: Record<string, unknown>) => [s(e['old_string']), s(e['new_string'])])
          : [[s(p.input['old_string']), s(p.input['new_string'])]]
    const lines = (t: string) => (t ? t.split('\n') : [])
    const preview = pairs.map(([o, n]) => [...lines(o).map((l) => `- ${l}`), ...lines(n).map((l) => `+ ${l}`)].join('\n')).join('\n\n')
    return {
      type: 'edit',
      action: p.title,
      file: s(p.input['file_path']).replace(`${cwd}/`, ''),
      add: pairs.reduce((n, [, b]) => n + lines(b).length, 0),
      del: pairs.reduce((n, [a]) => n + lines(a).length, 0),
      rule: p.toolName,
      waited,
      preview: preview.length > 20_000 ? `${preview.slice(0, 20_000)}\n…` : preview
    }
  }
  return { type: 'command', action: p.title, command: p.detail, cwd, rule: p.toolName, waited }
}

export const runsInBackground = (st: Step) => st.state === 'running' && (st.meta === 'in background' || !!st.agent)

function WorkBlock({ parts }: { parts: TurnPart[] }) {
  const [open, setOpen] = useState(useContext(WorkOpenDefault))
  const steps = parts.flatMap((p) => (p.kind === 'steps' ? p.steps : []))
  const thoughts = parts.filter((p) => p.kind === 'thinking').length
  const errors = steps.filter((st) => st.state === 'error').length
  const running = steps.filter((st) => (st.state === 'running' && !runsInBackground(st)) || isPinnedStep(st))
  const summary = [steps.length ? plural(steps.length, 'step') : '', thoughts && !steps.length ? 'thinking' : '']
    .filter(Boolean)
    .join(' · ')
  return (
    <div style={{ display: 'flex', flexDirection: 'column' }}>
      <button
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="step-row"
        style={{ display: 'flex', alignItems: 'center', alignSelf: 'flex-start', gap: 6, height: 26, padding: '0 8px', margin: '0 -8px', borderRadius: 6, fontSize: 12.5, color: 'var(--tx3)', textAlign: 'left', cursor: 'pointer' }}
      >
        <Icon name={running.some((st) => st.state === 'running') ? 'progress_activity' : 'construction'} size={15} color={running.some((st) => st.state === 'running') ? 'var(--run)' : 'var(--tx3)'} />
        {summary && <span>{summary}</span>}
        {errors > 0 && <span style={{ color: 'var(--err)' }}>· {errors} failed</span>}
        <Icon name={open ? 'expand_less' : 'chevron_right'} size={16} color="var(--tx3)" />
      </button>
      {open ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, margin: '2px 0 4px 7px', padding: '2px 0 4px 12px', borderLeft: '1px solid var(--line)' }}>
          {parts.map((p, i) =>
            p.kind === 'steps' ? (
              <div key={i} style={{ display: 'flex', flexDirection: 'column' }}>
                {p.steps.map((st, j) => (
                  <StepRow key={j} step={st} />
                ))}
              </div>
            ) : (
              <ThinkingPart key={i} text={p.text} />
            )
          )}
        </div>
      ) : (
        running.map((st, i) => <StepRow key={i} step={st} />)
      )}
    </div>
  )
}

type PartGroup = { kind: 'text'; text: string } | { kind: 'work'; parts: TurnPart[] }

export function unsentQueued(state: string | undefined, turnOver: boolean): boolean {
  if (state === 'started' || state === 'completed') return false
  return !!state || turnOver
}

export function groupParts(parts: TurnPart[]): PartGroup[] {
  const groups: PartGroup[] = []
  for (const p of parts) {
    if (p.kind === 'text') {
      groups.push({ kind: 'text', text: p.text })
      continue
    }
    const last = groups[groups.length - 1]
    if (last?.kind === 'work') last.parts.push(p)
    else groups.push({ kind: 'work', parts: [p] })
  }
  return groups
}

function OrderedParts({ parts }: { parts: TurnPart[] }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {groupParts(parts).map((g, i) =>
        g.kind === 'text' ? (
          isLimitText(g.text) ? (
            <Banner key={i} tone="error">
              {g.text.trim()}
            </Banner>
          ) : (
            <Markdown key={i} source={g.text} size={13.5} />
          )
        ) : (
          <Fragment key={i}>
            <WorkBlock parts={g.parts} />
            <ToolImages steps={g.parts.flatMap((p) => (p.kind === 'steps' ? p.steps : []))} />
          </Fragment>
        )
      )}
    </div>
  )
}

type RewindTarget = { uuid?: string; parentUuid: string; text: string }
const RewindOpen = createContext<((t: RewindTarget) => void) | null>(null)

const noteTime = (at: string) => {
  const d = new Date(at)
  if (!Number.isFinite(d.getTime())) return ''
  const time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
  return d.toDateString() === new Date().toDateString() ? time : `${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} ${time}`
}

function TurnView({ turn, onLoadEarlier }: { turn: Turn; onLoadEarlier?: () => void }) {
  const rewind = useContext(RewindOpen)
  if (turn.kind === 'earlier' && turn.tone)
    return turn.tone === 'error' && !turn.resolved ? (
      <div style={{ flexShrink: 0 }}>
        <Banner tone="error">{turn.text}</Banner>
      </div>
    ) : (
      <div className="selectable" style={{ alignSelf: 'flex-start', display: 'flex', alignItems: 'flex-start', gap: 8, padding: '8px 12px', border: '1px solid var(--line)', borderRadius: 8, fontSize: 12.5, lineHeight: 1.5, color: 'var(--tx2)', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', flexShrink: 0 }}>
        <Icon name={turn.resolved ? 'history' : 'info'} size={16} color="var(--tx3)" />
        <span>{turn.text}</span>
        {turn.at && <span style={{ flexShrink: 0, color: 'var(--tx3)' }}>{noteTime(turn.at)}</span>}
      </div>
    )
  if (turn.kind === 'earlier')
    return (
      <div
        role={turn.more && onLoadEarlier ? 'button' : undefined}
        title={turn.more && onLoadEarlier ? 'Load earlier turns' : undefined}
        onClick={turn.more ? onLoadEarlier : undefined}
        style={{
          cursor: turn.more && onLoadEarlier ? 'pointer' : undefined,
          alignSelf: 'center',
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          height: 26,
          padding: '0 10px',
          border: '1px solid var(--line)',
          borderRadius: 13,
          fontSize: 12,
          color: 'var(--tx3)',
          background: 'var(--panel)',
          flexShrink: 0
        }}
      >
        <Icon name="unfold_less" size={15} />
        {turn.text}
      </div>
    )
  if (turn.kind === 'user')
    return (
      <div
        className="selectable turn-user"
        style={{
          alignSelf: 'flex-end',
          maxWidth: '84%',
          background: 'var(--panel)',
          border: '1px solid var(--line)',
          borderRadius: '12px 12px 4px 12px',
          padding: '10px 14px',
          fontSize: 13.5,
          lineHeight: 1.55,
          textWrap: 'pretty',
          whiteSpace: 'pre-wrap',
          overflowWrap: 'anywhere',
          flexShrink: 0,
          position: 'relative'
        }}
      >
        <RichText parts={turn.text} />
        {rewind && turn.parentUuid && (
          <button
            className="turn-rewind"
            onClick={() => rewind({ uuid: turn.uuid, parentUuid: turn.parentUuid ?? '', text: richToText(turn.text) })}
            title="Edit this message and continue from here in a new branch"
            style={{ position: 'absolute', left: -34, top: 6, display: 'flex', padding: 4, borderRadius: 6, cursor: 'pointer' }}
          >
            <Icon name="edit_note" size={18} color="var(--tx3)" />
          </button>
        )}
      </div>
    )
  if (turn.kind === 'ask')
    return (
      <ApprovalCard
        request={turn.request}
        onAllow={() => console.log('allow once')}
        onAlwaysAllow={() => console.log('always allow', turn.request)}
        onDeny={() => console.log('deny')}
        onAnswer={(key) => console.log('answer', key)}
        onViewDiff={() => console.log('view diff')}
      />
    )
  const m = turn.meta
  return (
    <div className="turn" style={{ display: 'flex', flexDirection: 'column', gap: 8, flexShrink: 0 }}>
      {turn.parts?.length ? (
        <OrderedParts parts={turn.parts} />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          {turn.steps.map((s, i) => (
            <StepRow key={i} step={s} />
          ))}
        </div>
      )}
      {turn.parts?.length ? null : turn.output ? (
        <div
          className="selectable"
          style={{
            padding: '12px 14px',
            background: 'var(--code)',
            border: '1px solid var(--line-soft)',
            borderRadius: 9,
            fontSize: 13,
            lineHeight: 1.6,
            color: 'var(--tx)',
            whiteSpace: 'pre-wrap',
            overflowWrap: 'anywhere'
          }}
        >
          {turn.output}
        </div>
      ) : turn.markdown ? (
        <Markdown source={turn.markdown} size={13.5} />
      ) : turn.blocks?.length ? (
        <div
          className="selectable"
          style={{ fontSize: 13.5, lineHeight: 1.6, textWrap: 'pretty', display: 'flex', flexDirection: 'column', gap: 10 }}
        >
          {turn.blocks.map((b, i) =>
            b.kind === 'pre' ? (
              <pre key={i} style={PRE}>
                {b.text}
              </pre>
            ) : (
              <div key={i} style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                <RichText parts={b.text} />
              </div>
            )
          )}
        </div>
      ) : (
        turn.text && (
          <div className="selectable" style={{ fontSize: 13.5, lineHeight: 1.6, textWrap: 'pretty' }}>
            <RichText parts={turn.text} />
          </div>
        )
      )}
      {m && (
        <div className="turn-meta" style={{ display: 'flex', gap: 8, fontSize: 11.5, color: 'var(--tx3)' }}>
          {[m.model, m.thinking && `Thinking: ${m.thinking}`, m.time, m.cost].filter(Boolean).map((t, i) => (
            <Fragment key={`${i}-${t}`}>
              {i > 0 && <span>·</span>}
              <span style={t === m.cost ? { fontFamily: MONO } : undefined}>{t}</span>
            </Fragment>
          ))}
        </div>
      )}
    </div>
  )
}

function CommentEditor({
  label,
  initial,
  onSave,
  onCancel,
  onDelete
}: {
  label: string
  initial: string
  onSave: (t: string) => void
  onCancel: () => void
  onDelete?: () => void
}) {
  const [t, setT] = useState(initial)
  return (
    <div
      style={{
        margin: '8px 16px 10px 56px',
        border: '1px solid var(--line)',
        borderRadius: 9,
        background: 'var(--panel)',
        boxShadow: 'var(--shadow)',
        fontFamily: 'var(--font-ui)',
        padding: '9px 12px',
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        position: 'sticky',
        left: 0,
        width: 440,
        maxWidth: 'calc(100% - 72px)'
      }}
    >
      <span style={{ fontSize: 12, color: 'var(--tx3)' }}>{label}</span>
      <textarea
        autoFocus
        className="bare"
        value={t}
        onChange={(e) => setT(e.target.value)}
        onKeyDown={(e) => {
          e.stopPropagation()
          if (e.key === 'Escape') onCancel()
          if (e.key === 'Enter' && e.metaKey && t.trim()) onSave(t.trim())
        }}
        placeholder="What should Claude change here?"
        rows={3}
        style={{ font: '13px/1.5 var(--font-ui)', color: 'var(--tx)', background: 'none', border: 0, outline: 'none', resize: 'vertical' }}
      />
      <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
        {onDelete && (
          <button onClick={onDelete} style={{ marginRight: 'auto', fontSize: 12.5, fontWeight: 500, color: 'var(--err)', padding: '0 4px' }}>
            Delete
          </button>
        )}
        <PanelButton onClick={onCancel}>Cancel</PanelButton>
        <PanelButton primary onClick={() => t.trim() && onSave(t.trim())}>
          Save comment
        </PanelButton>
      </div>
    </div>
  )
}

export function DiffRow({ l, segs, onLineClick, onOpen, editor }: { l: DiffLine; segs?: Segment[] | null; onLineClick?: () => void; onOpen?: () => void; editor?: ReactNode }) {
  return (
    <>
      <div
        className="selectable"
        data-change={l.sign === '+' || l.sign === '-' ? '1' : undefined}
        title={onOpen ? '⌘-click to open this line in VS Code' : undefined}
        onClickCapture={
          onOpen
            ? (e) => {
                if (!e.metaKey) return
                e.preventDefault()
                e.stopPropagation()
                onOpen()
              }
            : undefined
        }
        style={{
          display: 'grid',
          gridTemplateColumns: '38px 38px 18px minmax(0, 1fr)',
          alignItems: 'start',
          paddingRight: 16,
          font: `12px/20px ${MONO}`,
          background: LINE_BG[l.sign],
          color: l.sign === '@' ? 'var(--tx3)' : 'var(--tx)'
        }}
      >
        <span
          role={onLineClick ? 'button' : undefined}
          title={onLineClick ? 'Comment on this line' : undefined}
          onClick={onLineClick}
          style={{ textAlign: 'right', paddingRight: 6, color: 'var(--tx3)', cursor: onLineClick ? 'pointer' : undefined }}
        >
          {l.o}
        </span>
        <span
          role={onLineClick ? 'button' : undefined}
          onClick={onLineClick}
          style={{ textAlign: 'right', paddingRight: 6, color: 'var(--tx3)', cursor: onLineClick ? 'pointer' : undefined }}
        >
          {l.n}
        </span>
        <span style={{ color: SIGN_FG[l.sign], textAlign: 'center' }}>{l.sign}</span>
        <span style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{segs ? segs.map((s, i) => (s.cls ? <span key={i} className={s.cls}>{s.text}</span> : s.text)) : l.t}</span>
      </div>
      {l.comment && (
        <div
          style={{
            margin: '8px 16px 10px 56px',
            border: '1px solid var(--line)',
            borderRadius: 9,
            background: 'var(--panel)',
            boxShadow: 'var(--shadow)',
            fontFamily: 'var(--font-ui)',
            flexShrink: 0
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '9px 12px 0' }}>
            <Avatar initials={l.comment.initials} />
            <span style={{ fontSize: 12.5, fontWeight: 500 }}>{l.comment.author}</span>
            <span style={{ fontSize: 12, color: 'var(--tx3)' }}>on line {l.n}</span>
            <span style={{ flex: 1 }} />
            <span style={{ fontSize: 11.5, color: 'var(--run)', display: 'flex', alignItems: 'center', gap: 4 }}>
              <Icon name="forward_to_inbox" size={14} />
              Sends to Claude on continue
            </span>
          </div>
          <div
            className="selectable"
            style={{ padding: '6px 12px 11px 40px', fontSize: 13, lineHeight: 1.5, color: 'var(--tx)', textWrap: 'pretty' }}
          >
            <RichText parts={l.comment.body} code={{ font: `12px ${MONO}`, padding: '1px 4px' }} />
          </div>
        </div>
      )}
      {editor}
    </>
  )
}

function ActiveFileHeader({ onOpen, children }: { onOpen?: (index?: number) => void; children: ReactNode }) {
  return (
    <div style={{ flexShrink: 0, display: 'flex', alignItems: 'stretch', background: 'var(--bg)' }}>
      <div style={{ flex: 1, minWidth: 0 }}>{children}</div>
      {onOpen && (
        <button
          onClick={() => onOpen()}
          title="Open this file in VS Code at the first change. ⌘-click a line to open it there."
          className="menu-item"
          style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '0 14px', fontSize: 12, color: 'var(--tx2)', whiteSpace: 'nowrap', flexShrink: 0, borderBottom: '1px solid var(--line-soft)' }}
        >
          <Icon name="open_in_new" size={15} />
          Open in VS Code
        </button>
      )}
    </div>
  )
}

function ChangesPanel({
  files,
  lines,
  note,
  collapsed,
  onSelectFile,
  onToggleFile,
  onToggleTests,
  onToggleCollapse,
  onContinue,
  onComment,
  commentCount,
  onLineClick,
  lineEditor,
  fileEditor,
  message,
  fullFile,
  onOpenInEditor
}: {
  files: DiffFile[]
  lines: DiffLine[]
  note?: string
  collapsed: boolean
  onSelectFile?: (path: string) => void
  onToggleFile: (path: string) => void
  onToggleTests: () => void
  onToggleCollapse: () => void
  onContinue: () => void
  onComment?: () => void
  commentCount?: number
  onLineClick?: (index: number) => void
  lineEditor?: (index: number) => ReactNode
  fileEditor?: ReactNode
  message?: { tone: 'ok' | 'err'; text: string } | null
  fullFile?: { available: boolean; on: boolean; status: string; onToggle: () => void }
  onOpenInEditor?: (index?: number) => void
}) {
  const diffScroll = useRef<HTMLDivElement>(null)
  const included = files.filter((f) => f.included)
  const add = included.reduce((n, f) => n + f.add, 0)
  const del = included.reduce((n, f) => n + f.del, 0)
  const tests = files.filter((f) => f.test)
  const testsOn = tests.length > 0 && tests.every((f) => f.included)
  const comments = files.reduce((n, f) => n + (f.comments ?? 0), 0)
  const visible = testsOn ? files : files.filter((f) => !f.test)
  const hiddenTests = testsOn ? 0 : tests.length
  const active = visible.find((f) => f.active)
  const segs = useMemo(() => diffSegments(active?.path ?? '', lines), [active?.path, lines])
  const firstChange = fullFile?.on ? lines.findIndex((l) => l.sign === '+' || l.sign === '-') : -1
  useEffect(() => {
    if (firstChange < 0) return
    diffScroll.current?.querySelector('[data-change]')?.scrollIntoView({ block: 'center' })
  }, [firstChange, active?.path, lines.length])

  return (
    <>
      {note && <div style={{ padding: '8px 18px 0', fontSize: 11.5, color: 'var(--tx3)', flexShrink: 0 }}>{note}</div>}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          padding: '10px 18px',
          fontSize: 12.5,
          color: 'var(--tx2)',
          borderBottom: '1px solid var(--line-soft)',
          flexShrink: 0
        }}
      >
        <span>
          <span style={{ color: 'var(--tx)', fontWeight: 500 }}>
            {included.length} of {visible.length} files
          </span>{' '}
          included
          {hiddenTests > 0 && (
            <span style={{ color: 'var(--tx3)' }}>
              {' '}
              · {hiddenTests} test{hiddenTests === 1 ? '' : 's'} hidden
            </span>
          )}
        </span>
        <span style={{ font: `12px ${MONO}`, color: 'var(--ok)' }}>+{add}</span>
        <span style={{ font: `12px ${MONO}`, color: 'var(--err)' }}>−{del}</span>
        <span style={{ flex: 1 }} />
        {fullFile && (
          <button
            role="switch"
            aria-checked={fullFile.on}
            disabled={!fullFile.available}
            onClick={fullFile.onToggle}
            title={fullFile.available ? 'Show the whole file with the changes highlighted, like in VS Code' : 'The whole file is not available for edits Kokpit only knows from the conversation'}
            style={{ display: 'flex', alignItems: 'center', gap: 8, marginRight: 14, color: 'var(--tx2)', opacity: fullFile.available ? 1 : 0.45, cursor: fullFile.available ? 'pointer' : 'default' }}
          >
            Full file
            {fullFile.status === 'loading' && <Spinner size={11} />}
            {fullFile.status === 'truncated' && <span style={{ color: 'var(--tx3)' }}>first 6000 lines</span>}
            {fullFile.status !== 'loading' && fullFile.status !== 'idle' && fullFile.status !== 'truncated' && <span style={{ color: 'var(--err)' }}>{fullFile.status}</span>}
            <span style={{ width: 28, height: 16, borderRadius: 8, background: fullFile.on ? 'var(--pri)' : 'var(--line)', position: 'relative', display: 'inline-block' }}>
              <span style={{ position: 'absolute', left: fullFile.on ? 14 : 2, top: 2, width: 12, height: 12, borderRadius: '50%', background: 'var(--panel)', boxShadow: '0 1px 2px rgba(0,0,0,.2)', transition: 'left .12s' }} />
            </span>
          </button>
        )}
        <button
          role="switch"
          aria-checked={testsOn}
          onClick={onToggleTests}
          style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--tx2)' }}
        >
          Include tests<span style={{ color: 'var(--tx3)' }}>{tests.length}</span>
          <span
            style={{
              width: 28,
              height: 16,
              borderRadius: 8,
              background: testsOn ? 'var(--pri)' : 'var(--line)',
              position: 'relative',
              display: 'inline-block'
            }}
          >
            <span
              style={{
                position: 'absolute',
                left: testsOn ? 14 : 2,
                top: 2,
                width: 12,
                height: 12,
                borderRadius: '50%',
                background: 'var(--panel)',
                boxShadow: '0 1px 2px rgba(0,0,0,.2)',
                transition: 'left .12s'
              }}
            />
          </span>
        </button>
      </div>
        <div style={{ flex: 1, minHeight: 0, display: 'flex' }}>
          <div style={{ width: 300, flexShrink: 0, overflow: 'auto', borderRight: '1px solid var(--line)' }}>
            {visible.map((f) => (
              <div key={f.path} role="button" className={f.path === active?.path ? undefined : 'menu-item'} onClick={() => onSelectFile?.(f.path)} style={{ cursor: onSelectFile ? 'pointer' : undefined }}>
                <DiffFileHeader f={{ ...f, active: f.path === active?.path }} onToggleInclude={() => onToggleFile(f.path)} />
              </div>
            ))}
          </div>
          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
            {active ? (
              <>
                <ActiveFileHeader onOpen={onOpenInEditor}>
                  <DiffFileHeader f={active} expanded collapsed={collapsed} onToggleInclude={() => onToggleFile(active.path)} onToggleCollapse={onToggleCollapse} />
                </ActiveFileHeader>
                <div ref={diffScroll} style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
                  {fileEditor}
                  {!collapsed && (
                    <div style={{ display: 'flex', flexDirection: 'column' }}>
                      {lines.map((l, i) => (
                        <DiffRow
                          key={i}
                          l={l}
                          segs={segs[i]}
                          onLineClick={onLineClick && l.sign !== '@' ? () => onLineClick(i) : undefined}
                          onOpen={onOpenInEditor && l.sign !== '@' ? () => onOpenInEditor(i) : undefined}
                          editor={lineEditor?.(i)}
                        />
                      ))}
                    </div>
                  )}
                </div>
              </>
            ) : (
              <div style={{ padding: '24px', fontSize: 13, color: 'var(--tx3)' }}>Pick a file on the left to see its diff.</div>
            )}
          </div>
        </div>
      <PanelFooter>
        <PanelButton icon="chat_bubble" onClick={onComment ?? (() => console.log('comment to claude'))}>
          Comment to Claude
        </PanelButton>
        <span style={{ flex: 1 }} />
        {message && (
          <span
            style={{
              fontSize: 12,
              color: message.tone === 'err' ? 'var(--err)' : 'var(--ok)',
              maxWidth: 220,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap'
            }}
            title={message.text}
          >
            {message.text}
          </span>
        )}
        {comments > 0 && (
          <span style={{ fontSize: 12, color: 'var(--tx3)' }}>
            +{comments} comment{comments === 1 ? '' : 's'}
          </span>
        )}
        <PanelButton primary disabled={!included.length && !comments} onClick={onContinue}>
          Add {included.length} file{included.length === 1 ? '' : 's'} to message
        </PanelButton>
      </PanelFooter>
    </>
  )
}

type LocalCommand = 'btw' | 'branch' | 'fork' | 'diff'

type ShellStart = (cols: number, rows: number) => Promise<string | { id: string; backlog: string }>

function ShellPanel({ start }: { start?: ShellStart }) {
  const [run, setRun] = useState(0)
  const [ended, setEnded] = useState<string | null>(null)
  if (!start) return <EmptyPanel text="Terminal is not available here" />
  return (
    <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', background: 'var(--code)' }}>
      {ended !== null && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 14px', fontSize: 12.5, color: 'var(--tx2)', borderBottom: '1px solid var(--line)' }}>
          <span style={{ flex: 1, minWidth: 0 }}>{ended}</span>
          <button
            onClick={() => {
              setEnded(null)
              setRun((n) => n + 1)
            }}
            style={{ height: 26, padding: '0 10px', borderRadius: 7, border: '1px solid var(--line)', fontSize: 12.5, fontWeight: 500 }}
          >
            New terminal
          </button>
        </div>
      )}
      <div style={{ flex: 1, minHeight: 0, padding: 10 }}>
        <TerminalView key={run} start={start} keepAlive onExit={(code) => setEnded(code ? `Terminal closed with code ${code}.` : 'Terminal closed.')} onError={setEnded} />
      </div>
    </div>
  )
}

function EmptyPanel({ text }: { text: string }) {
  return (
    <div
      style={{
        flex: 1,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontSize: 12.5,
        color: 'var(--tx3)'
      }}
    >
      {text}
    </div>
  )
}

type LiveProps = {
  live?: LiveSession
  draftKey?: string
  tags?: SessionTag[]
  tagIds?: string[]
  onTags?: (tagIds: string[]) => void
  onSend?: (text: string, opts?: { model?: string; effort?: string; mode?: RunnerMode; images?: ImageInput[]; rewindAt?: string }) => Promise<string | void>
  onCancelQueued?: (uuid: string) => Promise<boolean>
  onRewindFiles?: (uuid: string, dryRun: boolean) => Promise<RewindResult>
  onMode?: (mode: RunnerMode) => Promise<void>
  permissionMode?: RunnerMode
  onStop?: () => Promise<{ cancelled: string[] }>
  onRespond?: (requestId: string, decision: AskDecision, answers?: Record<string, string>, note?: string) => Promise<void>
  onAttach?: () => Promise<string[]>
  /** The attach button picks images from the device instead of files on the Mac (the phone). */
  imageAttach?: boolean
  onRename?: (title: string) => Promise<void>
  onDelete?: () => Promise<void>
  modelOptions?: { id: string; label: string }[]
  effortOptions?: string[]
  defaultEffort?: string
  defaultMode?: RunnerMode
  cwd?: string
  onLoadEarlier?: () => void
  partial?: string
  phone?: RemoteSession
  onPhone?: () => void
  onBringBack?: () => void
  onRestart?: () => Promise<unknown>
  onManageReplies?: () => void
  onOpenShell?: ShellStart
  onBtw?: (question: string) => Promise<string>
  onFork?: (req: { title?: string; prompt?: string; branch: boolean }) => Promise<unknown>
  onDiff?: () => Promise<DetailFile[]>
  /** Opens the session's changes somewhere else instead of the Changes window (the phone has its own screen). */
  onShowChanges?: () => void
}

const LIVE_STATUS: Record<LiveState, SessionStatus> = {
  starting: 'running',
  running: 'running',
  waiting: 'waiting',
  idle: 'done',
  error: 'error'
}

const COMPOSER_MAX_LINES = 5

const WORKING = 'Claude is working — type to queue a message…'

function Detail({
  data,
  onBack,
  live,
  onSend,
  onStop,
  onRespond,
  onAttach,
  imageAttach,
  onRename,
  draftKey,
  tags,
  tagIds,
  onTags,
  onDelete,
  modelOptions,
  effortOptions,
  defaultEffort,
  defaultMode,
  cwd,
  phone,
  onPhone,
  onBringBack,
  onRestart,
  onManageReplies,
  onOpenShell,
  onBtw,
  onFork,
  onDiff,
  onShowChanges,
  onLoadEarlier,
  partial,
  onCancelQueued,
  onRewindFiles,
  onMode,
  permissionMode
}: { data: DetailView; onBack: () => void } & LiveProps) {
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const deleting = useRef(false)
  const deleteSession = () => {
    if (!onDelete || deleting.current) return
    deleting.current = true
    setDeleteError(null)
    onDelete()
      .catch((err: unknown) => setDeleteError(err instanceof Error ? err.message : String(err)))
      .finally(() => {
        deleting.current = false
      })
  }
  const [tab, setTab] = useState<RightTab>(data.tab)
  const [shellSeen, setShellSeen] = useState(false)
  useEffect(() => {
    if (tab === 'terminal') setShellSeen(true)
  }, [tab])
  const [panelOpen, setPanelOpen] = useState(false)
  const [panelWidth, setPanelWidth] = useState(PANEL_MIN)
  useEffect(() => {
    if (panelOpen) setPanelWidth(PANEL_MIN)
  }, [panelOpen])
  const [files, setFiles] = useState(data.files)
  const [diffCollapsed, setDiffCollapsed] = useState(false)
  const [text, setText] = useState(() => (draftKey ? getDraft(draftKey) : ''))
  const [outbox, setOutbox] = useState<QueuedMessage[]>(() => (draftKey ? getQueued(draftKey) : []))
  useEffect(() => {
    if (draftKey) setQueued(draftKey, outbox)
  }, [draftKey, outbox])
  const sentTurns = useMemo(() => data.turns.flatMap((t) => (t.kind === 'user' ? [{ text: richToText(t.text), uuid: t.uuid }] : [])), [data.turns])
  const sentTexts = useMemo(() => sentTurns.map((t) => t.text), [sentTurns])
  const countSent = (t: string) => sentTexts.filter((x) => sameMessage(x, t)).length
  useEffect(() => {
    setOutbox((o) => o.filter((m) => Date.now() - m.id < 600_000 && !delivered(m, sentTurns, sameMessage)))
  }, [sentTurns])
  const slash = useSlashCommands(text, setText, 'above', live?.cwd ?? cwd, true)
  const mention = useFileMentions(text, setText, 'above', live?.cwd ?? cwd)
  const pasted = usePastedImages(draftKey)
  const imagePicker = useRef<HTMLInputElement>(null)
  const recall = useRef<{ index: number; draft: string } | null>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const [inputFocused, setInputFocused] = useState(false)
  useLayoutEffect(() => {
    const el = inputRef.current
    if (!el) return
    const line = parseFloat(getComputedStyle(el).lineHeight) || 20
    el.style.height = 'auto'
    const full = el.scrollHeight
    const height = inputFocused ? Math.min(full, line * COMPOSER_MAX_LINES) : line
    el.style.height = `${height}px`
    el.style.overflowY = inputFocused && full > height + 1 ? 'auto' : 'hidden'
    if (!inputFocused) el.scrollTop = 0
  }, [text, inputFocused])
  const [model, setModel] = useState(data.model)
  const [thinking, setThinking] = useState(live?.effort ?? defaultEffort ?? data.thinking)
  useEffect(() => {
    if (live?.effort) setThinking(live.effort)
  }, [live?.effort])
  const [mode, setMode] = useState<RunnerMode>(permissionMode ?? defaultMode ?? 'default')
  useEffect(() => {
    if (permissionMode) setMode(permissionMode)
  }, [permissionMode])
  const pickMode = (next: RunnerMode) => {
    setMode(next)
    onMode?.(next).catch((err: unknown) => {
      if (!alive.current) return
      setMode(permissionMode ?? defaultMode ?? 'default')
      setSendError(err instanceof Error ? err.message : String(err))
    })
  }
  const [running, setRunning] = useState(data.running)
  const [sendError, setSendError] = useState<string | null>(null)
  const respond = (requestId: string, decision: AskDecision, answers?: Record<string, string>, note?: string, onFail?: () => void) =>
    onRespond?.(requestId, decision, answers, note).catch((err: unknown) => {
      if (!alive.current) return
      onFail?.()
      setSendError(err instanceof Error ? err.message : String(err))
    })
  const sending = useRef(false)
  const alive = useRef(true)

  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])

  useEffect(() => setRunning(data.running), [data.running])
  const gateAsk = useGateAsk(useContext(SessionIdContext) ?? null)
  useEffect(
    () =>
      setFiles((prev) => {
        const old = new Map(prev.map((f) => [f.path, f]))
        const activePath = prev.find((f) => f.active)?.path
        const keep = data.files.some((f) => f.path === activePath)
        return data.files.map((f) => ({
          ...f,
          included: old.get(f.path)?.included ?? f.included,
          active: keep ? f.path === activePath : f.active
        }))
      }),
    [data.files]
  )

  const [diffOpen, setDiffOpen] = useState(false)
  const [fullOn, setFullOn] = useState(false)
  const [fullDiffs, setFullDiffs] = useState<Record<string, { lines: DiffLine[]; truncated: boolean } | 'loading' | { error: string }>>({})
  const showChanges = diffOpen && data.hasChanges
  const activeFile = files.find((f) => f.active)
  const fullEntry = activeFile && fullOn ? fullDiffs[activeFile.path] : undefined
  const fullLines = fullEntry && typeof fullEntry === 'object' && 'lines' in fullEntry ? fullEntry.lines : null
  const rawLines = fullLines ?? (activeFile && data.diff[activeFile.path]) ?? []
  const [notes, setNotes] = useState<Record<string, Record<string, string>>>({})
  const [editing, setEditing] = useState<{ path: string; key: string } | null>(null)
  const [panelMsg, setPanelMsg] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null)
  const fileNotes = (activeFile && notes[activeFile.path]) || {}
  const activeLines = useMemo(
    () =>
      rawLines.map((l, i) => {
        const note = l.sign === '@' ? undefined : fileNotes[lineKey(l)]
        return note ? { ...l, comment: { initials: 'You', author: 'You', body: [note] } } : l
      }),
    [rawLines, fileNotes]
  )
  const noteCount = Object.values(notes).reduce((n, m) => n + Object.keys(m).length, 0)

  const saveNote = (path: string, key: string, t: string) => {
    setNotes((all) => ({ ...all, [path]: { ...(all[path] ?? {}), [key]: t } }))
    setFiles((fs) => fs.map((f) => (f.path === path ? { ...f, included: true } : f)))
    setEditing(null)
  }
  const dropNote = (path: string, key: string) => {
    setNotes((all) => {
      const next = { ...(all[path] ?? {}) }
      delete next[key]
      return { ...all, [path]: next }
    })
    setEditing(null)
  }
  const editorFor = (key: string, label: string): ReactNode =>
    activeFile && editing?.path === activeFile.path && editing.key === key ? (
      <CommentEditor
        key={`${activeFile.path}:${key}`}
        label={label}
        initial={fileNotes[key] ?? ''}
        onSave={(t) => saveNote(activeFile.path, key, t)}
        onCancel={() => (fileNotes[key] ? setEditing(null) : dropNote(activeFile.path, key))}
        onDelete={fileNotes[key] ? () => dropNote(activeFile.path, key) : undefined}
      />
    ) : key === 'file' && activeFile && fileNotes['file'] ? (
      <div
        role="button"
        onClick={() => setEditing({ path: activeFile.path, key: 'file' })}
        style={{
          margin: '8px 16px',
          padding: '8px 8px 8px 12px',
          border: '1px solid var(--line)',
          borderRadius: 9,
          fontSize: 13,
          background: 'var(--panel)',
          display: 'flex',
          alignItems: 'flex-start',
          gap: 8,
          cursor: 'pointer'
        }}
      >
        <span style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
          <span style={{ fontSize: 12, color: 'var(--tx3)' }}>Your note on this file · </span>
          {fileNotes['file']}
        </span>
        <button
          aria-label="Delete note"
          title="Delete note"
          className="menu-item"
          onClick={(e) => {
            e.stopPropagation()
            dropNote(activeFile.path, 'file')
          }}
          style={{ display: 'flex', borderRadius: 6, padding: 2, flexShrink: 0 }}
        >
          <Icon name="close" size={16} color="var(--tx3)" />
        </button>
      </div>
    ) : null
  const commentOnActive = () => {
    if (activeFile) setEditing({ path: activeFile.path, key: 'file' })
  }
  const lineClick = (i: number) => {
    const l = rawLines[i]
    if (activeFile && l && l.sign !== '@') setEditing({ path: activeFile.path, key: lineKey(l) })
  }

  useEffect(() => {
    if (!fullOn || !diffOpen || !activeFile || !data.diffRoot || !data.diffSource) return
    const path = activeFile.path
    if (fullDiffs[path]) return
    setFullDiffs((m) => ({ ...m, [path]: 'loading' }))
    window.kokpit
      ?.fullFileDiff(data.diffRoot, path, data.diffSource)
      .then((r) => alive.current && setFullDiffs((m) => ({ ...m, [path]: r })))
      .catch((err: unknown) => alive.current && setFullDiffs((m) => ({ ...m, [path]: { error: err instanceof Error ? err.message : String(err) } })))
  }, [fullOn, diffOpen, activeFile, data.diffRoot, data.diffSource, fullDiffs, alive])
  const selectFile = (path: string) => {
    setFiles((fs) => fs.map((f) => ({ ...f, active: f.path === path })))
    setDiffCollapsed(false)
  }
  const toggleFile = (path: string) =>
    setFiles((fs) => fs.map((f) => (f.path === path ? { ...f, included: !f.included } : f)))
  const toggleTests = () =>
    setFiles((fs) => {
      const on = !fs.filter((f) => f.test).every((f) => f.included)
      return fs.map((f) => (f.test ? { ...f, included: on } : f))
    })
  const sentDrafts = useRef(new Map<number, { typed: string; kept: ReturnType<typeof pasted.snapshot>; queued: boolean }>())
  const [retracted, setRetracted] = useState<string | null>(null)
  const shownTurns = useMemo(() => {
    if (retracted === null) return data.turns
    const at = unansweredPrompt(data.turns)
    const t = data.turns[at]
    return t?.kind === 'user' && (t.uuid ?? '') === retracted ? data.turns.slice(0, at) : data.turns
  }, [data.turns, retracted])
  const takeBackUnanswered = (): number | undefined => {
    if (!running || partial) return
    const putBack = (typed: string, kept?: ReturnType<typeof pasted.snapshot>) => {
      setText((cur) => (cur.trim() ? `${typed}\n${cur}` : typed))
      if (kept?.length && !pasted.count) pasted.restore(kept)
    }
    if (outbox.length) {
      const m = outbox[0]
      if (outbox.length > 1 || !m) return
      const sent = sentDrafts.current.get(m.id)
      if (sent?.queued) return
      setOutbox([])
      putBack(sent?.typed ?? stripImageMarkers(m.text), sent?.kept)
      return m.id
    }
    const at = unansweredPrompt(data.turns)
    const t = data.turns[at]
    if (t?.kind !== 'user') return
    setRetracted(t.uuid ?? '')
    putBack(stripImageMarkers(richToText(t.text)))
  }
  const stop = () => {
    if (onStop) {
      const takenBack = takeBackUnanswered()
      onStop()
        .then(({ cancelled }) => {
          if (!alive.current || !cancelled.length) return
          const back = outbox.filter((m) => m.id !== takenBack && m.uuid && cancelled.includes(m.uuid))
          if (!back.length) return
          setOutbox((o) => o.filter((m) => !(m.uuid && cancelled.includes(m.uuid))))
          const texts = back.map((m) => sentDrafts.current.get(m.id)?.typed ?? stripImageMarkers(m.text))
          setText((cur) => [...texts, cur].filter((t) => t.trim()).join('\n'))
        })
        .catch((err: unknown) => alive.current && setSendError(err instanceof Error ? err.message : String(err)))
      return
    }
    console.log('stop')
    setRunning(false)
  }
  const sessionCwd = live?.cwd ?? cwd
  const [rewindTo, setRewindTo] = useState<RewindTarget | null>(null)
  const draftBeforeRewind = useRef<string | null>(null)
  useEffect(() => {
    if (draftKey) setDraft(draftKey, rewindTo ? (draftBeforeRewind.current ?? '') : text)
  }, [draftKey, text, rewindTo])
  const startRewind = useCallback((t: RewindTarget) => {
    setRewindTo(t)
    setText((cur) => {
      if (draftBeforeRewind.current === null) draftBeforeRewind.current = cur
      return t.text
    })
  }, [])
  const [rewindPreview, setRewindPreview] = useState<RewindResult | 'checking' | null>(null)
  const [restoreFiles, setRestoreFiles] = useState(true)
  const rewindFilesRef = useRef(onRewindFiles)
  rewindFilesRef.current = onRewindFiles
  useEffect(() => {
    setRestoreFiles(true)
    const check = rewindFilesRef.current
    if (!rewindTo?.uuid || !check) return setRewindPreview(null)
    let ok = true
    setRewindPreview('checking')
    check(rewindTo.uuid, true)
      .then((r) => ok && setRewindPreview(r))
      .catch(() => ok && setRewindPreview(null))
    return () => {
      ok = false
    }
  }, [rewindTo])
  const restorable = rewindPreview && rewindPreview !== 'checking' && rewindPreview.canRewind ? rewindPreview.filesChanged : []
  const cancelQueued = (m: { id: number; text: string; uuid?: string }) => {
    if (!m.uuid || !onCancelQueued) return
    onCancelQueued(m.uuid)
      .then((cancelled) => {
        if (!alive.current) return
        if (!cancelled) return setNotice('Claude already picked up that message')
        setOutbox((o) => o.filter((x) => x.id !== m.id))
        setText((cur) => cur || m.text)
      })
      .catch((err: unknown) => alive.current && setSendError(err instanceof Error ? err.message : String(err)))
  }
  const [shell, setShell] = useState<{ command: string; code: number | null; output: string; truncated: boolean } | 'running' | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [side, setSide] = useState<{ question: string; answer: string | null } | null>(null)
  const [treeDiff, setTreeDiff] = useState<DetailFile[] | 'loading' | null>(null)
  const closeSide = useCallback(() => setSide(null), [])
  const closeTreeDiff = useCallback(() => setTreeDiff(null), [])
  const [restarting, setRestarting] = useState(false)
  const [compacting, setCompacting] = useState(false)
  const background = useMemo<BackgroundTask[]>(() => {
    const fromTranscript = data.turns.flatMap((t) =>
      t.kind === 'claude'
        ? t.steps
            .filter(runsInBackground)
            .map((st, i) => {
              const match = live?.background?.find((b) => b.toolUseId && b.toolUseId === st.toolUseId)
              const taskId = st.taskId || match?.taskId
              return {
                id: st.toolUseId || `${st.label}-${st.target}-${i}`,
                kind: st.workflow ? 'Workflow' : st.agent ? 'Subagent' : st.kind === 'command' ? 'Shell' : st.label,
                description: st.workflow?.name || (st.agent ? `${st.agent.type} · ${st.target}` : st.target),
                startedAt: st.startedAt || match?.startedAt || '',
                toolUses: match?.toolUses,
                lastTool: match?.lastTool,
                taskId,
                ref: st.workflow ? `workflow:${st.workflow.runId}` : st.agent ? st.agent.id : st.kind === 'command' && taskId ? `shell:${taskId}` : undefined
              }
            })
        : []
    )
    return live ? liveBackground(fromTranscript, live.background ?? []) : fromTranscript
  }, [live, data.turns])
  const runBang = (command: string) => {
    if (!sessionCwd || !window.kokpit) return
    setShell('running')
    setText('')
    window.kokpit
      .runShell(sessionCwd, command)
      .then((r) => alive.current && setShell(r))
      .catch((err: unknown) => {
        if (!alive.current) return
        setShell(null)
        setText((cur) => cur || `!${command}`)
        setSendError(err instanceof Error ? err.message : String(err))
      })
  }
  const runLocalCommand = (cmd: LocalCommand, arg: string, typed: string) => {
    const fail = (err: unknown) => {
      if (!alive.current) return
      setText((cur) => cur || typed)
      setSendError(err instanceof Error ? err.message : String(err))
    }
    const handler = { btw: onBtw, branch: onFork, fork: onFork, diff: onDiff }[cmd]
    if (!handler) return setSendError(`/${cmd} is not available here`)
    if (cmd === 'btw' && !arg) return setSendError('Write a question after /btw')
    if (cmd === 'fork' && !arg) return setSendError('Add a prompt: /fork <what the copy should work on>')
    if ((cmd === 'branch' || cmd === 'fork') && running) return setSendError('Claude is working. Wait for it to finish, then try again.')
    setText('')
    setSendError(null)
    if (cmd === 'btw' && onBtw) {
      setSide({ question: arg, answer: null })
      onBtw(arg)
        .then((answer) => alive.current && setSide((s) => (s && s.question === arg ? { question: arg, answer } : s)))
        .catch((err: unknown) => {
          setSide(null)
          fail(err)
        })
    } else if (cmd === 'diff' && onDiff) {
      setTreeDiff('loading')
      onDiff()
        .then((files) => alive.current && setTreeDiff((cur) => (cur === null ? cur : files)))
        .catch((err: unknown) => {
          setTreeDiff(null)
          fail(err)
        })
    } else if (onFork) {
      const branch = cmd === 'branch'
      onFork(branch ? { title: arg || undefined, branch } : { prompt: arg, branch })
        .then(() => !branch && alive.current && setNotice('Forked into a new session. It is working in the background, find it in Sessions.'))
        .catch(fail)
    }
  }
  const send = () => {
    const typed = text.trim()
    const images = pasted.payload()
    if (!typed && !images.length) return
    if (typed === '/chrome' && !images.length) {
      setText('')
      setNotice('Claude in Chrome is a Kokpit setting here: turn it on in Settings → Claude, then press Restart session.')
      return
    }
    if (sessionCwd && !images.length && typed.startsWith('!') && typed.slice(1).trim()) return runBang(typed.slice(1).trim())
    const local = images.length ? null : /^\/(btw|branch|fork|diff)(?:\s+([\s\S]*))?$/.exec(typed)
    if (local) return runLocalCommand(local[1] as LocalCommand, (local[2] ?? '').trim(), typed)
    if (blockingAsk && typed && onRespond) {
      setSendError(null)
      setText('')
      void respond(blockingAsk.requestId, 'deny', undefined, typed, () => setText((cur) => cur || typed))
      return
    }
    const t = withImageMarkers(typed, images.length)
    if (!onSend) {
      console.log(running ? 'queue message' : 'send message', { text: t, model, thinking })
      setText('')
      pasted.clear()
      return
    }
    if (sending.current) return
    sending.current = true
    stick.current = true
    setSendError(null)
    const modelId = modelOptions?.find((m) => m.label === model)?.id
    const id = Date.now()
    const kept = pasted.snapshot()
    sentDrafts.current.set(id, { typed, kept, queued: running })
    if (!rewindTo)
      setOutbox((o) => {
        const ahead = o.filter((m) => sameMessage(m.text, t)).length
        return [...o, { id, text: t, before: countSent(t) + ahead, after: lastUserUuid(sentTurns), ahead }]
      })
    setText('')
    pasted.clear()
    const rewindAt = rewindTo?.parentUuid
    const restoreAt = rewindTo?.uuid && restoreFiles && restorable.length && onRewindFiles ? rewindTo.uuid : null
    const target = rewindTo
    setRewindTo(null)
    draftBeforeRewind.current = null
    const before = restoreAt
      ? onRewindFiles!(restoreAt, false).then((r) => {
          if (!r.canRewind) throw new Error(r.error || 'Files could not be restored')
        })
      : Promise.resolve()
    before
      .then(() =>
        onSend(t, {
          ...(modelOptions ? { model: modelId, effort: thinking.toLowerCase(), mode } : {}),
          ...(images.length ? { images } : {}),
          ...(rewindAt ? { rewindAt } : {})
        })
      )
      .then((uuid) => {
        if (typeof uuid !== 'string') return
        if (alive.current) setOutbox((o) => o.map((m) => (m.id === id ? { ...m, uuid } : m)))
        else if (draftKey) setQueued(draftKey, getQueued(draftKey).map((m) => (m.id === id ? { ...m, uuid } : m)))
      })
      .catch((err: unknown) => {
        if (target && alive.current) setRewindTo(target)
        if (!alive.current) return
        setOutbox((o) => o.filter((m) => m.id !== id))
        setText((cur) => cur || typed)
        pasted.restore(kept)
        setSendError(err instanceof Error ? err.message : String(err))
      })
      .finally(() => {
        sending.current = false
      })
  }
  const pickQuick = (quick: string) => {
    setText((cur) => (cur.trim() ? `${cur.trimEnd()}\n${quick}` : quick))
    window.setTimeout(() => {
      const el = inputRef.current
      if (!el) return
      el.focus()
      el.setSelectionRange(el.value.length, el.value.length)
    }, 0)
  }
  const queueStates = live?.queue
  const turnOver = !live || live.state === 'idle' || live.state === 'error'
  useEffect(() => {
    if (!queueStates) return
    const done = outbox.filter((m) => m.uuid && queueStates[m.uuid] === 'completed')
    const back = outbox.filter((m) => m.uuid && unsentQueued(queueStates[m.uuid], turnOver))
    if (!done.length && !back.length) return
    const t = setTimeout(
      () => {
        if (!alive.current) return
        const gone = new Set([...done, ...back].map((m) => m.id))
        setOutbox((o) => o.filter((m) => !gone.has(m.id)))
        if (!back.length) return
        const texts = back.map((m) => sentDrafts.current.get(m.id)?.typed ?? stripImageMarkers(m.text))
        setText((cur) => [...texts, cur].filter((x) => x.trim()).join('\n'))
        setSendError(back.length === 1 ? 'Claude stopped before it got to your queued message. It is back in the box.' : 'Claude stopped before it got to your queued messages. They are back in the box.')
      },
      back.some((m) => !queueStates[m.uuid ?? '']) ? 3000 : 0
    )
    return () => clearTimeout(t)
  }, [outbox, queueStates, turnOver])
  const errorLine = sendError ?? live?.lastError
  const limit = limitBanner(live?.limit)
  const blockingAsk = live?.pending.find((p) => p.toolName !== 'AskUserQuestion')
  const continueWith = () => {
    if (!files.some((f) => f.included) && !noteCount) return
    const message = reviewMessage(
      files.filter((f) => f.included).map((f) => f.path),
      notes,
      data.diff
    )
    setText((cur) => (cur.trim() ? `${cur.trimEnd()}\n\n${message}` : message))
    setNotes({})
    setPanelMsg({ tone: 'ok', text: 'Added to your message. Edit it and send.' })
    window.setTimeout(() => {
      const el = inputRef.current
      if (!el) return
      el.focus()
      el.setSelectionRange(el.value.length, el.value.length)
    }, 0)
  }
  const renderChanges = (after?: () => void) => (
    <ChangesPanel
      files={files}
      lines={activeLines}
      note={data.filesNote}
      collapsed={diffCollapsed}
      onSelectFile={data.selectableFiles ? selectFile : undefined}
      onToggleFile={toggleFile}
      onToggleTests={toggleTests}
      onToggleCollapse={() => setDiffCollapsed((v) => !v)}
      onContinue={() => {
        continueWith()
        after?.()
      }}
      onComment={commentOnActive}
      commentCount={noteCount}
      onLineClick={lineClick}
      lineEditor={(i) => {
        const l = rawLines[i]
        return l && l.sign !== '@' ? editorFor(lineKey(l), `Comment on line ${l.n || l.o}`) : null
      }}
      fileEditor={editorFor('file', `Note on ${activeFile?.path.split('/').pop() ?? 'this file'}`)}
      message={panelMsg}
      onOpenInEditor={data.diffRoot && activeFile && activeFile.change !== 'D' ? openInEditor : undefined}
      fullFile={{
        available: !!data.diffRoot && !!data.diffSource,
        on: fullOn,
        status: !fullOn || !activeFile ? 'idle' : fullEntry === 'loading' ? 'loading' : fullEntry && 'error' in fullEntry ? fullEntry.error : fullEntry && 'truncated' in fullEntry && fullEntry.truncated ? 'truncated' : 'idle',
        onToggle: () => setFullOn((v) => !v)
      }}
    />
  )
  const openInEditor = (index?: number) => {
    const root = data.diffRoot
    if (!root || !activeFile || !window.kokpit) return
    const line = editorLine(activeLines, index ?? activeLines.findIndex((l) => l.sign === '+' || l.sign === '-'))
    window.kokpit.openInEditor(root, activeFile.path, line).catch((err: unknown) => alive.current && setPanelMsg({ tone: 'err', text: err instanceof Error ? err.message : String(err) }))
  }
  const attach = () => {
    if (!onAttach) return console.log('attach')
    void onAttach().then((paths) => {
      if (!alive.current || !paths.length) return
      setText((cur) => `${cur}${cur && !cur.endsWith(' ') ? ' ' : ''}${paths.map((p) => `@${p}`).join(' ')} `)
    })
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey && !e.metaKey && !e.ctrlKey) {
        const t = TABS.find((x) => x.code === e.code)
        if (t) {
          e.preventDefault()
          setTab(t.id)
          setPanelOpen(true)
        }
        return
      }
      if (e.metaKey) {
        if (e.key === 't' && showChanges) {
          e.preventDefault()
          toggleTests()
        } else if (e.key === 'Enter' && showChanges && !isTyping(e)) {
          e.preventDefault()
          continueWith()
        } else if (e.key === '.' && running) {
          e.preventDefault()
          stop()
        } else if (e.key === 'j' && !data.header.jira) {
          e.preventDefault()
          console.log('link jira')
        }
        return
      }
      if (e.key === 'Escape' && running) {
        const overlay = document.querySelector('[aria-modal],[role="menu"],[role="listbox"],[role="dialog"]')
        if (!e.defaultPrevented && !overlay && (!isTyping(e) || e.target === inputRef.current)) {
          if (blockingAsk && onRespond) void respond(blockingAsk.requestId, 'deny')
          else stop()
        }
        return
      }
      if (e.ctrlKey || isTyping(e)) return
      const k = e.key.toLowerCase()
      if (k === 'c' && showChanges) {
        e.preventDefault()
        commentOnActive()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const scrollRef = useRef<HTMLDivElement>(null)
  const stick = useRef(true)
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const onScroll = () => {
      stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80
    }
    el.addEventListener('scroll', onScroll)
    return () => el.removeEventListener('scroll', onScroll)
  }, [])
  useEffect(() => {
    const el = scrollRef.current
    if (el && stick.current) el.scrollTop = el.scrollHeight
  }, [data.turns, live?.pending, partial, outbox])

  return (
    <main style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', background: 'var(--bg)', color: 'var(--tx)' }}>
      <Header
        h={data.header}
        linkPlaceholders={data.linkPlaceholders}
        panelOpen={panelOpen}
        onBack={onBack}
        onTogglePanel={() => setPanelOpen((v) => !v)}
        onRename={onRename}
        tags={tags}
        tagIds={tagIds}
        onTags={onTags}
        restart={
          onRestart
            ? {
                blocked: running ? 'Claude is working. Restart when it is done.' : background.some((t) => t.taskId) ? 'A background task is running. Restart when it is done.' : null,
                busy: restarting,
                onClick: () => {
                  setRestarting(true)
                  setSendError(null)
                  onRestart()
                    .then(() => alive.current && setNotice('Session restarted. Claude read its settings, MCP servers and CLAUDE.md again.'))
                    .catch((err: unknown) => alive.current && setSendError(err instanceof Error ? err.message : String(err)))
                    .finally(() => alive.current && setRestarting(false))
                }
              }
            : undefined
        }
        diff={{ count: data.files.length, add: data.files.reduce((n, f) => n + f.add, 0), del: data.files.reduce((n, f) => n + f.del, 0), onClick: onShowChanges ?? (() => setDiffOpen(true)) }}
        compact={
          onSend
            ? {
                blocked: running ? 'Claude is working. Compact when it is done.' : null,
                busy: compacting,
                onClick: () => {
                  setCompacting(true)
                  setSendError(null)
                  stick.current = true
                  onSend('/compact')
                    .catch((err: unknown) => alive.current && setSendError(err instanceof Error ? err.message : String(err)))
                    .finally(() => alive.current && setCompacting(false))
                }
              }
            : undefined
        }
        phone={phone}
        onPhone={onPhone}
        onDelete={
          onDelete
            ? () => {
                setDeleteError(null)
                setConfirmDelete(true)
              }
            : undefined
        }
      />
      {side && (
        <CommandModal icon="chat_bubble" title="Side question" sub={side.question} onClose={closeSide}>
          <div style={{ padding: '16px 20px' }}>{side.answer === null ? <span style={{ fontSize: 13, color: 'var(--tx3)' }}>Claude is thinking…</span> : <Markdown source={side.answer} size={13.5} />}</div>
        </CommandModal>
      )}
      {diffOpen && (
        <CommandModal
          wide
          fill
          icon="difference"
          title="Changes"
          sub={`${files.length} file${files.length === 1 ? '' : 's'} · click a line to comment, then add the notes to your message`}
          onClose={() => setDiffOpen(false)}
        >
          {data.hasChanges ? renderChanges(() => setDiffOpen(false)) : <EmptyPanel text="No changes yet" />}
        </CommandModal>
      )}
      {treeDiff && (
        <CommandModal icon="difference" title="Working tree changes" sub={sessionCwd} onClose={closeTreeDiff}>
          {treeDiff === 'loading' ? <div style={{ padding: '16px 20px', fontSize: 13, color: 'var(--tx3)' }}>Loading…</div> : <WorkingTreeDiff files={treeDiff} />}
        </CommandModal>
      )}
      {confirmDelete && (
        <div
          role="presentation"
          onMouseDown={(e) => e.target === e.currentTarget && setConfirmDelete(false)}
          className="overlay"
          style={{ position: 'fixed', inset: 0, background: 'var(--scrim)', display: 'flex', alignItems: 'flex-start', justifyContent: 'center', paddingTop: 140, zIndex: 50 }}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            onKeyDown={(e) => {
              e.stopPropagation()
              if (e.key === 'Escape') setConfirmDelete(false)
            }}
            style={{ width: 480, background: 'var(--panel)', borderRadius: 12, boxShadow: 'var(--pop)', padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}
          >
            <div style={{ fontSize: 15, fontWeight: 600 }}>Delete this session?</div>
            <div style={{ fontSize: 13, lineHeight: 1.55, color: 'var(--tx2)' }}>
              <span style={{ color: 'var(--tx)', fontWeight: 500 }}>{data.header.title}</span> and all of its messages are deleted from this
              Mac: the conversation file, its subagent transcripts, file history and its prompts in Claude Code’s history. It disappears from Kokpit,
              search and <span style={{ font: `12px ${MONO}` }}>claude --resume</span>. This can’t be undone.
            </div>
            {deleteError && <div style={{ fontSize: 12.5, color: 'var(--err)' }}>{deleteError}</div>}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
              <button
                autoFocus
                onClick={() => setConfirmDelete(false)}
                style={{ height: 32, padding: '0 12px', borderRadius: 7, fontSize: 12.5, fontWeight: 500, color: 'var(--tx2)' }}
              >
                Cancel
              </button>
              <button
                onClick={deleteSession}
                style={{ height: 32, padding: '0 14px', borderRadius: 7, fontSize: 12.5, fontWeight: 500, background: 'var(--err)', color: '#fff' }}
              >
                Delete permanently
              </button>
            </div>
          </div>
        </div>
      )}
      <div style={{ flex: 1, minHeight: 0, display: 'flex' }}>
        <section style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
          <div ref={scrollRef} style={{ flex: 1, minHeight: 0, overflow: 'auto', display: 'flex', flexDirection: 'column' }}>
            <div style={{ marginTop: 'auto', padding: '24px 32px 12px', display: 'flex', flexDirection: 'column', gap: 24 }}>
              <RewindOpen.Provider value={onSend && sessionCwd && !running ? startRewind : null}>
                {turnKeys(markResolved(shownTurns, phone?.startedAt)).map(([t, key]) => (
                  <TurnView key={key} turn={t} onLoadEarlier={onLoadEarlier} />
                ))}
              </RewindOpen.Provider>
              {running && partial && !lastClaudeText(data.turns).includes(partial.trim().slice(-120)) && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, flexShrink: 0 }} aria-live="polite">
                  <Markdown source={partial} size={13.5} />
                </div>
              )}
              {outbox.map((m) => (
                <div key={`out-${m.id}`} style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4, flexShrink: 0 }}>
                  <TurnView turn={{ kind: 'user', text: toRich(m.text) }} />
                  {running && m.uuid && onCancelQueued && (
                    <button onClick={() => cancelQueued(m)} style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11.5, color: 'var(--tx3)', cursor: 'pointer' }}>
                      <Icon name="undo" size={14} color="var(--tx3)" />
                      Queued · take back
                    </button>
                  )}
                </div>
              ))}
              {(running || (data.header.status === 'running' && !background.length)) && !live?.pending.length && (
                <WorkingRow since={data.activeSince} {...activityLabel(live?.activity, lastRunningStep(data.turns))} />
              )}
              {live?.pending.map((p, i) =>
                p.toolName === 'AskUserQuestion' ? (
                  <QuestionCard
                    key={p.requestId}
                    input={p.input}
                    onSubmit={(answers) => void respond(p.requestId, 'allow', answers)}
                    onDismiss={() => void respond(p.requestId, 'deny')}
                  />
                ) : (
                <ApprovalCard
                  key={p.requestId}
                  shortcuts={i === 0}
                  safe={p.defaultToNo}
                  request={approvalRequest(p, live.cwd)}
                  onAllow={() => void respond(p.requestId, 'allow')}
                  onDeny={() => void respond(p.requestId, 'deny')}
                  onAlwaysAllow={p.canAlwaysAllow ? () => void respond(p.requestId, 'always') : undefined}
                />
                )
              )}
            </div>
          </div>
          <div style={{ padding: '0 24px 18px', flexShrink: 0 }}>
            {rewindTo && (
              <div style={{ marginBottom: 8, display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px', border: '1px solid var(--line)', borderRadius: 8, background: 'var(--wait-bg)', fontSize: 12.5 }}>
                <Icon name="edit_note" size={16} color="var(--wait-tx)" />
                <span style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 4, color: 'var(--wait-tx)' }}>
                  <span>Editing an earlier message. Sending starts a new branch from that point, this session stays as it is.</span>
                  {rewindPreview === 'checking' ? (
                    <span style={{ color: 'var(--tx3)' }}>Checking which files changed after it…</span>
                  ) : restorable.length ? (
                    <label style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--tx)', cursor: 'pointer' }}>
                      <input type="checkbox" checked={restoreFiles} onChange={(e) => setRestoreFiles(e.target.checked)} />
                      Also restore {restorable.length} file{restorable.length === 1 ? '' : 's'} to how they were before this message
                    </label>
                  ) : (
                    <span style={{ color: 'var(--tx3)' }}>No tracked file changes after this message.</span>
                  )}
                </span>
                <button
                  onClick={() => {
                    setRewindTo(null)
                    setText(draftBeforeRewind.current ?? '')
                    draftBeforeRewind.current = null
                  }}
                  style={{ fontSize: 12, fontWeight: 500, padding: '2px 8px', borderRadius: 6, border: '1px solid var(--line)', cursor: 'pointer' }}
                >
                  Cancel
                </button>
              </div>
            )}
            {shell && (
              <div style={{ marginBottom: 8, border: '1px solid var(--line)', borderRadius: 8, background: 'var(--panel)', overflow: 'hidden' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px', borderBottom: '1px solid var(--line-soft)', fontSize: 12.5 }}>
                  <Icon name="terminal" size={16} color="var(--tx3)" />
                  <span style={{ font: `12.5px ${MONO}`, color: 'var(--tx)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', flex: 1, minWidth: 0 }}>
                    $ {shell === 'running' ? '…' : shell.command}
                  </span>
                  {shell === 'running' ? (
                    <Spinner size={11} />
                  ) : (
                    <>
                      <span style={{ color: shell.code === 0 ? 'var(--ok)' : 'var(--err)' }}>exit {shell.code ?? '?'}</span>
                      <button
                        onClick={() => {
                          setText((cur) => `${cur ? `${cur}\n\n` : ''}\`\`\`\n$ ${shell.command}\n${shell.output.trimEnd()}\n\`\`\`\n`)
                          setShell(null)
                        }}
                        style={{ fontSize: 12, fontWeight: 500, padding: '2px 8px', borderRadius: 6, border: '1px solid var(--line)', cursor: 'pointer' }}
                      >
                        Add to message
                      </button>
                      <button aria-label="Dismiss" onClick={() => setShell(null)} style={{ display: 'flex', cursor: 'pointer' }}>
                        <Icon name="close" size={16} color="var(--tx3)" />
                      </button>
                    </>
                  )}
                </div>
                {shell !== 'running' && (
                  <pre className="selectable" style={{ margin: 0, padding: '8px 12px', maxHeight: 220, overflow: 'auto', font: `12px/1.55 ${MONO}`, color: 'var(--tx2)', whiteSpace: 'pre-wrap' }}>
                    {(shell.truncated ? '…\n' : '') + (shell.output.trimEnd() || '(no output)')}
                  </pre>
                )}
              </div>
            )}
            {notice && <Toast text={notice} onDone={() => setNotice(null)} />}
            {gateAsk && (
              <div style={{ marginBottom: 8 }}>
                <GateCard key={gateAsk.runId} ask={gateAsk} onReply={pickQuick} />
              </div>
            )}
            {(background.length > 0 || errorLine || limit) && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 8 }}>
                {background.length > 0 && (
                  <AgentDock tasks={background} onStop={live ? (taskId) => window.kokpit?.runner.stopTask(live.sessionId, taskId) ?? Promise.resolve() : undefined} />
                )}
                {limit && <Banner tone={limit.tone}>{limit.text}</Banner>}
                {errorLine && !(limit?.tone === 'error' && /limit/i.test(errorLine)) && <Banner tone="error">{errorLine}</Banner>}
              </div>
            )}
            {phone ? (
              <PhoneBanner url={phone.url} onShow={onPhone} onBringBack={onBringBack} />
            ) : (
            <div
              style={{
                border: '1px solid var(--line)',
                borderRadius: 8,
                background: 'var(--panel)',
                boxShadow: 'var(--shadow)',
                display: 'flex',
                flexDirection: 'column'
              }}
            >
              {pasted.tray}
              <div style={{ padding: '12px 14px 4px', minHeight: 40, display: 'flex', position: 'relative' }}>
                {slash.menu}
                {mention.menu}
                <textarea
                  ref={inputRef}
                  className="bare"
                  value={text}
                  onPaste={pasted.onPaste}
                  {...fileDropProps((v) => {
                    recall.current = null
                    setText(v)
                  })}
                  placeholder={data.placeholder}
                  rows={1}
                  onFocus={() => setInputFocused(true)}
                  onBlur={() => setInputFocused(false)}
                  onChange={(e) => {
                    recall.current = null
                    setText(e.target.value)
                  }}
                  onKeyDown={(e) => {
                    if (slash.onKeyDown(e) || mention.onKeyDown(e)) return
                    const history = sentTexts.filter((t, i, all) => t.trim() && t !== all[i - 1])
                    const el = e.currentTarget
                    if (e.key === 'ArrowUp' && !e.shiftKey && !e.metaKey && history.length && !el.value.slice(0, el.selectionStart).includes('\n')) {
                      e.preventDefault()
                      const cur = recall.current
                      const index = cur ? Math.max(0, cur.index - 1) : history.length - 1
                      recall.current = { index, draft: cur ? cur.draft : text }
                      setText(history[index] ?? '')
                      return
                    }
                    if (e.key === 'ArrowDown' && !e.shiftKey && !e.metaKey && recall.current && !el.value.slice(el.selectionEnd).includes('\n')) {
                      e.preventDefault()
                      const index = recall.current.index + 1
                      if (index >= history.length) {
                        setText(recall.current.draft)
                        recall.current = null
                      } else {
                        recall.current = { ...recall.current, index }
                        setText(history[index] ?? '')
                      }
                      return
                    }
                    if (e.key === 'Tab' && e.shiftKey && modelOptions) {
                      e.preventDefault()
                      const cycle: RunnerMode[] = MODES.filter((m) => m !== 'bypassPermissions')
                      pickMode(cycle[(cycle.indexOf(mode) + 1) % cycle.length] ?? 'default')
                      return
                    }
                    const newline = e.key === 'Enter' && e.altKey && !e.metaKey
                    const ctrlJ = e.key === 'j' && e.ctrlKey && !e.metaKey && !e.altKey
                    const backslash = e.key === 'Enter' && !e.shiftKey && !e.metaKey && !e.altKey && el.selectionStart === el.selectionEnd && el.value.slice(0, el.selectionStart).endsWith('\\')
                    if (newline || ctrlJ || backslash) {
                      e.preventDefault()
                      const at = el.selectionStart
                      const before = backslash ? el.value.slice(0, at - 1) : el.value.slice(0, at)
                      const next = `${before}\n${el.value.slice(el.selectionEnd)}`
                      setText(next)
                      requestAnimationFrame(() => el.setSelectionRange(before.length + 1, before.length + 1))
                      return
                    }
                    if (e.key === 'Enter' && !e.shiftKey && !e.metaKey && !e.nativeEvent.isComposing) {
                      e.preventDefault()
                      send()
                    }
                  }}
                  style={{
                    flex: 1,
                    font: 'inherit',
                    fontSize: 13.5,
                    lineHeight: 1.5,
                    color: 'var(--tx)',
                    background: 'none',
                    border: 0,
                    outline: 'none',
                    padding: 0,
                    resize: 'none'
                  }}
                />
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 10px' }}>
                {imageAttach ? (
                  <>
                    <button
                      aria-label="Add image"
                      onClick={() => imagePicker.current?.click()}
                      style={{ width: 28, height: 28, borderRadius: 7, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                    >
                      <Icon name="add_photo_alternate" size={19} color="var(--tx2)" />
                    </button>
                    <input
                      ref={imagePicker}
                      type="file"
                      accept="image/*"
                      multiple
                      hidden
                      onChange={(e) => {
                        void pasted.addPicked([...(e.target.files ?? [])])
                        e.target.value = ''
                      }}
                    />
                  </>
                ) : (
                  <button
                    aria-label="Attach file"
                    onClick={attach}
                    style={{ width: 28, height: 28, borderRadius: 7, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                  >
                    <Icon name="attach_file" size={18} color="var(--tx2)" />
                  </button>
                )}
                {!blockingAsk && <QuickReplies onPick={pickQuick} onManage={onManageReplies} />}
                <span style={{ flex: 1 }} />
                <span className="composer-hint" style={{ fontSize: 11.5, color: 'var(--tx3)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0 }}>{sessionCwd && text.startsWith('!') ? '↵ run in the session folder' : blockingAsk ? '↵ deny and tell Claude what to do instead' : running ? 'Esc to interrupt' : ''}</span>
                <ComposerSettings
                  model={{ value: model, options: modelOptions ? modelOptions.map((m) => m.label) : MODELS, onChange: setModel, groupOf: modelFamily }}
                  effort={{ label: effortOptions ? 'Effort' : 'Thinking', value: thinking, options: effortOptions ?? THINKING, onChange: setThinking }}
                  mode={
                    modelOptions
                      ? { value: MODE_LABELS[mode], options: MODES.map((m) => MODE_LABELS[m]), onChange: (label) => pickMode(MODES.find((m) => MODE_LABELS[m] === label) ?? 'default') }
                      : undefined
                  }
                />
                {running ? (
                  <button
                    onClick={stop}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 7,
                      height: 30,
                      padding: '0 9px',
                      borderRadius: 8,
                      background: 'var(--pri)',
                      color: 'var(--inv)',
                      fontSize: 12.5,
                      fontWeight: 500
                    }}
                  >
                    <span style={{ width: 9, height: 9, borderRadius: 2, background: 'var(--inv)' }} />
                    Stop
                  </button>
                ) : (
                  <button
                    aria-label="Send"
                    onClick={send}
                    disabled={!text.trim() && !pasted.count}
                    style={{
                      width: 30,
                      height: 30,
                      borderRadius: 8,
                      background: 'var(--pri)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      opacity: text.trim() || pasted.count ? 1 : 0.35,
                      cursor: text.trim() || pasted.count ? 'pointer' : 'default'
                    }}
                  >
                    <Icon name="arrow_upward" size={18} weight={500} color="var(--inv)" />
                  </button>
                )}
              </div>
            </div>
            )}
          </div>
        </section>

        {panelOpen && (
          <aside
            style={{
              position: 'relative',
              width: panelWidth,
              minWidth: PANEL_MIN,
              maxWidth: `calc(100vw - ${PANEL_RESERVE}px)`,
              flexShrink: 0,
              borderLeft: '1px solid var(--line)',
              background: 'var(--panel)',
              display: 'flex',
              flexDirection: 'column',
              minHeight: 0,
              overflow: 'hidden'
            }}
          >
            <PanelResizer width={panelWidth} onWidth={setPanelWidth} />
            <div
              role="tablist"
              style={{
                height: 44,
                display: 'flex',
                alignItems: 'stretch',
                gap: 20,
                padding: '0 18px',
                borderBottom: '1px solid var(--line)',
                flexShrink: 0
              }}
            >
              {TABS.map((t) => {
                const on = t.id === tab
                return (
                  <button
                    key={t.id}
                    role="tab"
                    aria-selected={on}
                    onClick={() => setTab(t.id)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      fontWeight: on ? 500 : 400,
                      color: on ? 'var(--tx)' : 'var(--tx3)',
                      borderBottom: `2px solid ${on ? 'var(--tx)' : 'transparent'}`,
                      marginBottom: -1
                    }}
                  >
                    {t.label}
                  </button>
                )
              })}
            </div>
            {tab === 'activity' && <ActivityPanel turns={data.turns} onLoadEarlier={onLoadEarlier} />}
            {shellSeen && (
              <div style={{ display: tab === 'terminal' ? 'flex' : 'none', flex: 1, minHeight: 0 }}>
                <ShellPanel start={onOpenShell} />
              </div>
            )}
          </aside>
        )}
      </div>
    </main>
  )
}

const MOCK_DIFF: Record<string, DiffLine[]> = Object.fromEntries(DIFF_FILES.filter((f) => f.active).map((f) => [f.path, DIFF_LINES]))

export function SessionDetailPage({ mode, onBack }: { mode: DetailMode; onBack: () => void }) {
  const data: DetailView = {
    ...SESSION_DETAIL[mode],
    files: DIFF_FILES,
    diff: MOCK_DIFF,
    linkPlaceholders: true,
    selectableFiles: false
  }
  return <Detail key={mode} data={data} onBack={onBack} />
}

const shellCommand = (data: SessionDetailData, taskId: string) =>
  data.turns.flatMap((t) => (t.kind === 'claude' ? t.steps : [])).find((st) => st.taskId === taskId)?.target ?? ''

export function RealSessionDetailPage({
  data,
  onBack,
  live,
  onSend,
  onStop,
  onRespond,
  ...rest
}: { data: SessionDetailData; onBack: () => void } & LiveProps) {
  const base = useMemo(() => toDetailView(data, Date.now()), [data])
  const view = useMemo<DetailView>(() => {
    if (!live) return { ...base, running: false, placeholder: 'Continue this session in Kokpit…' }
    const s = live.state
    return {
      ...base,
      header: { ...base.header, status: s === 'idle' && claudeStillWorking(live.background) ? 'running' : LIVE_STATUS[s] },
      placeholder: s === 'running' || s === 'starting' || s === 'waiting' ? WORKING : 'Message Claude…',
      running: s === 'running' || s === 'waiting' || s === 'starting'
    }
  }, [base, live])
  const [agentId, setAgentId] = useState<string | null>(null)
  const closeAgent = useCallback(() => setAgentId(null), [])
  const phone = useRemoteSessions().find((p) => p.sessionId === data.id)
  const [phoneOpen, setPhoneOpen] = useState(false)
  const api = window.kokpit
  return (
    <SubagentOpen.Provider value={setAgentId}>
      <SessionIdContext.Provider value={data.id}>
        <Detail
          key={data.id}
          draftKey={data.id}
          data={view}
          onBack={onBack}
          live={live}
          onSend={onSend}
          onStop={live ? onStop : undefined}
          onRespond={onRespond}
          phone={phone}
          onPhone={api ? () => setPhoneOpen(true) : undefined}
          onBringBack={() => void api?.remote.stop(data.id)}
          onOpenShell={api ? (cols, rows) => api.terminal.shell(data.id, rest.cwd ?? live?.cwd ?? '', cols, rows) : undefined}
          onBtw={api ? (question) => api.runner.btw(data.id, rest.cwd ?? live?.cwd ?? '', question) : undefined}
          onDiff={api ? () => api.workingTreeDiff(rest.cwd ?? live?.cwd ?? '') : undefined}
          {...rest}
        />
      </SessionIdContext.Provider>
      {phoneOpen && api && (
        <TerminalModal
          title="Continue on your phone"
          start={(cols, rows) => api.remote.start(data.id, cols, rows)}
          hint={<PhoneLink url={phone?.url ?? ''} />}
          onClose={() => setPhoneOpen(false)}
        />
      )}
      {agentId?.startsWith('shell:') ? (
        <ShellOutputModal sessionId={data.id} taskId={agentId.slice(6)} command={shellCommand(data, agentId.slice(6))} onClose={closeAgent} />
      ) : agentId?.startsWith('workflow:') ? (
        <WorkflowModal sessionId={data.id} runId={agentId.slice(9)} onOpenStep={setAgentId} onClose={closeAgent} />
      ) : agentId ? (
        <SubagentModal sessionId={data.id} agentId={agentId} onBack={agentId.includes('/') ? () => setAgentId(`workflow:${agentId.split('/')[0]}`) : undefined} onClose={closeAgent} />
      ) : null}
    </SubagentOpen.Provider>
  )
}
