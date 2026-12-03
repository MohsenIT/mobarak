import { t } from '@/lib/i18n'
import { toFa } from '@/lib/quran'
import { comparisonSide, inComparison, type ComparisonRange } from '@/lib/root-comparison'

interface Props {
  occurrences: readonly [number, number][]
  verseCount: number
  range: ComparisonRange
}

export default function ComparisonOccurrences({ occurrences, verseCount, range }: Props) {
  const laneEnds: number[] = []
  const markers = occurrences.map(([ayah, word]) => {
    const offset = (ayah - 1) / Math.max(1, verseCount - 1) * 100
    // Separate close dots vertically so the horizontal scale stays true to verse numbers.
    const available = laneEnds.findIndex(end => offset - end >= 5)
    const lane = available === -1 ? laneEnds.length : available
    laneEnds[lane] = offset
    const side = comparisonSide(ayah, range) ?? (inComparison(ayah, range) ? 'destination' : 'outside')
    return { ayah, word, offset, lane, side }
  })

  return <div className="comparison-occurrence-axis" role="img"
    aria-label={`${t('ui.ace85fd091')} (${markers.map(({ ayah }) => toFa(ayah)).join(', ')})`}
    style={{ height: Math.max(laneEnds.length, 1) * 6 + 2 }}>
    {markers.map(({ ayah, word, offset, lane, side }) => (
      <span key={`${ayah}:${word}`} data-comparison-side={side}
        style={{ insetInlineStart: `${offset}%`, top: lane * 6 + 1 }}
        title={`${t('ui.b1b168c791')} ${toFa(ayah)}`} />
    ))}
  </div>
}
