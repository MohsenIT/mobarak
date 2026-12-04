'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft, Funnel } from 'lucide-react'
import type { AnalysisLocation, AnalysisSelection } from '@/lib/analysis'
import { t } from '@/lib/i18n'
import { occurrenceTokens } from '@/lib/occurrence-context'
import type { OccurrenceScope } from '@/lib/occurrence-scope'
import { keywordScore, keywordTier, loadGlobalRoots, loadSurah, toFa, type Meta, type SurahData } from '@/lib/quran'
import { wordTarget } from '@/lib/word-parts'
import type { KeynessMode } from '@/lib/keyness/preview'
import { useKeynessScores } from './useKeynessScores'
import { DictationInput } from './DictationInput'
import OccurrencePicker from './OccurrencePicker'
import { IconClose, IconSearch } from './Ornaments'
import QuranText from './QuranText'
import { ResultSort } from './SearchPhase3Controls'
import { searchPopupName, watchSearchPopupOutside } from './search-popup'

interface Props {
  surahN: number
  keynessMode?: KeynessMode
  meta: Meta
  hidden: boolean
  active: Pick<AnalysisSelection, 's' | 'a' | 'pos' | 'root'> | null
  onClose: () => void
  onPickOccurrence: (selection: AnalysisSelection, page: number, jumpToFirst?: boolean) => void
  onOpenOccurrences: (selection: AnalysisSelection, scope: OccurrenceScope) => void
}

const sortLabels = {
  score: 'ui.f34eb913af',
  count: 'ui.d8184fb34e',
  alpha: 'ui.86a8a30f4b',
  spread: 'ui.0d5fe88e5d',
} as const
type SortKey = keyof typeof sortLabels
const filterKeys = ['score', 'count', 'spread'] as const
const rootTiers = ['core', 'important', 'secondary'] as const
const tierKey = (score: number) => {
  const { tier } = keywordTier(score)
  return tier === 'core' ? 'core' : tier === 'key' ? 'important' : 'secondary'
}
const noFilters = { score: 0, count: 0, spread: 0 }

export default function SurahIndex({ surahN, keynessMode = 'legacy', meta, hidden, active, onClose, onPickOccurrence, onOpenOccurrences }: Props) {
  const experimental = useKeynessScores(surahN, keynessMode)
  const [surah, setSurah] = useState<SurahData | null>(null)
  const [globalRoots, setGlobalRoots] = useState<Record<string, Record<string, number>> | null>(null)
  const [sort, setSort] = useState<SortKey>('score')
  const [reversed, setReversed] = useState(false)
  const [q, setQ] = useState('')
  const [minimum, setMinimum] = useState(noFilters)
  const [hiddenTiers, setHiddenTiers] = useState<string[]>([])
  const [openRoot, setOpenRoot] = useState<string | null>(null)
  const activeRef = useRef<HTMLDivElement>(null)
  const drawerRef = useRef<HTMLElement>(null)
  const jumpTrigger = useRef<HTMLButtonElement>(null)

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
      const score = experimental?.[root] ?? keywordScore({ inSurah, total, surahWords, df })
      const ayahs = new Set(items.map(([a]) => a)).size
      return { root, items, inSurah, total, score, ayahs }
    })
  }, [surah, globalRoots, experimental])

  const sorted = useMemo(() => {
    const query = q.trim()
    const matches = rows.filter(row => row.root.includes(query) && Math.round(row.score * 100) >= minimum.score
      && row.inSurah >= minimum.count && row.ayahs >= minimum.spread && !hiddenTiers.includes(tierKey(row.score)))
    matches.sort((a, b) => {
      switch (sort) {
        case 'score': return b.score - a.score || b.inSurah - a.inSurah
        case 'count': return b.inSurah - a.inSurah || b.score - a.score
        case 'spread': return b.ayahs - a.ayahs || b.inSurah - a.inSurah
        case 'alpha': return a.root.localeCompare(b.root, 'ar')
      }
    })
    return reversed ? matches.reverse() : matches
  }, [rows, sort, reversed, q, minimum, hiddenTiers])

  const limits = useMemo(() => ({
    score: 100,
    count: Math.max(1, ...rows.map(row => row.inSurah)),
    spread: Math.max(1, ...rows.map(row => row.ayahs)),
  }), [rows])
  const filtered = hiddenTiers.length > 0 || filterKeys.some(key => minimum[key] > 0)
  const surahName = meta.surahs[surahN - 1]?.fa
  const tokens = useMemo(() => surah ? occurrenceTokens(surah) : [], [surah])
  const activeRoot = active?.s === surahN ? active.root : null
  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [activeRoot, sorted])
  useEffect(() => {
    if (!hidden) {
      jumpTrigger.current?.focus({ preventScroll: true })
      jumpTrigger.current = null
    }
  }, [hidden])

  const locationSelection = (root: string, [a, pos]: AnalysisLocation) => {
    const verse = surah?.v[a - 1]
    const word = verse?.w[pos - 1]
    if (!word) return
    const selection: AnalysisSelection = { s: surahN, a, pos, ...wordTarget(word), root, tab: 'root' }
    return { selection, page: verse.p }
  }

  return (
    <>
      {!hidden && <div className="sheet-backdrop" onClick={onClose} />}
      <aside ref={drawerRef} hidden={hidden} className="surah-index-drawer" role="dialog" aria-label={t('ui.cc9c59a2c4')}>
        <div className="flex items-center justify-between px-4 pt-4 pb-2">
          <h2 className="font-bold text-base" style={{ color: 'var(--ink)' }}>{t('keywords.title', { surah: surahName })}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={t('ui.313cbecb4d')}><IconClose /></button>
        </div>

        <div className="flex px-4">
          <label className="flex items-center gap-2 flex-1 min-w-0 rounded-xl border px-3 py-2"
            style={{ borderColor: 'var(--line-strong)', background: 'color-mix(in srgb, var(--paper) 60%, transparent)' }}>
            <IconSearch />
            <DictationInput speechLocale="ar" value={q} onChange={event => setQ(event.target.value)}
              placeholder={t('ui.cadb0da2e6')} className="bg-transparent outline-none w-full text-sm" style={{ color: 'var(--ink)' }} />
          </label>
        </div>
        <div className="idx-controls flex items-center justify-between gap-2 px-4">
          <p className="text-xs" style={{ color: 'var(--ink-faint)' }} aria-live="polite">{toFa(sorted.length)}{' '}{t('ui.eecfc08eb8')}</p>
          <div className="flex items-center gap-2">
            <details name={searchPopupName} className="phase3-scope-control" data-keyword-filters onKeyDown={event => {
              const popup = event.currentTarget
              if (event.key === 'Escape' && popup.open) {
                event.stopPropagation()
                popup.open = false
                popup.querySelector('summary')?.focus()
              }
            }}>
              <summary className="chip" data-changed={filtered || undefined} aria-label={t('ui.07093a152e')} title={t('ui.07093a152e')}>
                <Funnel size={14} aria-hidden="true" />
              </summary>
              <div className="reader-display-menu phase3-scope-menu idx-filter-menu">
                {filterKeys.map(key => {
                  const value = toFa(minimum[key]) + (key === 'score' ? '٪' : '')
                  return <label key={key} className="idx-filter" title={t(sortLabels[key])}>
                    <span>{t(sortLabels[key])}</span><span aria-hidden="true">{value}</span>
                    <input className="page-slider" type="range" min={0} max={limits[key]} value={minimum[key]}
                      style={{ ['--fill' as string]: `${minimum[key] / limits[key] * 100}%` }}
                      aria-label={t(sortLabels[key])} aria-valuetext={value}
                      onChange={event => setMinimum({ ...minimum, [key]: Number(event.target.value) })} />
                  </label>
                })}
                <div role="group" aria-label={t('ui.07093a152e')} className="flex flex-wrap gap-1 border-t pt-2">
                  {rootTiers.map(tier => <button key={tier} type="button" className="chip min-h-[30px]"
                    aria-pressed={!hiddenTiers.includes(tier)}
                    style={{ background: hiddenTiers.includes(tier) ? undefined : 'var(--word-active)' }}
                    onClick={() => setHiddenTiers(current => current.includes(tier) ? current.filter(item => item !== tier) : [...current, tier])}>
                    {t(`keywords.${tier}`)}
                  </button>)}
                </div>
                <button type="button" className="chip" disabled={!filtered} onClick={event => {
                  event.currentTarget.closest('details')?.querySelector('summary')?.focus()
                  setMinimum(noFilters)
                  setHiddenTiers([])
                }}>{t('ui.1c36b0e132')}</button>
              </div>
            </details>
            <ResultSort radioOptions value={sort} reversed={reversed} numeric={sort !== 'alpha'}
              options={(Object.keys(sortLabels) as SortKey[]).map(value => ({ value, label: t(sortLabels[value]) }))}
              onSort={setSort} onReverse={setReversed} />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto nice-scroll px-3 pt-1 pb-3">
          {sorted.length === 0 ? (
            <p className="text-sm text-center py-10" style={{ color: 'var(--ink-faint)' }}>{surah && globalRoots ? t('ui.b548ad6007') : '…'}</p>
          ) : (
            <div className="idx-results">
              {sorted.map(row => {
                const isActive = activeRoot === row.root
                const index = isActive ? Math.max(0, row.items.findIndex(([a, pos]) => a === active?.a && pos === active.pos)) : 0
                const count = t('ui.53b89ec77a', { p0: toFa(row.inSurah), p1: toFa(row.total) })
                const tier = keywordTier(row.score)
                const percent = row.score * 100
                return (
                  <div key={row.root} ref={isActive ? activeRef : null} className={`idx-row${isActive ? ' active' : ''}`}>
                    <OccurrencePicker open={openRoot === row.root}
                      onOpenChange={open => {
                        if (open) setOpenRoot(row.root)
                        else setOpenRoot(current => current === row.root ? null : current)
                      }}
                      items={row.items} index={index} surah={surah} tokens={tokens} groupKey={`${surahN}:${row.root}`}
                      label={`${row.root}، ${count}`}
                      title={<span className="analysis-position-title font-quran"><QuranText text={row.root} /></span>}
                      count={count}
                      onSelect={location => {
                        const target = locationSelection(row.root, location)
                        if (target) onPickOccurrence(target.selection, target.page)
                      }}
                      onFull={scope => {
                        const target = locationSelection(row.root, row.items[index])
                        if (target) onOpenOccurrences(target.selection, scope)
                      }} />
                    <span className="idx-keyword-score" data-tier={tier.tier}>
                      <span className="idx-gauge" aria-hidden="true">
                        <span className="idx-gauge-fill" style={{
                          width: `max(4px, ${percent}%)`,
                          backgroundColor: `color-mix(in srgb, var(--gold-deep) ${percent}%, var(--ink-faint))`,
                        }} />
                      </span>
                      <span>{t(`keywords.${tierKey(row.score)}`)}</span>
                    </span>
                    <button type="button" className="icon-btn sm idx-first-occurrence"
                      aria-label={t('ui.a55b5ca0c4', { p0: surahName, p1: toFa(row.items[0][0]) })}
                      onClick={event => {
                        const target = locationSelection(row.root, row.items[0])
                        if (!target) return
                        jumpTrigger.current = event.currentTarget
                        onPickOccurrence(target.selection, target.page, true)
                      }}>
                      <ChevronLeft size={16} aria-hidden="true" />
                    </button>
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
