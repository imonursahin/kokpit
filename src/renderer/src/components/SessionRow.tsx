import type { SessionSummary } from '@shared/types'
import { Icon, PrimaryButton, SecondaryButton, Tip } from './primitives'
import { plainSummary, shortActivity } from '../data/plainSummary'
import { StatusMark, statusLabel } from './StatusMark'
import { TagList } from './TagChip'
import { SCHEDULED_BG, ScheduleChip } from './ScheduleChip'
import { PrChip } from './LinkChips'

export const SESSION_COLS_NO_COST = '14px minmax(160px,1fr) minmax(0,2fr) 130px 64px 70px'
export const SESSION_COLS = `${SESSION_COLS_NO_COST} 54px`
export const SESSION_COLS_COMPACT_NO_COST = SESSION_COLS_NO_COST
export const SESSION_COLS_COMPACT = SESSION_COLS

export function SessionRow({
  s,
  selected,
  hideCost,
  onOpen,
  onAllow,
  onPin,
  onArchive,
  onRestore,
  onDelete
}: {
  s: SessionSummary
  selected?: boolean
  hideCost?: boolean
  onOpen?: () => void
  onAllow?: () => void
  onPin?: () => void
  onArchive?: () => void
  onRestore?: () => void
  onDelete?: () => void
}) {
  const waiting = s.status === 'waiting'

  const sub = s.status === 'running' ? shortActivity(s.sub) : plainSummary(s.sub)
  const state = statusLabel(s)
  const actions = (
    <>
      {onPin ? (
        <button
          className={`row-pin${s.pinned ? ' on' : ''}`}
          aria-label={s.pinned ? 'Unpin' : 'Pin to top'}
          title={s.pinned ? 'Unpin' : 'Pin to top'}
          aria-pressed={!!s.pinned}
          onClick={(e) => {
            e.stopPropagation()
            onPin()
          }}
          style={{ display: 'flex', flexShrink: 0, padding: 2, borderRadius: 5, cursor: 'pointer' }}
        >
          <Icon name="keep" size={14} weight={s.pinned ? 600 : 400} color={s.pinned ? 'var(--tx)' : 'var(--tx3)'} />
        </button>
      ) : (
        s.pinned && <Icon name="keep" size={14} weight={600} color="var(--tx3)" />
      )}
      {onArchive && (
        <button
          className="row-pin"
          aria-label="Archive"
          title="Archive"
          onClick={(e) => {
            e.stopPropagation()
            onArchive()
          }}
          style={{ display: 'flex', flexShrink: 0, padding: 2, borderRadius: 5, cursor: 'pointer' }}
        >
          <Icon name="archive" size={14} color="var(--tx3)" />
        </button>
      )}
      {onDelete && (
        <button
          className="row-pin"
          aria-label="Delete"
          title="Delete"
          onClick={(e) => {
            e.stopPropagation()
            onDelete()
          }}
          style={{ display: 'flex', flexShrink: 0, padding: 2, borderRadius: 5, cursor: 'pointer' }}
        >
          <Icon name="delete" size={14} color="var(--tx3)" />
        </button>
      )}
      {onRestore && (
        <button
          aria-label="Restore"
          title="Move back to Sessions"
          onClick={(e) => {
            e.stopPropagation()
            onRestore()
          }}
          style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0, height: 20, padding: '0 7px', borderRadius: 5, border: '1px solid var(--line)', fontSize: 11.5, color: 'var(--tx2)', cursor: 'pointer' }}
        >
          <Icon name="unarchive" size={13} color="var(--tx3)" />
          Restore
        </button>
      )}
    </>
  )

  return (
    <div
      role="button"
      tabIndex={0}
      data-session-id={s.id}
      className="menu-item session-row"
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && e.target === e.currentTarget) onOpen?.()
      }}
      style={{
        display: 'grid',
        gridTemplateColumns: hideCost ? SESSION_COLS_NO_COST : SESSION_COLS,
        columnGap: 14,
        alignItems: 'center',
        height: 34,
        padding: '0 28px',
        background: waiting ? 'var(--wait-bg)' : selected ? 'var(--sel)' : s.scheduled ? SCHEDULED_BG : undefined,
        borderBottom: '1px solid var(--line-soft)',
        fontSize: 13,
        color: 'var(--tx)',
        cursor: 'pointer'
      }}
    >
      <span style={{ display: 'flex', justifyContent: 'center' }}>
        <StatusMark s={s} />
      </span>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
        <span style={{ fontWeight: s.unread || waiting ? 600 : 500, color: s.unread || waiting || s.status === 'running' ? 'var(--tx)' : 'var(--tx2)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0 }}>{s.title}</span>
        {s.scheduled && <ScheduleChip name={s.scheduled} />}
        {s.tags?.length ? <TagList tags={s.tags} /> : null}
        {s.onPhone && (
          <Tip label="Remote Control active · on your phone">
            <Icon name="mobile_friendly" size={14} color="var(--ok)" />
          </Tip>
        )}
        {actions}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0, color: 'var(--tx3)' }}>
        <span title={plainSummary(s.sub)} style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0 }}>
          {sub}
        </span>
        {waiting && (
          <>
            <span style={{ flex: 1 }} />
            <span style={{ display: 'flex', gap: 6, flexShrink: 0 }} onClick={(e) => e.stopPropagation()}>
              <PrimaryButton small onClick={onAllow}>
                {s.askType === 'question' ? 'Answer' : 'Allow'}
              </PrimaryButton>
              <SecondaryButton small onClick={onOpen}>
                Open
              </SecondaryButton>
            </span>
          </>
        )}
      </div>
      <span title={s.branch ? `${s.repo} · ${s.branch}` : s.repo} style={{ fontSize: 12.5, color: 'var(--tx2)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
        {s.repo}
      </span>
      <div style={{ minWidth: 0 }}>{s.pr && <PrChip label={s.pr} url={s.prUrl ?? ''} jiraKey={s.jira} />}</div>
      <div style={{ textAlign: 'right', fontSize: 12, whiteSpace: 'nowrap', fontWeight: state ? 600 : 400, color: state ? state.color : 'var(--tx2)' }}>{state ? state.text : s.time}</div>
      {!hideCost && <div style={{ textAlign: 'right', font: "12px/1 'Geist Mono',monospace", color: 'var(--tx2)' }}>{s.cost}</div>}
    </div>
  )
}
