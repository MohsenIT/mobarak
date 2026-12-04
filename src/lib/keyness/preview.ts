export type KeynessMode = 'legacy' | 'experimental'
export const keynessAsset = '/data/keyness/experimental-v1.json'

export function selectKeynessMode(search: string, previewAllowed: boolean): KeynessMode {
  return previewAllowed && new URLSearchParams(search).get('keyness') === 'experimental' ? 'experimental' : 'legacy'
}

export function readKeynessTable(value: unknown): Record<number, Record<string, number>> {
  if (!value || typeof value !== 'object' || !('schema' in value) || value.schema !== 1 || !('surahs' in value)
    || !value.surahs || typeof value.surahs !== 'object' || Array.isArray(value.surahs)) {
    throw new Error('Unsupported keyness table')
  }
  const entries = Object.entries(value.surahs)
  if (entries.length !== 114 || entries.some(([surah, scores]) =>
    !/^[1-9]\d{0,2}$/.test(surah) || Number(surah) > 114 || !scores || typeof scores !== 'object' || Array.isArray(scores)
    || !Object.values(scores).every(score => typeof score === 'number' && Number.isFinite(score) && score >= 0 && score <= 1))) {
    throw new Error('Invalid keyness scores')
  }
  return value.surahs as Record<number, Record<string, number>>
}
