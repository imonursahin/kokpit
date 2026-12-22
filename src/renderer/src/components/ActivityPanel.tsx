import { useMemo, useState } from 'react'
import type { Turn } from '@/mock/sessionDetail'
import { summarizeActivity, type ActivityGroupId, type ActivityItem } from '@/data/activity'
import { Icon } from './primitives'

const TITLES: { id: ActivityGroupId; title: string; icon: string }[] = [
  { id: 'skills', title: 'Skills', icon: 'bolt' },
  { id: 'agents', title: 'Agents', icon: 'smart_toy' },
  { id: 'plugins', title: 'Plugins and MCP', icon: 'extension' },
  { id: 'workflows', title: 'Workflows', icon: 'account_tree' },
  { id: 'commands', title: 'Slash commands', icon: 'terminal' }
]

const STATE_COLOR = { running: 'var(--run)', error: 'var(--err)', done: 'var(--ok)' } as const
const MONO = "'Geist Mono',monospace"

function Item({ item }: { item: ActivityItem }) {
  const [open, setOpen] = useState(false)
  const rows: { label: string; count: number; state?: 'done' | 'running' | 'error' }[] = item.tools ? item.tools.map((t) => ({ label: t.name, count: t.count })) : item.calls.map((c) => ({ label: c.label, count: 0, state: c.state }))
  return (
    <div style={{ borderBottom: '1px solid var(--line-soft)' }}>
      <button
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="menu-item"
        style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%', padding: '8px 18px', textAlign: 'left', cursor: 'pointer' }}
      >
        <Icon name={open ? 'expand_more' : 'chevron_right'} size={16} color="var(--tx3)" />
        <span style={{ width: 7, height: 7, borderRadius: '50%', background: STATE_COLOR[item.state], flexShrink: 0 }} />
        <span className="selectable" style={{ flex: 1, minWidth: 0, fontSize: 13, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {item.name}
        </span>
        <span style={{ fontSize: 12, color: 'var(--tx3)' }}>×{item.count}</span>
      </button>
      {open && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, padding: '0 18px 10px 50px' }}>
          {rows.map((r, i) => (
            <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--tx2)' }}>
              {r.state && <span style={{ width: 6, height: 6, borderRadius: '50%', background: STATE_COLOR[r.state], flexShrink: 0 }} />}
              <span className="selectable" style={{ flex: 1, minWidth: 0, font: `11.5px ${MONO}`, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {r.label}
              </span>
              {r.count > 0 && <span style={{ color: 'var(--tx3)' }}>×{r.count}</span>}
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
  return (
    <div style={{ flex: 1, minHeight: 0, overflow: 'auto', display: 'flex', flexDirection: 'column' }}>
      {earlier && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 18px', fontSize: 12, color: 'var(--tx3)', borderBottom: '1px solid var(--line-soft)' }}>
          <span style={{ flex: 1 }}>Only the loaded part of the conversation is counted.</span>
          {onLoadEarlier && (
            <button onClick={onLoadEarlier} style={{ color: 'var(--tx2)', fontWeight: 500, cursor: 'pointer' }}>
              Load earlier
            </button>
          )}
        </div>
      )}
      {activity.total === 0 && <div style={{ padding: '24px 18px', fontSize: 13, color: 'var(--tx3)' }}>Nothing has been called in this session yet.</div>}
      {TITLES.filter((g) => activity.groups[g.id].length).map((g) => (
        <section key={g.id}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '16px 18px 6px' }}>
            <Icon name={g.icon} size={16} color="var(--tx3)" />
            <span style={{ fontSize: 12.5, fontWeight: 600 }}>{g.title}</span>
            <span style={{ fontSize: 12, color: 'var(--tx3)' }}>{activity.groups[g.id].reduce((n, i) => n + i.count, 0)}</span>
          </div>
          {activity.groups[g.id].map((item) => (
            <Item key={item.name} item={item} />
          ))}
        </section>
      ))}
      {activity.other.length > 0 && (
        <section>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '16px 18px 6px' }}>
            <Icon name="build" size={16} color="var(--tx3)" />
            <span style={{ fontSize: 12.5, fontWeight: 600 }}>Other tools</span>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, padding: '4px 18px 12px' }}>
            {activity.other.map((o) => (
              <span key={o.label} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, height: 24, padding: '0 9px', border: '1px solid var(--line)', borderRadius: 12, fontSize: 12, color: 'var(--tx2)' }}>
                {o.label}
                <span style={{ color: 'var(--tx3)' }}>×{o.count}</span>
              </span>
            ))}
          </div>
        </section>
      )}
      <div style={{ padding: '14px 18px 20px', fontSize: 11.5, lineHeight: 1.5, color: 'var(--tx3)' }}>Skills that a hook or plugin loads on its own are not listed, only the ones Claude called.</div>
    </div>
  )
}
