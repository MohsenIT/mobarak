import { createLucideIcon, type IconNode } from 'lucide-react'
import { t } from '@/lib/i18n'

const hand: IconNode = [
  ['path', { d: 'M8 21a9 9 0 0 1-4-7 1.5 1.5 0 0 1 3-.5L8 16V9a1.5 1.5 0 0 1 3 0v5-2a1.5 1.5 0 0 1 3 0v2-1a1.5 1.5 0 0 1 3 0v2a1.5 1.5 0 0 1 3 0v2a7 7 0 0 1-2 5', key: 'hand' }],
]

const Tap = createLucideIcon('Tap', [
  ...hand,
  ['path', { d: 'M9.5 2v2M4.5 4l1.5 1.5M14.5 4 13 5.5', key: 'rays' }],
])

const Hold = createLucideIcon('Hold', [
  ...hand,
  ['path', { d: 'M5.2 11a5 5 0 1 1 8.6 0', key: 'ring' }],
])

export default function ComparisonGestureHint() {
  const [tap, hold] = t('ui.a8b5fe8641').split(' · ')
  return (
    <p className="flex flex-wrap gap-x-3 gap-y-1 text-[var(--ink-soft)]">
      <span className="inline-flex items-center gap-1"><Tap size={15} aria-hidden="true" />{tap}</span>
      <span className="inline-flex items-center gap-1"><Hold size={15} aria-hidden="true" />{hold}</span>
    </p>
  )
}
