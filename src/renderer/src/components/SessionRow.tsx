import type { SessionSummary } from '@shared/types'
import { Dash, Icon, PrimaryButton, SecondaryButton, Tip } from './primitives'
import { Status } from './Status'
import { TagChip } from './TagChip'
import { JiraChip, PrChip } from './LinkChips'

const SUB_COLOR = { running: 'var(--run)', waiting: 'var(--wait-tx)', error: 'var(--err)', done: 'var(--tx3)' } as const

export const SESSION_COLS = '18px minmax(0,1fr) 80px 56px 72px 54px'
export const SESSION_COLS_NO_COST = '18px minmax(0,1fr) 80px 56px 72px'
export const SESSION_COLS_COMPACT_NO_COST = '18px minmax(0,1fr) 170px 56px 72px'
export const SESSION_COLS_COMPACT = '18px minmax(0,1fr) 170px 56px 72px 54px'

export function SessionRow({
  s,
  selected,
  compact,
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
  compact?: boolean
  hideCost?: boolean
  onOpen?: () => void
  onAllow?: () => void
  onPin?: () => void
  onArchive?: () => void
  onRestore?: () => void
  onDelete?: () => void
}) {
  const waiting = s.status === 'waiting'
  const subIcon =
    s.status === 'running' ? 'arrow_right' : waiting ? (s.askType === 'question' ? 'help' : 'shield') : s.status === 'error' ? 'error' : ''

  return (
    <div
      role="button"
      tabIndex={0}
      data-session-id={s.id}
      className="menu-item"
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && e.target === e.currentTarget) onOpen?.()
      }}
      style={{
        display: 'grid',
        gridTemplateColumns: compact ? (hideCost ? SESSION_COLS_COMPACT_NO_COST : SESSION_COLS_COMPACT) : hideCost ? SESSION_COLS_NO_COST : SESSION_COLS,
        columnGap: 16,
        alignItems: 'center',
        padding: '10px 28px',
        minHeight: 60,
        background: waiting ? 'var(--wait-bg)' : selected ? 'var(--sel)' : undefined,
        borderBottom: '1px solid var(--line-soft)',
        fontSize: 13,
        color: 'var(--tx)',
        cursor: 'pointer'
      }}
    >
      <span style={{ position: 'relative', display: 'flex' }}>
        <Status status={s.status} />
        {s.unread && (
          <span
            aria-label="Not opened since it finished"
            title="Not opened since it finished"
            style={{
              position: 'absolute',
              top: -3,
              right: -4,
              width: 8,
              height: 8,
              borderRadius: '50%',
              background: 'var(--run)',
              boxShadow: '0 0 0 2px var(--panel)'
            }}
          />
        )}
      </span>
      <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
          <span style={{ fontSize: 13.5, fontWeight: 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0 }}>
            {s.title}
          </span>
          {s.tags?.map((t) => <TagChip key={t.name} name={t.name} color={t.color} />)}
          {s.onPhone && (
            <Tip label="Remote Control active · on your phone">
              <Icon name="mobile_friendly" size={15} color="var(--ok)" />
            </Tip>
          )}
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
              <Icon name="keep" size={15} weight={s.pinned ? 600 : 400} color={s.pinned ? 'var(--tx)' : 'var(--tx3)'} />
            </button>
          ) : (
            s.pinned && <Icon name="keep" size={15} weight={600} color="var(--tx3)" />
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
              <Icon name="archive" size={15} color="var(--tx3)" />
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
              <Icon name="delete" size={15} color="var(--tx3)" />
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
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0, fontSize: 12, color: SUB_COLOR[s.status] }}>
          {subIcon && <Icon name={subIcon} size={15} />}
          <span
            style={{
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              fontFamily: s.status === 'running' ? "'Geist Mono',monospace" : 'inherit',
              minWidth: 0
            }}
          >
            {s.sub}
          </span>
          {waiting && (
            <>
              <span style={{ flex: 1 }} />
              <span style={{ display: 'flex', gap: 6, flexShrink: 0 }} onClick={(e) => e.stopPropagation()}>
                <PrimaryButton small hint="Y" onClick={onAllow}>
                  {s.askType === 'question' ? 'Answer' : 'Allow'}
                </PrimaryButton>
                <SecondaryButton small hint="↵" onClick={onOpen}>
                  Open
                </SecondaryButton>
              </span>
            </>
          )}
        </div>
      </div>
      {compact && (
        <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4, font: "12px/1.2 'Geist Mono',monospace" }}>
          <span style={{ color: 'var(--tx2)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{s.repo}</span>
          <span style={{ color: 'var(--tx3)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{s.branch}</span>
        </div>
      )}
      {!compact && <div>{s.jira ? <JiraChip jiraKey={s.jira} /> : <Dash />}</div>}
      <div>
        {s.pr ? (
          <PrChip label={s.pr} url={s.prUrl ?? ''} jiraKey={s.jira} />
        ) : (
          <Dash />
        )}
      </div>
      <div style={{ textAlign: 'right', fontSize: 12, color: 'var(--tx2)', whiteSpace: 'nowrap' }}>{s.time}</div>
      {!hideCost && <div style={{ textAlign: 'right', font: "12px/1 'Geist Mono',monospace", color: 'var(--tx2)' }}>{s.cost}</div>}
    </div>
  )
}
