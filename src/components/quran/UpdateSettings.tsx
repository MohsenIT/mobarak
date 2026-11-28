'use client'
import {t} from '@/lib/i18n'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowUpToLine, History, RefreshCw } from 'lucide-react'
import { APP_RELEASES,CURRENT_RELEASE,NATIVE_RELEASES,appUpdateStatus,checkAppUpdate,checkNativeUpdate,type AppUpdate } from '@/lib/app-releases'
import ReleaseNotesDialog from './ReleaseNotesDialog'

export async function refreshApplication(onProgress?: (done:number,total:number)=>void) {
  const url = new URL(window.location.href)
  url.searchParams.set('_refresh', Date.now().toString())
  // Verify a fresh document is reachable before leaving a working offline reader.
  const response = await fetch(url.href, { cache: 'no-store', signal: AbortSignal.timeout(15000) })
  if (!response.ok || !response.headers.get('content-type')?.includes('text/html')) throw new Error('Update unavailable')
  const html = await response.text()
  const document = new DOMParser().parseFromString(html, 'text/html')
  const assets = [...new Set([...document.querySelectorAll('script[src],link[rel=stylesheet][href],link[rel=modulepreload][href]')].map(node => new URL(node.getAttribute('src') || node.getAttribute('href')!, url)).filter(asset => asset.origin === url.origin && asset.pathname.startsWith('/_next/static/')).map(asset => asset.href))]
  let done = 1, cursor = 0
  const total = assets.length + 1
  onProgress?.(done,total)
  await Promise.all(Array.from({length:Math.min(4,assets.length)},async()=>{
    while(cursor < assets.length){
      const asset = assets[cursor++]
      const result = await fetch(asset,{signal:AbortSignal.timeout(15000)})
      if(!result.ok)throw new Error('Update asset unavailable')
      await result.arrayBuffer()
      onProgress?.(++done,total)
    }
  }))
  if ('serviceWorker' in navigator) {
    const registration = await navigator.serviceWorker.getRegistration().catch(() => undefined)
    await registration?.update().catch(() => undefined)
  }
  window.location.replace(url.href)
}

const native = process.env.NEXT_PUBLIC_DESKTOP === '1'
const build = process.env.NEXT_PUBLIC_APP_VERSION
const nativeVersion = process.env.NEXT_PUBLIC_NATIVE_VERSION
const installedVersion = native ? nativeVersion : CURRENT_RELEASE
const installedHistory: AppUpdate = { build: build || 'local', releases: APP_RELEASES, latest: APP_RELEASES[0] }

type CheckStatus = 'idle' | 'checking' | 'latest' | 'available' | 'unknown' | 'error' | 'offline'
function useVersionCheck() {
  const [status, setStatus] = useState<CheckStatus>('idle')
  const request = useRef<AbortController | null>(null)
  const check = useCallback(async () => {
    request.current?.abort()
    if (!navigator.onLine) {
      request.current = null
      setStatus('offline')
      return
    }
    const controller = new AbortController()
    request.current = controller
    const timeout = window.setTimeout(() => controller.abort('timeout'), 10000)
    const { signal } = controller
    setStatus('checking')
    try {
      if (native) {
        const result = await checkNativeUpdate(nativeVersion ?? '', signal)
        if (!controller.signal.aborted) setStatus(result)
      } else {
        const info = await checkAppUpdate(signal)
        if (controller.signal.aborted) return
        setStatus(appUpdateStatus(info, build))
      }
    } catch {
      if (request.current === controller && (!signal.aborted || signal.reason === 'timeout')) setStatus(navigator.onLine ? 'error' : 'offline')
    } finally { window.clearTimeout(timeout) }
  }, [])
  useEffect(() => {
    void check()
    window.addEventListener('online', check)
    window.addEventListener('offline', check)
    return () => {
      request.current?.abort()
      request.current = null
      window.removeEventListener('online', check)
      window.removeEventListener('offline', check)
    }
  }, [check])
  return { status, check }
}

export default function UpdateFooter({ children, historyOpen, onHistoryOpenChange }: {
  children: React.ReactNode
  historyOpen: boolean
  onHistoryOpenChange: (open: boolean) => void
}) {
  const { status, check } = useVersionCheck()
  const [refreshing, setRefreshing] = useState(false)
  const [refreshFailed, setRefreshFailed] = useState(false)
  const [manual, setManual] = useState(false)
  const historyButton = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!manual || status === 'checking') return
    const timer = window.setTimeout(() => setManual(false), 4000)
    return () => window.clearTimeout(timer)
  }, [manual, status])

  const refresh = async () => {
    setRefreshing(true)
    setRefreshFailed(false)
    try { await refreshApplication() }
    catch { setRefreshing(false); setRefreshFailed(true) }
  }
  const checking = status === 'checking'
  return <footer className="drawer-version-footer">
    {status === 'available' && <div className="drawer-update-notice">
      <ArrowUpToLine size={18} aria-hidden="true" />
      <strong>{t('about.updateReady')}</strong>
      {native ? <a href={NATIVE_RELEASES} target="_blank" rel="noreferrer">{t('about.installers')}</a> :
        <button type="button" disabled={refreshing} onClick={() => void refresh()}>{t(refreshing ? 'ui.15f33a75a4' : 'ui.72eadf7b16')}</button>}
    </div>}
    {children}
    <div className="drawer-version-meta">
      <span className="drawer-installed-version" dir="auto">{t('about.version', { version: installedVersion ?? t('about.unknownVersion') })}</span>
      <button ref={historyButton} className="drawer-history-button" type="button" title={t('ui.3a0967fbbe')} onClick={() => onHistoryOpenChange(true)}>
        <History size={16} aria-hidden="true" /><span>{t('ui.3a0967fbbe')}</span>
      </button>
      <button type="button" className="icon-btn" disabled={checking || refreshing} aria-busy={checking}
        title={t('ui.20b05bf19a')} aria-label={t('ui.20b05bf19a')}
        onClick={() => { setRefreshFailed(false); setManual(true); void check() }}>
        <RefreshCw size={16} className={checking ? 'animate-spin' : ''} aria-hidden="true" />
      </button>
    </div>
    <p role="status" className="drawer-update-status">{refreshFailed ? t('ui.3da752b258') :
      manual && status === 'error' ? t('ui.3da752b258') :
      manual && status === 'offline' ? t('about.updateOffline') :
      manual && status === 'unknown' ? t('about.updateUnknown') :
      manual && status === 'latest' ? t('ui.e7ae3ec09b') : ''}</p>
    <ReleaseNotesDialog open={historyOpen} onOpenChange={open => {
      onHistoryOpenChange(open)
      if (!open) requestAnimationFrame(() => historyButton.current?.focus())
    }} update={installedHistory} history />
  </footer>
}
