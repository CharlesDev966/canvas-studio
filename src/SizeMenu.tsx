import { useRef, useState } from 'react'
import { useBoard, sizes, resizeBoard } from './board'

const pill = (on: boolean) => `rounded-xl px-3 py-2 ${on ? 'bg-accent text-white' : 'bg-bg'}`
const input = 'w-full min-w-0 rounded-xl bg-bg px-3 py-2 text-base'

export default function SizeMenu() {
  const { w, h } = useBoard()
  const dialog = useRef<HTMLDialogElement>(null)
  const [wide, setWide] = useState(w > h)
  const [draft, setDraft] = useState({ w: String(w), h: String(h) })
  const [lock, setLock] = useState(false)

  const apply = (nw: number, nh: number) => {
    resizeBoard(nw, nh)
    const now = useBoard.getState()
    setDraft({ w: String(now.w), h: String(now.h) })
    if (now.w !== now.h) setWide(now.w > now.h)
  }
  const orient = (next: boolean) => {
    setWide(next)
    if (w !== h && w > h !== next) apply(h, w)
  }
  const type = (side: 'w' | 'h', text: string) => {
    const other = side === 'w' ? 'h' : 'w', ratio = side === 'w' ? h / w : w / h
    setDraft({ ...draft, [side]: text, ...(lock && +text > 0 && { [other]: String(Math.round(+text * ratio)) }) })
  }
  const list = sizes.filter(([, pw, ph]) => (wide ? pw > ph : pw <= ph))

  return (
    <>
      <button className="h-6 shrink-0 whitespace-nowrap rounded-xl bg-bg px-2 tabular-nums" aria-label="Canvas size"
        onClick={() => { setWide(w > h); setDraft({ w: String(w), h: String(h) }); dialog.current!.showModal() }}>
        {w}×{h} ▾
      </button>
      <dialog ref={dialog} onClick={(e) => e.target === dialog.current && dialog.current!.close()}
        className="mt-16 max-h-[75vh] w-[min(22rem,94vw)] rounded-3xl border border-line bg-panel p-0 text-fg shadow-xl backdrop:bg-black/20">
        <div className="space-y-3 p-3">
          <div className="flex gap-2">
            <button className={`${pill(wide)} flex-1`} aria-pressed={wide} onClick={() => orient(true)}>Landscape</button>
            <button className={`${pill(!wide)} flex-1`} aria-pressed={!wide} onClick={() => orient(false)}>Portrait</button>
            <button className={pill(false)} aria-label="Swap width and height" title="Swap width and height" onClick={() => apply(h, w)}>⇄</button>
          </div>
          {[...new Set(list.map((s) => s[3]))].map((ratio) => (
            <div key={ratio}>
              <h3 className="px-1 pb-1 text-muted">{ratio}</h3>
              {list.filter((s) => s[3] === ratio).map(([name, pw, ph]) => (
                <button key={name} className={`flex w-full justify-between gap-3 text-left ${pill(w === pw && h === ph)} mb-1`}
                  onClick={() => { apply(pw, ph); dialog.current!.close() }}>
                  <span>{name}</span><span className="tabular-nums opacity-70">{pw}×{ph}</span>
                </button>
              ))}
            </div>
          ))}
          <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); apply(+draft.w, +draft.h); dialog.current!.close() }}>
            <h3 className="px-1 text-muted">Custom size (px)</h3>
            <div className="flex items-center gap-2">
              <input className={input} type="number" min={16} max={8000} required aria-label="Width" value={draft.w} onChange={(e) => type('w', e.target.value)} />
              ×
              <input className={input} type="number" min={16} max={8000} required aria-label="Height" value={draft.h} onChange={(e) => type('h', e.target.value)} />
            </div>
            <div className="flex justify-between">
              <label className="flex items-center gap-2"><input type="checkbox" checked={lock} onChange={(e) => setLock(e.target.checked)} />Lock aspect ratio</label>
              <button className={pill(true)}>Apply</button>
            </div>
          </form>
        </div>
      </dialog>
    </>
  )
}
