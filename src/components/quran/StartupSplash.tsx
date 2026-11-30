import {t} from '@/lib/i18n'
import { BISMILLAH, APP_NAME, STARTUP_VERSE, STARTUP_VERSE_REFERENCE, STARTUP_VERSE_TRANSLATION, STARTUP_TRANSLATION_EMPHASIS } from '@/lib/branding'

export function retryStartup() {
  const url = new URL(window.location.href)
  url.searchParams.set('_startupRetry', Date.now().toString())
  window.location.replace(url.href)
}

export default function StartupSplash({ leaving = false, failed, fontsReady, onHoldChange }: { leaving?: boolean; failed: boolean; fontsReady: boolean; onHoldChange: (held: boolean) => void }) {
  return <div className={`startup-splash${fontsReady ? ' startup-fonts-ready' : ''}${leaving ? ' startup-leaving' : ''}`} onPointerDown={event => {
      if (!event.isPrimary || event.button !== 0) return
      event.currentTarget.setPointerCapture(event.pointerId)
      onHoldChange(true)
    }}
    onPointerUp={() => onHoldChange(false)} onPointerCancel={() => onHoldChange(false)}
    onLostPointerCapture={event => { if (event.target === event.currentTarget) onHoldChange(false) }} onContextMenu={event => event.preventDefault()}
    role="status" aria-label={t("ui.fb98ee85b5",{p0:(APP_NAME)})}>
    <p className="startup-bism font-quran" lang="ar">{BISMILLAH}</p>
    <img draggable={false} className="startup-logo" src="/icons/app-logo-v3-maskable-512.png" width="512" height="512" alt="" />
    <h1>{APP_NAME}</h1>
    {failed && <div className="startup-error">
      <p>{t('ui.972165231e')}</p>
      <button type="button" className="chip" onPointerDown={event => event.stopPropagation()} onClick={retryStartup}>{t('ui.34bee90de8')}</button>
    </div>}
    <div className="startup-caption">
      <p className="startup-verse font-quran" lang="ar">{STARTUP_VERSE.split(' ').map((word, index) => <span key={index}>{index > 0 && ' '}{[t("ui.e206d8aff1"), t("ui.97e75c59c4"), t("ui.aaf6bc3cb7")].includes(word) ? <strong>{word}</strong> : word}</span>)}</p>
      <p className="startup-translation" lang="fa">{STARTUP_VERSE_TRANSLATION.split(/(مبارک|تدبر کنند|متذکر شوند)/g).map((part, i) => STARTUP_TRANSLATION_EMPHASIS.includes(part) ? <strong key={i}>{part}</strong> : part)}</p>
      <span className="chip" title={t("ui.597315d126")}>{STARTUP_VERSE_REFERENCE}</span>
    </div>
  </div>
}
