import { useCallback, useEffect, useRef, useState } from 'react'
import Seo from '../Seo'
import BackdropCanvas, { type BackdropHandle, type Boxes } from '../tools/backdrop/BackdropCanvas'
import { CanvasControls, LayerControls, type Update } from '../tools/backdrop/BackdropControls'
import TextLayers, { type UpdateLayer } from '../tools/backdrop/TextLayers'
import { initial, type LayerId } from '../tools/backdrop/types'
import { panel, ToolShell } from '../tools/shared/ui'
import { useExport } from '../tools/shared/useExport'
import { useImagePaste } from '../tools/shared/useImagePaste'

export default function BackdropPage() {
  const [state, setState] = useState(initial)
  const [image, setImage] = useState<HTMLImageElement | null>(null)
  const [boxes, setBoxes] = useState<Boxes>({})
  const [selected, setSelected] = useState<LayerId | null>(null)
  const canvas = useRef<BackdropHandle>(null)
  const latest = useRef(0)
  const { toast, setToast, save, copy } = useExport(canvas, 'cloudie-backdrop.png')
  const update: Update = useCallback((patch) => setState((s) => ({ ...s, ...patch })), [])
  const updateLayer: UpdateLayer = useCallback((id, patch) => setState((s) => ({ ...s, [id]: { ...s[id], ...patch } })), [])
  const deselect = useCallback(() => setSelected(null), [])

  const load = useImagePaste(useCallback((next: HTMLImageElement) => setImage(next), []), setToast, latest)
  useEffect(() => { if (selected && !boxes[selected]) setSelected(null) }, [boxes, selected])

  return (
    <main className="flex h-full flex-col overflow-auto lg:overflow-hidden"
      onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); load(e.dataTransfer.files[0]) }}>
      <Seo page="backdrop" />
      <ToolShell title="Backdrop" onCopy={copy} onSave={save} toast={toast}>
        <aside aria-label="Size and background" className={`${panel} order-2 lg:order-1`}><CanvasControls state={state} update={update} onReset={() => setState(initial)} /></aside>
        <div className="order-1 flex min-w-0 flex-1 flex-col items-center justify-center gap-2 lg:order-2">
          <BackdropCanvas ref={canvas} state={state} image={image} onBoxes={setBoxes} onBackground={deselect}>
            <TextLayers state={state} boxes={boxes} selected={selected} onSelect={setSelected} update={updateLayer} />
          </BackdropCanvas>
          <p className="text-xs text-muted">{state.width} × {state.height} px</p>
        </div>
        <aside aria-label="Screenshot and text" className={`${panel} order-3`}>
          <LayerControls state={state} update={update} updateLayer={updateLayer} hasImage={!!image} onFile={load} onRemove={() => { latest.current++; setImage(null) }} />
        </aside>
      </ToolShell>
    </main>
  )
}
