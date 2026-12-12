'use client'
import { safeUrl, safeWebsiteUrl } from '@/lib/safeUrl'
import { T, L } from '@/lib/i18n/LanguageProvider'

import React, { useState, useEffect, useRef, useCallback } from 'react'
import { SponsorGridContent, Sponsor, SponsorLocation, ConcertSponsorBlock } from '@/types/page'
import Lightbox from '@/components/Lightbox'
import { useTheme } from '@/lib/ThemeProvider'
import { usePageLoad } from '@/lib/AppLoadingContext'

// Link zur Karte: ein eingetragener Maps-Link hat Vorrang. Sonst wird die Adresse automatisch verlinkt,
// aber nur wenn sie vollständig aussieht (Straße mit Hausnummer und 5-stellige PLZ), damit keine
// halben Angaben auf einer falschen Karte landen.
export function mapsHref(address?: string, mapUrl?: string): string | null {
  if (mapUrl?.trim()) return safeUrl(mapUrl) ?? null
  const a = (address ?? '').replace(/\s+/g, ' ').trim()
  if (!/\b\d{5}\b/.test(a) || !/[A-Za-z\u00C0-\u00FF]\.?\s*\d+\s*[a-zA-Z]?\b/.test(a)) return null
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(a)}`
}

export function sponsorAnchor(name: string): string {
  return 'sponsor-' + name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
}

/** Sichtbar bis einschliesslich Stichtag (dd.MM.yyyy); ohne oder mit ungueltigem Datum immer. */
export function concertVisible(until: string | undefined, now = new Date()): boolean {
  const m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec((until ?? '').trim())
  if (!m) return true
  return now.getTime() < new Date(+m[3], +m[2] - 1, +m[1] + 1).getTime()
}

function ConcertBlock({ concert, sponsors }: { concert: ConcertSponsorBlock; sponsors: Sponsor[] }) {
  const byName = new Map(sponsors.map(s => [s.name, s]))
  const tiles = concert.items
    .filter(i => i.name.trim() && (i.own || byName.has(i.name)))
    .map(i => ({ ...i, image: i.imageUrl || byName.get(i.name)?.imageUrl, site: i.own ? safeWebsiteUrl(i.website ?? '') : null }))
  if (tiles.length === 0) return null
  const tileCls = 'flex h-28 items-center justify-center overflow-hidden rounded-xl border border-gray-200 bg-white p-3 transition hover:-translate-y-0.5 hover:shadow-lg'
  return (
    <div className="mb-14 rounded-2xl border border-green-500/40 bg-green-500/5 p-6 sm:p-8">
      <div className="mb-6 text-center">
        <p className="text-xs font-bold uppercase tracking-widest text-green-600 dark:text-green-400"><T value={"Wir sagen Danke!"} /></p>
        {concert.title && <h3 className="mt-2 text-2xl sm:text-3xl font-extrabold text-gray-900 dark:text-white"><T value={concert.title} /></h3>}
        {concert.subtitle && <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{concert.subtitle}</p>}
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {tiles.map(t => {
          const inner = t.image
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={t.image} alt={t.name} className="max-h-full max-w-full object-contain" />
            : <span className="text-center text-sm font-bold text-slate-900">{t.name}</span>
          if (!t.own) return <a key={t.name} href={`#${sponsorAnchor(t.name)}`} title={t.name} className={tileCls}>{inner}</a>
          return t.site
            ? <a key={t.name} href={t.site} target="_blank" rel="noopener noreferrer" title={t.name} className={tileCls}>{inner}</a>
            : <div key={t.name} title={t.name} className={tileCls}>{inner}</div>
        })}
      </div>
    </div>
  )
}

function MapPin() {
  return (
    <svg className="h-3.5 w-3.5 shrink-0 text-green-500" viewBox="0 0 24 24" fill="currentColor">
      <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5c-1.38 0-2.5-1.12-2.5-2.5S10.62 6.5 12 6.5s2.5 1.12 2.5 2.5S13.38 11.5 12 11.5z"/>
    </svg>
  )
}

function ExternalLink({ href }: { href: string }) {
  const url = safeWebsiteUrl(href)
  if (!url) return <span className="text-xs break-all text-gray-400">{href}</span>
  return (
    <a href={url} target="_blank" rel="noopener noreferrer"
      className="inline-flex items-center gap-1 text-green-400 hover:text-green-300 transition text-xs break-all">
      <svg className="h-3 w-3 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
      </svg>
      {href.replace(/^https?:\/\//, '')}
    </a>
  )
}

function LocationRow({ loc, isDarkTheme }: { loc: SponsorLocation; isDarkTheme: boolean }) {
  const rowBg  = isDarkTheme ? 'bg-slate-800/60 text-gray-300' : 'bg-gray-100 text-gray-600'
  const nameCl = isDarkTheme ? 'text-white' : 'text-gray-900'
  const phoneCl = isDarkTheme ? 'text-gray-400' : 'text-gray-500'
  return (
    <div className={`mt-2 rounded-lg px-3 py-2 text-xs ${rowBg}`}>
      {loc.name && <p className={`font-semibold mb-0.5 ${nameCl}`}>{loc.name}</p>}
      {mapsHref(loc.address, loc.mapUrl) ? (
        <a href={mapsHref(loc.address, loc.mapUrl)!} target="_blank" rel="noopener noreferrer"
          className="inline-flex items-center gap-1 hover:text-green-400 transition leading-snug">
          <MapPin />{loc.address}
        </a>
      ) : (
        <p className="flex items-start gap-1 leading-snug"><MapPin />{loc.address}</p>
      )}
      {loc.phone && <p className={`mt-0.5 ${phoneCl}`}>📞 {loc.phone}</p>}
    </div>
  )
}

function SponsorImage({ src, alt, isDarkTheme, onClick, onLoaded }: {
  src: string; alt: string; isDarkTheme: boolean; onClick?: () => void; onLoaded?: () => void
}) {
  const [loaded, setLoaded] = useState(false)
  const imgRef = useRef<HTMLImageElement>(null)
  const reportedRef = useRef(false)

  const markLoaded = useCallback(() => {
    setLoaded(true)
    if (!reportedRef.current) {
      reportedRef.current = true
      onLoaded?.()
    }
  }, [onLoaded])

  // Gecachte Bilder feuern kein onLoad - direkt nach Mount prüfen
  useEffect(() => {
    if (imgRef.current?.complete) markLoaded()
  }, [markLoaded])

  return (
    <div
      className={`relative w-full cursor-zoom-in overflow-hidden ${isDarkTheme ? 'bg-slate-900' : 'bg-gray-50'}`}
      style={{ paddingBottom: '52%' }}
      onClick={onClick}
    >
      {!loaded && (
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="absolute inset-0 animate-pulse bg-gray-200 dark:bg-slate-800" />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <L as="img" src="/assets/logo.svg" alt="" className="relative h-8 w-8 animate-spin-slow brightness-0 opacity-20 dark:invert" />
        </div>
      )}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <L as="img"
        ref={imgRef}
        src={src}
        alt={alt}
        loading="eager"
        onLoad={markLoaded}
        onError={markLoaded}
        className={`absolute inset-0 h-full w-full object-contain p-4 hover:scale-105 transition-all duration-500 ${loaded ? 'opacity-100' : 'opacity-0'}`}
      />
    </div>
  )
}

function SponsorCardExpanded({ sponsor, onImage, isDarkTheme, onLoaded }: {
  sponsor: Sponsor
  onImage?: (src: string, alt: string) => void
  isDarkTheme: boolean
  onLoaded?: () => void
}) {
  const hasLocations = sponsor.locations && sponsor.locations.length > 0
  const cardBg    = isDarkTheme ? 'border-green-500/30 bg-slate-800/50' : 'border-green-400/50 bg-white shadow-lg'
  const headingCl = isDarkTheme ? 'text-white' : 'text-gray-900'
  const phoneCl   = isDarkTheme ? 'text-gray-400 hover:text-white' : 'text-gray-500 hover:text-gray-800'
  const addrCl    = isDarkTheme ? 'text-gray-500 border-white/5' : 'text-gray-400 border-gray-200'

  return (
    <div className={`flex flex-col rounded-2xl border overflow-hidden ${cardBg} h-full`}>
      {/* Image */}
      {sponsor.imageUrl && (
        <SponsorImage
          src={sponsor.imageUrl}
          alt={sponsor.name}
          isDarkTheme={isDarkTheme}
          onClick={() => onImage?.(sponsor.imageUrl!, sponsor.name)}
          onLoaded={onLoaded}
        />
      )}

      {/* Header */}
      <div className="flex items-center gap-3 px-5 pt-4 pb-2 text-left">
        <h3 className={`flex-1 text-base font-bold leading-snug ${headingCl}`}>{sponsor.name}</h3>
      </div>

       {/* Details */}
      <div className="flex flex-col gap-2 px-5 pb-5 pt-1">
         {sponsor.person && <p className="text-sm text-green-400 font-medium">{sponsor.person}</p>}
         <div className="mt-auto pt-2 flex flex-col gap-1">
          {sponsor.website && <ExternalLink href={sponsor.website} />}
          {sponsor.phone && (
            <a href={`tel:${sponsor.phone.replace(/\s/g, '')}`} className={`text-xs transition ${phoneCl}`}>
              📞 {sponsor.phone}
            </a>
          )}
          {sponsor.mobile && (
            <a href={`tel:${sponsor.mobile.replace(/\s/g, '')}`} className={`text-xs transition ${phoneCl}`}>
              📱 {sponsor.mobile}
            </a>
          )}
          {sponsor.email && (
            <a href={`mailto:${sponsor.email}`} className={`text-xs transition ${phoneCl} hover:text-green-400 break-all`}>
              ✉ {sponsor.email}
            </a>
          )}
        </div>
        {!hasLocations && sponsor.address && (
          <p className={`flex items-start gap-1 text-xs leading-snug border-t pt-2 mt-1 ${addrCl}`}>
            {mapsHref(sponsor.address, sponsor.mapUrl) ? (
              <a href={mapsHref(sponsor.address, sponsor.mapUrl)!} target="_blank" rel="noopener noreferrer"
                className="inline-flex items-start gap-1 hover:text-green-400 transition">
                <MapPin />{sponsor.address}
              </a>
            ) : (
              <><MapPin />{sponsor.address}</>
            )}
          </p>
        )}
        {hasLocations && (
          <div className={`flex flex-col gap-1 border-t pt-2 mt-1 ${isDarkTheme ? 'border-white/5' : 'border-gray-200'}`}>
            {sponsor.locations!.map((loc, i) => <LocationRow key={i} loc={loc} isDarkTheme={isDarkTheme} />)}
          </div>
        )}
      </div>
    </div>
  )
}

export default function SponsorGridSection({ content }: { content: SponsorGridContent }) {
  const [lightbox, setLightbox] = useState<{ src: string; alt: string } | null>(null)
  const { theme } = useTheme()
  const isDarkTheme = theme === 'dark'
  const sponsorsDone = usePageLoad('sponsor-images')

  // Suchtreffer führen per #sponsor-… direkt zur Karte: hinscrollen und kurz hervorheben
  useEffect(() => {
    const go = () => {
      const hash = decodeURIComponent(window.location.hash.slice(1))
      if (!hash.startsWith('sponsor-')) return
      const cls = ['ring-2', 'ring-green-500', 'ring-offset-2', 'rounded-2xl']
      const tryScroll = (left: number) => {
        const el = document.getElementById(hash)
        if (!el) { if (left > 0) setTimeout(() => tryScroll(left - 1), 200); return }
        el.scrollIntoView({ behavior: 'smooth', block: 'center' })
        el.classList.add(...cls)
        setTimeout(() => el.classList.remove(...cls), 2500)
      }
      setTimeout(() => tryScroll(10), 350)
    }
    go()
    window.addEventListener('hashchange', go)
    return () => window.removeEventListener('hashchange', go)
  }, [])

  // Sponsoren alphabetisch nach Namen sortieren
  const sponsors = [...(content.sponsors ?? [])].sort((a, b) => a.name.localeCompare(b.name))
  const imageCount = sponsors.filter(s => s.imageUrl).length
  const loadedCountRef = useRef(0)
  const pageReleasedRef = useRef(false)

  const handleImageLoaded = useCallback(() => {
    loadedCountRef.current += 1
    if (loadedCountRef.current >= imageCount && !pageReleasedRef.current) {
      pageReleasedRef.current = true
      sponsorsDone()
    }
  }, [imageCount, sponsorsDone])

  // Keine Bilder vorhanden → sofort freigeben
  useEffect(() => {
    if (imageCount === 0 && !pageReleasedRef.current) {
      pageReleasedRef.current = true
      sponsorsDone()
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <section className="bg-gray-50 dark:bg-slate-950 py-24">
      <div className="mx-auto max-w-7xl px-6">

        {/* Header */}
        <div className="mb-10">
          {content.heading && (
            <div className="mb-4">
              <div className="mb-3 flex items-center gap-3">
                <span className="h-0.5 w-10 bg-green-500 rounded-full" />
                <span className="text-xs font-bold uppercase tracking-widest text-green-600 dark:text-green-400"><T value={"Unsere Sponsoren"} /></span>
              </div>
              <h2 className="text-4xl font-bold text-gray-900 dark:text-white"><T value={content.heading} /></h2>
            </div>
          )}
          {content.intro && (
            <p className="mt-4 text-base leading-relaxed text-gray-500 dark:text-gray-400 max-w-2xl">{content.intro}</p>
          )}
        </div>


        {content.concert && concertVisible(content.concert.visibleUntil) && (
          <ConcertBlock concert={content.concert} sponsors={sponsors} />
        )}

        {/* List */}
        {sponsors.length === 0 && (
          <p className="text-gray-500 italic"><T value={"Keine Sponsoren eingetragen."} /></p>
        )}

        <div className="columns-1 md:columns-3 gap-8 space-y-8">
          {sponsors.map((sponsor, index) => (
            <div
              key={index}
              id={sponsorAnchor(sponsor.name)}
              className="break-inside-avoid scroll-mt-28 transition-shadow opacity-0 animate-[fadeInUp_0.4s_ease-out_forwards]"
              style={{ animationDelay: `${index * 60}ms` }}
            >
              <SponsorCardExpanded
                sponsor={sponsor}
                onImage={(src, alt) => setLightbox({ src, alt })}
                isDarkTheme={isDarkTheme}
                onLoaded={handleImageLoaded}
              />
            </div>
          ))}
        </div>

        {/* Danksagung */}
        <div className={`mt-16 rounded-2xl border p-8 text-center ${isDarkTheme
          ? 'border-green-500/20 bg-green-950/20'
          : 'border-green-200 bg-green-50'}`}>
          <p className={`text-lg font-semibold ${isDarkTheme ? 'text-green-300' : 'text-green-700'}`}><T value={" 💚 Herzlichen Dank an alle unsere Sponsoren! "} /></p>
          <p className={`mt-2 text-sm ${isDarkTheme ? 'text-gray-400' : 'text-gray-600'}`}><T value={" Durch eure Unterstützung ermöglichen wir Kindern und Jugendlichen unvergessliche Erlebnisse. "} /></p>
        </div>

      </div>

      {lightbox && <Lightbox src={lightbox.src} alt={lightbox.alt} onClose={() => setLightbox(null)} />}
    </section>
  )
}
