'use client'

import { useRef } from 'react'

type Props = { edge: 'start' | 'end'; width: number; onResize: (width: number) => void }

export const minDesktopPaneWidth = 240
export const maxDesktopPaneWidth = 420

const clampWidth = (width: number) => Math.min(maxDesktopPaneWidth, Math.max(minDesktopPaneWidth, width))

/** Shared desktop splitter. It stores a bounded width and updates the reader layout atomically. */
export default function DesktopPaneResizeHandle({ edge, width, onResize }: Props) {
  const drag = useRef<{ x: number; width: number; direction: string } | null>(null)
  const finish = () => { drag.current = null; document.body.classList.remove('desktop-pane-resizing') }
  return <div className={`desktop-pane-resize-handle desktop-pane-resize-${edge}`} role="separator" aria-orientation="vertical" tabIndex={0}
    onPointerDown={event => {
      if (event.button !== 0) return
      const app = event.currentTarget.closest<HTMLElement>('.reader-app') ?? document.querySelector<HTMLElement>('.reader-app')
      if (!app) return
      drag.current = { x: event.clientX, width, direction: getComputedStyle(app).direction }
      event.currentTarget.setPointerCapture(event.pointerId)
      document.body.classList.add('desktop-pane-resizing')
    }}
    onPointerMove={event => {
      const state = drag.current
      if (!state) return
      const sign = edge === 'start' ? (state.direction === 'rtl' ? -1 : 1) : (state.direction === 'rtl' ? 1 : -1)
      onResize(clampWidth(Math.round(state.width + (event.clientX - state.x) * sign)))
    }}
    onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish}
    onKeyDown={event => {
      const app = event.currentTarget.closest<HTMLElement>('.reader-app') ?? document.querySelector<HTMLElement>('.reader-app')
      if (!app || !['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return
      event.preventDefault()
      const direction = getComputedStyle(app).direction
      const sign = edge === 'start' ? (direction === 'rtl' ? -1 : 1) : (direction === 'rtl' ? 1 : -1)
      const next = event.key === 'Home' ? minDesktopPaneWidth : event.key === 'End' ? maxDesktopPaneWidth : clampWidth(width + (event.key === 'ArrowRight' ? 16 : -16) * sign)
      onResize(next)
    }} />
}
