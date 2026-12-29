import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Undo2, Redo2, Magnet, Grid3x3, PanelRight, Download, PenTool, Share, Crop, MousePointer2 } from 'lucide-react'
import Seo from './Seo'
import Overlay from './export/Overlay'
import ExportPanel from './export/Panel'
import { useSlices } from './export/slices'
import Canvas from './Canvas'
import TextPath from './studio/TextPath'
import { CanvasReuse } from './studio/Reuse'
import SizeMenu from './SizeMenu'
import AutoOutline from './AutoOutline'
import ExportModal from './ExportModal'
import { useStore } from './store'
import { useBoard } from './board'
import { restoreGoogleFonts } from './googleFonts'
import ToolStrip from './studio/ToolStrip'
import ContextBar from './studio/ContextBar'
import Inspector, { pages } from './studio/Inspector'
import StatusBar from './studio/StatusBar'
import { IconButton, useSections } from './studio/ui'

restoreGoogleFonts()
const isWide = () => window.matchMedia('(min-width: 768px)').matches

export default function Studio() {
  const [saving, setSaving] = useState(false)
  const [panels, setPanels] = useState(isWide)
  const { selected, shapes, snap, toggleSnap, undo, redo, past, future } = useStore()
  const grid = useBoard((b) => b.grid)
  const { persona, tool } = useSlices()
  const exporting = persona === 'export'
  const enter = (next: 'design' | 'export') => { useStore.getState().setTool('select'); useSlices.setState({ persona: next }); if (next === 'export') setPanels(true) }

  // dialogs open on <body>, so it takes the studio theme too while this page is up
  useEffect(() => {
    document.body.classList.add('affinity', 'dark')
    return () => document.body.classList.remove('affinity', 'dark')
  }, [])

  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey
      if (mod && !e.altKey && e.key.toLowerCase() === 's') {
        e.preventDefault()
        if (!document.querySelector('dialog[open]')) setSaving(true)
      }
      if ((e.target as HTMLElement).matches('input, textarea, select')) return
      if (!mod && useSlices.getState().persona === 'export' && 'sv'.includes(e.key.toLowerCase())) useSlices.setState({ tool: e.key.toLowerCase() === 's' ? 'slice' : 'move' })
      if (mod && e.shiftKey && e.key.toLowerCase() === 'l') {
        e.preventDefault()
        setPanels(true)
        useSections.setState((s) => ({ layers: !s.layers }))
      }
      if (e.key === 'PageUp' || e.key === 'PageDown') {
        e.preventDefault()
        const step = e.key === 'PageUp' ? 1 : -1, { selected: ids, edit } = useStore.getState()
        edit((all) => {
          const next = [...all], order = next.map((_, i) => i)
          if (step > 0) order.reverse()
          for (const i of order) {
            const j = i + step
            if (ids.includes(next[i]?.id) && next[j] && !ids.includes(next[j].id)) [next[i], next[j]] = [next[j], next[i]]
          }
          return next
        })
      }
    }
    window.addEventListener('keydown', keys)
    return () => window.removeEventListener('keydown', keys)
  }, [])

  // on phones the panel is a bottom sheet, so keep the selection above it
  const picked = selected.join()
  useEffect(() => { if (panels) window.dispatchEvent(new Event('canvas-reveal')) }, [panels, picked])

  return (
    <main className="affinity dark relative flex h-[100dvh] flex-col">
      <Seo page="studio" />
      <h1 className="sr-only">Cloudie vector design studio</h1>
      <p className="sr-only">Draw shapes, add print effects and export PNG, SVG, GIF or stickers in your browser.</p>
      <header className="bar z-20 h-9 shrink-0 overflow-x-auto border-b border-line px-2 pt-[env(safe-area-inset-top)]">
        <img src="/icon-192.png" alt="Cloudie" className="h-5 w-5 shrink-0" />
        <IconButton label="Design Persona" on={!exporting} onClick={() => enter('design')}><PenTool size={16} aria-hidden /></IconButton>
        <IconButton label="Export Persona" on={exporting} onClick={() => enter('export')}><Share size={16} aria-hidden /></IconButton>
        <span className="sep" />
        <IconButton label="Undo (Ctrl+Z)" disabled={!past.length} onClick={undo}><Undo2 size={16} aria-hidden /></IconButton>
        <IconButton label="Redo (Ctrl+Shift+Z)" disabled={!future.length} onClick={redo}><Redo2 size={16} aria-hidden /></IconButton>
        <span className="sep" />
        <IconButton label="Snap to whole pixels" on={snap} onClick={toggleSnap}><Magnet size={16} aria-hidden /></IconButton>
        <IconButton label="Show grid" on={grid} onClick={() => useBoard.setState({ grid: !grid })}><Grid3x3 size={16} aria-hidden /></IconButton>
        <SizeMenu />
        <nav aria-label="Other tools" className="ml-auto hidden gap-1 lg:flex">
          {pages.map(([to, name]) => <Link key={to} to={to} className="btn border-transparent bg-transparent">{name}</Link>)}
        </nav>
        <span className="ml-auto flex gap-1 lg:ml-2">
          <IconButton label="Export (Ctrl+S)" disabled={!shapes.some((s) => !s.hidden)} onClick={() => setSaving(true)}><Download size={16} aria-hidden /></IconButton>
          <IconButton label="Studio panels" on={panels} onClick={() => setPanels(!panels)}><PanelRight size={16} aria-hidden /></IconButton>
        </span>
      </header>
      {!exporting && <ContextBar />}
      <div className="relative flex min-h-0 flex-1">
        {!exporting ? <ToolStrip /> : <div className="flex w-10 shrink-0 flex-col items-center gap-1 border-r border-line bg-panel py-1">
          <IconButton label="Slice Tool (S)" on={tool === 'slice'} onClick={() => useSlices.setState({ tool: 'slice' })}><Crop size={16} aria-hidden /></IconButton>
          <IconButton label="Select (V)" on={tool === 'move'} onClick={() => useSlices.setState({ tool: 'move' })}><MousePointer2 size={16} aria-hidden /></IconButton>
        </div>}
        <div className="relative min-w-0 flex-1">
          <Canvas />
          {exporting ? <Overlay /> : <><AutoOutline /><TextPath /><CanvasReuse /></>}
        </div>
        {panels && exporting && <ExportPanel className="absolute inset-x-0 bottom-0 left-10 z-30 max-h-[50%] border-t md:static md:max-h-none md:w-64 md:shrink-0 md:border-l md:border-t-0" />}
        {panels && !exporting && <Inspector className="absolute inset-x-0 bottom-0 left-10 z-30 max-h-[50%] border-t md:static md:max-h-none md:w-64 md:shrink-0 md:border-l md:border-t-0" />}
      </div>
      <StatusBar />
      {saving && <ExportModal onClose={() => setSaving(false)} />}
    </main>
  )
}
