import { useCallback, useEffect, useRef, type MutableRefObject } from 'react'

// Reads an image file into an <img>, and does the same for anything pasted with Ctrl/⌘ + V.
export function useImagePaste(onImage: (image: HTMLImageElement) => void, onError: (message: string) => void, ticket?: MutableRefObject<number>) {
  const own = useRef(0)
  const latest = ticket ?? own
  const load = useCallback((file?: File | null) => {
    if (!file) return
    if (!file.type.startsWith('image/')) return onError('That file is not an image.')
    const mine = ++latest.current
    const reader = new FileReader()
    reader.onload = async () => {
      const image = new Image()
      image.src = reader.result as string
      try {
        await image.decode()
        if (mine === latest.current) onImage(image) // a newer upload or a removal wins
      } catch { onError('That image could not be opened.') }
    }
    reader.readAsDataURL(file)
  }, [onImage, onError, latest])

  useEffect(() => {
    const paste = (e: ClipboardEvent) => {
      const item = Array.from(e.clipboardData?.items ?? []).find((i) => i.type.startsWith('image/'))
      if (item) { e.preventDefault(); load(item.getAsFile()) }
    }
    window.addEventListener('paste', paste)
    return () => window.removeEventListener('paste', paste)
  }, [load])
  return load
}
