import { t } from '@/lib/i18n'
import { toFa } from '@/lib/quran'
import { comparisonSide, inComparison, type ComparisonRange } from '@/lib/root-comparison'

interface Props {
  occurrences: readonly [number, number][]
  verseCount: number
  range: ComparisonRange
}

export default function ComparisonOccurrences({ occurrences, verseCount, range }: Props) {
  const scale = 100 / Math.max(1, verseCount - 1)

  return <div className="comparison-occurrence-axis" role="img"
    aria-label={`${t('ui.ace85fd091')} (${occurrences.map(([ayah]) => toFa(ayah)).join(', ')})`}>
    {occurrences.map(([ayah, word]) => {
      const side = comparisonSide(ayah, range) ?? (inComparison(ayah, range) ? 'destination' : 'outside')
      return <span key={`${ayah}:${word}`} data-comparison-side={side}
        style={{ insetInlineStart: `${(ayah - 1) * scale}%` }}
        title={`${t('ui.b1b168c791')} ${toFa(ayah)}`} />
    })}
  </div>
}
