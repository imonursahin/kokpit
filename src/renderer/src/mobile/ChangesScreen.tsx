import { useMemo, useState } from 'react'
import type { DetailFile } from '@shared/sessionDetail'
import { Icon } from '@/components/primitives'
import { diffSegments } from '@/data/diffHighlight'
import { DiffRow } from '@/pages/SessionDetailPage'

const MONO = "'Geist Mono',monospace"
const BADGE = { M: 'var(--run)', A: 'var(--ok)', D: 'var(--err)' } as const

/**
 * The session's changes on a phone: the file list first, then one file's diff full width. The desktop
 * Changes window puts both side by side, which does not fit. Read only; comments and revert stay on the Mac.
 */
export function ChangesScreen({ files, onClose }: { files: DetailFile[]; onClose: () => void }) {
  const [open, setOpen] = useState<string | null>(files.length === 1 ? (files[0]?.path ?? null) : null)
  const file = files.find((f) => f.path === open)
  const add = files.reduce((n, f) => n + f.add, 0)
  const del = files.reduce((n, f) => n + f.del, 0)
  const back = () => (file && files.length > 1 ? setOpen(null) : onClose())

  return (
    <div
      role="dialog"
      aria-modal
      aria-label="Changes"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 40,
        display: 'flex',
        flexDirection: 'column',
        background: 'var(--bg)',
        paddingTop: 'env(safe-area-inset-top)'
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 12px 8px 6px', background: 'var(--panel)', borderBottom: '1px solid var(--line)', flexShrink: 0 }}>
        <button aria-label={file && files.length > 1 ? 'Back to files' : 'Close changes'} onClick={back} style={{ width: 40, height: 40, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="arrow_back" size={22} />
        </button>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 16, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{file ? file.path.split('/').pop() : 'Changes'}</div>
          <div style={{ fontSize: 12, color: 'var(--tx3)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {file ? file.path.slice(0, file.path.lastIndexOf('/') + 1) || './' : `${files.length} file${files.length === 1 ? '' : 's'}`}
          </div>
        </div>
        <Counts add={file?.add ?? add} del={file?.del ?? del} />
      </div>
      <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', WebkitOverflowScrolling: 'touch', overscrollBehavior: 'contain', paddingBottom: 'env(safe-area-inset-bottom)' }}>
        {file ? (
          <FileDiff file={file} />
        ) : files.length ? (
          files.map((f) => <FileRow key={f.path} f={f} onOpen={() => setOpen(f.path)} />)
        ) : (
          <div style={{ padding: 32, textAlign: 'center', fontSize: 14, color: 'var(--tx3)' }}>No changes yet</div>
        )}
      </div>
    </div>
  )
}

function Counts({ add, del }: { add: number; del: number }) {
  return (
    <span style={{ display: 'flex', gap: 8, font: `12.5px/1 ${MONO}`, flexShrink: 0 }}>
      <span style={{ color: 'var(--ok)' }}>+{add}</span>
      <span style={{ color: 'var(--err)' }}>−{del}</span>
    </span>
  )
}

function FileRow({ f, onOpen }: { f: DetailFile; onOpen: () => void }) {
  const i = f.path.lastIndexOf('/')
  return (
    <button onClick={onOpen} className="menu-item" style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%', padding: '12px 16px', textAlign: 'left', borderBottom: '1px solid var(--line-soft)' }}>
      <span style={{ width: 20, font: `600 12px/1 ${MONO}`, color: BADGE[f.change], flexShrink: 0, textAlign: 'center' }}>{f.change}</span>
      <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 3 }}>
        <span style={{ fontSize: 14.5, fontWeight: 550, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{f.path.slice(i + 1)}</span>
        {i > 0 && <span style={{ fontSize: 12, color: 'var(--tx3)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{f.path.slice(0, i)}</span>}
      </span>
      <Counts add={f.add} del={f.del} />
      <Icon name="chevron_right" size={18} color="var(--tx3)" />
    </button>
  )
}

function FileDiff({ file }: { file: DetailFile }) {
  const segs = useMemo(() => diffSegments(file.path, file.lines), [file.path, file.lines])
  if (!file.lines.length)
    return <div style={{ padding: 32, textAlign: 'center', fontSize: 14, color: 'var(--tx3)' }}>{file.change === 'D' ? 'This file was deleted.' : 'No line changes to show for this file.'}</div>
  return (
    <div style={{ padding: '6px 0' }}>
      {file.lines.map((l, i) => (
        <DiffRow key={i} l={l} segs={segs[i]} />
      ))}
    </div>
  )
}
