import { useState, type ReactNode } from 'react'
import { useStore, type Shape } from './store'
import { owners, withKids } from './geometry'

const paths = {
  group: 'M4 20h16a2 2 0 002-2V8a2 2 0 00-2-2h-8l-2-2H4a2 2 0 00-2 2v12a2 2 0 002 2z',
  add: 'M4 20h16a2 2 0 002-2V8a2 2 0 00-2-2h-8l-2-2H4a2 2 0 00-2 2v12a2 2 0 002 2zM12 10v6M9 13h6',
  up: 'M12 19V5M5 12l7-7 7 7', down: 'M12 5v14M19 12l-7 7-7-7',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1', trash: 'M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 11v5M14 11v5',
  right: 'M9 6l6 6-6 6', open: 'M6 9l6 6 6-6',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7zM12 9a3 3 0 100 6 3 3 0 000-6z',
  eyeOff: 'M3 3l18 18M10 5.2a10 10 0 0112 6.8 14 14 0 01-2.5 3.5M6.5 6.5A14 14 0 002 12s4 7 10 7a9 9 0 004.5-1.2M9.9 9.9a3 3 0 004.2 4.2',
  lock: 'M5 11h14v10H5zM8 11V7a4 4 0 018 0v4', unlock: 'M5 11h14v10H5zM8 11V7a4 4 0 017.5-2',
  cube: 'M12 2l9 5v10l-9 5-9-5V7zM3 7l9 5 9-5M12 12v10', path: 'M12 19l7-7 3 3-7 7zM18 13l-1.5-7.5L2 2l3.5 14.5L13 18zM2 2l7.6 7.6M11 9a2 2 0 100 4 2 2 0 000-4z',
  rect: 'M4 4h16v16H4z', circle: 'M12 3a9 9 0 100 18 9 9 0 000-18z', text: 'M4 7V4h16v3M12 4v16M9 20h6',
  image: 'M3 3h18v18H3zM8.5 7a1.5 1.5 0 100 3 1.5 1.5 0 000-3zM21 15l-5-5L5 21', frame: 'M6 2v20M18 2v20M2 6h20M2 18h20'
}
const Svg = ({ name }: { name: keyof typeof paths }) => (
  <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="shrink-0"><path d={paths[name]} /></svg>
)
const kind = (s: Shape): keyof typeof paths => /^3d\b/i.test(s.name) ? 'cube'
  : s.type === 'rectangle' ? 'rect' : s.type === 'ellipse' ? 'circle' : s.type === 'text' ? 'text' : s.type === 'image' ? 'image' : s.type === 'frame' ? 'frame' : 'path'

// hidden until hover on a mouse; always faintly visible on touch screens
const quiet = 'opacity-50 [@media(hover:hover)]:opacity-0 group-hover:!opacity-70 focus-visible:!opacity-100'
const iconButton = 'grid h-6 w-6 shrink-0 place-items-center rounded-md hover:bg-bg hover:!opacity-100 disabled:opacity-30'

export default function LayersPanel({ shift, reorder }: { shift: (ids: string[], step: 1 | -1) => void; reorder: (from: string, to: string) => void }) {
  const { shapes, selected, select, edit } = useStore()
  const [closed, setClosed] = useState<string[]>([])
  const [renaming, setRenaming] = useState('')
  const patch = (ids: string[], change: Partial<Shape>) => edit((all) => all.map((s) => (ids.includes(s.id) ? { ...s, ...change } : s)))
  const remove = (ids: string[]) => {
    const gone = withKids(shapes, ids).filter((id) => !shapes.find((s) => s.id === id)?.locked)
    edit((all) => all.filter((s) => !gone.includes(s.id)))
    select(selected.filter((id) => !gone.includes(id)))
  }
  const duplicate = () => {
    const ids = withKids(shapes, selected), groups = new Map<string, string>()
    const added = shapes.filter((s) => ids.includes(s.id)).map((s) => {
      if (s.group && !groups.has(s.group)) groups.set(s.group, crypto.randomUUID())
      return { ...s, id: crypto.randomUUID(), name: `${s.name} copy`, group: s.group && groups.get(s.group), x: s.x + 20, y: s.y + 20 }
    })
    edit((all) => [...all, ...added])
    select(added.map((s) => s.id))
  }
  const pick = (ids: string[], add: boolean) => select(!add ? ids : ids.every((id) => selected.includes(id)) ? selected.filter((id) => !ids.includes(id)) : [...new Set([...selected, ...ids])])

  const row = (key: string, depth: number, icon: keyof typeof paths, name: string, members: Shape[], children: Shape[] | null, lead?: Shape): ReactNode => {
    const ids = members.map((s) => s.id)
    const hidden = members.every((s) => s.hidden), locked = members.every((s) => s.locked)
    const active = ids.every((id) => selected.includes(id))
    const open = !closed.includes(key)
    return (
      <div key={key}>
        <div draggable={!!lead} onDragStart={(e) => e.dataTransfer.setData('text/plain', lead!.id)} onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => { e.preventDefault(); reorder(e.dataTransfer.getData('text/plain'), lead?.id ?? ids[0]) }}
          style={{ paddingLeft: 4 + depth * 14 }}
          className={`group flex h-8 items-center gap-1 rounded-lg ${active ? 'bg-[color-mix(in_srgb,var(--accent)_13%,transparent)]' : 'hover:bg-bg'}`}>
          {children ? <button className={iconButton} aria-label={open ? 'Collapse' : 'Expand'} aria-expanded={open} onClick={() => setClosed(open ? [...closed, key] : closed.filter((k) => k !== key))}><Svg name={open ? 'open' : 'right'} /></button> : <span className="w-6 shrink-0" />}
          <span className={`flex min-w-0 flex-1 items-center gap-2 ${hidden ? 'opacity-40' : ''}`}>
            <Svg name={icon} />
            {lead && renaming === lead.id
              ? <input autoFocus defaultValue={name} aria-label="Layer name" className="w-full min-w-0 rounded bg-bg px-1 outline-none ring-1 ring-accent"
                  onBlur={(e) => { const next = e.target.value.trim(); if (next && next !== name) patch([lead.id], { name: next }); setRenaming('') }}
                  onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setRenaming('') }} />
              : <button className="min-w-0 flex-1 truncate text-left" title={name} onClick={(e) => !locked && pick(ids, e.shiftKey)} onDoubleClick={() => lead && setRenaming(lead.id)}>{name}</button>}
          </span>
          <button className={`${iconButton} ${quiet}`} aria-label={`Delete ${name}`} title="Delete" disabled={locked} onClick={() => remove(ids)}><Svg name="trash" /></button>
          <button className={`${iconButton} ${hidden ? '' : quiet}`} aria-label={`${hidden ? 'Show' : 'Hide'} ${name}`} title={hidden ? 'Show' : 'Hide'} onClick={() => { patch(ids, { hidden: !hidden }); select(selected.filter((id) => !ids.includes(id))) }}><Svg name={hidden ? 'eyeOff' : 'eye'} /></button>
          <button className={`${iconButton} ${locked ? 'text-accent' : quiet}`} aria-label={`${locked ? 'Unlock' : 'Lock'} ${name}`} title={locked ? 'Unlock' : 'Lock'} onClick={() => { patch(ids, { locked: !locked }); select(selected.filter((id) => !ids.includes(id))) }}><Svg name={locked ? 'lock' : 'unlock'} /></button>
          <span aria-hidden className="h-5 w-[3px] shrink-0 rounded-full" style={{ background: members[0].fill ?? members[0].stroke ?? 'var(--accent)' }} />
        </div>
        {children && open && tree(children, depth + 1, key)}
      </div>
    )
  }

  const own = owners(shapes), top = [...shapes].reverse()
  const tree = (list: Shape[], depth: number, inside = ''): ReactNode[] => {
    const seen = new Set<string>()
    return list.map((s) => {
      // a group becomes one folder row, unless we are already listing its members
      if (s.group && inside !== s.group) {
        if (seen.has(s.group)) return null
        seen.add(s.group)
        const members = list.filter((m) => m.group === s.group)
        if (members.length > 1) return row(s.group, depth, 'group', 'Group', members, members)
      }
      const kids = s.type === 'frame' ? top.filter((k) => own.get(k.id) === s) : []
      return row(s.id, depth, kind(s), s.name, [s], kids.length ? kids : null, s)
    })
  }

  const tool = (icon: keyof typeof paths, label: string, disabled: boolean, run: () => void) => (
    <button className={iconButton} aria-label={label} title={label} disabled={disabled} onClick={run}><Svg name={icon} /></button>
  )
  return (
    <section>
      <div className="flex items-center justify-between gap-2 p-1">
        <h2 className="text-base font-semibold">Layers</h2>
        <div className="flex">
          {tool('add', 'Group selected', selected.length < 2, () => patch(selected, { group: crypto.randomUUID() }))}
          {tool('up', 'Move up', !selected.length, () => shift(selected, 1))}
          {tool('down', 'Move down', !selected.length, () => shift(selected, -1))}
          {tool('copy', 'Duplicate', !selected.length, duplicate)}
          {tool('trash', 'Delete selected', !selected.length, () => remove(selected))}
        </div>
      </div>
      {!shapes.length && <p className="px-2 text-muted">Draw a shape to add a layer.</p>}
      {tree(top.filter((s) => !own.has(s.id)), 0)}
    </section>
  )
}
