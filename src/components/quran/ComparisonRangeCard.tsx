'use client'

import { useState, type ReactNode } from 'react'
import { ChevronDown, ChevronUp } from 'lucide-react'
import { t } from '@/lib/i18n'
import { toFa } from '@/lib/quran'
import { DictationInput } from './DictationInput'
import { IconClose } from './Ornaments'

interface Props {
  title: string
  tone: 'source' | 'destination'
  from: string
  to: string
  onFromChange: (value: string) => void
  onToChange: (value: string) => void
  onClear?: () => void
  canClear?: boolean
  disabled?: boolean
  invalid?: boolean
  summary: ReactNode
  children: ReactNode
}

export default function ComparisonRangeCard({
  title, tone, from, to, onFromChange, onToChange, onClear, canClear = true, disabled, invalid, summary, children,
}: Props) {
  const [collapsed, setCollapsed] = useState(false)
  const ToggleIcon = collapsed ? ChevronDown : ChevronUp
  const clearLabel = t('searchP3.scopeClear')
  return (
    <fieldset className={`comparison-range-card comparison-${tone} min-w-0`} aria-label={title}>
      <div className="flex items-center gap-1 text-xs">
        <div className="flex flex-1 min-w-0 flex-wrap items-center gap-1">
          <h3 className="comparison-side-title">{title}{collapsed && summary && <span aria-hidden="true">:</span>}</h3>
          {collapsed && summary}
        </div>
        {!collapsed && onClear && (
          <button type="button" className="icon-btn sm" onClick={onClear} disabled={!canClear}
            aria-label={clearLabel} title={clearLabel}><IconClose /></button>
        )}
        <button type="button" className="icon-btn sm" aria-label={title} aria-expanded={!collapsed}
          onClick={() => setCollapsed(current => !current)}><ToggleIcon size={16} aria-hidden="true" /></button>
      </div>
      {!collapsed && <>
        <div className="flex gap-3">
          {[
            { key: 'ui.b8efcc0229', value: from, set: onFromChange },
            { key: 'ui.d754a5658e', value: to, set: onToChange },
          ].map(field => (
            <label key={field.key} className="flex-1 min-w-0 text-xs">
              {t(field.key)}
              <DictationInput inputMode="numeric" value={toFa(field.value)}
                disabled={disabled} aria-invalid={invalid} onChange={event => field.set(event.target.value)}
                className="block w-full rounded-lg border p-2 mt-1 bg-transparent text-base"
                style={{ borderColor: 'var(--line-strong)' }} />
            </label>
          ))}
        </div>
        {children}
      </>}
    </fieldset>
  )
}
