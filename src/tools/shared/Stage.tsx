import { forwardRef, useEffect, useImperativeHandle, useRef, type ReactNode } from 'react'
import paper from 'paper'
import { stopPicking, useDropper } from '../../components/ColorPickerWithEyedropper'

export interface StageHandle { toBlob: () => Promise<Blob> }
interface Props {
  width: number; height: number; label: string
  draw: (scope: paper.PaperScope) => void // called whenever its identity changes
  onPoint?: (scope: paper.PaperScope, x: number, y: number) => void // a press on the canvas, in export pixels
  children?: ReactNode // HTML overlays; never part of the export
}

const Stage = forwardRef<StageHandle, Props>(({ width, height, label, draw, onPoint, children }, handle) => {
  const ref = useRef<HTMLCanvasElement>(null)
  const scope = useRef<paper.PaperScope | null>(null)
  const picking = useDropper((s) => !!s.apply)

  useEffect(() => {
    // a private scope keeps each tool away from the studio's Paper.js project
    const own = new paper.PaperScope()
    own.setup(ref.current!)
    scope.current = own
    const cancel = (e: KeyboardEvent) => { if (e.key === 'Escape') stopPicking() }
    window.addEventListener('keydown', cancel)
    return () => {
      window.removeEventListener('keydown', cancel)
      stopPicking()
      own.project.remove()
      scope.current = null
      paper.activate()
    }
  }, [])

  useEffect(() => {
    const own = scope.current!
    own.activate()
    own.view.viewSize = new own.Size(width, height) // one canvas pixel per export pixel
    own.project.activeLayer.removeChildren()
    draw(own)
    own.view.update()
  }, [draw, width, height])

  useImperativeHandle(handle, () => ({
    toBlob: () => new Promise<Blob>((done, fail) => {
      scope.current!.view.update()
      ref.current!.toBlob((blob) => (blob ? done(blob) : fail(new Error('Could not render the PNG'))), 'image/png')
    })
  }), [])

  const at = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect()
    return [((e.clientX - r.left) * width) / r.width, ((e.clientY - r.top) * height) / r.height] as const
  }
  // fallback eyedropper: read the pixel under the pointer
  const sample = (e: React.PointerEvent) => {
    const [x, y] = at(e)
    const d = ref.current!.getContext('2d')!.getImageData(Math.floor(x), Math.floor(y), 1, 1).data
    useDropper.getState().apply?.('#' + [d[0], d[1], d[2]].map((v) => v.toString(16).padStart(2, '0')).join(''))
    stopPicking()
  }

  return (
    <div data-stage className="relative [--mh:calc(42vh-1.5rem)] lg:[--mh:calc(100vh-7rem)]"
      style={{ width: `min(100%, calc(var(--mh) * ${width / height}))`, aspectRatio: `${width} / ${height}` }}>
      <canvas ref={ref} {...{ hidpi: 'off' }} role="img" aria-label={label} className="block !h-full !w-full !touch-auto rounded-lg shadow-lg shadow-black/15 ring-1 ring-black/5 dark:ring-white/10"
        onPointerDown={(e) => onPoint?.(scope.current!, ...at(e))} />
      {children}
      {picking && <div aria-label="Sample a color" className="absolute inset-0 z-30 cursor-crosshair touch-none" onPointerDown={sample} />}
    </div>
  )
})
export default Stage
