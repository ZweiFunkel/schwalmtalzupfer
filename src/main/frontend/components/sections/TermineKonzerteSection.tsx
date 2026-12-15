'use client'
import ArrowRight from '@/components/ArrowRight'
import { safeUrl } from '@/lib/safeUrl'
import { T } from '@/lib/i18n/LanguageProvider'
import React, { useEffect, useState } from 'react'
import Link from 'next/link'
import { terminAnchor } from '@/components/sections/TermineListSection'
import { getApiBase } from '@/lib/api'
import { TermineKonzerteContent, Termin } from '@/types/page'
import { useMeldungen, getMeldungById } from '@/lib/useMeldungen'
import { MeldungModal } from '@/components/AnnouncementBanner'

const API_BASE = getApiBase()

function isArchived(archivedAfter?: string): boolean {
  if (!archivedAfter) return false
  const parts = archivedAfter.split('.')
  if (parts.length !== 3) return false
  return new Date(+parts[2], +parts[1] - 1, +parts[0]) < new Date()
}

/** Parses dd.MM.yyyy or ranges like "dd.MM.yyyy - dd.MM.yyyy" - always uses start date */
function parseDate(d: string): Date {
  const start = d.replace(/(–|-)[\s\S]*/g, '').trim()
  const p = start.split('.')
  if (p.length === 3) return new Date(+p[2], +p[1] - 1, +p[0])
  return new Date(d)
}

function formatDate(d: string) {
  try {
    const start = d.replace(/(–|-)[\s\S]*/g, '').trim()
    const p = start.split('.')
    if (p.length === 3) {
      const month = new Date(+p[2], +p[1] - 1, +p[0]).toLocaleString('de-DE', { month: 'long' })
      return `${parseInt(p[0])}. ${month} ${p[2]}`
    }
    return d
  } catch { return d }
}

function DaysUntil({ date }: { date: string }) {
  const target = parseDate(date)
  const today = new Date(); today.setHours(0, 0, 0, 0)
  const diff = Math.ceil((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24))
  if (diff === 0) return <span className="font-semibold text-green-500"><T value={"Heute!"} /></span>
  if (diff === 1) return <span className="text-amber-500 font-medium"><T value={"Morgen"} /></span>
  if (diff < 0) return null
  return <span className="text-gray-400"><T value={"in "} />{diff}<T value={" Tagen"} /></span>
}

export default function TermineKonzerteSection({ content }: { content: TermineKonzerteContent }) {
  const [termine, setTermine] = useState<Termin[]>([])
  const [loading, setLoading] = useState(true)
  const [activeMeldungId, setActiveMeldungId] = useState<string | null>(null)
  const meldungen = useMeldungen()

  useEffect(() => {
    fetch(`${API_BASE}/api/termine/konzerte`)
      .then(r => r.ok ? r.json() : [])
      .then((data: Termin[]) => {
        const today = new Date(); today.setHours(0, 0, 0, 0)
        const upcoming = data
          .filter(t => parseDate(t.date) >= today && !isArchived(t.archivedAfter))
          .sort((a, b) => parseDate(a.date).getTime() - parseDate(b.date).getTime())
        setTermine(upcoming.slice(0, content.maxItems ?? 6))
      })
      .catch(() => setTermine([]))
      .finally(() => setLoading(false))
  }, [content.maxItems])

  const activeMeldung = activeMeldungId ? getMeldungById(meldungen, activeMeldungId) : undefined

  return (
    <section className="bg-white dark:bg-slate-950 py-24">
      <div className="mx-auto max-w-7xl px-6">

        <div className="mb-12">
          <div className="mb-3 flex items-center gap-3">
            <span className="h-0.5 w-10 bg-green-500 rounded-full" />
            <span className="text-xs font-bold uppercase tracking-widest text-green-600 dark:text-green-400"><T value={"Konzerte"} /></span>
          </div>
          <h2 className="text-4xl font-bold text-gray-900 dark:text-white">
            <T value={content.heading ?? 'Konzerte'} />
          </h2>
        </div>

        {loading && (
          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map(i => (
              <div key={i} className="animate-pulse rounded-2xl bg-gray-200 dark:bg-slate-800 h-52" />
            ))}
          </div>
        )}

        {!loading && termine.length === 0 && (
          <div className="flex items-center gap-4 rounded-2xl border border-gray-200 dark:border-white/10 bg-gray-50 dark:bg-slate-800/40 px-6 py-5">
            <span className="text-3xl opacity-40">🎵</span>
            <p className="text-gray-500 dark:text-gray-400"><T value={"Derzeit sind keine Konzerte geplant."} /></p>
          </div>
        )}

        {!loading && termine.length > 0 && (
          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {termine.map((t, i) => {
              const cancelled = t.cancelled === true
              const linkedMeldung = getMeldungById(meldungen, t.meldungId)

              return (
                <div key={i} className={`group relative flex flex-col overflow-hidden rounded-2xl border transition ${
                  cancelled
                    ? 'border-red-300/40 dark:border-red-800/40 opacity-75'
                    : 'border-gray-200 dark:border-white/10 bg-white dark:bg-white/5 backdrop-blur-sm hover:-translate-y-1 hover:border-green-500/40 hover:shadow-lg'
                }`}>

                  {/* Abgesagt-Ribbon */}
                  {cancelled && (
                    <div className="absolute inset-0 pointer-events-none overflow-hidden rounded-2xl z-10">
                      <div className="absolute -top-1 -right-1 w-28 h-28">
                        <div className="absolute top-7 right-[-28px] w-40 py-1.5 bg-red-500 text-white text-xs font-bold text-center tracking-widest rotate-45 shadow-md"><T value={" ABGESAGT "} /></div>
                      </div>
                    </div>
                  )}

                  {/* Top accent */}
                  {!cancelled && <div className="h-1.5 w-full bg-gradient-to-r from-green-500 to-emerald-400" />}
                  {cancelled && <div className="h-1.5 w-full bg-red-400/60" />}

                  <div className={`flex flex-1 flex-col p-6 ${cancelled ? '' : ''}`}>
                    {/* Date badge */}
                    <div className={`mb-4 inline-flex self-start items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold uppercase tracking-wider text-white shadow ${
                      cancelled ? 'bg-gray-400 dark:bg-gray-600' : 'bg-green-500'
                    }`}>
                      📅 {formatDate(t.date)}
                    </div>

                    <h3 className={`mb-2 text-lg font-bold leading-snug ${
                      cancelled
                        ? 'line-through text-gray-400 dark:text-gray-500'
                        : 'text-gray-900 dark:text-white'
                    }`}><T value={t.title} /></h3>

                    {/* Absagegrund */}
                    {cancelled && t.cancellationNote && (
                      <p className="mb-2 text-sm text-red-500 dark:text-red-400"><T value={t.cancellationNote} /></p>
                    )}

                    {!cancelled && (
                      <div className="flex flex-col gap-1.5 text-sm text-gray-500 dark:text-gray-400">
                        {t.location && t.location !== '-' && (
                          t.mapUrl
                            ? <a href={safeUrl(t.mapUrl)} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 text-blue-500 hover:text-blue-400 transition">
                                📍 <T value={t.location} />
                              </a>
                            : <span className="flex items-center gap-1.5">📍 <T value={t.location} /></span>
                        )}
                        {t.time && <span className="flex items-center gap-1.5">🕐 {t.time}</span>}
                        {t.note && <span className="flex items-center gap-1.5 text-amber-600 dark:text-amber-400/80">ℹ️ <T value={t.note} /></span>}
                      </div>
                    )}

                    <div className="mt-auto pt-4 flex items-center gap-3">
                      {!cancelled && <DaysUntil date={t.date} />}
                      <Link href={`/termine#${terminAnchor(t.date, t.title)}`}
                        className="ml-auto text-xs text-gray-400 hover:text-green-500 dark:hover:text-green-400 transition"><T value={" Details"} /><ArrowRight /></Link>
                      {cancelled && linkedMeldung && (
                        <button
                          onClick={() => setActiveMeldungId(t.meldungId!)}
                          className="inline-flex items-center gap-1.5 rounded-full bg-red-100 dark:bg-red-900/30 border border-red-300/50 dark:border-red-700/50 px-3 py-1.5 text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-200 dark:hover:bg-red-900/50 transition"
                        ><T value={" ℹ️ Weitere Infos "} /></button>
                      )}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {activeMeldung && (
        <MeldungModal meldung={activeMeldung} onClose={() => setActiveMeldungId(null)} />
      )}
    </section>
  )
}
