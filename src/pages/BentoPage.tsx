import { useCallback, useRef, useState } from 'react'
import Seo from '../Seo'
import BentoCanvas from '../tools/bento/BentoCanvas'
import { GridControls, TileControls } from '../tools/bento/BentoControls'
import { initial, type BentoState, type Tile } from '../tools/bento/types'
import type { StageHandle } from '../tools/shared/Stage'
import { ToolShell } from '../tools/shared/ui'
import { useExport } from '../tools/shared/useExport'
import { useImagePaste } from '../tools/shared/useImagePaste'

export default function BentoPage() {
  const [state, setState] = useState(initial)
  const [tab, setTab] = useState('Layout')
  const [selected, setSelected] = useState<number | null>(null)
  const canvas = useRef<StageHandle>(null)
  const { toast, setToast, save, copy } = useExport(canvas, 'cloudie-bento.png')
  const tiles = state.tiles[state.template]
  // tapping a tile on the canvas brings up its controls, unless its style is already open
  const pick = useCallback((i: number | null) => { setSelected(i); if (i !== null) setTab((t) => (t === 'Style' ? t : 'Content')) }, [])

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
    <main className="studio h-full overflow-auto bg-zinc-50 text-zinc-900 dark:bg-black dark:text-zinc-100 lg:flex lg:flex-col lg:overflow-hidden"
      onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); load(e.dataTransfer.files[0]) }}>
      <Seo page="bento" />
      <ToolShell title="Bento Grid" onCopy={copy} onSave={save} toast={toast}
        tabs={['Layout', 'Background', 'Content', 'Style']} tab={tab} onTab={setTab}
        leftName="Layout and background" left={<GridControls state={state} update={update} />}
        rightName="Tile settings" right={<TileControls tiles={tiles} selected={selected} onSelect={setSelected} update={updateTile} onFile={load} />}
        preview={<>
          <BentoCanvas ref={canvas} state={state} selected={selected} onSelect={pick} />
          <p className="text-xs text-zinc-500 max-lg:hidden">Click a tile to edit it.</p>
        </>} />
    </main>
  )
}
