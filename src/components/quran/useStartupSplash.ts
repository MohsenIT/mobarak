'use client'

import { useEffect, useState } from 'react'

export function useStartupSplash(readerReady: boolean, readerFailed: boolean) {
  const [complete, setComplete] = useState(false)
  const [held, setHeld] = useState(false)
  const [fonts, setFonts] = useState<'loading' | 'ready' | 'failed'>('loading')

  useEffect(() => {
    let live = true
    const timer = setTimeout(() => {
      if (live) setFonts('failed')
    }, 8000)
    Promise.all(['16px Hafs', '400 16px Vazirmatn', '500 16px Vazirmatn', '700 16px Vazirmatn'].map(
      face => document.fonts.load(face),
    )).then(results => {
      if (live) setFonts(current => current === 'loading'
        ? (results.every(faces => faces.length > 0) ? 'ready' : 'failed') : current)
    }).catch(() => {
      if (live) setFonts('failed')
    }).finally(() => clearTimeout(timer))
    return () => { live = false; clearTimeout(timer) }
  }, [])

  const leaving = !complete && readerReady && fonts === 'ready' && !held
  useEffect(() => {
    if (!leaving) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const timer = setTimeout(() => {
      const url = new URL(window.location.href)
      if (url.searchParams.has('_startupRetry') || url.searchParams.has('_refresh')) {
        url.searchParams.delete('_startupRetry')
        url.searchParams.delete('_refresh')
        window.history.replaceState(window.history.state, '', url)
      }
      setComplete(true)
      window.dispatchEvent(new Event('mobarak:reader-ready'))
    }, reduced ? 0 : 180)
    return () => clearTimeout(timer)
  }, [leaving])

  return { complete, leaving, setHeld, fontsReady: fonts === 'ready', failed: readerFailed || fonts === 'failed' }
}
