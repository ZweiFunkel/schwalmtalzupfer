'use client'
import ArrowRight from '@/components/ArrowRight'
import { T } from '@/lib/i18n/LanguageProvider'
import React, { useEffect, useState } from 'react'

export interface ConcertSlide { name: string; image?: string; link?: string | null; linkLabel?: string }

const SLIDE_MS = 5000
const white = { color: '#fff' }

/** Laeuft wie das Sponsoren-Video: erst das Deckblatt, dann ein Logo nach dem anderen. */
export default function ConcertSlideshow({ title, subtitle, cover, slides }: {
  title?: string; subtitle?: string; cover?: string; slides: ConcertSlide[]
}) {
  const total = slides.length + 1
  const [index, setIndex] = useState(0)
  const [playing, setPlaying] = useState(true)
  const [big, setBig] = useState(false)
  const current = index % total
  const slide = current > 0 ? slides[current - 1] : null

  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) setPlaying(false)
  }, [])

  useEffect(() => {
    if (!playing) return
    const t = setTimeout(() => setIndex(i => (i + 1) % total), SLIDE_MS)
    return () => clearTimeout(t)
  }, [playing, current, total])

  useEffect(() => {
    if (!big) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setBig(false)
      if (e.key === 'ArrowLeft') setIndex(i => (i - 1 + total) % total)
      if (e.key === 'ArrowRight') setIndex(i => (i + 1) % total)
    }
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', onKey)
    return () => { document.body.style.overflow = overflow; window.removeEventListener('keydown', onKey) }
  }, [big, total])

  const step = (d: number) => setIndex(i => (i + d + total) % total)
  const btn = `flex h-10 w-10 items-center justify-center rounded-full border transition hover:border-green-500 hover:text-green-500 ${big
    ? 'border-white/25 text-gray-100' : 'border-gray-300 dark:border-white/15 text-gray-600 dark:text-gray-300'}`
  const layer = (on: boolean) => `absolute inset-0 flex items-center justify-center transition-opacity duration-700 ${on ? 'opacity-100' : 'opacity-0'}`

  return (
    <div
      role={big ? 'dialog' : undefined} aria-modal={big || undefined}
      className={big ? 'fixed inset-0 z-[100] flex flex-col items-center justify-center bg-black/95 p-3 sm:p-6' : 'mx-auto mb-14 max-w-3xl'}
    >
      {!big && title && <h3 className="mb-1 text-center text-2xl font-extrabold text-gray-900 dark:text-white"><T value={title} /></h3>}
      {!big && subtitle && <p className="mb-4 text-center text-sm text-gray-500 dark:text-gray-400">{subtitle}</p>}

      <div
        className={`relative aspect-video overflow-hidden rounded-2xl bg-white shadow-lg ${big ? '' : 'w-full cursor-zoom-in border border-gray-200 dark:border-white/10'}`}
        style={big ? { width: 'min(100%, calc((100vh - 9rem) * 16 / 9))' } : undefined}
        onClick={() => { if (!big) setBig(true) }}
      >
        <div className={`${layer(current === 0)} ${cover ? '' : 'flex-col gap-3 bg-[#a3181d] p-4 text-center'}`} aria-hidden={current !== 0}>
          {cover
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={cover} alt="Wir sagen Danke!" className="h-full w-full object-cover" />
            : <p className="text-2xl sm:text-5xl font-extrabold" style={white}><T value={"Wir sagen Danke!"} /></p>}
        </div>
        {slides.map((s, i) => (
          <div key={s.name} className={`${layer(current === i + 1)} p-6 sm:p-12`} aria-hidden={current !== i + 1}>
            {s.image
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={s.image} alt={s.name} className="h-full w-full object-contain" />
              : <span className="text-center text-3xl sm:text-5xl font-extrabold text-slate-900">{s.name}</span>}
          </div>
        ))}
      </div>

      {/* Feste Hoehe, damit beim Folienwechsel nichts springt */}
      <div className="mt-3 flex h-10 items-center justify-center">
        {slide?.link && (
          <a href={slide.link} target={slide.link.startsWith('tel:') ? undefined : '_blank'} rel="noopener noreferrer"
            className="rounded-full bg-green-600 px-5 py-2 text-sm font-semibold hover:bg-green-500 transition" style={white}>
            <T value={slide.linkLabel ?? 'Zur Webseite'} /><ArrowRight />
          </a>
        )}
      </div>

      <div className="mt-2 flex items-center justify-center gap-3">
        <button type="button" onClick={() => step(-1)} aria-label="Zurück" className={btn}>‹</button>
        <button type="button" onClick={() => setPlaying(p => !p)} aria-label={playing ? 'Pause' : 'Abspielen'} className={btn}>{playing ? '❚❚' : '▶'}</button>
        <button type="button" onClick={() => step(1)} aria-label="Weiter" className={btn}>›</button>
        <span className={`min-w-14 text-center text-xs tabular-nums ${big ? 'text-gray-300' : 'text-gray-500 dark:text-gray-400'}`}>{current + 1} / {total}</span>
        <button type="button" onClick={() => setBig(b => !b)} aria-label={big ? 'Verkleinern' : 'Vergrößern'} title={big ? 'Verkleinern' : 'Vergrößern'} className={btn}>{big ? '✕' : '⛶'}</button>
      </div>
    </div>
  )
}
