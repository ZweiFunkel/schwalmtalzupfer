'use client'
import { T } from '@/lib/i18n/LanguageProvider'
import React from 'react'
import { ImageField } from './ImageField'
import { ConcertSponsorBlock, ConcertSponsorItem } from '@/types/page'

const input = 'w-full rounded-lg border border-white/10 bg-slate-900 px-3 py-1.5 text-sm text-white focus:border-green-500 focus:outline-none'

export default function ConcertSponsorsForm({ concert, sponsorNames, onChange }: {
  concert: ConcertSponsorBlock | undefined
  sponsorNames: string[]
  onChange: (c: ConcertSponsorBlock | undefined) => void
}) {
  if (!concert) {
    return (
      <button type="button" onClick={() => onChange({ title: 'Sponsoren unserer Winterkonzerte', subtitle: '', visibleUntil: '', items: [] })}
        className="rounded-lg border border-dashed border-green-500/40 py-2 text-sm text-green-400 hover:border-green-500 transition">
        <T value="+ Konzert-Sponsoren anlegen" />
      </button>
    )
  }
  const items = concert.items ?? []
  const set = (patch: Partial<ConcertSponsorBlock>) => onChange({ ...concert, ...patch })
  const setItem = (i: number, patch: Partial<ConcertSponsorItem>) =>
    set({ items: items.map((it, idx) => idx === i ? { ...it, ...patch } : it) })
  const known = [...sponsorNames].sort((a, b) => a.localeCompare(b))
  const picked = new Set(items.filter(i => !i.own).map(i => i.name))
  const toggle = (name: string) =>
    set({ items: picked.has(name) ? items.filter(i => i.own || i.name !== name) : [...items, { name }] })

  return (
    <div className="rounded-lg border border-green-500/30 bg-slate-800/60 p-3 flex flex-col gap-3">
      <div className="flex justify-between items-center">
        <span className="text-sm font-bold text-white"><T value="Konzert-Sponsoren" /></span>
        <button type="button" onClick={() => { if (confirm('Konzert-Block entfernen?')) onChange(undefined) }}
          className="text-xs text-red-400 hover:text-red-300"><T value="Block entfernen" /></button>
      </div>
      <label className="text-xs text-gray-400"><T value="Überschrift" />
        <input className={input} value={concert.title ?? ''} onChange={e => set({ title: e.target.value })} /></label>
      <label className="text-xs text-gray-400"><T value="Unterzeile (z.B. Datum und Ort)" />
        <input className={input} value={concert.subtitle ?? ''} onChange={e => set({ subtitle: e.target.value })} /></label>
      <label className="text-xs text-gray-400"><T value="Sichtbar bis (TT.MM.JJJJ, leer = immer)" />
        <input className={input} placeholder="31.01.2027" value={concert.visibleUntil ?? ''} onChange={e => set({ visibleUntil: e.target.value })} /></label>

      <ImageField label="Deckblatt der Diashow (16:9, optional)" value={concert.coverUrl ?? ''} onChange={v => set({ coverUrl: v || undefined })} />

      <p className="text-xs text-gray-400"><T value="Vorhandene Sponsoren anhaken" /> ({picked.size})</p>
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-x-3 gap-y-1">
        {known.map(n => (
          <label key={n} className="flex items-center gap-2 text-xs text-gray-200 cursor-pointer">
            <input type="checkbox" checked={picked.has(n)} onChange={() => toggle(n)} />{n}
          </label>
        ))}
      </div>

      <p className="text-xs text-gray-400"><T value="Nur beim Konzert (nicht in der normalen Liste)" /></p>
      {items.map((it, i) => !it.own ? null : (
        <div key={i} className="rounded-lg border border-white/10 bg-slate-900 p-2 flex flex-col gap-2">
          <div className="flex gap-2">
            <input className={input} placeholder="Name" value={it.name} onChange={e => setItem(i, { name: e.target.value })} />
            <button type="button" onClick={() => set({ items: items.filter((_, idx) => idx !== i) })} className="text-xs text-red-400">✕</button>
          </div>
          <ImageField label="Logo" value={it.imageUrl ?? ''} onChange={v => setItem(i, { imageUrl: v })} />
          <input className={input} placeholder="Website (optional)" value={it.website ?? ''} onChange={e => setItem(i, { website: e.target.value })} />
        </div>
      ))}
      <button type="button" onClick={() => set({ items: [...items, { name: '', own: true }] })}
        className="rounded-lg border border-dashed border-white/20 py-1.5 text-xs text-gray-400 hover:text-white"><T value="+ Nur-Konzert-Sponsor" /></button>

      {picked.size > 0 && (
        <details>
          <summary className="cursor-pointer text-xs text-gray-400"><T value="Eigene Logos für die Diashow" /></summary>
          <div className="mt-2 flex flex-col gap-2">
            {items.map((it, i) => it.own ? null : (
              <ImageField key={it.name} label={it.name} value={it.imageUrl ?? ''} onChange={v => setItem(i, { imageUrl: v || undefined })} />
            ))}
          </div>
        </details>
      )}
    </div>
  )
}
