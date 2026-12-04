'use client'

import { useEffect, useState } from 'react'
import { loadExperimentalKeyness } from '@/lib/quran'
import type { KeynessMode } from '@/lib/keyness/preview'

export function useKeynessScores(surah: number, mode: KeynessMode) {
  const [scores, setScores] = useState<Record<number, Record<string, number>> | null>(null)
  useEffect(() => {
    if (mode !== 'experimental') return
    let live = true
    loadExperimentalKeyness().then(table => {
      if (live) setScores(table)
    }).catch(() => {
      // Retain legacy scores if the optional artifact is unavailable.
    })
    return () => { live = false }
  }, [mode])
  return mode === 'experimental' ? scores?.[surah] : undefined
}
