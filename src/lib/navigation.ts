import {normalizeDigits} from './locale-numbers'
import {t} from './i18n'
import type { Meta, SurahMeta } from './quran'
import { getSurahContexts } from './contexts'
import { SURAH_ALIASES } from './surah-aliases'
export type JumpKind = 'surah' | 'page' | 'juz' | 'verse' | 'context'
export type Destination = { kind: 'surah'; s: number } | { kind: 'page'; p: number } | { kind: 'verse'; s: number; a: number } | { kind: 'context'; s: number; index: number; from: number; to: number }
export function normalizeSearch(value: string): string {
  return value.replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[\u064B-\u065F\u0670]/g, '').replace(/[يى]/g, 'ی').replace(/ك/g, 'ک')
    .replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/[\u200c\sـ]/g, '').toLowerCase()
}
function nameKey(value: string) { return normalizeSearch(value).replace(/^ال/, '') }
function surahKeys(s: SurahMeta) { return [s.fa, s.ar, ...(SURAH_ALIASES[s.n] ?? [])].map(nameKey) }
function surahScore(s: SurahMeta, query: string): number {
  if (String(s.n) === normalizeSearch(query)) return 0
  const key = nameKey(query)
  if (!key) return 3
  const names = surahKeys(s)
  return names.includes(key) ? 0 : names.some(name => name.startsWith(key)) ? 1 : names.some(name => name.includes(key)) ? 2 : Infinity
}
export function searchSurahs(meta: Meta, input: string): SurahMeta[] {
  if (!normalizeSearch(input)) return meta.surahs
  return meta.surahs.map(s => ({ s, score: surahScore(s, input) })).filter(item => Number.isFinite(item.score)).sort((a, b) => a.score - b.score || a.s.n - b.s.n).map(item => item.s)
}
function findSurah(meta: Meta, query: string) {
  const exact = meta.surahs.filter(s => surahScore(s, query) === 0)
  if (exact.length === 1) return exact[0]
  const matches = searchSurahs(meta, query)
  return matches.length === 1 ? matches[0] : undefined
}
/** A named surah plus an ayah number, in either order. Exact names/aliases
 * avoid turning arbitrary text ending in a number into a reading command. */
function namedAyah(meta:Meta,input:string):Destination|null {
  const value=commandText(input)
  const forward=value.match(/^([^\d،,]+?)\s*[،,]?\s*(\d+)$/)
  const reverse=value.match(/^(\d+)\s*[،,]?\s*([^\d،,]+)$/)
  if(!forward&&!reverse)return null
  const name=forward?forward[1]:reverse![2]
  const number=forward?forward[2]:reverse![1]
  const key=nameKey(name.trim())
  const candidates=meta.surahs.filter(s=>surahKeys(s).includes(key))
  if(candidates.length!==1)return null
  const s=candidates[0],a=Number(number)
  return Number.isInteger(a)&&a>=1&&a<=s.vc?{kind:'verse',s:s.n,a}:null
}
const longPrefixes: Record<string,JumpKind> = { سوره:'surah', صفحه:'page', جزء:'juz', جز:'juz', آیه:'verse', ایه:'verse', سیاق:'context' }
const shortPrefixes: Record<string,JumpKind> = { س:'surah', ص:'page', ج:'juz', آ:'verse', ا:'verse', ق:'context' }
const commandText = (value:string) => normalizeDigits(value).normalize('NFC').replace(/[\u200c\u200d]/g,' ').replace(/[۰-۹]/g,d=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/[٠-٩]/g,d=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[\u064B-\u065F\u0670]/g,'').replace(/ة/g,'ه').replace(/[يى]/g,'ی').replace(/ك/g,'ک').replace(/[أإٱ]/g,'ا').trim()
/** Recognize commands before normalizing alef: «ق ا» and «ق آ» have different meanings. */
export function jumpCommand(input:string): {kind:JumpKind;value:string}|null {
  const value=commandText(input)
  const combined=value.match(/^(?:سوره|س)\s*(\d+)\s*(آیه|ایه|آ|ا|سیاق|ق)\s*(\d+|اول|آخر|اخر|ا|آ)$/)
  if(combined)return {kind:combined[2]==='ق'||combined[2]==='سیاق'?'context':'verse',value:`${combined[1]}:${combined[3]}`}
  const namedContext=value.match(/^(?:سوره\s+)?([^:：/]+?)\s+سیاق\s*(\d+|اول|آخر|اخر|ا|آ)$/)
  if(namedContext)return {kind:'context',value:`${namedContext[1]}:${namedContext[2]}`}
  const long=value.match(/^(سوره|صفحه|جزء|جز|آیه|ایه|سیاق)\s*(.+)$/)
  if(long)return {kind:longPrefixes[long[1]],value:long[2].trim()}
  const short=value.match(/^([سصجآاق])\s*(\d+(?:[:：/]\d+)?|[^:：/]+[:：/](?:\d+|اول|آخر|اخر|ا|آ))$/)
  if(short)return {kind:shortPrefixes[short[1]],value:short[2].trim()}
  const compactContext=value.match(/^ق([اآ])$/)
  if(compactContext)return {kind:'context',value:compactContext[1]}
  const edge=value.match(/^([سصجآاق])\s+(اول|آخر|اخر|ا|آ)$/)
  return edge?{kind:shortPrefixes[edge[1]],value:edge[2]}:null
}
export function isNavigationInput(input:string) { return !!jumpCommand(input)||/^[^:：/]+[:：/]\s*[^:：/]+$/.test(input.trim()) }
function indexNumber(value:string,max:number) {
  const raw=value.trim().normalize('NFC')
  const key=normalizeSearch(raw)
  if(raw==='آ'||key==='اخر')return max
  if(key==='ا'||key==='اول')return 1
  return /^\d+$/.test(key)?Number(key):NaN
}
export function resolveDestination(meta: Meta, kind: JumpKind, input: string, currentSurah: number): Destination | null {
  const command=jumpCommand(input)
  let value=command?.value??input.trim()
  kind=command?.kind??kind
  if (!value) return null
  if(!command&&kind==='surah'){
    const named=namedAyah(meta,value)
    if(named)return named
  }
  if(kind==='surah'&&/[:：/]/.test(value))kind='verse'
  if (kind === 'surah') {
    const edge=command||/^\d+$/.test(normalizeSearch(value))?indexNumber(value,114):NaN
    const s = Number.isInteger(edge)?meta.surahs[edge-1]:findSurah(meta,value)
    return s ? { kind: 'surah', s: s.n } : null
  }
  if (kind === 'verse'||kind==='context') {
    const parts=value.split(/[:：/]/)
    if(parts.length>2)return null
    const s=parts.length===2?findSurah(meta,parts[0]):meta.surahs[currentSurah-1]
    if(!s)return null
    if(kind==='context') {
      const ranges=getSurahContexts(s.n)?.ranges??[]
      const number=indexNumber(parts[parts.length-1],ranges.length)
      const range=Number.isInteger(number)&&number>=1?ranges[number-1]:undefined
      return range?{kind:'context',s:s.n,index:number,from:range.from,to:range.to}:null
    }
    const a=indexNumber(parts[parts.length-1],s.vc)
    return Number.isInteger(a)&&a>=1&&a<=s.vc?{kind:'verse',s:s.n,a}:null
  }
  const n=indexNumber(value,kind==='page'?604:30)
  if (!Number.isInteger(n)) return null
  if (kind === 'page') return n >= 1 && n <= 604 ? { kind: 'page', p: n } : null
  const first = meta.juz[String(n)]
  return n >= 1 && n <= 30 && first ? { kind: 'verse', s: first[0], a: first[1] } : null
}

export const destinationLabel = (meta: Meta, d: Destination) => d.kind==='context'?t('ui.6aa4f95889',{p0:(d.index),p1:(meta.surahs[d.s-1]?.fa),p2:(d.from),p3:(d.to)}):d.kind==='surah'?t('ui.0eb0a3f03f',{p0:(meta.surahs[d.s-1]?.fa)}):d.kind==='page'?t('ui.f9119fddb7',{p0:(d.p)}):t('ui.fde7db4d85',{p0:(meta.surahs[d.s-1]?.fa),p1:(d.a)})

export type DestinationSuggestion = { destination: Destination; label: string; exact?: true }

/** Return only the option that is visibly active and can be confirmed. */
export function activeDestinationIndex(options: readonly DestinationSuggestion[], selected?: number) {
  if (selected !== undefined) return Number.isInteger(selected) && options[selected] ? selected : -1
  return options.length === 1 && options[0].exact ? 0 : -1
}

export function stepDestinationIndex(current: number, count: number, direction: 1 | -1) {
  if (count === 0) return -1
  if (current < 0) return direction === 1 ? 0 : count - 1
  return (current + direction + count) % count
}

/** Infer the destination after typing; show explicit choices for ambiguous numbers. */
export function destinationSuggestions(meta: Meta, input: string, currentSurah: number, { compact = false, exactSurahNames = compact } = {}): DestinationSuggestion[] {
  const label = (destination: Destination) => {
    if (compact && (destination.kind === 'verse' || destination.kind === 'context')) {
      const surah = meta.surahs[destination.s - 1].fa
      return destination.kind === 'verse'
        ? t('quickSearch.destinationVerse', { p0: destination.a, p1: surah })
        : t('quickSearch.destinationContext', { p0: destination.index, p1: surah })
    }
    return destinationLabel(meta, destination)
  }
  const value = input.trim()
  if (!value) return []
  const command=jumpCommand(value)
  if(!command){
    const named=namedAyah(meta,value)
    if(named)return [{destination:named,label:label(named),exact:true}]
  }
  if (command || /[:：/]/.test(value)) {
    const destination = resolveDestination(meta, /[:：/]/.test(value) ? 'verse' : 'surah', value, currentSurah)
    if (!destination) return []
    const juz = command?.kind === 'juz' ? indexNumber(command.value, 30) : undefined
    const valueParts = (command?.value ?? value).split(/[:：/]/)
    const surahPart = destination.kind === 'surah' ? valueParts[0] : valueParts.length === 2 ? valueParts[0] : null
    const exact = surahPart === null || Number.isInteger(indexNumber(surahPart, 114))
      || ((destination.kind === 'surah' || destination.kind === 'verse' || destination.kind === 'context')
        && surahScore(meta.surahs[destination.s - 1], surahPart) === 0)
    return [{ destination, label: juz ? t('ui.6668c797a2', { p0: juz }) : label(destination), exact: exact ? true : undefined }]
  }
  if (/^\d+$/.test(normalizeSearch(value))) {
    const number = normalizeSearch(value)
    const kinds: JumpKind[] = compact ? ['surah', 'verse', 'context', 'page', 'juz'] : ['surah', 'verse', 'page', 'juz', 'context']
    return kinds.flatMap(kind => {
      const destination = resolveDestination(meta, kind, value, currentSurah)
      if (!destination) return []
      const name = kind === 'juz' ? t('ui.6668c797a2', { p0: number })
        : compact && kind === 'surah' ? t('ui.0eb0a3f03f', { p0: number }) : label(destination)
      return [{ destination, label: name }]
    })
  }
  return searchSurahs(meta, value).slice(0, 6).map(s => {
    const alias = SURAH_ALIASES[s.n]?.find(alias => nameKey(alias) === nameKey(value))
    return { destination: { kind: 'surah' as const, s: s.n }, ...(exactSurahNames && surahScore(s, value) === 0 ? { exact: true as const } : {}), label: alias ? t('ui.3ebf05ab85',{p0:(s.fa),p1:(alias)}) : t('ui.0eb0a3f03f',{p0:(s.fa)}) }
  })
}

/** A clear command can take the place of text results. Bare surah names can do both. */
export function isExplicitDestinationQuery(input: string, options: readonly DestinationSuggestion[]) {
  const command = jumpCommand(input)
  if (options.some(option => option.exact && (option.destination.kind !== 'surah' || !!command))) return true
  const reference = command?.value ?? input.trim()
  return (!!command || /[:：/]/.test(reference)) && /(?:^|[:：/]\s*)(?:\d+|اول|آخر|اخر|ا|آ)$/u.test(commandText(reference))
}

/** Search bars expose explicit jump commands without stealing ordinary word searches. */
export function searchDestinations(meta:Meta,input:string,currentSurah:number) {
  return isNavigationInput(input)||namedAyah(meta,input)?destinationSuggestions(meta,input,currentSurah):[]
}

export const NAVIGATION_HELP = [
  [t('ui.a37a87553b'),t('ui.d15067bd76')],
  [t('ui.0572e8936c'),t('ui.6e4089e128')],
  [t('ui.f74f9b04c7'),t('ui.4fbb13b53f')],
  [t('ui.b1b168c791'),t('ui.46557d11e9')],
  [t('ui.16836d5471'),t('ui.5f4cceae00')],
  [t('ui.14fc761c35'),t('ui.eb0e3d84a2')],
] as const
