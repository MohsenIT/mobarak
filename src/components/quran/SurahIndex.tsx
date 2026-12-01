'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import type { AnalysisLocation, AnalysisSelection } from '@/lib/analysis'
import { t } from '@/lib/i18n'
import { occurrenceTokens } from '@/lib/occurrence-context'
import type { OccurrenceScope } from '@/lib/occurrence-scope'
import { keywordScore, keywordTier, loadGlobalRoots, loadSurah, toFa, type Meta, type SurahData } from '@/lib/quran'
import { wordTarget } from '@/lib/word-parts'
import { DictationInput } from './DictationInput'
import OccurrencePicker from './OccurrencePicker'
import { IconClose, IconSearch } from './Ornaments'
import QuranText from './QuranText'
import { ResultSort } from './SearchPhase3Controls'
import { watchSearchPopupOutside } from './search-popup'

interface Props {
  surahN: number
  meta: Meta
  active: Pick<AnalysisSelection, 's' | 'a' | 'pos' | 'root'> | null
  onClose: () => void
  onPickOccurrence: (selection: AnalysisSelection, page: number) => void
  onOpenOccurrences: (selection: AnalysisSelection, scope: OccurrenceScope) => void
}

const sortOptions = [
  ['score', 'ui.f34eb913af'],
  ['count', 'ui.d8184fb34e'],
  ['alpha', 'ui.86a8a30f4b'],
  ['spread', 'ui.0d5fe88e5d'],
] as const
type SortKey = typeof sortOptions[number][0]

export default function SurahIndex({ surahN, meta, active, onClose, onPickOccurrence, onOpenOccurrences }: Props) {
  const [surah, setSurah] = useState<SurahData | null>(null)
  const [globalRoots, setGlobalRoots] = useState<Record<string, Record<string, number>> | null>(null)
  const [sort, setSort] = useState<SortKey>('score')
  const [reversed, setReversed] = useState(false)
  const [q, setQ] = useState('')
  const [openRoot, setOpenRoot] = useState<string | null>(null)
  const activeRef = useRef<HTMLDivElement>(null)
  const drawerRef = useRef<HTMLElement>(null)

  useEffect(() => {
    if (drawerRef.current) return watchSearchPopupOutside(drawerRef.current)
  }, [])

  useEffect(() => {
    let live = true
    loadSurah(surahN).then(d => live && setSurah(d))
    loadGlobalRoots().then(r => live && setGlobalRoots(r))
    return () => { live = false }
  }, [surahN])

  const rows = useMemo(() => {
    if (!surah || !globalRoots) return []
    const surahWords = surah.v.reduce((n, v) => n + v.w.length, 0)
    return Object.entries(surah.ri).map(([root, items]) => {
      const inSurah = items.length
      const g = globalRoots[root]
      const total = g ? Object.values(g).reduce((a, b) => a + b, 0) : inSurah
      const df = g ? Object.keys(g).length : 1
      const score = keywordScore({ inSurah, total, surahWords, df })
      const ayahs = new Set(items.map(([a]) => a)).size
      return { root, items, inSurah, total, score, ayahs }
    })
  }, [surah, globalRoots])

  const sorted = useMemo(() => {
    const query = q.trim()
    const matches = rows.filter(row => row.root.includes(query))
    matches.sort((a, b) => {
      switch (sort) {
        case 'score': return b.score - a.score || b.inSurah - a.inSurah
        case 'count': return b.inSurah - a.inSurah || b.score - a.score
        case 'spread': return b.ayahs - a.ayahs || b.inSurah - a.inSurah
        case 'alpha': return a.root.localeCompare(b.root, 'ar')
      }
    })
    return reversed ? matches.reverse() : matches
  }, [rows, sort, reversed, q])

  const tokens = useMemo(() => surah ? occurrenceTokens(surah) : [], [surah])
  const activeRoot = active?.s === surahN ? active.root : null
  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [activeRoot, sorted])

  const selectOccurrence = (root: string, [a, pos]: AnalysisLocation, scope?: OccurrenceScope) => {
    const verse = surah?.v[a - 1]
    const word = verse?.w[pos - 1]
    if (!word) return
    const selection: AnalysisSelection = { s: surahN, a, pos, ...wordTarget(word), root, tab: 'root' }
    if (scope) onOpenOccurrences(selection, scope)
    else onPickOccurrence(selection, verse.p)
  }

  return (
    <>
      <div className="sheet-backdrop" onClick={onClose} />
      <aside ref={drawerRef} className="surah-index-drawer" role="dialog" aria-label={t('ui.cc9c59a2c4')}>
        <div className="flex items-center justify-between px-4 pt-4 pb-2">
          <div>
            <p className="font-bold text-base" style={{ color: 'var(--ink)' }}>{t('ui.cc9c59a2c4')}{' — '}{meta.surahs[surahN - 1]?.fa}</p>
            <p className="text-xs mt-0.5" style={{ color: 'var(--ink-faint)' }}>{toFa(rows.length)}{' '}{t('ui.142ea1f41f')}</p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={t('ui.313cbecb4d')}><IconClose /></button>
        </div>

        <div className="flex items-center gap-2 px-4 pb-3">
          <label className="flex items-center gap-2 flex-1 min-w-0 rounded-xl border px-3 py-2"
            style={{ borderColor: 'var(--line-strong)', background: 'color-mix(in srgb, var(--paper) 60%, transparent)' }}>
            <IconSearch />
            <DictationInput speechLocale="ar" value={q} onChange={event => setQ(event.target.value)}
              placeholder={t('ui.cadb0da2e6')} className="bg-transparent outline-none w-full text-sm" style={{ color: 'var(--ink)' }} />
          </label>
          <ResultSort value={sort} reversed={reversed} numeric={sort !== 'alpha'}
            options={sortOptions.map(([value, key]) => ({ value, label: t(key) }))}
            onSort={setSort} onReverse={setReversed} />
        </div>

        <div className="flex-1 overflow-y-auto nice-scroll px-3 pb-3">
          {sorted.length === 0 ? (
            <p className="text-sm text-center py-10" style={{ color: 'var(--ink-faint)' }}>…</p>
          ) : (
            <div className="flex flex-col gap-1.5">
              {sorted.map(row => {
                const isActive = activeRoot === row.root
                const index = isActive ? Math.max(0, row.items.findIndex(([a, pos]) => a === active?.a && pos === active.pos)) : 0
                const count = t('ui.53b89ec77a', { p0: toFa(row.inSurah), p1: toFa(row.total) })
                const tier = keywordTier(row.score)
                return (
                  <div key={row.root} ref={isActive ? activeRef : null} className={`idx-row${isActive ? ' active' : ''}`}>
                    <OccurrencePicker open={openRoot === row.root}
                      onOpenChange={open => {
                        if (open) setOpenRoot(row.root)
                        else setOpenRoot(current => current === row.root ? null : current)
                      }}
                      items={row.items} index={index} surah={surah} tokens={tokens} groupKey={`${surahN}:${row.root}`}
                      label={`${row.root}، ${count}`}
                      title={<>
                        <span className="analysis-position-title font-quran"><QuranText text={row.root} /></span>
                        <span className="analysis-position-count" dir="rtl">{count}</span>
                      </>}
                      onSelect={location => selectOccurrence(row.root, location)}
                      onFull={scope => selectOccurrence(row.root, row.items[index], scope)} />
                    <span className="idx-keyword-score" data-tier={tier.tier}>
                      <span className="idx-gauge" aria-hidden="true">
                        <span className="idx-gauge-fill" style={{ clipPath: `inset(0 ${(1 - row.score) * 100}% 0 0 round 4px)` }} />
                      </span>
                      <span>{t(tier.label)}</span>
                    </span>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </aside>
    </>
  )
}
