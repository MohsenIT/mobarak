/**
 * Which roots a range comparison shows and which it mutes.
 *
 * Two independent mechanisms overlap here, and the reader has always resolved
 * them the same way:
 * - `hidden` — roots the reader tapped off, one by one.
 * - `solo` — a single root held down (or picked from the range sheet) to show
 *   on its own.
 * Solo wins: while it is set, every root except it is muted, and the hidden set
 * is remembered but not consulted. Clearing solo restores the hidden set.
 */

export type VerseInterval = { from: number; to: number }
export type VerseRange = VerseInterval & { parts?: readonly VerseInterval[] }
export type ComparisonTarget = VerseRange | 'same'
export type ComparisonRange = VerseRange & { s: number; against?: ComparisonTarget }

export function inVerseRange(ayah: number, range: VerseRange) {
  return (range.parts ?? [range]).some(({ from, to }) => ayah >= from && ayah <= to)
}

export function combineVerseRanges(parts: readonly VerseInterval[]): VerseRange | undefined {
  if (!parts.length) return undefined
  if (parts.length === 1) return parts[0]
  const ordered = [...parts].sort((a, b) => a.from - b.from)
  return { from: ordered[0].from, to: Math.max(...ordered.map(part => part.to)), parts: ordered }
}

export function comparisonSide(ayah: number, range: ComparisonRange) {
  if (inVerseRange(ayah, range)) return 'source'
  if (range.against && range.against !== 'same' && inVerseRange(ayah, range.against)) return 'destination'
}

export function inComparison(ayah: number, range: ComparisonRange) {
  return inVerseRange(ayah, range) || (range.against !== 'same' && (!range.against || inVerseRange(ayah, range.against)))
}

export type ComparisonVisibility = {
  /** Roots the reader muted explicitly. */
  hidden: Set<string>
  /** The root shown on its own, or null when every root is visible. */
  solo: string | null
}

/** A comparison with nothing muted and nothing soloed. */
export const visibleComparison = (): ComparisonVisibility => ({ hidden: new Set<string>(), solo: null })

/**
 * Roots to mute for display. Only roots that actually occur in the comparison
 * can be muted — muting a root that is not shown has no meaning.
 */
export function mutedComparisonRoots(roots: Record<string, number>, visibility: ComparisonVisibility): Set<string> {
  const { hidden, solo } = visibility
  return new Set(Object.keys(roots).filter(root => solo ? root !== solo : hidden.has(root)))
}

/** Update one checkbox, preserving the displayed state of every other root. */
export function setComparisonRootChecked(
  roots: Record<string, number>, visibility: ComparisonVisibility, root: string, checked: boolean,
): ComparisonVisibility {
  const hidden = mutedComparisonRoots(roots, visibility)
  if (checked) hidden.delete(root)
  else hidden.add(root)
  return { hidden, solo: null }
}

/**
 * Tapping a root while a comparison is active. Tapping a muted root reveals it,
 * tapping a visible root mutes it, and tapping in solo mode leaves solo mode —
 * except when the tapped root *is* the soloed one, which mutes it instead.
 *
 * `hidden` is copied rather than mutated, so this is safe to use as a React
 * state update.
 */
export function toggleComparisonRoot(root: string, visibility: ComparisonVisibility): ComparisonVisibility {
  const hidden = new Set(visibility.hidden)
  const leavingSoloForAnotherRoot = !!visibility.solo && root !== visibility.solo
  if (leavingSoloForAnotherRoot || hidden.has(root)) hidden.delete(root)
  else hidden.add(root)
  return { hidden, solo: null }
}
