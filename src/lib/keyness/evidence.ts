import type { SurahData } from '../quran'
import { cap01, type Parameters } from './model'
import { relations, type Sense } from './lexicon'

export interface Boundaries { byVerse: number[]; count: number }
export interface Location { ayah: number; word: number; text: string; lemma?: string }
interface Token extends Location {
  root: string
  slot: number
  verseSize: number
  context: number
  morphology?: string
}
interface RootProfile {
  root: string
  tokens: Token[]
  ayahs: number[]
  lemmaPairs: number
}
interface Match { a: Token; b: Token; gap: number; direction: 1 | -1 }
interface Pair {
  roots: [string, string]
  matches: Match[][]
  expected: number[]
}
type Opposition = {
  relation: typeof relations[number]
  a: Token[]
  b: Token[]
  frequencies: [number, number]
}

export function sameLemmaPairs(lemmas: (string | undefined)[]) {
  const counts = new Map<string, number>()
  let pairs = 0
  for (const lemma of lemmas) {
    if (!lemma) continue
    const seen = counts.get(lemma) ?? 0
    pairs += seen
    counts.set(lemma, seen + 1)
  }
  return pairs
}

export function lemmaConsistency(n: number, agreeingPairs: number, prior: number) {
  const pairs = n * (n - 1) / 2
  return pairs ? agreeingPairs / (pairs + prior) : 0
}

function evenness(counts: number[], n: number, available: number) {
  const max = Math.min(n, available)
  if (max < 2) return 0
  const entropy = counts.reduce((sum, count) => count ? sum - (count / n) * Math.log(count / n) : sum, 0)
  return cap01(entropy / Math.log(max))
}

export function structuralDispersion(ayahs: readonly number[], verses: number, p: Parameters, bounds?: Boundaries) {
  const n = ayahs.length
  if (n < 2 || verses < 2) return 0
  const denominator = verses - 1
  const span = (ayahs[n - 1] - ayahs[0]) / denominator
  let clusters = 1
  const bins = Math.min(8, verses)
  const buckets = Array<number>(bins).fill(0)
  const contextCounts = bounds ? Array<number>(bounds.count).fill(0) : []
  for (let i = 0; i < n; i++) {
    const ayah = ayahs[i]
    if (i && (ayah - ayahs[i - 1]) / denominator >= p.clusterGap) clusters++
    buckets[Math.floor((ayah - 1) * bins / verses)]++
    if (bounds) contextCounts[bounds.byVerse[ayah]]++
  }
  const distribution = evenness(buckets, n, bins)
  // Penalize concentration even when two dense clusters are far apart.
  const statistical = (1 - p.uniformity) * (span + (clusters - 1) / (n - 1)) / 2 + p.uniformity * distribution
  const structural = bounds
    ? statistical * (1 - p.contextWeight) + p.contextWeight * evenness(contextCounts, n, bounds.count)
    : statistical
  return structural * (n - 1) / (n - 1 + p.dispersionPrior)
}

function chooseRatio(total: number, removed: number, draws: number) {
  if (draws > total - removed) return 0
  let probability = 1
  for (let i = 0; i < draws; i++) probability *= 1 - removed / (total - i)
  return probability
}

function positionalScore(tokens: Token[], total: number, p: Parameters) {
  const edgeSize = Math.min(Math.floor(total / 2), Math.max(1, Math.floor(total * p.edge)))
  const first = tokens.filter(token => token.slot < edgeSize)
  const last = tokens.filter(token => token.slot >= total - edgeSize)
  const n = tokens.length
  const noEdge = chooseRatio(total, edgeSize * 2, n)
  const noOneSide = chooseRatio(total, edgeSize, n)
  const surplus = Math.max(0, (first.length + last.length) / n - 2 * edgeSize / total)
  const surprise = first.length || last.length ? noEdge : 0
  const both = first.length && last.length ? cap01(2 * noOneSide - noEdge) : 0
  const similar = first.some(a => last.some(b => a.lemma && a.lemma === b.lemma))
  return {
    score: cap01((0.55 * surprise + 0.45 * surplus + p.bothEnds * both * (similar ? 1 : 0.55)) * n / (n + p.edgePrior)),
    first, last, expectedAny: 1 - noEdge, expectedBoth: 1 - 2 * noOneSide + noEdge,
  }
}

export function senseMatches(token: Location & { root: string }, sense: Sense, verseLemmas: ReadonlySet<string>) {
  return token.root === sense.root && !!token.lemma && sense.lemmas.includes(token.lemma)
    && (!sense.withLemmas || sense.withLemmas.some(lemma => verseLemmas.has(lemma)))
    && (!sense.withoutLemmas || !sense.withoutLemmas.some(lemma => verseLemmas.has(lemma)))
}

export function pairKey(a: string, b: string) { return a < b ? a + '/' + b : b + '/' + a }

function tokensInSurah(surah: SurahData, bounds?: Boundaries, syntax?: ReadonlyMap<string, string>) {
  let slot = 0
  return surah.v.map(verse => verse.w.flatMap((w, index) => {
    const position = slot++
    return w.r ? [{
      ayah: verse.n, word: index + 1, verseSize: verse.w.length, root: w.r, text: w.t,
      lemma: w.lemma, slot: position, context: bounds?.byVerse[verse.n] ?? 0,
      morphology: syntax?.get(verse.n + ':' + (index + 1)) ?? w.form,
    }] : []
  }))
}

const maxWindow = 12

function recurringPairs(verses: Token[][], surah: SurahData, bounds?: Boundaries) {
  const contexts = Array.from({ length: bounds?.count ?? 1 }, () => ({
    words: 0, counts: new Map<string, number>(), slots: Array<number>(maxWindow + 1).fill(0),
  }))
  const candidates = new Map<string, { roots: [string, string]; records: Map<number, Match[]> }>()
  for (const [v, tokens] of verses.entries()) {
    const { n: ayah, w } = surah.v[v]
    const context = contexts[bounds?.byVerse[ayah] ?? 0]
    context.words += w.length
    for (let k = 1; k <= maxWindow; k++) context.slots[k] += Math.max(0, w.length - k)
    for (const [i, a] of tokens.entries()) {
      context.counts.set(a.root, (context.counts.get(a.root) ?? 0) + 1)
      for (let j = i + 1; j < tokens.length; j++) {
        const b = tokens[j]
        const gap = b.word - a.word
        if (gap > maxWindow) break
        if (a.root === b.root) continue
        const key = pairKey(a.root, b.root)
        const direction = a.root < b.root ? 1 : -1
        let pair = candidates.get(key)
        if (!pair) {
          pair = { roots: direction === 1 ? [a.root, b.root] : [b.root, a.root], records: new Map() }
          candidates.set(key, pair)
        }
        let matches = pair.records.get(ayah)
        if (!matches) pair.records.set(ayah, matches = [])
        matches.push({ a: direction === 1 ? a : b, b: direction === 1 ? b : a, gap, direction })
      }
    }
  }
  return [...candidates.values()].flatMap(({ roots, records }): Pair[] => {
    if (records.size < 2) return []
    const expected = Array<number>(maxWindow + 1).fill(0)
    for (const { words, counts, slots } of contexts) {
      if (words < 2) continue
      const probability = 2 * (counts.get(roots[0]) ?? 0) * (counts.get(roots[1]) ?? 0) / (words * (words - 1))
      for (let k = 1; k <= maxWindow; k++) expected[k] += probability * slots[k]
    }
    for (let k = 2; k <= maxWindow; k++) expected[k] += expected[k - 1]
    return [{ roots, matches: [...records.values()], expected }]
  })
}

function sameShape(m: Match, ref: Match) {
  const compare = (a: Token, b: Token) => a.lemma && a.lemma === b.lemma ? 1
    : a.morphology && a.morphology === b.morphology ? 0.55 : 0
  return (compare(m.a, ref.a) + compare(m.b, ref.b) + 1 / (1 + Math.abs(m.gap - ref.gap))) / 3
}

function bestPattern(pair: Pair, p: Parameters, hasContexts: boolean) {
  const matching: Match[] = []
  let forward = 0
  let distance = 0
  const signatures = new Map<string, { count: number; match: Match }>()
  for (const verse of pair.matches) {
    let pick: Match | undefined
    for (const m of verse) if (m.gap <= p.window && (!pick || m.gap < pick.gap)) pick = m
    if (!pick) continue
    matching.push(pick)
    forward += Number(pick.direction === 1)
    distance += 1 / Math.sqrt(pick.gap)
    const key = pick.direction + ':' + pick.gap + ':' + pick.a.lemma + ':' + pick.b.lemma
    const found = signatures.get(key)
    if (found) found.count++
    else signatures.set(key, { count: 1, match: pick })
  }
  const observed = matching.length
  if (observed < p.recurrence) return
  const expected = pair.expected[p.window]
  if (observed <= expected) return
  let template = { count: 0, match: matching[0] }
  for (const signature of signatures.values()) if (signature.count > template.count) template = signature
  const shape = matching.reduce((sum, match) => sum + sameShape(match, template.match), 0) / observed
  const orderWeight = 1 - p.order * (1 - Math.max(forward, observed - forward) / observed)
  const contexts = new Set(matching.map(match => match.a.context)).size
  const spread = hasContexts ? 1 - p.independence * (1 - contexts / observed) : 1
  const lift = Math.log((observed + p.collocationPrior) / (expected + p.collocationPrior))
  const score = cap01((1 - Math.exp(-lift)) * (observed - 1) / (observed - 1 + p.collocationPrior)
    * distance / observed * orderWeight * (1 - p.shape * (1 - shape)) * spread)
  return { score, expected, observed, matching, contexts: hasContexts ? contexts : null, orderWeight, shape }
}

function oppositionScore(pair: Opposition, p: Parameters, total: number, corpusWords: number) {
  const count = Math.min(pair.a.length, pair.b.length)
  const concentration = Math.min(
    pair.a.length * corpusWords / (total * pair.frequencies[0]),
    pair.b.length * corpusWords / (total * pair.frequencies[1]),
  )
  const typeWeight = pair.relation.kind === 'lexical' ? 1
    : pair.relation.kind === 'conceptual' ? p.conceptualWeight : p.complementaryWeight
  return typeWeight * count / (count + p.oppositionPrior) * concentration / (1 + concentration)
}

function gatherOpposition(verses: Token[][], surah: SurahData, frequencies: ReadonlyMap<string, number>, excluded: ReadonlySet<string>) {
  const allTokens = verses.flat()
  const byRoot = new Map<string, Token[]>()
  for (const token of allTokens) {
    let matches = byRoot.get(token.root)
    if (!matches) byRoot.set(token.root, matches = [])
    matches.push(token)
  }
  const lemmaSets = surah.v.map(verse => new Set(verse.w.flatMap(w => w.lemma ? [w.lemma] : [])))
  const opp = relations.flatMap((relation): Opposition[] => {
    if (excluded.has(relation.id)) return []
    const hits = (sense: Sense) => (byRoot.get(sense.root) ?? []).filter(token => senseMatches(token, sense, lemmaSets[token.ayah - 1]))
    const a = hits(relation.a)
    const b = hits(relation.b)
    if (!a.length || !b.length) return []
    return [{ relation, a, b, frequencies: [
      frequencies.get(relation.id + ':a') ?? a.length, frequencies.get(relation.id + ':b') ?? b.length,
    ] }]
  })
  return { byRoot, opp }
}

export function semanticFrequencies(surahs: SurahData[]) {
  const totals = new Map<string, number>()
  const senses = new Map<string, { id: string; sense: Sense }[]>()
  for (const relation of relations) for (const side of ['a','b'] as const) {
    const sense = relation[side]
    const current = senses.get(sense.root) ?? []
    current.push({ id: relation.id + ':' + side, sense })
    senses.set(sense.root, current)
  }
  for (const surah of surahs) for (const verse of surah.v) {
    const lemmas = new Set(verse.w.flatMap(w => w.lemma ? [w.lemma] : []))
    for (const [i, word] of verse.w.entries()) {
      if (!word.r) continue
      const token = { root: word.r, lemma: word.lemma, text: word.t, ayah: verse.n, word: i + 1 }
      for (const { id, sense } of senses.get(word.r) ?? []) if (senseMatches(token, sense, lemmas)) {
        totals.set(id, (totals.get(id) ?? 0) + 1)
      }
    }
  }
  return totals
}

function location(t: Token): Location { return { ayah: t.ayah, word: t.word, text: t.text, lemma: t.lemma } }

export function prepareEvidence(surah: SurahData, order: readonly string[], corpusWords: number,
  frequencies: ReadonlyMap<string, number>, bounds?: Boundaries, syntax?: ReadonlyMap<string, string>,
  excluded: ReadonlySet<string> = new Set()) {
  const verses = tokensInSurah(surah, bounds, syntax)
  const { byRoot, opp } = gatherOpposition(verses, surah, frequencies, excluded)
  const profiles: RootProfile[] = order.map(root => {
    const tokens = byRoot.get(root) ?? []
    return { root, tokens, ayahs: [...new Set(tokens.map(t => t.ayah))], lemmaPairs: sameLemmaPairs(tokens.map(t => t.lemma)) }
  })
  const total = surah.v.reduce((n, v) => n + v.w.length, 0)
  const pairs = recurringPairs(verses, surah, bounds)
  const indexes = new Map(order.map((root, i) => [root, i]))
  const caches = Array.from({ length: 5 }, () => new Map<string, Float64Array>())
  const cache = (i: number, key: number[], build: () => Float64Array) => {
    const id = key.join(',')
    const found = caches[i].get(id)
    if (found) return found
    const result = build()
    caches[i].set(id, result)
    return result
  }
  const individual = (fn: (r: RootProfile) => number) => Float64Array.from(profiles, fn)
  const pairwise = <T>(pairs: T[], roots: (pair: T) => readonly string[], value: (pair: T) => number) => {
    const scores = new Float64Array(order.length)
    for (const pair of pairs) {
      const score = value(pair)
      for (const root of roots(pair)) {
        const index = indexes.get(root)
        if (index !== undefined && score > scores[index]) scores[index] = score
      }
    }
    return scores
  }

  return {
    vectors(p: Parameters) {
      return [
        cache(0, [p.oppositionPrior, p.conceptualWeight, p.complementaryWeight],
          () => pairwise(opp, x => [x.relation.a.root, x.relation.b.root], x => oppositionScore(x, p, total, corpusWords))),
        cache(1, [p.window, p.recurrence, p.order, p.shape, p.collocationPrior, p.independence],
          () => pairwise(pairs, x => x.roots, x => bestPattern(x, p, !!bounds)?.score ?? 0)),
        cache(2, [p.clusterGap, p.contextWeight, p.uniformity, p.dispersionPrior],
          () => individual(r => structuralDispersion(r.ayahs, surah.vc, p, bounds))),
        cache(3, [p.lemmaPrior], () => individual(r => lemmaConsistency(r.tokens.length, r.lemmaPairs, p.lemmaPrior))),
        cache(4, [p.edge, p.edgePrior, p.bothEnds], () => individual(r => positionalScore(r.tokens, total, p).score)),
      ] as const
    },
    explain(root: string, p: Parameters) {
      const r = profiles[indexes.get(root) ?? -1]
      if (!r) return null
      const pos = positionalScore(r.tokens, total, p)
      const opposition = opp.filter(x => [x.relation.a.root, x.relation.b.root].includes(root)).map(x => ({
        ...x.relation, score: oppositionScore(x, p, total, corpusWords), left: x.a.map(location), right: x.b.map(location),
      })).sort((a, b) => b.score - a.score)
      const collocation = pairs.filter(x => x.roots.includes(root)).flatMap(x => {
        const pattern = bestPattern(x, p, !!bounds)
        return pattern ? [{ roots: x.roots, ...pattern, matching: pattern.matching.map(m => ({
          left: location(m.a), right: location(m.b), gap: m.gap, direction: m.direction,
        })) }] : []
      }).sort((a, b) => b.score - a.score).slice(0, 3)
      return {
        opposition, collocation,
        dispersion: { ayahs: r.ayahs, contexts: bounds ? [...new Set(r.ayahs.map(a => bounds.byVerse[a] + 1))] : null },
        lemma: { agreeingPairs: r.lemmaPairs, occurrences: r.tokens.map(location) },
        position: { ...pos, first: pos.first.map(location), last: pos.last.map(location) },
      }
    },
    pairEvidence(a: string, b: string, p: Parameters) {
      const key = pairKey(a, b)
      const semantic = opp.filter(x => pairKey(x.relation.a.root, x.relation.b.root) === key)
        .map(x => ({ id: x.relation.id, citations: x.relation.citations, left: x.a.map(location), right: x.b.map(location),
          score: oppositionScore(x, p, total, corpusWords) }))
      const pair = pairs.find(x => pairKey(...x.roots) === key)
      const pattern = pair && bestPattern(pair, p, !!bounds)
      return { semantic, pattern: !pattern ? null : { ...pattern, matching: pattern.matching.map(m => ({
        left: location(m.a), right: location(m.b), gap: m.gap, direction: m.direction,
      })) } }
    },
  }
}
