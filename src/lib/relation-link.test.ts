import { expect, test } from 'bun:test'
import { initialReading, readingLocation, readingRoute } from './reading-route'
import { readRelationLink, relationLink } from './relation-link'
import { verseLocation } from './verse-link'

const origin = 'https://mobarak.example'

test('both relation routes open the same comparison and take precedence over stored reading', () => {
  for (const prefix of ['relation', 'r']) {
    const url = new URL(`/${prefix}/s/20/?from=1-15,34-47&to=105-112`, origin)
    expect(initialReading({ surah: 5, mode: 'mushaf', page: 6 }, url)).toEqual({ surah: 20, mode: 'flow', page: 6 })
    expect(readingRoute(url.href)).toEqual({
      kind: 'relation', s: 20,
      range: { s: 20, from: 1, to: 47, parts: [{ from: 1, to: 15 }, { from: 34, to: 47 }], against: { from: 105, to: 112 } },
    })
    expect(readingLocation(url.href, 'flow', 20, 6)).toBeNull()
    expect(verseLocation(url.href, { s: 20, a: 12, pos: 1 }).href).toBe(origin + '/s/20/a/12')
  }
})

test('links round-trip explicit ranges, multiple parts and either destination mode', () => {
  for (const against of [
    undefined,
    'same' as const,
    { from: 20, to: 34, parts: [{ from: 20, to: 22 }, { from: 34, to: 34 }] },
  ]) {
    const range = { s: 20, from: 5, to: 5, against }
    const url = relationLink(origin, range)
    expect(url.pathname).toBe('/r/s/20')
    expect(readRelationLink(url)).toEqual({ s: 20, range })
  }
})

test('bare relation routes and malformed ranges use the surah defaults', () => {
  for (const query of ['', '?from=15-1&to=rest', '?from=1-5&to=0-9', '?from=3x']) {
    expect(readRelationLink(new URL('/r/s/20' + query, origin))).toEqual({ s: 20, range: null })
  }
  expect(readRelationLink(new URL('/r/s/115', origin))).toBeNull()
})
