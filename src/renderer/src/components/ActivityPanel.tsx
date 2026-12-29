import { useMemo, useRef, useState, type CSSProperties } from 'react'
import type { Turn } from '@/mock/sessionDetail'
import { summarizeActivity, type ActivityGroupId, type ActivityItem } from '@/data/activity'
import { Icon, Spinner } from './primitives'

const TITLES: { id: ActivityGroupId; title: string; short: string; icon: string; hue: number }[] = [
  { id: 'skills', title: 'Skills', short: 'Skills', icon: 'bolt', hue: 75 },
  { id: 'agents', title: 'Agents', short: 'Agents', icon: 'smart_toy', hue: 285 },
  { id: 'plugins', title: 'Plugins and MCP', short: 'MCP calls', icon: 'hub', hue: 255 },
  { id: 'workflows', title: 'Workflows', short: 'Workflows', icon: 'account_tree', hue: 200 },
  { id: 'commands', title: 'Slash commands', short: 'Commands', icon: 'terminal', hue: 150 }
]

const MONO = "'Geist Mono',monospace"
const STAT: CSSProperties = { display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 8, padding: '10px 12px', border: '1px solid var(--line)', borderRadius: 8, textAlign: 'left', cursor: 'pointer' }

function Tile({ icon, hue, size = 22 }: { icon: string; hue: number; size?: number }) {
  return (
    <span className="tint-tile" style={{ '--h': hue, width: size, height: size, borderRadius: 6, display: 'grid', placeItems: 'center', flexShrink: 0 } as CSSProperties}>
      <Icon name={icon} size={Math.round(size * 0.64)} />
    </span>
  )
}

function Share({ value, max, hue }: { value: number; max: number; hue: number }) {
  return (
    <span aria-hidden style={{ width: 44, height: 4, borderRadius: 2, background: 'var(--hover)', flexShrink: 0, overflow: 'hidden' }}>
      <span className="tint-bar" style={{ '--h': hue, display: 'block', height: '100%', width: `${Math.max(8, Math.round((value / Math.max(1, max)) * 100))}%`, borderRadius: 2 } as CSSProperties} />
    </span>
  )
}

function Stat({ icon, hue, value, label, onClick }: { icon: string; hue: number; value: number; label: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="menu-item" style={STAT}>
      <Tile icon={icon} hue={hue} />
      <span style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
        <span style={{ fontSize: 18, fontWeight: 600, lineHeight: 1.1, fontVariantNumeric: 'tabular-nums' }}>{value}</span>
        <span style={{ fontSize: 11.5, color: 'var(--tx3)' }}>{label}</span>
      </span>
    </button>
  )
}

function Item({ item, max, hue }: { item: ActivityItem; max: number; hue: number }) {
  const [open, setOpen] = useState(false)
  const failed = item.calls.filter((c) => c.state === 'error').length
  const running = item.calls.some((c) => c.state === 'running')
  const rows: { label: string; count: number; state?: 'done' | 'running' | 'error' }[] = item.tools ? item.tools.map((t) => ({ label: t.name, count: t.count })) : item.calls.map((c) => ({ label: c.label, count: 0, state: c.state }))
  const rowMax = Math.max(1, ...rows.map((r) => r.count))
  return (
    <div>
      <button
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="menu-item"
        style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', height: 34, padding: '0 14px 0 46px', textAlign: 'left', cursor: 'pointer' }}
      >
        <span className="selectable" style={{ flex: 1, minWidth: 0, fontSize: 13, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {item.name}
        </span>
        {running && (
          <span style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11.5, color: 'var(--run)', flexShrink: 0 }}>
            <Spinner size={10} /> running
          </span>
        )}
        {failed > 0 && <span style={{ fontSize: 11.5, color: 'var(--err)', flexShrink: 0 }}>{failed} failed</span>}
        <Share value={item.count} max={max} hue={hue} />
        <span style={{ width: 28, textAlign: 'right', fontSize: 12, color: 'var(--tx2)', fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}>{item.count}</span>
        <Icon name={open ? 'expand_less' : 'expand_more'} size={16} color="var(--tx3)" />
      </button>
      {open && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2, margin: '0 40px 8px 46px', padding: '2px 0 2px 12px', borderLeft: '1px solid var(--line)' }}>
          {rows.map((r, i) => (
            <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 22, fontSize: 12, color: 'var(--tx2)' }}>
              {r.state === 'error' && <Icon name="error" size={13} color="var(--err)" />}
              {r.state === 'running' && <Spinner size={10} />}
              <span className="selectable" style={{ flex: 1, minWidth: 0, font: `11.5px ${MONO}`, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', color: r.state === 'error' ? 'var(--err)' : undefined }}>
                {r.label}
              </span>
              {r.count > 0 && (
                <>
                  <Share value={r.count} max={rowMax} hue={hue} />
                  <span style={{ width: 28, textAlign: 'right', color: 'var(--tx3)', fontVariantNumeric: 'tabular-nums' }}>{r.count}</span>
                </>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export function ActivityPanel({ turns, onLoadEarlier }: { turns: Turn[]; onLoadEarlier?: () => void }) {
  const activity = useMemo(() => summarizeActivity(turns), [turns])
  const earlier = turns.find((t) => t.kind === 'earlier' && t.more)
  const sections = useRef<Partial<Record<ActivityGroupId | 'other', HTMLElement | null>>>({})
  const groups = TITLES.filter((g) => activity.groups[g.id].length)
  const sum = (id: ActivityGroupId) => activity.groups[id].reduce((n, i) => n + i.count, 0)
  const other = [...activity.other].sort((a, b) => b.count - a.count)
  const otherTotal = other.reduce((n, o) => n + o.count, 0)
  const jump = (id: ActivityGroupId | 'other') => sections.current[id]?.scrollIntoView({ behavior: 'smooth', block: 'start' })

  return (
    <div style={{ flex: 1, minHeight: 0, overflow: 'auto', display: 'flex', flexDirection: 'column' }}>
      {earlier && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '9px 14px', fontSize: 12, color: 'var(--tx3)', borderBottom: '1px solid var(--line-soft)' }}>
          <Icon name="info" size={14} color="var(--tx3)" />
          <span style={{ flex: 1 }}>Only the loaded part of the conversation is counted.</span>
          {onLoadEarlier && (
            <button onClick={onLoadEarlier} className="menu-item" style={{ padding: '2px 6px', borderRadius: 5, color: 'var(--tx2)', fontWeight: 500, cursor: 'pointer' }}>
              Load earlier
            </button>
          )}
        </div>
      )}
      {activity.total === 0 && <div style={{ padding: '24px 18px', fontSize: 13, color: 'var(--tx3)' }}>Nothing has been called in this session yet.</div>}
      {(groups.length > 0 || otherTotal > 0) && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(104px, 1fr))', gap: 8, padding: '14px 14px 4px' }}>
          {groups.map((g) => (
            <Stat key={g.id} icon={g.icon} hue={g.hue} value={sum(g.id)} label={g.short} onClick={() => jump(g.id)} />
          ))}
          {otherTotal > 0 && <Stat icon="build" hue={30} value={otherTotal} label="Tool calls" onClick={() => jump('other')} />}
        </div>
      )}
      {groups.map((g) => {
        const items = activity.groups[g.id]
        const max = Math.max(1, ...items.map((i) => i.count))
        const calls = sum(g.id)
        return (
          <section key={g.id} ref={(el) => void (sections.current[g.id] = el)} style={{ paddingBottom: 4 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '16px 14px 6px' }}>
              <Tile icon={g.icon} hue={g.hue} />
              <span style={{ fontSize: 13, fontWeight: 600 }}>{g.title}</span>
              <span style={{ fontSize: 12, color: 'var(--tx3)' }}>
                {calls} {calls === 1 ? 'call' : 'calls'}
              </span>
            </div>
            {items.map((item) => (
              <Item key={item.name} item={item} max={max} hue={g.hue} />
            ))}
          </section>
        )
      })}
      {other.length > 0 && (
        <section ref={(el) => void (sections.current.other = el)}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '16px 14px 8px' }}>
            <Tile icon="build" hue={30} />
            <span style={{ fontSize: 13, fontWeight: 600 }}>Other tools</span>
            <span style={{ fontSize: 12, color: 'var(--tx3)' }}>{otherTotal} calls</span>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, padding: '0 14px 12px 46px' }}>
            {other.map((o) => (
              <span key={o.label} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, height: 24, padding: '0 9px', background: 'var(--hover)', borderRadius: 6, fontSize: 12, color: 'var(--tx2)' }}>
                {o.label}
                <span style={{ color: 'var(--tx3)', fontVariantNumeric: 'tabular-nums' }}>{o.count}</span>
              </span>
            ))}
          </div>
        </section>
      )}
      <div style={{ padding: '12px 14px 20px', fontSize: 11.5, lineHeight: 1.5, color: 'var(--tx3)' }}>Skills that a hook or plugin loads on its own are not listed, only the ones Claude called.</div>
    </div>
  )
}
