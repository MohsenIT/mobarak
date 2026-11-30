export const readingHashes: Record<string, string> = JSON.parse(process.env.NEXT_PUBLIC_READING_HASHES || '{}')

export function readingAssetUrl(path: string): string {
  const hash = readingHashes[path]
  return hash ? `${path}?sha256=${hash}` : path
}
