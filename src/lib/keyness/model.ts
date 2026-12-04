import type { RootSignals } from '../quran'

export const components = ['opposition', 'collocation', 'dispersion', 'lemma', 'position'] as const
export type Component = typeof components[number]
export type Signals = Record<Component, number>
export type Family = 'additive' | 'multiplicative' | 'hybrid'
export const cap01 = (value: number) => Math.max(0, Math.min(1, value))

// Finite grids allow evidence arrays to be reused across search trials.
export const space = {
  corpusWords: [72000, 77429, 80000, 88000],
  expectedFloor: [0.00001, 0.0001, 0.005, 0.03],
  liftCap: [2, 3.5, 5, 8, 12, 20],
  liftPower: [0.75, 1, 1.25, 1.5],
  volumeScale: [5, 10, 15, 20, 32, 45, 60],
  volumePower: [0.35, 0.55, 0.8, 1, 1.2, 1.5],
  dfWeight: [0, 0.08, 0.18, 0.32, 0.5],
  weight: [0, 0.04, 0.12, 0.25, 0.45, 0.7, 1],
  saturation: [0.35, 0.65, 1, 1.5],
  correlation: [0, 0.25, 0.5, 0.75],
  interaction: [0, 0.25, 0.5, 0.75, 1],
  oppositionPrior: [0.5, 1, 2, 4],
  oppositionType: [0.3, 0.55, 0.8, 1],
  window: [1, 2, 3, 5, 8, 12],
  recurrence: [2, 3, 4, 5],
  order: [0, 0.35, 0.7, 1],
  shape: [0, 0.35, 0.7],
  collocationPrior: [0.5, 1.5, 3],
  independence: [0, 0.4, 0.8],
  clusterGap: [0.03, 0.08, 0.15, 0.25],
  contextWeight: [0, 0.25, 0.5, 0.75],
  uniformity: [0, 0.35, 0.7],
  dispersionPrior: [0, 1, 3, 6],
  lemmaPrior: [0, 2, 6, 12],
  edge: [0.05, 0.08, 0.12, 0.18, 0.25],
  edgePrior: [0, 1, 3, 6],
  bothEnds: [0, 0.35, 0.65, 1],
} as const

export interface Parameters {
  family: Family
  corpusWords: number
  expectedFloor: number
  liftCap: number
  liftPower: number
  volumeScale: number
  volumePower: number
  dfWeight: number
  weights: Signals
  saturation: number
  correlation: number
  interaction: number
  oppositionPrior: number
  conceptualWeight: number
  complementaryWeight: number
  window: number
  recurrence: number
  order: number
  shape: number
  collocationPrior: number
  independence: number
  clusterGap: number
  contextWeight: number
  uniformity: number
  dispersionPrior: number
  lemmaPrior: number
  edge: number
  edgePrior: number
  bothEnds: number
}

export const legacyParameters: Parameters = {
  family: 'additive', corpusWords: 80000, expectedFloor: 0.0001, liftCap: 5, liftPower: 1,
  volumeScale: 20, volumePower: 1, dfWeight: 0,
  weights: { opposition: 0, collocation: 0, dispersion: 0, lemma: 0, position: 0 },
  saturation: 1, correlation: 0, interaction: 0.5,
  oppositionPrior: 1, conceptualWeight: 0.8, complementaryWeight: 0.55,
  window: 5, recurrence: 2, order: 0.7, shape: 0.35, collocationPrior: 1.5, independence: 0.4,
  clusterGap: 0.08, contextWeight: 0.5, uniformity: 0.35, dispersionPrior: 1, lemmaPrior: 6,
  edge: 0.12, edgePrior: 1, bothEnds: 0.65,
}

export const emptySignals: Signals = { opposition: 0, collocation: 0, dispersion: 0, lemma: 0, position: 0 }

export function lexicalScore(s: RootSignals, p: Parameters) {
  if (s.inSurah <= 0 || s.total <= 0 || s.df <= 0 || s.surahWords <= 0) return 0
  const lift = s.inSurah / Math.max(p.expectedFloor, s.total * (s.surahWords / p.corpusWords))
  const volume = (Math.log(1 + s.inSurah) / Math.log(p.volumeScale)) ** p.volumePower
  const liftLog = Math.log(1 + Math.min(p.liftCap, lift))
  const idf = Math.log(115 / (s.df + 1)) / Math.log(115 / 2)
  return cap01((liftLog ** p.liftPower * volume / Math.log(1 + p.liftCap) ** p.liftPower) * (1 - p.dfWeight * (1 - idf)))
}

export function combine(lexical: number, x: Signals, p: Parameters) {
  const opposition = x.opposition * p.weights.opposition
  const collocation = x.collocation * p.weights.collocation
  const dispersion = x.dispersion * p.weights.dispersion
  const position = x.position * p.weights.position
  const total = opposition + collocation + dispersion + position + x.lemma * p.weights.lemma
    - p.correlation * (Math.min(opposition, collocation) + Math.min(dispersion, position))
  const boost = (1 - lexical) * (1 - Math.exp(-total / p.saturation))
  const multiplier = p.family === 'additive' ? 1 : p.family === 'multiplicative' ? lexical
    : 1 - p.interaction + p.interaction * lexical
  return cap01(lexical + boost * multiplier)
}
