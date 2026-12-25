import { useEffect, useRef, useState, type RefObject } from 'react'
import { download } from '../../geometry'
import type { StageHandle } from './Stage'

// PNG download and clipboard copy, with Ctrl/⌘ + S and Ctrl/⌘ + C.
export function useExport(stage: RefObject<StageHandle>, filename: string) {
  const [toast, setToast] = useState('')
  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(''), 2500)
    return () => clearTimeout(timer)
  }, [toast])

  const save = async () => {
    try { download(await stage.current!.toBlob(), filename) }
    catch { setToast('Export failed. Try a smaller size.') }
  }
  const copy = async () => {
    try {
      // the blob is passed as a promise so Safari still treats this as part of the click
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': stage.current!.toBlob() })])
      setToast('Copied PNG to clipboard!')
    } catch {
      setToast('Copying is not available here. Use Export PNG.')
    }
  }
  const actions = useRef({ save, copy })
  actions.current = { save, copy }

  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return
      const key = e.key.toLowerCase()
      if (key === 's') { e.preventDefault(); if (!e.repeat) actions.current.save() } // never the browser's "save page"
      // leave normal copying alone while typing or with text selected
      const typing = (e.target as HTMLElement).closest?.('textarea, input:not([type=range]):not([type=color]):not([type=checkbox]):not([type=file])')
      if (key === 'c' && !e.shiftKey && !e.repeat && !typing && !window.getSelection()?.toString()) { e.preventDefault(); actions.current.copy() }
    }
    window.addEventListener('keydown', keys)
    return () => window.removeEventListener('keydown', keys)
  }, [])
  return { toast, setToast, save, copy }
}
