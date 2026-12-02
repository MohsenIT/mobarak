'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft, Funnel } from 'lucide-react'
import { normalizeDigits } from '@/lib/locale-numbers'
import { t, uiDirection } from '@/lib/i18n'
import { compareRootRange, loadGlobalRoots, loadSurah, toFa, type Meta, type SurahData } from '@/lib/quran'
import { rootHue, rootColorStyle } from '@/lib/comparison-colors'
import { inComparison, inVerseRange, type ComparisonRange } from '@/lib/root-comparison'
import { occurrenceTokens } from '@/lib/occurrence-context'
import { getSurahContexts } from '@/lib/contexts'
import { DictationInput } from './DictationInput'
import { IconClose } from './Ornaments'
import OccurrencePicker from './OccurrencePicker'
import QuranText from './QuranText'
import { ResultSort } from './SearchPhase3Controls'
import { searchPopupName, watchSearchPopupOutside } from './search-popup'

interface Props {
  surahN: number
  meta: Meta
  initialRange?: ComparisonRange | null
  onRootsChange: (roots: Record<string, number>) => void
  onRangeChange: (range: ComparisonRange | null) => void
  onClose: () => void
  onApply: () => void
  onPickRoot: (root: string, ayah: number, position: number) => void
}

const sortLabels = { connection: 'ui.009549d93e', frequency: 'ui.c5e1b1d4f5', keyword: 'ui.e0fcdd0d87' } as const
const sortKeys = ['connection', 'frequency', 'keyword'] as const
const emptyFilters = { connection: 0, frequency: 0, keyword: 0 }

function parseVerse(value: string) {
  const digits = normalizeDigits(value).trim()
  return /^\d+$/.test(digits) ? Number(digits) : NaN
}

export default function RangeComparison({ surahN, meta, initialRange, onRangeChange, onRootsChange, onClose, onApply, onPickRoot }: Props) {
  const [surah, setSurah] = useState<SurahData | null>(null)
  const [roots, setRoots] = useState<Record<string, Record<string, number>> | null>(null)
  const [error, setError] = useState(false)
  const vc = meta.surahs[surahN - 1].vc
  const surahName = meta.surahs[surahN - 1].fa
  const [fromText, setFromText] = useState(String(initialRange?.from ?? 1))
  const [toText, setToText] = useState(String(initialRange?.to ?? Math.max(1, Math.min(5, vc - 1))))
  const second = initialRange?.against
  const [secondFrom, setSecondFrom] = useState(second && second !== 'same' ? String(second.from) : '')
  const [secondTo, setSecondTo] = useState(second && second !== 'same' ? String(second.to) : '')
  const [same, setSame] = useState(second === 'same')
  const [sort, setSort] = useState<typeof sortKeys[number]>('connection')
  const [reverse, setReverse] = useState(false)
  const [minimum, setMinimum] = useState(emptyFilters)
  const [openRoot, setOpenRoot] = useState<string | null>(null)
  const drawer = useRef<HTMLElement>(null)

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
  const hasSecond = !!(secondFrom.trim() || secondTo.trim())
  const valid = from >= 1 && from <= to && to <= vc
  const validSecond = same || !hasSecond || (againstFrom >= 1 && againstFrom <= againstTo && againstTo <= vc)
  const whole = valid && !same && !hasSecond && from === 1 && to === vc
  const range = useMemo<ComparisonRange | null>(() => valid && validSecond && !whole ? {
    s: surahN, from, to, against: same ? 'same' : hasSecond ? { from: againstFrom, to: againstTo } : undefined,
  } : null, [valid, validSecond, whole, surahN, from, to, same, hasSecond, againstFrom, againstTo])
  useEffect(() => onRangeChange(range), [range, onRangeChange])
  const rows = useMemo(() => surah && roots && range ? compareRootRange(surah, roots, range.from, range.to, range.against) : [], [surah, roots, range])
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
  const contexts = getSurahContexts(surahN)?.ranges ?? []
  const filtered = sortKeys.some(key => minimum[key] !== 0)
  const secondLabel = t(hasSecond ? 'comparison.second' : 'comparison.rest')
  const clearSecondRange = () => {
    setSame(false)
    setSecondFrom('')
    setSecondTo('')
  }

  const fields = (isSecond: boolean) => (
    <div className="flex gap-3">
      {([
        { key: 'ui.b8efcc0229', value: isSecond ? secondFrom : fromText, set: isSecond ? setSecondFrom : setFromText },
        { key: 'ui.d754a5658e', value: isSecond ? secondTo : toText, set: isSecond ? setSecondTo : setToText },
      ]).map(field => <label key={field.key} className="flex-1 min-w-0 text-xs">
        {t(field.key)}
        <DictationInput inputMode="numeric" value={toFa(field.value)}
          disabled={isSecond && same} aria-invalid={isSecond ? !validSecond : !valid}
          onChange={event => field.set(event.target.value)}
          className="block w-full rounded-lg border p-2 mt-1 bg-transparent text-base"
          style={{ borderColor: 'var(--line-strong)' }} />
      </label>)}
    </div>
  )
  const chips = (isSecond: boolean) => (
    <div role="group" aria-label={t(isSecond ? 'comparison.second' : 'ui.9fb079d3da')} className="flex gap-2 overflow-x-auto nice-scroll pb-1">
      {isSecond && <>
        <button type="button" className="chip flex-none" aria-pressed={same} onClick={() => setSame(!same)}>{t('comparison.same')}</button>
        <button type="button" className="chip flex-none" aria-pressed={!same && !hasSecond}
          onClick={clearSecondRange}>{t('comparison.rest')}</button>
      </>}
      {contexts.map(context => <button key={context.id} type="button" className="chip flex-none min-h-[36px]"
        aria-pressed={isSecond ? !same && context.from === againstFrom && context.to === againstTo : context.from === from && context.to === to}
        onClick={() => {
          if (isSecond) { setSame(false); setSecondFrom(String(context.from)); setSecondTo(String(context.to)) }
          else { setFromText(String(context.from)); setToText(String(context.to)) }
        }}>
        {t('ui.16836d5471')}{toFa(context.id)}{': '}{toFa(context.from)}{' '}{t('ui.b1e000640d')}{' '}{toFa(context.to)}
      </button>)}
    </div>
  )

  return <>
    <div className="sheet-backdrop" onClick={onClose} />
    <section ref={drawer} className="surah-index-drawer" role="dialog" aria-modal="true" aria-label={t('ui.1f253d9ad1')} dir={uiDirection()}>
      <div className="flex items-center gap-2 px-4 pt-3 pb-2">
        <h2 className="font-bold text-sm flex-1">{t('ui.8d88976a1f')}{' '}{surahName}</h2>
        <button type="button" className="chip" disabled={!rows.length} onClick={onApply}>{t('ui.685e0d6bc0')}</button>
        <button type="button" className="icon-btn" onClick={onClose} aria-label={t('ui.5248483502')}><IconClose /></button>
      </div>
      <div className="px-4 pb-2 space-y-2">{fields(false)}{chips(false)}</div>
      <fieldset className="min-w-0 px-4 pb-2 space-y-2" aria-label={t('comparison.second')}>
        <div className="flex items-center justify-between gap-2 text-xs">
          <span>{t('comparison.second')}</span>
          <button type="button" className="chip min-h-[30px]" onClick={clearSecondRange} disabled={!same && !hasSecond}
            style={{ opacity: same || hasSecond ? undefined : .55 }}>{t('searchP3.scopeClear')}</button>
        </div>
        {fields(true)}{chips(true)}
      </fieldset>
      <div className="idx-controls flex items-center justify-between gap-2 mx-4 mb-2">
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
      <div className="flex-1 overflow-y-auto nice-scroll p-3">
        {error ? <p role="alert">{t('ui.95ceec00b6')}</p>
          : !surah || !roots ? <p role="status">{t('ui.0cfb741f7a')}</p>
          : range && !sorted.length ? <p>{t('ui.33be2b63d7')}</p> : null}
        {range && surah && <div className="idx-results">
          {sorted.map(row => {
            const items = (surah.ri[row.root] ?? []).filter(([ayah]) => inComparison(ayah, range))
            const inside = items.findIndex(([ayah]) => inVerseRange(ayah, range))
            const [ayah, position] = items[inside]
            const count = same ? toFa(row.inside) : t('ui.53b89ec77a', { p0: toFa(row.inside), p1: toFa(row.inside + row.outside) })
            const insideLabel = t('ui.6f0ffd5c13')
            const shade = rootColorStyle(rootHue(row.root))
            return <div key={row.root} className="idx-row">
              <OccurrencePicker open={openRoot === row.root} onOpenChange={open => setOpenRoot(current => open ? row.root : current === row.root ? null : current)}
                items={items} index={inside} surah={surah} tokens={tokens} groupKey={JSON.stringify([range, row.root])}
                label={`${row.root}، ${insideLabel} ${toFa(row.inside)}${same ? '' : `، ${secondLabel} ${toFa(row.outside)}`}`}
                title={<><span className="analysis-position-title font-quran"><QuranText text={row.root} /></span><span className="analysis-position-count">{count}</span></>}
                referenceForVerse={verse => `${t('ui.b1b168c791')} ${toFa(verse)} · ${inVerseRange(verse, range) ? insideLabel : secondLabel}`}
                onSelect={([a, pos]) => onPickRoot(row.root, a, pos)} />
              <div className="grid gap-1 min-w-0 text-[10px]" style={shade}>
                <div className="flex justify-between gap-1">
                  <span>{t('ui.cdc6fcf112')}{' '}{toFa(Math.round(row.connection * 100))}٪</span>
                  <span>{t('ui.f34eb913af')}{' '}{toFa(Math.round(row.keyword * 100))}٪</span>
                </div>
                <div className="h-1 rounded bg-[var(--line)]"><div className="h-full rounded bg-[var(--gold-deep)]" style={{ width: `${row.connection * 100}%` }} /></div>
                <div className="flex justify-between gap-1">
                  <span>{insideLabel}{' '}{toFa(row.inside)}</span>
                  {!same && <span>{secondLabel}{' '}{toFa(row.outside)}</span>}
                </div>
                {!same && <div className="flex h-1 overflow-hidden rounded bg-[var(--line)]">
                  <span className="bg-[var(--sage)]" style={{ width: `${row.inside / (row.inside + row.outside) * 100}%` }} />
                </div>}
              </div>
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
