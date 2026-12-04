import { components, legacyParameters, space, type Family, type Parameters } from '../../src/lib/keyness/model'
import { asRanked, lexicalOnly, macro, rankingMetric, seedRandom, type Evidence, type Metrics, type Row } from './evaluation'
import { references } from './reference'

export const families: Family[] = ['additive', 'multiplicative', 'hybrid']
const familiesWithControl = [...families, 'lexical'] as const
type CandidateFamily = typeof familiesWithControl[number]
export const seed = 20261204
export const trialCount = 2048
export const refinementCount = 256
const choices = {
  ...space, conceptualWeight: space.oppositionType, complementaryWeight: space.oppositionType,
}
const numeric = Object.keys(choices).filter(key => key in legacyParameters) as (Exclude<keyof Parameters, 'family' | 'weights'>)[]
export interface Dataset { rows: Row[]; original: string[]; evidence: Evidence }
type Evaluation = { parameters: Parameters; metrics: Metrics[] }
type SearchOptions = { trials?: number; refinement?: number; ablation?: boolean }

function randomParameters(random: () => number, family: CandidateFamily, neighbor?: Parameters): Parameters {
  const value = { ...(neighbor ?? legacyParameters), family: family === 'lexical' ? 'additive' : family,
    weights: { ...(neighbor?.weights ?? legacyParameters.weights) } }
  function pick(grid: readonly number[], current: number) {
    if (!neighbor || random() < 0.1) return grid[Math.floor(random() * grid.length)]
    const index = grid.indexOf(current)
    if (random() < 0.65) return current
    return grid[Math.max(0, Math.min(grid.length - 1, index + (random() < 0.5 ? -1 : 1)))]
  }
  for (const k of numeric) value[k] = pick(choices[k], value[k])
  for (const k of components) value.weights[k] = pick(space.weight, value.weights[k])
  return family === 'lexical' ? lexicalOnly(value) : value
}

const meanObjective = (e: Evaluation, indexes: number[]) =>
  indexes.reduce((sum, i) => sum + e.metrics[i].objective, 0) / indexes.length

export function search(dataset: Dataset[], options: SearchOptions = {}) {
  const trials = options.trials ?? trialCount
  const refinement = options.refinement ?? refinementCount
  const list = [0, 1, 2, 3]
  const scored = new Map<string, Partial<Record<number, Metrics>>>()
  const evaluate = (params: Parameters, indexes = list): Evaluation => {
    const key = JSON.stringify(params)
    let bySurah = scored.get(key)
    if (!bySurah) scored.set(key, bySurah = {})
    return { parameters: params, metrics: indexes.map(i => bySurah[i] ??= rankingMetric(
      asRanked(dataset[i].rows, params, dataset[i].evidence), dataset[i].original, references[i],
    )) }
  }
  const baseline = evaluate(legacyParameters)
  const trace: { family: CandidateFamily; training: number[]; omitted?: string; best: number[] }[] = []
  const candidates = Object.fromEntries(familiesWithControl.map((family, i) => {
    const random = seedRandom(seed + i)
    const original: Parameters = { ...legacyParameters, family: family === 'lexical' ? 'additive' : family }
    const grid: Parameters[] = [original]
    // Give the original operating point a meaningful neighborhood before exploring the joint grid.
    for (const k of numeric) for (const value of choices[k]) grid.push({ ...original, [k]: value })
    if (family !== 'lexical') for (const k of components) for (const weight of space.weight) {
      grid.push({ ...original, weights: { ...original.weights, [k]: weight } })
    }
    for (let j = 0; j < trials; j++) grid.push(randomParameters(random, family, j % 3 === 0 ? original : undefined))
    return [family, grid]
  })) as Record<CandidateFamily, Parameters[]>

  const fits = new Map<string, Parameters>()
  function tune(training: number[], family: CandidateFamily, omit?: typeof components[number]) {
    const key = family + '/' + training.join(',') + '/' + (omit ?? '*')
    const cached = fits.get(key)
    if (cached) return cached
    const random = seedRandom(seed + 13 * training.reduce((mask, i) => mask | (1 << i), 0)
      + 17 * familiesWithControl.indexOf(family) + (omit ? 101 * (1 + components.indexOf(omit)) : 0))
    const without = (p: Parameters) => omit ? { ...p, weights: { ...p.weights, [omit]: 0 } } : p
    const trainingScores = (p: Parameters) => evaluate(p, training)
    const indexes = training.map((_, i) => i)
    const summarize = (e: Evaluation) => meanObjective(e, indexes)
    let top: { evaluation: Evaluation; score: number }[] = []
    const record = (e: Evaluation) => {
      const score = summarize(e)
      if (top.length === 8 && score <= top[7].score) return
      top.push({ score, evaluation: e })
      top.sort((a, b) => b.score - a.score)
      top = top.slice(0, 8)
    }
    const best: number[] = []
    const every = Math.max(1, Math.floor(trials / 8))
    for (const [j, e] of candidates[family].entries()) {
      // Only training-fold metrics can affect candidate selection.
      record(trainingScores(without(e)))
      if (j % every === 0) best.push(top[0].score)
    }
    for (let j = 0; j < refinement; j++) {
      const parent = top[j % top.length].evaluation.parameters
      record(trainingScores(without(randomParameters(random, family, parent))))
    }
    best.push(top[0].score)
    trace.push({ family, training: training.map(i => references[i].surah), omitted: omit, best })
    const bestFit = top[0].evaluation.parameters
    fits.set(key, bestFit)
    return bestFit
  }

  function choose(training: number[]) {
    const comparisons = familiesWithControl.map(family => ({
      family,
      objective: training.reduce((sum, holdout) => sum + evaluate(tune(training.filter(i => i !== holdout), family), [holdout]).metrics[0].objective, 0) / training.length,
    })).sort((a, b) => b.objective - a.objective)
    return { selected: comparisons[0].family, comparisons }
  }

  const folds = list.map(holdout => {
    const training = list.filter(i => i !== holdout)
    const selection = choose(training)
    const augmentedFamily = selection.comparisons.find(item => item.family !== 'lexical')!.family
    const validation = evaluate(tune(training, selection.selected), [holdout])
    const augmented = evaluate(tune(training, augmentedFamily), [holdout])
    const byFamily = Object.fromEntries(familiesWithControl.map(family => [
      family, evaluate(tune(training, family), [holdout]).metrics[0],
    ]))
    return { surah: references[holdout].surah, training: training.map(i => references[i].surah), selection,
      parameters: validation.parameters, baseline: baseline.metrics[holdout], heldOut: validation.metrics[0], augmentedFamily, augmented: augmented.metrics[0], augmentedParameters: augmented.parameters, byFamily }
  })
  const selection = choose(list)
  const final = evaluate(tune(list, selection.selected))
  const augmentedFamily = selection.comparisons.find(item => item.family !== 'lexical')!.family
  const augmented = evaluate(tune(list, augmentedFamily))
  const models = Object.fromEntries(familiesWithControl.map(family => [family, evaluate(tune(list, family))]))
  const ablations = options.ablation === false ? [] : components.map(component => {
    const ablated = { ...augmented.parameters, weights: { ...augmented.parameters.weights, [component]: 0 } }
    const fixed = evaluate(ablated)
    const retuned = evaluate(tune(list, augmentedFamily, component))
    const heldOut = folds.map((fold, i) => {
      const training = list.filter(j => i !== j)
      const fixedParams = { ...fold.augmentedParameters, weights: { ...fold.augmentedParameters.weights, [component]: 0 } }
      return { surah: fold.surah,
        fixed: evaluate(fixedParams, [i]).metrics[0], retuned: evaluate(tune(training, fold.augmentedFamily, component), [i]).metrics[0] }
    })
    return { component, fixed, retuned, heldOut, heldOutFixed: macro(heldOut.map(f => f.fixed)),
      heldOutRetuned: macro(heldOut.map(f => f.retuned)) }
  })
  return { trials, refinement, seed, baseline, final, augmented, augmentedFamily, models, selection, folds, ablations, trace,
    macroAugmented: macro(augmented.metrics), macroAugmentedHeldOut: macro(folds.map(f => f.augmented)),
    macroBaseline: macro(baseline.metrics), macroFinal: macro(final.metrics), macroHeldOut: macro(folds.map(f => f.heldOut)) }
}
