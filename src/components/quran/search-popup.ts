export const searchPopupName = 'mobarak-search-popup'

export function watchSearchPopupOutside(surface: HTMLElement) {
  const dismissOutside = (event: MouseEvent | PointerEvent) => {
    const popup = surface.querySelector<HTMLDetailsElement>(`details[name="${searchPopupName}"][open]`)
    if (!popup || !(event.target instanceof Node) || popup.contains(event.target)) return
    event.preventDefault()
    event.stopPropagation()
    // Keep the popup open through pointerdown so the click cannot land on the control behind it.
    if (event.type === 'click') {
      popup.open = false
      popup.querySelector('summary')?.focus({ preventScroll: true })
    }
  }
  document.addEventListener('pointerdown', dismissOutside, true)
  document.addEventListener('click', dismissOutside, true)
  return () => {
    document.removeEventListener('pointerdown', dismissOutside, true)
    document.removeEventListener('click', dismissOutside, true)
  }
}
