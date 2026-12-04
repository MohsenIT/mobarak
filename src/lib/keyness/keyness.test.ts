import { test, expect } from 'bun:test'
import { keywordScore, type SurahData, type Word } from '../quran'
import { combine, components, emptySignals, legacyParameters, lexicalScore } from './model'
import { lemmaConsistency, prepareEvidence, sameLemmaPairs, senseMatches, structuralDispersion } from './evidence'
import { relations } from './lexicon'
import { readKeynessTable, selectKeynessMode } from './preview'

const makeSurah = (ayahs: Word[][]): SurahData => ({
  n: 1, ar: null, fa: '', vc: ayahs.length,
  v: ayahs.map((w, index) => ({ n: index + 1, p: 1, j: 1, w })),
  ri: {},
})
const word = (r?: string, lemma = r): Word => ({ r, lemma, t: lemma ?? 'و', l: 1 })

test('neutral model exactly reproduces the old scores including saturation and rejection', () => {
  for (const [inSurah, total, surahWords, df] of [[1, 1, 9, 1], [1, 200, 300, 91], [7, 23, 475, 6],
    [500, 3000, 1000, 111], [2, 1, 99, 0], [1, 1, 1, 1]]) {
    const input = { inSurah, total, surahWords, df }
    const original = keywordScore(input)
    expect(lexicalScore(input, legacyParameters)).toBe(original)
    expect(combine(original, { opposition: 1, collocation: 1, dispersion: 1, lemma: 1, position: 1 }, legacyParameters)).toBe(original)
  }
})

test('the distribution prefers independent spread over a distant pair of clusters', () => {
  const d = (values: number[]) => structuralDispersion(values, 100, legacyParameters)
  expect(d([2, 20, 40, 60, 80, 98])).toBeGreaterThan(d([10, 12, 14, 70, 72, 74]))
  expect(d([10, 12, 14, 70, 72, 74])).toBeGreaterThan(d([20, 21, 22, 23, 24, 25]))
  expect(d([2])).toBe(0)
})

test('lemma agreement is based on agreeing pairs and excludes singletons', () => {
  expect(lemmaConsistency(1, sameLemmaPairs(['A']), 0)).toBe(0)
  const concentrated = ['A','A','A','A','A','A','A','A','A','B']
  const varied = ['A','B','C','D','E','A','B','C','D','E']
  expect(lemmaConsistency(10, sameLemmaPairs(concentrated), 6)).toBeGreaterThan(lemmaConsistency(10, sameLemmaPairs(varied), 6))
})

test('one supporting pair per verse and the null both constrain collocation', () => {
  const a = word('فاد'), b = word('هوي'), filler = word()
  const dense = makeSurah([[a,b,a,b],[a,b,a,b]])
  const dispersed = makeSurah([[a,filler,filler,b], [a,b,filler,filler], [filler,filler,filler,filler]])
  const singleVerse = makeSurah([[a,b,a,b,a,b], [filler, filler]])
  const p = { ...legacyParameters, window: 3 }
  for (const s of [dense, singleVerse]) {
    expect(prepareEvidence(s, ['فاد','هوي'], 80, new Map()).pairEvidence('فاد','هوي', p).pattern).toBeNull()
  }
  const found = prepareEvidence(dispersed, ['فاد','هوي'], 80, new Map()).pairEvidence('فاد','هوي', p).pattern
  expect(found?.observed).toBe(2)
  expect(found?.matching.map(match => match.gap)).toEqual([3,1])
})

test('sense restrictions distinguish darkness and light from injustice and fire', () => {
  const relation = relations.find(r => r.id === 'light-darkness')!
  const match = (root: string, lemma: string, side: 'a' | 'b') =>
    senseMatches({ root, lemma, ayah: 1, word: 1, text: '' }, relation[side], new Set())
  expect(match('نور', 'nuwr', 'a')).toBe(true)
  expect(match('نور', 'naAr', 'a')).toBe(false)
  expect(match('ظلم', 'Zuluma`t', 'b')).toBe(true)
  expect(match('ظلم', 'Zalama', 'b')).toBe(false)
})

test('two similar rare edge occurrences outweigh equally many concentrated edge occurrences', () => {
  const filler = word()
  const root = word('قول')
  const rows = Array.from({ length: 10 }, () => Array<Word>(10).fill(filler))
  rows[0][0] = root
  rows[0][1] = word('كون')
  rows[0][2] = word('كون')
  rows[9][9] = root
  const p = { ...legacyParameters, edge: .1, bothEnds: 1 }
  const values = prepareEvidence(makeSurah(rows), ['قول', 'كون'], 100, new Map()).vectors(p)
  expect(values[4][0]).toBeGreaterThan(values[4][1])
})

test('components can be enabled independently and correlation reduces a joint increment', () => {
  const p = { ...legacyParameters, weights: { ...emptySignals, opposition: .6, collocation: .6 } }
  const x = { ...emptySignals, opposition: .5, collocation: .6 }
  expect(combine(.2, x, p)).toBeGreaterThan(combine(.2, { ...x, collocation: 0 }, p))
  expect(combine(.2, x, { ...p, correlation: .75 })).toBeLessThan(combine(.2, x, p))
  for (const k of components) expect(combine(.2, x, { ...p, weights: { ...emptySignals, [k]: 0 } })).toBe(.2)
})

test('the experimental table requires an explicit preview opt-in and valid scores', () => {
  expect(selectKeynessMode('?keyness=experimental', false)).toBe('legacy')
  expect(selectKeynessMode('', true)).toBe('legacy')
  expect(selectKeynessMode('?keyness=experimental', true)).toBe('experimental')
  expect(() => readKeynessTable({ schema: 1, surahs: { 1: { قول: NaN } } })).toThrow()
})
