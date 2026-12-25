import { useCallback, useRef, useState } from 'react'
import Seo from '../Seo'
import BentoCanvas from '../tools/bento/BentoCanvas'
import { GridControls, TileControls } from '../tools/bento/BentoControls'
import { initial, type BentoState, type Tile } from '../tools/bento/types'
import type { StageHandle } from '../tools/shared/Stage'
import { panel, ToolShell } from '../tools/shared/ui'
import { useExport } from '../tools/shared/useExport'
import { useImagePaste } from '../tools/shared/useImagePaste'

export default function BentoPage() {
  const [state, setState] = useState(initial)
  const [selected, setSelected] = useState<number | null>(null)
  const canvas = useRef<StageHandle>(null)
  const { toast, setToast, save, copy } = useExport(canvas, 'cloudie-bento.png')
  const tiles = state.tiles[state.template]

  const update = useCallback((patch: Partial<BentoState>) => {
    if (patch.template) setSelected(null)
    setState((s) => ({ ...s, ...patch }))
  }, [])
  const updateTile = useCallback((patch: Partial<Tile>, index = selected) => {
    if (index === null) return
    setState((s) => ({ ...s, tiles: { ...s.tiles, [s.template]: s.tiles[s.template].map((t, i) => (i === index ? { ...t, ...patch } : t)) } }))
  }, [selected])

  // a pasted or uploaded picture goes into the selected tile, or else the first image tile
  const place = useCallback((image: HTMLImageElement) => {
    const index = selected ?? tiles.findIndex((t) => t.mode === 'image')
    if (index < 0) return setToast('Select a tile first, then paste.')
    setSelected(index)
    updateTile({ mode: 'image', image }, index)
  }, [selected, tiles, updateTile, setToast])
  const load = useImagePaste(place, setToast)

  return (
    <main className="flex h-full flex-col overflow-auto lg:overflow-hidden"
      onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); load(e.dataTransfer.files[0]) }}>
      <Seo page="bento" />
      <ToolShell title="Bento Grid" onCopy={copy} onSave={save} toast={toast}>
        <aside aria-label="Layout and background" className={`${panel} order-3 lg:order-1`}><GridControls state={state} update={update} /></aside>
        <div className="order-1 flex min-w-0 flex-1 flex-col items-center justify-center gap-2 lg:order-2">
          <BentoCanvas ref={canvas} state={state} selected={selected} onSelect={setSelected} />
          <p className="text-xs text-muted">Click a tile to edit it. Ctrl/⌘ + C copies, Ctrl/⌘ + S downloads.</p>
        </div>
        <aside aria-label="Tile settings" className={`${panel} order-2 lg:order-3`}>
          <TileControls tiles={tiles} selected={selected} onSelect={setSelected} update={updateTile} onFile={load} />
        </aside>
      </ToolShell>
    </main>
  )
}
