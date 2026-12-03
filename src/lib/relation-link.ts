import { combineVerseRanges, type ComparisonRange, type VerseInterval, type VerseRange } from './root-comparison'

function readRange(value: string | null): VerseRange | undefined {
  if (!value) return undefined
  const parts = value.split(',')
  if (parts.length > 286) return undefined
  const intervals: VerseInterval[] = []
  for (const part of parts) {
    const match = /^(\d{1,3})(?:-(\d{1,3}))?$/.exec(part)
    if (!match) return undefined
    const from = Number(match[1])
    const to = Number(match[2] ?? match[1])
    if (from < 1 || from > to || to > 286) return undefined
    intervals.push({ from, to })
  }
  return combineVerseRanges(intervals)
}

export function readRelationLink(url: URL): { s: number; range: ComparisonRange | null } | null {
  const match = /^\/(?:relation|r)\/s\/(\d{1,3})\/?$/.exec(url.pathname)
  if (!match) return null
  const s = Number(match[1])
  if (s < 1 || s > 114) return null
  const source = readRange(url.searchParams.get('from'))
  const target = url.searchParams.get('to')
  const against = target === 'same' ? 'same' : readRange(target)
  const range: ComparisonRange | null = source && (!target || target === 'rest' || against) ? { s, ...source, against } : null
  return { s, range }
}

function writeRange(range: VerseRange) {
  return (range.parts ?? [range]).map(({ from, to }) => from === to ? String(from) : `${from}-${to}`).join(',')
}

export function relationLink(origin: string, range: ComparisonRange): URL {
  const url = new URL(`/r/s/${range.s}`, origin)
  url.searchParams.set('from', writeRange(range))
  url.searchParams.set('to', range.against === 'same' ? 'same' : range.against ? writeRange(range.against) : 'rest')
  return url
}
