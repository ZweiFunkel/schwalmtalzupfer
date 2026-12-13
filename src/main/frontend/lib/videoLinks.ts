export type Selection =
  | { cat: 'SOMMER' | 'WINTER'; year: string; day: string | null; slot: string | null }
  | { cat: 'WEITERE'; sub: string }

export function encodeSelection(s: Selection): string {
  if (s.cat === 'WEITERE') return `WEITERE__${encodeURIComponent(s.sub)}`
  if (s.day && s.slot) return `${s.cat}__${s.year}__${encodeURIComponent(s.day)}__${encodeURIComponent(s.slot)}`
  if (s.day) return `${s.cat}__${s.year}__${encodeURIComponent(s.day)}`
  return `${s.cat}__${s.year}`
}

interface VideoRef {
  type: string
  youtubeId?: string | null
  category?: string | null
  year?: string | null
  day?: string | null
  subcategory?: string | null
}

export function selectionFor(v: VideoRef): Selection | null {
  if (v.category === 'WEITERE') return v.subcategory ? { cat: 'WEITERE', sub: v.subcategory } : null
  if ((v.category === 'SOMMER' || v.category === 'WINTER') && v.year) return { cat: v.category, year: v.year, day: v.day || null, slot: null }
  return null
}

/** Link wie beim Durchklicken: Playlists nur als Auswahl, Einzelvideos zusaetzlich direkt geoeffnet. */
export function videoHref(v: VideoRef): string {
  const sel = selectionFor(v)
  const params: string[] = []
  if (sel) params.push(`v=${encodeSelection(sel)}`)
  if (v.youtubeId && (v.type === 'VIDEO' || !sel)) params.push(`video=${v.youtubeId}`)
  return params.length ? `/intern/videos?${params.join('&')}` : '/intern/videos'
}
