'use client'

import { useRef, useState } from 'react'
import { ArrowUpRight, BookOpen, Braces, Heart, Network, Search, Share2 } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { STARTUP_TRANSLATION_EMPHASIS, STARTUP_VERSE, STARTUP_VERSE_TRANSLATION } from '@/lib/branding'
import { t, uiDirection } from '@/lib/i18n'

function emphasize(text: string, phrases: readonly string[]) {
  return text.split(new RegExp(`(${phrases.join('|')})`, 'u')).map((part, index) =>
    phrases.includes(part) ? <strong key={index}>{part}</strong> : part
  )
}

const website = 'https://mobarak.app'
const repository = 'https://github.com/MohsenIT/mobarak'
const perks = [
  { Icon: BookOpen, label: 'about.reading' },
  { Icon: Search, label: 'about.understanding' },
  { Icon: Network, label: 'about.connections' },
]
const verseEnd = STARTUP_VERSE.lastIndexOf(' ')

export default function AboutMobarak() {
  const [action, setAction] = useState<'share' | 'develop' | 'support' | null>(null)
  const actionButton = useRef<HTMLButtonElement | null>(null)
  function openAction(event: React.MouseEvent<HTMLButtonElement>, next: 'share' | 'develop' | 'support') {
    actionButton.current = event.currentTarget
    setAction(next)
  }
  return <>
    <div className="drawer-detail-scroll nice-scroll">
      <div className="about-mobarak">
        <div className="about-ornament" aria-hidden="true" />
        <img src="/icons/logo-5-192.png" width="56" height="56" alt="" />
        <h3>{t('about.brand')}</h3>
        <p className="about-subtitle">{t('about.subtitle')}</p>
        <ul className="about-perks">
          {perks.map(({ Icon, label }) => <li key={label}><Icon size={22} aria-hidden="true" />{t(label)}</li>)}
        </ul>
        <p className="about-caption about-why">{t('about.why')}</p>
        <p className="about-insight">{t('about.insight')}</p>
        <div className="about-meaning">
          <p className="about-verse font-quran" lang="ar" dir="rtl">
            {emphasize(STARTUP_VERSE.slice(0, verseEnd), ['مُبَارَكٌ', 'لِيَدَّبَّرُوا', 'وَلِيَتَذَكَّرَ'])}{' '}
            <span className="about-verse-ending">{STARTUP_VERSE.slice(verseEnd + 1)}{' '}
              <span className="about-reference">({t('about.reference')})</span>
            </span>
          </p>
          <p className="about-translation" lang="fa" dir="rtl">{emphasize(STARTUP_VERSE_TRANSLATION, STARTUP_TRANSLATION_EMPHASIS)}</p>
        </div>
      </div>
    </div>
    <footer className="about-footer nice-scroll">
      <p className="about-footer-title">{t('about.join')}</p>
      <p className="about-caption">{t('about.projectIdentity')}</p>
      <div className="about-links">
        <button type="button" className="chip" onClick={event => openAction(event, 'share')}><Share2 size={17} aria-hidden="true" />{t('about.share')}</button>
        <button type="button" className="chip" onClick={event => openAction(event, 'develop')}><Braces size={17} aria-hidden="true" />{t('about.develop')}</button>
      </div>
      <button type="button" className="about-support" onClick={event => openAction(event, 'support')}>
        <Heart size={18} aria-hidden="true" />{t('about.support')}
      </button>
      <a className="about-site" href={website} target="_blank" rel="noreferrer"><bdi>mobarak.app</bdi><ArrowUpRight size={12} aria-hidden="true" /></a>
    </footer>
    <Dialog open={action !== null} onOpenChange={open => { if (!open) setAction(null) }}>
      <DialogContent className="about-action-dialog" dir={uiDirection()} showCloseButton={false}
        onCloseAutoFocus={event => { event.preventDefault(); actionButton.current?.focus() }}>
        <DialogTitle>{t(action === 'share' ? 'about.shareTitle' : action === 'develop' ? 'about.develop' : 'about.support')}</DialogTitle>
        <DialogDescription>{t(action === 'share' ? 'about.shareDetail' : action === 'develop' ? 'about.developDetail' : 'about.supportPending')}</DialogDescription>
        {action === 'share' && <a className="chip about-dialog-link" href={website} target="_blank" rel="noreferrer"><bdi>{website}</bdi></a>}
        {action === 'develop' && <a className="chip about-dialog-link" href={repository} target="_blank" rel="noreferrer">GitHub</a>}
        <button type="button" className="about-support" onClick={() => setAction(null)}>{t('ui.313cbecb4d')}</button>
      </DialogContent>
    </Dialog>
  </>
}
