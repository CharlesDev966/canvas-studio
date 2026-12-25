import { useCallback, useEffect, useRef, useState } from 'react'
import Seo from '../Seo'
import BackdropCanvas, { type BackdropHandle, type Boxes } from '../tools/backdrop/BackdropCanvas'
import { CanvasControls, LayerControls, type Update } from '../tools/backdrop/BackdropControls'
import TextLayers, { type UpdateLayer } from '../tools/backdrop/TextLayers'
import { initial, type LayerId } from '../tools/backdrop/types'
import { ToolShell } from '../tools/shared/ui'
import { useExport } from '../tools/shared/useExport'
import { useImagePaste } from '../tools/shared/useImagePaste'

export default function BackdropPage() {
  const [state, setState] = useState(initial)
  const [tab, setTab] = useState('Layout')
  const [image, setImage] = useState<HTMLImageElement | null>(null)
  const [boxes, setBoxes] = useState<Boxes>({})
  const [selected, setSelected] = useState<LayerId | null>(null)
  const canvas = useRef<BackdropHandle>(null)
  const latest = useRef(0)
  const { toast, setToast, save, copy } = useExport(canvas, 'cloudie-backdrop.png')
  const update: Update = useCallback((patch) => setState((s) => ({ ...s, ...patch })), [])
  const updateLayer: UpdateLayer = useCallback((id, patch) => setState((s) => ({ ...s, [id]: { ...s[id], ...patch } })), [])
  const deselect = useCallback(() => setSelected(null), [])
  // touching text on the canvas brings up its controls
  const select = useCallback((id: LayerId | null) => { setSelected(id); if (id) setTab('Text') }, [])

  const load = useImagePaste(useCallback((next: HTMLImageElement) => setImage(next), []), setToast, latest)
  useEffect(() => { if (selected && !boxes[selected]) setSelected(null) }, [boxes, selected])

  return (
    <main className="studio h-full overflow-auto bg-zinc-50 text-zinc-900 dark:bg-black dark:text-zinc-100 lg:flex lg:flex-col lg:overflow-hidden"
      onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); load(e.dataTransfer.files[0]) }}>
      <Seo page="backdrop" />
      <ToolShell title="Backdrop" onCopy={copy} onSave={save} toast={toast}
        tabs={['Layout', 'Background', 'Content', 'Text']} tab={tab} onTab={setTab}
        leftName="Size and background" left={<CanvasControls state={state} update={update} onReset={() => setState(initial)} />}
        rightName="Screenshot and text" right={<LayerControls state={state} update={update} updateLayer={updateLayer} hasImage={!!image} onFile={load} onRemove={() => { latest.current++; setImage(null) }} />}
        preview={<>
          <BackdropCanvas ref={canvas} state={state} image={image} onBoxes={setBoxes} onBackground={deselect}>
            <TextLayers state={state} boxes={boxes} selected={selected} onSelect={select} update={updateLayer} />
          </BackdropCanvas>
          <p className="font-mono text-[11px] tabular-nums text-zinc-500 max-lg:hidden">{state.width} × {state.height}</p>
        </>} />
    </main>
  )
}
