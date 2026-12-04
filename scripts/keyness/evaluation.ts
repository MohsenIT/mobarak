import { combine, components, emptySignals, lexicalScore, type Parameters, type Signals } from '../../src/lib/keyness/model'
import { pairKey, prepareEvidence } from '../../src/lib/keyness/evidence'
import { references, referencePairs, uniqueTerms } from './reference'
import { rootRows } from './corpus'

export type Evidence = ReturnType<typeof prepareEvidence>
export type Row = ReturnType<typeof rootRows>[number]
export type RankedRow = Row & { score: number; rank: number }
export interface Metrics {
  objective: number
  recall10: number
  recall20: number
  recall30: number
  rankUtility: number
  meanRank: number
  medianRank: number
  pairUtility: number | null
  pairsTop10: number | null
  pairsTop20: number | null
  pairsTop30: number | null
  order: number
  drift: number
}

export function asRanked(rows: Row[], p: Parameters, evidence: Evidence): RankedRow[] {
  const values = components.some(k => p.weights[k] > 0) ? evidence.vectors(p) : null
  return rows.map((r, i) => {
    const lexical = lexicalScore(r, p)
    const score = values ? combine(lexical, {
      opposition: values[0][i], collocation: values[1][i], dispersion: values[2][i],
      lemma: values[3][i], position: values[4][i],
    }, p) : lexical
    return { ...r, score, rank: 0 }
  }).sort((a, b) => b.score - a.score || b.inSurah - a.inSurah)
    .map((r, i) => ({ ...r, rank: i + 1 }))
}

export function explainScore(rows: Row[], root: string, p: Parameters, evidence: Evidence) {
  const i = rows.findIndex(r => r.root === root)
  if (i < 0) return null
  const values = evidence.vectors(p)
  const signals = Object.fromEntries(components.map((k, j) => [k, values[j][i]])) as Signals
  const lexical = lexicalScore(rows[i], p)
  const score = combine(lexical, signals, p)
  const effect = Object.fromEntries(components.map(k => [k, score - combine(lexical, { ...signals, [k]: 0 }, p)])) as Signals
  return { legacy: rows[i].score, lexical, score, signals, effect, evidence: evidence.explain(root, p) }
}

export function driftAt30(before: string[], after: string[]) {
  // Finite normalized rank-biased overlap (p=.9). Unknown relevance is not judged.
  const seenA = new Set<string>()
  const seenB = new Set<string>()
  let seen = 0, sum = 0, norm = 0
  for (let i = 0; i < Math.min(30, before.length, after.length); i++) {
    const a = before[i], b = after[i]
    if (seenB.has(a)) seen++
    seenA.add(a)
    if (seenA.has(b)) seen++
    seenB.add(b)
    const weight = 0.9 ** i
    sum += weight * seen / (i + 1)
    norm += weight
  }
  return norm ? Math.max(0, 1 - sum / norm) : 0
}

export function rankingMetric(rows: RankedRow[], before: string[], reference: typeof references[number]): Metrics {
  const lookup = new Map(rows.map(r => [r.root, r.rank]))
  const terms = uniqueTerms(reference.items)
  const ranks = terms.map(term => lookup.get(term.root) ?? rows.length + 1)
  const pairs = referencePairs(reference.items)
  const du = (r?: number) => r && r <= rows.length ? 1 / Math.log2(1 + r) : 0
  const mean = (v: number[]) => v.reduce((sum, n) => sum + n, 0) / v.length
  const recall = (k: number) => ranks.filter(r => r <= Math.min(k, rows.length)).length / terms.length
  const both = (k: number) => !pairs.length ? null : mean(pairs.map(({ a, b }) =>
    Number((lookup.get(a.root) ?? Infinity) <= k && (lookup.get(b.root) ?? Infinity) <= k)))
  const rankUtility = terms.reduce((sum, term, i) => sum + term.weight * du(ranks[i]), 0)
    / terms.reduce((sum, term) => sum + term.weight, 0)
  const pairUtility = pairs.length ? mean(pairs.map(({ a, b }) => Math.min(du(lookup.get(a.root)), du(lookup.get(b.root))))) : null
  let agreements = 0, comparisons = 0
  for (let i = 0; i < terms.length; i++) for (let j = i + 1; j < terms.length; j++) {
    if (terms[j].group - terms[i].group < 2) continue
    agreements += Math.max(0, Math.min(1, 0.5 + (ranks[j] - ranks[i]) / 20))
    comparisons++
  }
  const order = comparisons ? agreements / comparisons : 0.5
  const drift = driftAt30(before, rows.map(r => r.root))
  const recall10 = recall(10), recall20 = recall(20), recall30 = recall(30)
  const obj = .4 * (.5 * recall10 + .3 * recall20 + .2 * recall30) + .35 * rankUtility + .1 * order
  const objective = pairUtility === null ? obj / .85 - .05 * drift : obj + .15 * pairUtility - .05 * drift
  const sorted = [...ranks].sort((a, b) => a - b)
  const middle = Math.floor(ranks.length / 2)
  return { objective, recall10, recall20, recall30, rankUtility, pairUtility, order, drift,
    meanRank: mean(ranks), medianRank: (sorted[middle] + sorted[Math.ceil(ranks.length / 2) - 1]) / 2,
    pairsTop10: both(10), pairsTop20: both(20), pairsTop30: both(30) }
}

export function macro(metrics: Metrics[]): Metrics {
  return Object.fromEntries(Object.keys(metrics[0]).map(key => {
    const values = metrics.flatMap(m => m[key as keyof Metrics] ?? [])
    return [key, values.length ? values.reduce((a, b) => a + b, 0) / values.length : null]
  })) as unknown as Metrics
}

export function seedRandom(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let x = Math.imul(seed ^ seed >>> 15, 1 | seed)
    x ^= x + Math.imul(x ^ x >>> 7, 61 | x)
    return ((x ^ x >>> 14) >>> 0) / 4294967296
  }
}

/** Shuffle token positions within each reference context, preserving marginals and verse lengths. */
export function permutationCheck(rootsByVerse: string[][], contextByVerse: number[], a: string, b: string,
  window: number, seed: number, repetitions = 199) {
  const blocks = new Map<number, number[]>()
  for (const [i, id] of contextByVerse.entries()) {
    const block = blocks.get(id) ?? []
    block.push(i)
    blocks.set(id, block)
  }
  const symbol = (root: string) => root === a ? 1 : root === b ? 2 : 0
  const slots = [...blocks.values()].map(verses => ({
    lengths: verses.map(i => rootsByVerse[i].length), pool: verses.flatMap(i => rootsByVerse[i].map(symbol)),
  }))
  const count = (values: number[], lengths: number[]) => {
    let occurrences = 0, start = 0
    for (const length of lengths) {
      let found = false
      for (let i = start; i < start + length && !found; i++) {
        if (!values[i]) continue
        for (let j = i + 1; j <= Math.min(i + window, start + length - 1); j++)
          if (values[j] === 3 - values[i]) { found = true; break }
      }
      occurrences += Number(found)
      start += length
    }
    return occurrences
  }
  const observed = slots.reduce((sum, x) => sum + count(x.pool, x.lengths), 0)
  const random = seedRandom(seed)
  let exceeded = 0, mean = 0
  for (let i = 0; i < repetitions; i++) {
    let hits = 0
    for (const { pool, lengths } of slots) {
      const sample = [...pool]
      for (let j = sample.length - 1; j >= 1; j--) {
        const k = Math.floor(random() * (j + 1))
        const saved = sample[j]; sample[j] = sample[k]; sample[k] = saved
      }
      hits += count(sample, lengths)
    }
    exceeded += Number(hits >= observed)
    mean += hits
  }
  return { pair: pairKey(a, b), window, repetitions, observed, expected: mean / repetitions,
    empiricalP: (1 + exceeded) / (1 + repetitions) }
}

export const lexicalOnly = (p: Parameters) => ({ ...p, weights: emptySignals })
