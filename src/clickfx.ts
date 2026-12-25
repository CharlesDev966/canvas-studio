// Click feedback: a ripple from the pointer on buttons, a ring where you tap the canvas,
// and a tiny buzz on phones. The press squish and the pop live in index.css.

const ripple = (button: HTMLElement, e: PointerEvent) => {
  const box = button.getBoundingClientRect(), x = e.clientX - box.left, y = e.clientY - box.top
  const size = Math.hypot(Math.max(x, box.width - x), Math.max(y, box.height - y)) * 2
  const wave = document.createElement('span')
  wave.className = 'fx-ripple'
  wave.style.cssText = `width:${size}px;height:${size}px;left:${x - size / 2}px;top:${y - size / 2}px`
  // the wave is clipped to the button; positioned buttons keep their own positioning
  const needsRelative = getComputedStyle(button).position === 'static'
  button.classList.add('fx-host')
  if (needsRelative) button.classList.add('fx-rel')
  button.append(wave)
  wave.addEventListener('animationend', () => {
    wave.remove()
    if (!button.querySelector('.fx-ripple')) button.classList.remove('fx-host', 'fx-rel')
  }, { once: true })
}

const ring = (e: PointerEvent) => {
  const dot = document.createElement('div')
  dot.className = 'fx-ring'
  dot.style.left = `${e.clientX}px`
  dot.style.top = `${e.clientY}px`
  document.body.append(dot)
  dot.addEventListener('animationend', () => dot.remove(), { once: true })
}

export function initClickFx() {
  if ((window as any).__PRERENDER_INJECTED) return
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)')
  window.addEventListener('pointerdown', (e) => {
    if (calm.matches || e.button > 0) return
    const target = e.target as Element
    const button = target.closest?.('button, [role=button]') as HTMLElement | null
    if (button) {
      if ((button as HTMLButtonElement).disabled) return
      ripple(button, e)
      if (e.pointerType === 'touch') navigator.vibrate?.(6)
    } else if (target instanceof HTMLCanvasElement) ring(e)
  }, { capture: true, passive: true })
}
