'use client'
import { comparisonSide, inComparison, inVerseRange, type ComparisonRange } from '@/lib/root-comparison'

import { useRef, type ReactNode } from 'react'
import type { Translator, SurahData, SurahMeta, Translations } from '@/lib/quran'
import { toFa } from '@/lib/quran'
import { AyahMarker, Bismillah, SujudMark, SurahBand } from './Ornaments'
import { sujudKind } from '@/lib/sujud'
import SelectableWord from './SelectableWord'
import { rootColorStyle } from '@/lib/comparison-colors'
import FlowTranslations from './FlowTranslations'
import { analysisRangeContains, isAnalysisRange, matchesAnalysis, type AnalysisSelection } from '@/lib/analysis'
import type { Selection } from './MushafPage'

interface Props {
  sm: SurahMeta
  surah: SurahData
  trans: Translations | null
  showTrans: boolean
  translator: Translator
  fontSize: number
  selection: Selection | null
  mutedComparisonRoots?: Set<string>
  comparisonRoots?: Record<string, number>
  comparisonRange?: ComparisonRange | null
  analysisSelection?: AnalysisSelection | null
  highlightRoot: string | null
  flash: { s: number; a: number; pos: number } | null
  onOpenSurahs?: () => void
  onWordTap: (sel: Selection) => void
}

/** One reading surface for both the reader and adjacent-surah previews. */
export function FlowSurface({ children }: { children: ReactNode }) {
  return <div className="reader-search-width py-4 pb-8">{children}</div>
}

/** Continuous, flowing surah view (متن پیوسته) */
export default function FlowPage({ sm, surah, trans, showTrans, translator, fontSize, selection, highlightRoot, mutedComparisonRoots, comparisonRoots, comparisonRange, analysisSelection, flash, onWordTap, onOpenSurahs }: Props) {
  const textRef = useRef<HTMLDivElement>(null)
  return (
    <div>
      <div style={{ fontSize: fontSize * 1.12 }}>
        <SurahBand sm={sm} onNavigate={onOpenSurahs} />
        {sm.b && <Bismillah size={`${fontSize}px`} />}
      </div>
      <div ref={textRef} data-quran-copy-surface className="font-quran text-justify mt-2 relative" dir="rtl"
        style={{ fontSize, lineHeight: 2.05, color: 'var(--ink)' }}>
        {surah.v.map(v => {
          const isRange = analysisRangeContains(analysisSelection, surah.n, v.n)
          const comparisonMark = comparisonRange?.s === surah.n ? comparisonSide(v.n, comparisonRange) : undefined
          const continues = comparisonMark && comparisonRange ? comparisonSide(v.n + 1, comparisonRange) === comparisonMark
            : isRange && v.n < surah.vc && analysisRangeContains(analysisSelection, surah.n, v.n + 1)
          return (
          <span key={v.n} data-verse={v.n}>
          <span className={isRange ? 'analysis-range' : undefined} data-comparison-side={comparisonMark}
            data-comparison-range={comparisonMark === 'source' ? 'true' : undefined}>
            {v.w.map((w, i) => {
              const hue = comparisonRange?.s === surah.n && inComparison(v.n, comparisonRange) && w.r ? comparisonRoots?.[w.r] : undefined
              const isFlash = flash && flash.s === surah.n && flash.a === v.n && flash.pos === i + 1
              const activeSelection = isAnalysisRange(analysisSelection) ? null : analysisSelection?.tab === 'word' ? analysisSelection : selection
              const isSelected = activeSelection?.s === surah.n && activeSelection.a === v.n && activeSelection.pos === i + 1
              const isSameRoot = highlightRoot && w.r === highlightRoot
              const isAnalysis = analysisSelection?.tab !== 'root' && matchesAnalysis(analysisSelection, surah.n, v.n, i + 1, w)
              return (
                <span key={i}>
                  <SelectableWord word={w} location={{ s: surah.n, a: v.n, pos: i + 1 }} selection={activeSelection} onWordTap={onWordTap}
                    style={hue !== undefined ? rootColorStyle(hue) : undefined}
                    data-comparison-root={hue !== undefined ? w.r : undefined}
                    className={`quran-word${hue !== undefined ? ` comparison-shared${mutedComparisonRoots?.has(w.r!) ? ' comparison-muted' : ''}${inVerseRange(v.n, comparisonRange!) ? ' comparison-inside' : ' comparison-outside'}` : ''}${isFlash ? ' flash' : ''}${isSameRoot ? ' same-root' : ''}${isSameRoot && comparisonRange?.s === surah.n ? (inVerseRange(v.n, comparisonRange) ? ' range-inside' : ' range-outside') : ''}${isAnalysis ? ' analysis-selected' : ''}${isSelected && (!analysisSelection || analysisSelection.tab === 'root' || analysisSelection.tab === 'word') ? ' selected-word' : ''}`}
                  />{' '}
                </span>
              )
            })}
            {sujudKind(surah.n,v.n) && <SujudMark kind={sujudKind(surah.n,v.n)!} />}<AyahMarker n={v.n} />{continues ? ' ' : null}
          </span>{!continues ? ' ' : null}
          </span>
        )})}
        {showTrans && <FlowTranslations container={textRef} surah={surah} trans={trans} translator={translator} fontSize={fontSize} />}
      </div>


    </div>
  )
}
