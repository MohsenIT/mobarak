'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, ChevronLeft, Funnel, Link } from 'lucide-react'
import { normalizeDigits } from '@/lib/locale-numbers'
import { t, uiDirection } from '@/lib/i18n'
import { compareRootRange, loadGlobalRoots, loadSurah, toFa, type Meta, type SurahData } from '@/lib/quran'
import { relationLink } from '@/lib/relation-link'
import { rootHue } from '@/lib/comparison-colors'
import { combineVerseRanges, inComparison, inVerseRange, type ComparisonRange, type VerseInterval } from '@/lib/root-comparison'
import type { AnalysisSelection } from '@/lib/analysis'
import type { OccurrenceScope } from '@/lib/occurrence-scope'
import { wordTarget } from '@/lib/word-parts'
import type { KeynessMode } from '@/lib/keyness/preview'
import { useKeynessScores } from './useKeynessScores'
import { occurrenceTokens } from '@/lib/occurrence-context'
import { getSurahContexts } from '@/lib/contexts'
import ComparisonRangeCard from './ComparisonRangeCard'
import ComparisonOccurrences from './ComparisonOccurrences'
import { IconClose } from './Ornaments'
import OccurrencePicker from './OccurrencePicker'
import QuranText from './QuranText'
import { ResultSort } from './SearchPhase3Controls'
import { searchPopupName, watchSearchPopupOutside } from './search-popup'

interface Props {
  surahN: number
  keynessMode?: KeynessMode
  meta: Meta
  initialRange?: ComparisonRange | null
  onRootsChange: (roots: Record<string, number>) => void
  mutedRoots: ReadonlySet<string>
  onRootChecked: (root: string, checked: boolean) => void
  onRangeChange: (range: ComparisonRange | null) => void
  onClose: () => void
  onApply: () => void
  onOpenOccurrences: (selection: AnalysisSelection, scope: OccurrenceScope) => void
  onPickRoot: (root: string, ayah: number, position: number) => void
}

const sortLabels = { connection: 'ui.009549d93e', frequency: 'ui.c5e1b1d4f5', keyword: 'ui.e0fcdd0d87' } as const
const sortKeys = ['connection', 'frequency', 'keyword'] as const
const emptyFilters = { connection: 0, frequency: 0, keyword: 0 }

function parseVerse(value: string) {
  const digits = normalizeDigits(value).trim()
  return /^\d+$/.test(digits) ? Number(digits) : NaN
}

export default function RangeComparison({ surahN, keynessMode = 'legacy', meta, initialRange: linkedRange, onRangeChange, onRootsChange, mutedRoots, onRootChecked, onClose, onApply, onPickRoot, onOpenOccurrences }: Props) {
  const experimental = useKeynessScores(surahN, keynessMode)
  const [surah, setSurah] = useState<SurahData | null>(null)
  const [roots, setRoots] = useState<Record<string, Record<string, number>> | null>(null)
  const [error, setError] = useState(false)
  const vc = meta.surahs[surahN - 1].vc
  const surahName = meta.surahs[surahN - 1].fa
  const contexts = getSurahContexts(surahN)?.ranges ?? []
  const linkedTarget = linkedRange?.against
  const initialRange = linkedRange && linkedRange.to <= vc
    && (!linkedTarget || linkedTarget === 'same' || linkedTarget.to <= vc) ? linkedRange : null
  const defaultSource = !initialRange ? contexts[0] : undefined
  const defaultSecond = !initialRange && contexts.length > 1 ? contexts.at(-1) : undefined
  const second = initialRange?.against ?? defaultSecond
  const primaryInitial = initialRange?.parts ?? (defaultSource ? [defaultSource] : contexts.filter(item => item.from === initialRange?.from && item.to === initialRange?.to))
  const secondaryInitial = second && second !== 'same'
    ? ('parts' in second ? second.parts : undefined) ?? contexts.filter(item => item.from === second.from && item.to === second.to)
    : []
  const [primaryParts, setPrimaryParts] = useState<readonly VerseInterval[]>(primaryInitial)
  const [secondaryParts, setSecondaryParts] = useState<readonly VerseInterval[]>(secondaryInitial)
  const [fromText, setFromText] = useState(initialRange?.parts ? '' : String(initialRange?.from ?? defaultSource?.from ?? 1))
  const [toText, setToText] = useState(initialRange?.parts ? '' : String(initialRange?.to ?? defaultSource?.to ?? Math.max(1, Math.min(5, vc - 1))))
  const [secondFrom, setSecondFrom] = useState(second && second !== 'same' && secondaryInitial.length <= 1 ? String(second.from) : '')
  const [secondTo, setSecondTo] = useState(second && second !== 'same' && secondaryInitial.length <= 1 ? String(second.to) : '')
  const [same, setSame] = useState(second === 'same')
  const [sort, setSort] = useState<typeof sortKeys[number]>('connection')
  const [reverse, setReverse] = useState(false)
  const [minimum, setMinimum] = useState(emptyFilters)
  const [copyResult, setCopyResult] = useState<{ range: ComparisonRange; message: string } | null>(null)
  const [openRoot, setOpenRoot] = useState<string | null>(null)
  const drawer = useRef<HTMLElement>(null)
  const contextStrip = useRef<(HTMLDivElement | null)[]>([])

  useEffect(() => {
    if (drawer.current) return watchSearchPopupOutside(drawer.current)
  }, [])
  useEffect(() => {
    let live = true
    Promise.all([loadSurah(surahN), loadGlobalRoots()]).then(([data, global]) => {
      if (live) { setSurah(data); setRoots(global) }
    }).catch(() => { if (live) setError(true) })
    return () => { live = false }
  }, [surahN])

  const from = parseVerse(fromText), to = parseVerse(toText)
  const againstFrom = parseVerse(secondFrom), againstTo = parseVerse(secondTo)
  const hasSecond = !!(secondaryParts.length || secondFrom.trim() || secondTo.trim())
  const manualValid = from >= 1 && from <= to && to <= vc
  const valid = !!primaryParts.length || manualValid
  const secondManualValid = againstFrom >= 1 && againstFrom <= againstTo && againstTo <= vc
  const validSecond = same || !hasSecond || !!secondaryParts.length || secondManualValid
  const whole = valid && !same && !hasSecond && Array.from({ length: vc }, (_, index) => index + 1)
    .every(ayah => primaryParts.length ? primaryParts.some(part => inVerseRange(ayah, part)) : inVerseRange(ayah, { from, to }))
  const range = useMemo<ComparisonRange | null>(() => valid && validSecond && !whole ? {
    s: surahN, ...(combineVerseRanges(primaryParts) ?? { from, to }),
    against: same ? 'same' : hasSecond ? combineVerseRanges(secondaryParts) ?? { from: againstFrom, to: againstTo } : undefined,
  } : null, [valid, validSecond, whole, surahN, from, to, same, hasSecond, againstFrom, againstTo, primaryParts, secondaryParts])
  useEffect(() => onRangeChange(range), [range, onRangeChange])
  const rows = useMemo(() => {
    if (!surah || !roots || !range) return []
    const compared = compareRootRange(surah, roots, range.from, range.to, range.against, range.parts)
    return experimental ? compared.map(row => ({ ...row, keyword: experimental[row.root] ?? row.keyword })) : compared
  }, [surah, roots, range, experimental])
  const frequency = (row: typeof rows[number]) => same ? row.inside : Math.min(row.inside, row.outside)
  const maximum = Math.max(1, ...rows.map(frequency))
  const sorted = rows.filter(row => Math.round(row.connection * 100) >= minimum.connection
    && frequency(row) >= minimum.frequency && Math.round(row.keyword * 100) >= minimum.keyword)
    .sort((a, b) => {
      const order = sort === 'frequency' ? frequency(b) - frequency(a) : b[sort] - a[sort]
      return (reverse ? -1 : 1) * (order || b.connection - a.connection)
    })
  const activeRoots = useMemo(() => Object.fromEntries(rows.map(row => [row.root, rootHue(row.root)])), [rows])
  useEffect(() => onRootsChange(activeRoots), [activeRoots, onRootsChange])
  const tokens = useMemo(() => surah ? occurrenceTokens(surah) : [], [surah])
  const filtered = sortKeys.some(key => minimum[key] !== 0)
  const secondLabel = t(hasSecond ? 'comparison.second' : 'comparison.rest')
  const clearSecondRange = () => {
    setSame(false)
    setSecondaryParts([])
    setSecondFrom('')
    setSecondTo('')
  }

  const rangeLabel = ({ from, to }: VerseInterval, contextId?: number) => (
    <>{contextId !== undefined && <span>[{toFa(contextId)}]</span>}
      <bdi>{from === to && contextId === undefined ? toFa(from) : `${toFa(from)}–${toFa(to)}`}</bdi></>
  )

  const summary = (isSecond: boolean) => {
    const parts = isSecond
      ? secondaryParts.length ? secondaryParts : secondManualValid ? [{ from: againstFrom, to: againstTo }] : []
      : primaryParts.length ? primaryParts : manualValid ? [{ from, to }] : []
    const mode = isSecond && (same ? 'comparison.same' : !hasSecond ? 'comparison.rest' : null)
    if (!mode && !parts.length) return null
    return <>
      {mode ? <span className="chip comparison-context-chip" data-comparison-summary>{t(mode)}</span>
        : parts.map((part, index) => {
          const context = contexts.find(item => item.from === part.from && item.to === part.to)
          return <span key={index} className="chip comparison-context-chip" data-comparison-summary>{rangeLabel(part, context?.id)}</span>
        })}
    </>
  }

  const copyLink = async () => {
    if (!range) return
    const origin = process.env.NEXT_PUBLIC_DESKTOP === '1' ? 'https://quran-vajeh.vercel.app' : window.location.origin
    try {
      await navigator.clipboard.writeText(relationLink(origin, range).href)
      setCopyResult({ range, message: t('ui.dc5c67b8a3') })
    } catch {
      setCopyResult({ range, message: t('ui.7087c79136') })
    }
  }

  const chips = (isSecond: boolean) => {
    const parts = isSecond ? secondaryParts : primaryParts
    const checked = (context: VerseInterval) => (!isSecond || !same)
      && parts.some(part => part.from === context.from && part.to === context.to)
    const contextButtons = [...contexts].sort((a, b) => Number(checked(b)) - Number(checked(a))).map(context => (
      <button key={context.id} type="button" className="chip comparison-context-chip" aria-pressed={checked(context)}
        aria-label={t('ui.9187e771c5', { p0: toFa(context.id), p1: toFa(context.from), p2: toFa(context.to) })}
        onClick={() => {
          const next = checked(context)
            ? parts.filter(part => part.from !== context.from || part.to !== context.to)
            : [...(isSecond && same ? [] : parts), { from: context.from, to: context.to }]
          const single = next.length === 1 ? next[0] : undefined
          if (isSecond) {
            setSame(false)
            setSecondaryParts(next)
            setSecondFrom(single ? String(single.from) : '')
            setSecondTo(single ? String(single.to) : '')
          } else {
            setPrimaryParts(next)
            setFromText(single ? String(single.from) : '')
            setToText(single ? String(single.to) : '')
          }
          contextStrip.current[isSecond ? 1 : 0]?.scrollTo({ left: 0 })
        }}>
        {rangeLabel(context, context.id)}
      </button>
    ))
    const selectedCount = contexts.filter(checked).length
    return <div ref={element => { contextStrip.current[isSecond ? 1 : 0] = element }}
      role="group" aria-label={t(isSecond ? 'comparison.second' : 'ui.9fb079d3da')}
      className="comparison-context-strip flex min-w-0 gap-1 overflow-x-auto pb-1">
      {contextButtons.slice(0, selectedCount)}
      {isSecond && <>
        <button type="button" className="chip comparison-context-chip" aria-pressed={same} onClick={() => setSame(!same)}>{t('comparison.same')}</button>
        <button type="button" className="chip comparison-context-chip" aria-pressed={!same && !hasSecond} onClick={clearSecondRange}>{t('comparison.rest')}</button>
      </>}
      {contextButtons.slice(selectedCount)}
    </div>
  }

  const copyMessage = copyResult && copyResult.range === range ? copyResult.message : ''
  const CopyIcon = copyMessage === t('ui.dc5c67b8a3') ? Check : Link

  return <>
    <div className="sheet-backdrop" onClick={onClose} />
    <section ref={drawer} className="surah-index-drawer" role="dialog" aria-modal="true" aria-label={t('ui.1f253d9ad1')} dir={uiDirection()}>
      <div className="flex items-center gap-2 px-4 pt-3 pb-2">
        <h2 className="font-bold text-sm flex-1">{t('ui.8d88976a1f')}{' '}{surahName}</h2>
        <button type="button" className="icon-btn" disabled={!range} onClick={copyLink}
          aria-label={t('ui.3b907474a3')} title={copyMessage || t('ui.3b907474a3')}><CopyIcon size={18} aria-hidden="true" /></button>
        <span className="sr-only" role="status">{copyMessage}</span>
        <button type="button" className="icon-btn" onClick={onClose} aria-label={t('ui.5248483502')}><IconClose /></button>
        <button type="button" className="icon-btn" disabled={!rows.length} onClick={onApply}
          aria-label={t('ui.685e0d6bc0')} title={t('ui.685e0d6bc0')}><ChevronLeft size={20} aria-hidden="true" /></button>
      </div>
      <div className="px-4 space-y-2">
        <ComparisonRangeCard title={t('comparison.source')} tone="source" summary={summary(false)} from={fromText} to={toText}
          invalid={!valid} canClear={!!(primaryParts.length || fromText.trim() || toText.trim())}
          onClear={() => { setPrimaryParts([]); setFromText(''); setToText('') }}
          onFromChange={value => { setPrimaryParts([]); setFromText(value) }}
          onToChange={value => { setPrimaryParts([]); setToText(value) }}>
          {chips(false)}
        </ComparisonRangeCard>
        <ComparisonRangeCard title={t('comparison.second')} tone="destination" summary={summary(true)} from={secondFrom} to={secondTo}
          disabled={same} invalid={!validSecond} canClear={same || hasSecond} onClear={clearSecondRange}
          onFromChange={value => { setSecondaryParts([]); setSecondFrom(value) }}
          onToChange={value => { setSecondaryParts([]); setSecondTo(value) }}>
          {chips(true)}
        </ComparisonRangeCard>
      </div>
      <div className="idx-controls flex items-center justify-between gap-2 px-4">
        <p className="text-xs" aria-live="polite">
          {!valid || !validSecond ? t('ui.0c6869f553') : whole ? t('ui.c4ed354a4c')
            : toFa(sorted.length) + ' ' + t(same ? 'ui.eecfc08eb8' : 'ui.895d03a002')}
        </p>
        <div className="flex items-center gap-2">
          <details name={searchPopupName} className="phase3-scope-control" data-keyword-filters onKeyDown={event => {
            if (event.key !== 'Escape') return
            event.stopPropagation()
            event.currentTarget.open = false
            event.currentTarget.querySelector('summary')?.focus()
          }}>
            <summary className="chip" data-changed={filtered || undefined} aria-label={t('ui.07093a152e')}><Funnel size={14} aria-hidden="true" /></summary>
            <div className="reader-display-menu phase3-scope-menu idx-filter-menu">
              {sortKeys.map(key => {
                const max = key === 'frequency' ? Math.max(maximum, minimum.frequency) : 100
                const value = toFa(minimum[key]) + (key === 'frequency' ? '' : '٪')
                return <label key={key} className="idx-filter">
                  <span>{t(sortLabels[key])}</span><span aria-hidden="true">{value}</span>
                  <input type="range" className="page-slider" min={0} max={max} value={minimum[key]}
                    style={{ ['--fill' as string]: `${minimum[key] / max * 100}%` }}
                    aria-label={t(sortLabels[key])} aria-valuetext={value}
                    onChange={event => setMinimum(current => ({ ...current, [key]: Number(event.target.value) }))} />
                </label>
              })}
              <button type="button" className="chip" disabled={!filtered} onClick={event => {
                event.currentTarget.closest('details')?.querySelector('summary')?.focus()
                setMinimum(emptyFilters)
              }}>{t('ui.1c36b0e132')}</button>
            </div>
          </details>
          <ResultSort radioOptions value={sort} reversed={reverse} numeric
            options={sortKeys.map(value => ({ value, label: t(sortLabels[value]) }))} onSort={setSort} onReverse={setReverse} />
        </div>
      </div>
      <div className="flex-1 overflow-y-auto nice-scroll px-1.5 pt-1 pb-3">
        {error ? <p role="alert">{t('ui.95ceec00b6')}</p>
          : !surah || !roots ? <p role="status">{t('ui.0cfb741f7a')}</p>
          : range && !sorted.length ? <p>{t('ui.33be2b63d7')}</p> : null}
        {range && surah && <div className="idx-results comparison-results">
          {sorted.map(row => {
            const occurrences = surah.ri[row.root] ?? []
            const items = occurrences.filter(([ayah]) => inComparison(ayah, range))
            const inside = items.findIndex(([ayah]) => inVerseRange(ayah, range))
            const [ayah, position] = items[inside]
            const count = same ? toFa(row.inside) : { source: row.inside, destination: row.outside }
            const insideLabel = t('comparison.source')
            return <div key={row.root} className="idx-row comparison-result">
              <label className="comparison-root-toggle">
                <input type="checkbox" aria-label={t('ui.0b6f9a295b', { p0: row.root })}
                  checked={!mutedRoots.has(row.root)} onChange={event => onRootChecked(row.root, event.target.checked)} />
                <Check size={12} aria-hidden="true" />
              </label>
              <OccurrencePicker open={openRoot === row.root} onOpenChange={open => setOpenRoot(current => open ? row.root : current === row.root ? null : current)}
                items={items} index={inside} surah={surah} tokens={tokens} groupKey={JSON.stringify([range, row.root])}
                label={`${row.root}، ${insideLabel} ${toFa(row.inside)}${same ? '' : `، ${secondLabel} ${toFa(row.outside)}`}`}
                title={<span className="analysis-position-title font-quran"><QuranText text={row.root} /></span>} count={count}
                sideForVerse={verse => inVerseRange(verse, range) ? 'source' : 'destination'}
                onSelect={([a, pos]) => onPickRoot(row.root, a, pos)}
                onFull={scope => {
                  const word = surah.v[ayah - 1]?.w[position - 1]
                  if (word) onOpenOccurrences({ s: surahN, a: ayah, pos: position, ...wordTarget(word), root: row.root, tab: 'root' }, scope)
                }} />
              <div className="comparison-result-scores grid gap-1 min-w-0 text-[10px]">
                <div className="flex justify-between gap-1">
                  <span>{t('ui.cdc6fcf112')}{' '}{toFa(Math.round(row.connection * 100))}٪</span>
                  <span>{t('ui.f34eb913af')}{' '}{toFa(Math.round(row.keyword * 100))}٪</span>
                </div>
                <div className="h-1 rounded bg-[var(--line)]"><div className="comparison-connection-fill h-full rounded" style={{ width: `${row.connection * 100}%` }} /></div>
              </div>
              <ComparisonOccurrences occurrences={occurrences} verseCount={surah.vc} range={range} />
              <button type="button" className="icon-btn sm idx-first-occurrence"
                aria-label={t('ui.a55b5ca0c4', { p0: surahName, p1: toFa(ayah) })}
                onClick={() => onPickRoot(row.root, ayah, position)}><ChevronLeft size={16} aria-hidden="true" /></button>
            </div>
          })}
        </div>}
      </div>
    </section>
  </>
}
