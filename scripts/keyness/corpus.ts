import { readFileSync } from 'node:fs'
import { keywordScore, keywordTier, type SurahData } from '../../src/lib/quran'
import roots from '../../public/data/roots.json'
import { getSourceSurahContexts } from '../../src/lib/contexts'

const globalRoots: Record<string, Record<string, number>> = roots
const corpusPath = (name: string) => new URL('../../public/data/' + name, import.meta.url)
export const corpus = Array.from({ length: 114 }, (_, i) =>
  JSON.parse(readFileSync(corpusPath('surah/' + (i + 1) + '.json'), 'utf8')) as SurahData)
export const corpusWords = corpus.reduce((sum, s) => sum + s.v.reduce((n, v) => n + v.w.length, 0), 0)

export function rootRows(surah: SurahData) {
  const surahWords = surah.v.reduce((n, v) => n + v.w.length, 0)
  return Object.entries(surah.ri).map(([root, occurrences]) => {
    const distribution = globalRoots[root]
    const signals = {
      inSurah: occurrences.length,
      total: distribution ? Object.values(distribution).reduce((a, b) => a + b, 0) : occurrences.length,
      df: distribution ? Object.keys(distribution).length : 1,
      surahWords,
    }
    const score = keywordScore(signals)
    return { root, ...signals, score, tier: keywordTier(score).tier }
  })
}

export function baseline() {
  return corpus.map(surah => ({
    surah: surah.n,
    rows: rootRows(surah).sort((a, b) => b.score - a.score || b.inSurah - a.inSurah)
      .map((row, i) => ({ rank: i + 1, ...row })),
  }))
}

export function verseContexts(surah: SurahData) {
  const contexts = getSourceSurahContexts(surah.n)?.ranges ?? []
  const byVerse = Array<number>(surah.vc + 1).fill(-1)
  for (const [i, range] of contexts.entries()) {
    for (let a = range.from; a <= range.to; a++) {
      if (a < 1 || a > surah.vc || byVerse[a] !== -1) return
      byVerse[a] = i
    }
  }
  if (contexts.length < 2 || byVerse.slice(1).includes(-1)) return
  return { byVerse, count: contexts.length }
}

export function morphologyBySurah() {
  const source = readFileSync(new URL('../../data/quranic-corpus-morphology-0.4.txt', import.meta.url), 'utf8')
  const result = corpus.map(() => new Map<string, string>())
  for (const line of source.split(/\r?\n/)) {
    const m = line.match(/^\((\d+):(\d+):(\d+):\d+\)\t[^\t]+\t([^\t]+)\tSTEM\|/)
    if (!m) continue
    const [, s, a, w, pos] = m
    const word = corpus[+s - 1]?.v[+a - 1]?.w[+w - 1]
    if (!word) throw new Error('Unaligned morphology: ' + [s, a, w].join(':'))
    if (word.r) result[+s - 1].set(a + ':' + w, word.form ? pos + ':' + word.form : pos)
  }
  return result
}
