import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { keywordTier } from '../../src/lib/quran'
import { legacyParameters, space } from '../../src/lib/keyness/model'
import { pairKey, prepareEvidence, semanticFrequencies, senseMatches } from '../../src/lib/keyness/evidence'
import { relations } from '../../src/lib/keyness/lexicon'
import { baseline, corpus, corpusWords, morphologyBySurah, rootRows, verseContexts } from './corpus'
import { references, referencePairs, uniqueTerms } from './reference'
import { asRanked, driftAt30, explainScore, macro, permutationCheck, rankingMetric } from './evaluation'
import { search, seed } from './search'

const args = Bun.argv.slice(2)
const quick = args.includes('--smoke')
const inspectAt = args.indexOf('--explain')
const out = resolve(args.includes('--out') ? args[args.indexOf('--out') + 1] : quick ? '/tmp/mobarak-keyness-smoke' : 'docs/keyness')
const write = (name: string, value: unknown) => writeFileSync(resolve(out, name), JSON.stringify(value, null, 2) + '\n')
const lengths = corpus.map(s => s.vc)
const morphology = morphologyBySurah()
const frequencies = semanticFrequencies(corpus)
const old = baseline()
const expectedBaseline = JSON.parse(readFileSync('docs/keyness/baseline.json', 'utf8'))
if (JSON.stringify(old) !== JSON.stringify(expectedBaseline)) throw new Error('Tracked baseline differs from the original reader')
const kit = (n: number, excluded = new Set<string>()) => {
  const surah = corpus[n - 1]
  const rows = rootRows(surah)
  const bounds = verseContexts(surah)
  return {
    surah, bounds, rows, original: old[n - 1].rows.map(r => r.root),
    evidence: prepareEvidence(surah, rows.map(r => r.root), corpusWords, frequencies, bounds, morphology[n - 1], excluded),
  }
}

if (inspectAt >= 0) {
  const [surahNumber, root] = args.slice(inspectAt + 1)
  const { augmented } = JSON.parse(readFileSync(resolve(out, 'experiment.json'), 'utf8'))
  const { evidence, rows } = kit(Number(surahNumber))
  console.log(JSON.stringify(explainScore(rows, root, augmented.parameters, evidence), null, 2))
  process.exit()
}

const coverage: Record<string, unknown> = {}
for (const { surah: n, items } of references) {
  const surah = corpus[n - 1]
  for (const { root, labels } of uniqueTerms(items)) {
    const occurrences = (surah.ri[root] ?? []).map(([a, w]) => surah.v[a - 1].w[w - 1])
    for (const label of labels) {
      const covered = occurrences.filter(w => !label.lemmas || w.lemma && label.lemmas.includes(w.lemma))
      coverage[n + '/' + label.label] = { root, rootOccurrences: occurrences.length,
        senseOccurrences: covered.length, senseLemmas: label.lemmas ?? null, literalLemma: label.literalLemma ?? null,
        literalOccurrences: label.literalLemma ? occurrences.filter(w => w.lemma === label.literalLemma).length : null }
    }
  }
}

for (const relation of relations) {
  if (relation.citations.some(citation => references.some(r => r.surah === Number(citation.split(':')[0])))) {
    throw new Error('Lexicon citation in a labeled surah: ' + relation.id)
  }
  for (const citation of relation.citations) {
    const [n, a] = citation.split(':').map(Number)
    const verse = corpus[n - 1].v[a - 1]
    const lemmas = new Set(verse.w.flatMap(w => w.lemma ? [w.lemma] : []))
    for (const sense of [relation.a, relation.b]) {
      if (!verse.w.some((w, i) => w.r && senseMatches({ ...w, root: w.r, ayah: a, word: i + 1, text: w.t }, sense, lemmas))) {
        throw new Error('Citation does not attest the configured sense: ' + relation.id + ' ' + citation + ' ' + sense.root)
      }
    }
  }
}

mkdirSync(out, { recursive: true })
const referenceData = references.map(r => kit(r.surah))
const study = search(referenceData, quick ? { trials: 32, refinement: 8 } : {})
console.log('Full lexicon optimization complete:', study.selection.selected,
  'baseline', study.macroBaseline.objective, 'held out', study.macroHeldOut.objective, 'all four', study.macroFinal.objective)

const annotatedKeys = new Set(references.flatMap(r => referencePairs(r.items)
  .filter(p => p.kind === 'opposition').map(p => pairKey(p.a.root, p.b.root))))
const excluded = new Set(relations.filter(r => annotatedKeys.has(pairKey(r.a.root, r.b.root))).map(r => r.id))
const blindData = references.map(r => kit(r.surah, excluded))
const sensitivity = search(blindData, { ...(quick ? { trials: 32, refinement: 8 } : {}), ablation: false })
console.log('Lexicon sensitivity complete:', sensitivity.macroHeldOut.objective)

const { parameters } = study.augmented
const external = [1, 4, 7, 12, 16, 19, 24, 36, 55, 67, 93, 112]
const course: Record<string, Record<string, number>> = {}
const tierStats = { baseline: {} as Record<string, number>, candidate: {} as Record<string, number> }
const audit = corpus.map((surah, i) => {
  const prepared = kit(surah.n)
  const before = old[i].rows
  const after = asRanked(prepared.rows, parameters, prepared.evidence)
  const replay = asRanked(prepared.rows, legacyParameters, prepared.evidence)
  if (replay.some((row, j) => row.root !== before[j].root || row.rank !== before[j].rank || row.score !== before[j].score)) {
    throw new Error('Legacy parameter replay mismatch in surah ' + surah.n)
  }
  course[surah.n] = Object.fromEntries(after.map(r => [r.root, r.score]))
  const oldRanks = new Map(before.map(r => [r.root, r]))
  const movements = after.map(r => ({ root: r.root, before: oldRanks.get(r.root)!.rank, after: r.rank,
    delta: oldRanks.get(r.root)!.rank - r.rank, oldScore: oldRanks.get(r.root)!.score, score: r.score }))
  const biggest = [...movements].sort((a, b) => b.delta - a.delta)
  const overlap = (k: number) => after.slice(0, k).filter(r => oldRanks.get(r.root)!.rank <= k).length
  for (const r of after) {
    const previous = oldRanks.get(r.root)!.tier
    const next = keywordTier(r.score).tier
    tierStats.baseline[previous] = (tierStats.baseline[previous] ?? 0) + 1
    tierStats.candidate[next] = (tierStats.candidate[next] ?? 0) + 1
  }
  return {
    surah: surah.n, verses: lengths[i], count: after.length, independentContexts: prepared.bounds?.count ?? 0,
    top10: overlap(10), top20: overlap(20), top30: overlap(30),
    drift: driftAt30(prepared.original, after.map(r => r.root)),
    rises: biggest.slice(0, 5), falls: biggest.slice(-5).reverse(), rows: movements,
    audit: external.includes(surah.n) ? {
      oldTop10: before.slice(0, 10).map(r => r.root), newTop10: after.slice(0, 10).map(r => r.root),
      strongestRise: explainScore(prepared.rows, biggest[0].root, parameters, prepared.evidence),
      strongestFall: explainScore(prepared.rows, biggest[biggest.length - 1].root, parameters, prepared.evidence),
    } : undefined,
    rareTop30: after.slice(0, 30).filter(r => r.df <= 3).map(r => r.root),
    commonTop30: after.slice(0, 30).filter(r => r.df >= 60).map(r => r.root),
  }
})

const detail = references.map((reference, idx) => {
  const prepared = referenceData[idx]
  const before = old[reference.surah - 1].rows
  const after = asRanked(prepared.rows, parameters, prepared.evidence).map(r => ({ ...r, tier: keywordTier(r.score).tier }))
  const assessments = uniqueTerms(reference.items).map(term => {
    const previous = before.find(row => row.root === term.root)
    const current = after.find(row => row.root === term.root)
    const detail = explainScore(prepared.rows, term.root, parameters, prepared.evidence)
    return { ...term, previous, current, detail, improvement: previous && current ? previous.rank - current.rank : null }
  })
  const requested = referencePairs(reference.items).map(pair => ({
    ...pair, evidence: prepared.evidence.pairEvidence(pair.a.root, pair.b.root, parameters),
    challenge: pair.kind === 'collocation' ? prepared.evidence.pairEvidence(pair.a.root, pair.b.root,
      { ...parameters, recurrence: 2, window: 12 }) : null,
    ranks: [after.find(r => r.root === pair.a.root)?.rank, after.find(r => r.root === pair.b.root)?.rank],
  }))
  const proposed = new Map<string, [string,string]>()
  for (const r of assessments) for (const pattern of r.detail?.evidence?.collocation ?? []) {
    proposed.set(pairKey(...pattern.roots), pattern.roots)
  }
  const permutationPairs = [...requested.filter(r => r.kind === 'collocation').map(r => [r.a.root, r.b.root] as [string,string]),
    ...[...proposed.values()].slice(0, 10)]
  const permutation = [...new Map(permutationPairs.map(r => [pairKey(...r), r])).values()].map(([a,b]) =>
    permutationCheck(prepared.surah.v.map(v => v.w.map(w => w.r ?? '')),
      prepared.surah.v.map(v => prepared.bounds?.byVerse[v.n] ?? 0), a, b, parameters.window, seed))
  return { surah: reference.surah, name: reference.name, oldTop30: before.slice(0, 30),
    newTop30: after.slice(0, 30), assessments, requested, permutation }
})

const hash = (path: string) => createHash('sha256').update(readFileSync(path)).digest('hex')
const maryam = ['رحم', 'ورث', 'وعد', 'عهد', 'عتو'].map(root => ({ root,
  before: old[18].rows.find(r => r.root === root)?.rank, after: audit[18].rows.find(r => r.root === root)?.after }))
const acceptance = {
  heldOutObjectiveImproves: study.macroAugmentedHeldOut.objective > study.macroBaseline.objective,
  heldOutRecall20Preserved: study.macroAugmentedHeldOut.recall20 >= study.macroBaseline.recall20,
  foldsWithoutLoss: study.folds.filter(f => f.augmented.objective >= f.baseline.objective).length,
  outsideHumanReview: 'pending', defaultModel: 'legacy',
}
const diagnostics = { ...study, sensitivity: {
  excluded: [...excluded], macroHeldOut: sensitivity.macroHeldOut, macroAugmentedHeldOut: sensitivity.macroAugmentedHeldOut, folds: sensitivity.folds,
  unchangedConfig: macro(blindData.map((d,i)=>rankingMetric(asRanked(d.rows,parameters,d.evidence),d.original,references[i]))),
  refittedFinal: sensitivity.macroFinal, refittedAugmented: sensitivity.macroAugmented,
}, acceptance, coverage, maryam, tierStats, corpusWords, corpusDigests: {
  contexts: hash('public/data/contexts.json'), roots: hash('public/data/roots.json'),
  morphology: hash('data/quranic-corpus-morphology-0.4.txt'),
  surahs: createHash('sha256').update(corpus.map(s => hash('public/data/surah/' + s.n + '.json')).join('')).digest('hex'),
  baseline: hash('docs/keyness/baseline.json'),
}, grid: space }
write('experiment.json', diagnostics)
write('reference-results.json', detail)
writeFileSync(resolve(out, 'corpus-comparison.json'), '[' + audit.map(row => JSON.stringify(row)).join(',\n') + ']\n')
if (!quick && !args.includes('--no-build')) {
  const target = 'public/data/keyness/experimental-v1.json'
  writeFileSync(target, JSON.stringify({ schema: 1, surahs: course }) + '\n')
}
console.log('Artifacts in', out, 'and gate', JSON.stringify(acceptance))
