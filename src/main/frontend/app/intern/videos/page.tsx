'use client'
import { T, L } from '@/lib/i18n/LanguageProvider'
import { getApiBase } from '@/lib/api'
import React, { useEffect, useState, Suspense, useCallback } from 'react'
import { useAuth, isBoard } from '@/lib/auth'
import { useRouter, useSearchParams } from 'next/navigation'
import { Selection, encodeSelection, selectionFor } from '@/lib/videoLinks'
import Link from 'next/link'
import YouTubePlayer from '@/components/YouTubePlayer'

const API_BASE = getApiBase()
const PLAYLIST_COLLAPSED_KEY = 'stz-videos-playlist-collapsed'

// ─── Types ────────────────────────────────────────────────────────────────────

interface VideoEntry {
  id: string
  category: 'SOMMER' | 'WINTER' | 'WEITERE'
  year: string | null
  day: string | null
  subcategory: string | null
  tags: string | null
  type: 'VIDEO' | 'PLAYLIST'
  youtubeId: string
  title: string
  thumbnailUrl: string | null
  position: number
  /** Freigabezeitpunkt (lokale Zeit, ISO); leer = sofort */
  releaseAt?: string | null
  /** false = Teaser: Server liefert weder Link noch Titelbild */
  released?: boolean
  createdAt?: string | null
}

interface PlaylistItem {
  videoId: string
  title: string
  thumbnail: string
}

// ─── URL helpers ──────────────────────────────────────────────────────────────

function decodeSelection(p: string | null): Selection | null {
  if (!p) return null
  const parts = p.split('__')
  if (parts[0] === 'WEITERE' && parts[1]) return { cat: 'WEITERE', sub: decodeURIComponent(parts[1]) }
  if ((parts[0] === 'SOMMER' || parts[0] === 'WINTER') && parts[1]) {
    return {
      cat: parts[0] as 'SOMMER' | 'WINTER',
      year: parts[1],
      day: parts[2] ? decodeURIComponent(parts[2]) : null,
      slot: parts[3] ? decodeURIComponent(parts[3]) : null,
    }
  }
  return null
}

// ─── Reihenfolge ──────────────────────────────────────────────────────────────

const DAYS_ORDER = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag']
// Zeitabschnitte sind Freitext: bekannte Begriffe chronologisch, unbekannte danach
const TIME_SLOT_ORDER = ['Morgen', 'Vormittag', 'Mittag', 'Nachmittag', 'Abend', 'Nacht']

// ─── Helpers ──────────────────────────────────────────────────────────────────

function playlistEmbedSrc(playlistId: string, autoplay = true): string {
  const params = new URLSearchParams({ list: playlistId, rel: '0', modestbranding: '1' })
  if (autoplay) params.set('autoplay', '1')
  return `https://www.youtube-nocookie.com/embed/videoseries?${params}`
}

function ytUrl(v: VideoEntry): string {
  if (v.type === 'PLAYLIST') return `https://www.youtube.com/playlist?list=${v.youtubeId}`
  return `https://www.youtube.com/watch?v=${v.youtubeId}`
}

function releaseLabel(v: VideoEntry): string {
  if (!v.releaseAt) return 'Die Tage'
  const d = new Date(v.releaseAt)
  if (Number.isNaN(d.getTime())) return 'Die Tage'
  const date = d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' })
  const hasTime = d.getHours() !== 0 || d.getMinutes() !== 0
  return hasTime ? `ab ${date}, ${d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })} Uhr` : `ab ${date}`
}

/** Seit weniger als 7 Tagen freigegeben (automatische Freigabe per Termin). */
function isFresh(v: VideoEntry): boolean {
  if (v.released === false || !v.releaseAt) return false
  const at = new Date(v.releaseAt).getTime()
  return !Number.isNaN(at) && at <= Date.now() && Date.now() - at < 7 * 86400000
}

function LockedCard({ video }: { video: VideoEntry }) {
  return (
    <div className="cursor-default select-none">
      <div className="relative aspect-video overflow-hidden rounded-xl border border-dashed border-gray-300 dark:border-white/15 bg-gradient-to-br from-gray-100 to-gray-200 dark:from-slate-800 dark:to-slate-900">
        <div className="flex h-full w-full flex-col items-center justify-center gap-1 text-center">
          <span className="text-3xl" aria-hidden>⏳</span>
          <span className="text-sm font-semibold text-gray-600 dark:text-gray-300"><T value="Kommt bald" /></span>
          <span className="text-xs text-gray-400 dark:text-gray-500"><T value={releaseLabel(video)} /></span>
        </div>
      </div>
      <p className="px-0.5 pt-3 text-sm font-medium text-gray-500 dark:text-gray-400 line-clamp-2">{video.title}</p>
    </div>
  )
}

function thumbnailFor(v: VideoEntry): string | null {
  if (v.released === false) return null
  return v.thumbnailUrl || (v.type === 'VIDEO' ? `https://img.youtube.com/vi/${v.youtubeId}/hqdefault.jpg` : null)
}

// ─── Icons (klein gehalten, wiederverwendet) ─────────────────────────────────

function PlaylistIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 10h16M4 14h8" />
    </svg>
  )
}

function PlayIcon({ className = 'h-6 w-6' }: { className?: string }) {
  return (
    <svg className={`${className} translate-x-0.5`} viewBox="0 0 24 24" fill="currentColor">
      <path d="M6 4l15 8-15 8V4z" />
    </svg>
  )
}

function YouTubeIcon({ className = 'h-3.5 w-3.5' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor">
      <path d="M23.495 6.205a3.007 3.007 0 0 0-2.088-2.088c-1.87-.501-9.396-.501-9.396-.501s-7.507-.01-9.396.501A3.007 3.007 0 0 0 .527 6.205a31.247 31.247 0 0 0-.522 5.805 31.247 31.247 0 0 0 .522 5.783 3.007 3.007 0 0 0 2.088 2.088c1.868.502 9.396.502 9.396.502s7.506 0 9.396-.502a3.007 3.007 0 0 0 2.088-2.088 31.247 31.247 0 0 0 .5-5.783 31.247 31.247 0 0 0-.5-5.805zM9.609 15.601V8.408l6.264 3.602z" />
    </svg>
  )
}

// Klassisches YouTube-Kinomodus-Symbol: ein breites Rechteck.
function TheaterIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
      <rect x="3" y="7" width="18" height="10" rx="1.5" />
    </svg>
  )
}

function FullscreenIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M4 9V5a1 1 0 011-1h4M15 4h4a1 1 0 011 1v4M20 15v4a1 1 0 01-1 1h-4M9 20H5a1 1 0 01-1-1v-4" />
    </svg>
  )
}

function CloseIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
    </svg>
  )
}

function PipIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
      <rect x="3" y="5" width="18" height="14" rx="1.5" />
      <rect x="12" y="12" width="6.5" height="4.5" rx="1" fill="currentColor" stroke="none" />
    </svg>
  )
}

function LinkIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M13.19 8.688a4.5 4.5 0 011.242 7.244l-4.5 4.5a4.5 4.5 0 01-6.364-6.364l1.757-1.757m13.35-.622l1.757-1.757a4.5 4.5 0 00-6.364-6.364l-4.5 4.5a4.5 4.5 0 001.242 7.244" />
    </svg>
  )
}

function ChevronIcon({ open, className = 'h-3.5 w-3.5' }: { open: boolean; className?: string }) {
  return (
    <svg className={`${className} shrink-0 transition-transform duration-150 ${open ? 'rotate-90' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
    </svg>
  )
}

// ─── Watch-Bereich: normale Ansicht → Kinomodus → Miniplayer ─────────────────
// Vollbild wird bewusst NICHT mehr selbst verwaltet, sondern komplett YouTube
// überlassen (dessen eigener Steuerungsbutton, dank controls:1 immer sichtbar):
// eigenes Vollbild hätte den WRAPPER (nicht das Iframe) zum Fullscreen-Element
// gemacht - YouTubes eigener "Verkleinern"-Button im Iframe wusste davon nichts
// und konnte dadurch nicht mehr rauswechseln, nur ESC hat funktioniert.
// "Kinomodus" verbreitert den Player wie bei YouTube (Playlist bleibt rechts,
// nur die Archiv-Seitenleiste klappt automatisch ein) statt ihn nur innerhalb
// der Spalte zu verbreitern.
//
// Miniplayer gibt es in zwei Varianten:
// 1. In-Page-Miniplayer (bisheriges Verhalten): erscheint unten rechts IM
//    Browserfenster, sobald der Player beim Scrollen den Viewport verlässt.
//    Funktioniert überall, bleibt aber auf das Browserfenster beschränkt.
// 2. Systemweiter Miniplayer (Document Picture-in-Picture API, Chrome/Edge):
//    ein echtes eigenes Fenster, das frei über alle Bildschirme verschoben
//    werden kann, sogar außerhalb des Browsers. Wird per Button aktiv
//    angefordert; wo die API fehlt (Firefox/Safari) bleibt Variante 1 die
//    einzige Option - eine echte Browser-Grenze, kein technisches Versäumnis.

declare global {
  interface Window {
    documentPictureInPicture?: {
      requestWindow: (options?: { width?: number; height?: number }) => Promise<Window>
      window: Window | null
    }
  }
}

function WatchArea({
  video: activeVideo, onClose, theaterMode, onTheaterModeChange, initialPlaylistVideoId, selectionParam, initialAutoplay, below,
}: {
  video: VideoEntry
  onClose: () => void
  theaterMode: boolean
  onTheaterModeChange: (v: boolean) => void
  /** Springt beim ersten Laden direkt zu diesem Video innerhalb der Playlist,
   *  statt immer beim ersten Eintrag zu starten (z.B. wenn aus der direkten
   *  Playlist-Übersicht ein bestimmtes Video angeklickt wurde). */
  initialPlaylistVideoId?: string
  /** Kodierte aktuelle Auswahl (wie im v=-Parameter), für den "Link kopieren"-Button. */
  selectionParam: string
  /** Nur bei gezielten Links/Treffern sofort abspielen */
  initialAutoplay: boolean
  /** Tage-Auswahl unter dem Player */
  below?: React.ReactNode
}) {
  const boxRef = React.useRef<HTMLDivElement>(null)
  const slotRef = React.useRef<HTMLDivElement>(null)
  const sentinelRef = React.useRef<HTMLDivElement>(null)
  const slotHeightRef = React.useRef(0)
  const pipStateRef = React.useRef<{ pip: string; t: number } | null>(null)
  const pendingSeekRef = React.useRef<number | null>(null)
  const dragStateRef = React.useRef<{ startX: number; startY: number; startLeft: number; startTop: number } | null>(null)
  const pipWindowRef = React.useRef<Window | null>(null)
  const playerRef = React.useRef<any>(null)
  const [autoplay, setAutoplay] = useState(initialAutoplay)
  const [playlistItems, setPlaylistItems] = useState<PlaylistItem[]>([])
  const [playlistLoading, setPlaylistLoading] = useState(activeVideo.type === 'PLAYLIST')
  const [currentVideoId, setCurrentVideoId] = useState(activeVideo.type === 'VIDEO' ? activeVideo.youtubeId : '')
  const [started, setStarted] = useState(false)
  const [scrolledAway, setScrolledAway] = useState(false)
  const [miniClosed, setMiniClosed] = useState(false)
  const [miniPos, setMiniPos] = useState<{ left: number; top: number } | null>(null)
  const [systemPipActive, setSystemPipActive] = useState(false)
  const [systemPipSupported, setSystemPipSupported] = useState(false)
  const [linkCopied, setLinkCopied] = useState(false)
  // Ausgeblendete Playlist bleibt ausgeblendet, auch beim naechsten Video.
  const [playlistCollapsed, setPlaylistCollapsed] = useState(() => window.localStorage.getItem(PLAYLIST_COLLAPSED_KEY) === '1')
  useEffect(() => {
    window.localStorage.setItem(PLAYLIST_COLLAPSED_KEY, playlistCollapsed ? '1' : '0')
  }, [playlistCollapsed])

  useEffect(() => {
    setSystemPipSupported(typeof window !== 'undefined' && !!window.documentPictureInPicture)
  }, [])

  // Miniplayer: erscheint von selbst, sobald ein gestartetes Video aus dem Bild gescrollt ist
  const mini = !systemPipActive && started && scrolledAway && !miniClosed

  useEffect(() => {
    function check() {
      const slot = slotRef.current
      if (!slot) return
      // sobald mehr als die Haelfte unter der Kopfleiste verschwunden ist
      const rect = slot.getBoundingClientRect()
      const away = rect.bottom < 80 + rect.height / 2
      // Hoehe vor dem Verkleinern merken, damit die Seite nicht springt
      if (!away) slotHeightRef.current = slot.offsetHeight
      setScrolledAway(away)
      if (!away) setMiniClosed(false)
    }
    check()
    window.addEventListener('scroll', check, { passive: true })
    window.addEventListener('resize', check)
    return () => { window.removeEventListener('scroll', check); window.removeEventListener('resize', check) }
  }, [])

  useEffect(() => {
    if (!mini) setMiniPos(null)
  }, [mini])

  // Mini-Player verschiebbar machen. Pointer Capture sorgt dafür, dass Move/Up-Events
  // auch dann noch an den Griff gehen, wenn der Zeiger währenddessen über das YouTube-
  // Iframe wandert (das Iframe würde die Events sonst selbst abfangen).
  function onDragPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    const box = boxRef.current
    if (!box) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const rect = box.getBoundingClientRect()
    dragStateRef.current = { startX: e.clientX, startY: e.clientY, startLeft: rect.left, startTop: rect.top }
  }
  function onDragPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const drag = dragStateRef.current
    const box = boxRef.current
    if (!drag || !box) return
    const rect = box.getBoundingClientRect()
    const nextLeft = drag.startLeft + (e.clientX - drag.startX)
    const nextTop = drag.startTop + (e.clientY - drag.startY)
    const clampedLeft = Math.min(Math.max(nextLeft, 8), window.innerWidth - rect.width - 8)
    const clampedTop = Math.min(Math.max(nextTop, 8), window.innerHeight - rect.height - 8)
    setMiniPos({ left: clampedLeft, top: clampedTop })
  }
  function onDragPointerUp() {
    dragStateRef.current = null
  }

  // Beim Wechsel des Konzerts das Extra-Fenster mit schliessen, sonst laeuft es verwaist weiter
  useEffect(() => () => { pipWindowRef.current?.close() }, [])

  // Schmale Ansicht: die Liste steht unter dem Player, also wieder nach oben
  function playSong(videoId: string) {
    const frame = pipWindowRef.current?.document.querySelector('iframe')
    if (frame) {
      // Laeuft gerade Bild-in-Bild: dort weiterspielen, hier nur die Auswahl mitziehen
      setAutoplay(false)
      frame.src = pipSrc(videoId, 0)
    } else {
      setAutoplay(true)
      if (videoId === currentVideoId) playerRef.current?.playVideo?.()
    }
    setCurrentVideoId(videoId)
    if (window.innerWidth < 1024) sentinelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  function expandFromMini() {
    sentinelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
  function closeMini() {
    playerRef.current?.pauseVideo?.()
    setMiniClosed(true)
  }

  // Bild-in-Bild (Chrome/Edge): ein eigenes Fenster ueber allen anderen. Der Player wird dort
  // neu geladen (pip.html) und spielt ab der aktuellen Stelle mit den folgenden Liedern weiter.
  function pipSrc(videoId: string, seconds: number) {
    const from = playlistItems.findIndex(i => i.videoId === videoId)
    const ids = from >= 0 ? playlistItems.slice(from, from + 50).map(i => i.videoId) : [videoId]
    return `${window.location.origin}/pip.html?v=${ids.join(',')}&t=${Math.floor(seconds)}`
  }
  async function openSystemPip() {
    if (!window.documentPictureInPicture || !currentVideoId) return
    try {
      const seconds = playerRef.current?.getCurrentTime?.() || 0
      const pipWindow = await window.documentPictureInPicture.requestWindow({ width: 480, height: 270 })
      pipWindowRef.current = pipWindow
      pipStateRef.current = null
      pipWindow.document.body.style.cssText = 'margin:0;background:#000;overflow:hidden'
      const frame = pipWindow.document.createElement('iframe')
      frame.src = pipSrc(currentVideoId, seconds)
      frame.allow = 'autoplay; encrypted-media; fullscreen'
      frame.style.cssText = 'border:0;width:100vw;height:100vh'
      pipWindow.document.body.appendChild(frame)
      playerRef.current?.pauseVideo?.()
      setSystemPipActive(true)
      pipWindow.addEventListener('message', (e: MessageEvent) => {
        if (e.origin === window.location.origin && e.data?.pip) pipStateRef.current = e.data
      })
      pipWindow.addEventListener('pagehide', () => {
        pipWindowRef.current = null
        setSystemPipActive(false)
        const state = pipStateRef.current
        if (!state) return
        pendingSeekRef.current = state.t
        setAutoplay(false)
        setCurrentVideoId(prev => {
          if (prev === state.pip) { playerRef.current?.seekTo?.(state.t, true); pendingSeekRef.current = null }
          return state.pip
        })
      })
    } catch (e) {
      console.error('Bild-in-Bild konnte nicht geöffnet werden:', e)
    }
  }
  function closeSystemPip() {
    pipWindowRef.current?.close()
  }

  // Baut einen direkten Link auf genau dieses Video (auch innerhalb einer
  // Playlist), damit man z.B. im "Was ist neu?"-Eintrag gezielt hierher
  // verlinken kann, statt nur auf die Kategorie im Allgemeinen.
  function copyDeepLink() {
    if (!currentVideoId || !selectionParam) return
    const url = `${window.location.origin}/intern/videos?v=${selectionParam}&video=${currentVideoId}`
    navigator.clipboard.writeText(url).then(() => {
      setLinkCopied(true)
      setTimeout(() => setLinkCopied(false), 2000)
    }).catch(() => {})
  }

  // Playlist-Inhalte laden, sobald ein Playlist-Eintrag aktiv wird
  useEffect(() => {
    if (activeVideo.type === 'VIDEO') {
      setCurrentVideoId(activeVideo.youtubeId)
      setPlaylistItems([])
      return
    }
    let cancelled = false
    setPlaylistLoading(true)
    setCurrentVideoId('')
    fetch(`${API_BASE}/api/intern/videos/playlist/${activeVideo.youtubeId}`, { credentials: 'include' })
      .then(r => r.ok ? r.json() : [])
      .then((items: PlaylistItem[]) => {
        if (cancelled) return
        setPlaylistItems(items)
        if (items.length > 0) {
          const wanted = initialPlaylistVideoId && items.some(i => i.videoId === initialPlaylistVideoId)
            ? initialPlaylistVideoId
            : items[0].videoId
          setCurrentVideoId(wanted)
        }
      })
      .catch(() => { if (!cancelled) setPlaylistItems([]) })
      .finally(() => { if (!cancelled) setPlaylistLoading(false) })
    return () => { cancelled = true }
  }, [activeVideo])

  const isPlaylist = activeVideo.type === 'PLAYLIST'
  // Fallback: Wenn die Playlist-API keine Items liefert (z.B. fehlender YouTube-API-Key),
  // direkt die YouTube-Playlist als Embed laden - hier ist keine onError-Erkennung möglich.
  const useIframeFallback = isPlaylist && !playlistLoading && playlistItems.length === 0
  const currentPlaylistItem = playlistItems.find(i => i.videoId === currentVideoId)
  const currentTitle = currentPlaylistItem?.title ?? activeVideo.title
  const currentThumb = currentPlaylistItem?.thumbnail
    || activeVideo.thumbnailUrl
    || (currentVideoId ? `https://img.youtube.com/vi/${currentVideoId}/hqdefault.jpg` : null)

  function handleEnded() {
    if (!isPlaylist) return
    const idx = playlistItems.findIndex(i => i.videoId === currentVideoId)
    if (idx >= 0 && idx < playlistItems.length - 1) {
      setCurrentVideoId(playlistItems[idx + 1].videoId)
    }
  }

  // Eingeklappte Playlist: die Spalte schrumpft auf reinen Icon-Platzbedarf.
  // Im Kinomodus liegt die Leiste unter dem Player: dort die beschriftete Zeile zeigen, das blosse Icon ginge unter.
  function handleStateChange(e: { data: number }) {
    if (e.data === 1) setStarted(true)
    // Nach Bild-in-Bild: beim neu geladenen Lied an dieselbe Stelle springen
    if (pendingSeekRef.current !== null && (e.data === 1 || e.data === 2 || e.data === 5)) {
      playerRef.current?.seekTo?.(pendingSeekRef.current, true)
      pendingSeekRef.current = null
    }
  }

  const railNarrow = playlistCollapsed && !theaterMode

  const sideRail = isPlaylist && (
    <div className={theaterMode
      ? 'flex flex-col gap-6'
      // lg:w-14/lg:w-[360px] + transition-[width]: die Spalte animiert selbst
      // sanft zwischen schmal (nur Icon) und voller Breite - eine feste
      // Pixelbreite lässt sich (anders als CSS-Grid-"auto"-Spalten) sauber
      // animieren, und dank overflow-x-hidden reißt während der Animation
      // nichts sichtbar aus dem Rahmen.
      : `flex max-h-[calc(100vh-8rem)] flex-col gap-6 overflow-y-auto overflow-x-hidden lg:sticky lg:top-24 lg:shrink-0 transition-[width] duration-300 ease-in-out ${railNarrow ? 'lg:w-14' : 'lg:w-[360px]'}`
    }>
      {(
        railNarrow ? (
          <div className="flex justify-center">
            <L as="button"
              onClick={() => setPlaylistCollapsed(v => !v)}
              title="Playlist einblenden"
              className="flex h-9 w-9 items-center justify-center rounded-lg text-gray-400 dark:text-gray-500 transition hover:bg-gray-100 dark:hover:bg-white/10 hover:text-gray-600 dark:hover:text-gray-300"
            >
              <ChevronIcon open={false} className="h-3.5 w-3.5" />
            </L>
          </div>
        ) : (
          <div>
            {playlistItems.length > 1 && (
              <button
                onClick={() => playSong(playlistItems[0].videoId)}
                className="mb-3 flex w-full items-center justify-center gap-2 rounded-xl bg-green-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-green-500"
              >
                <PlayIcon className="h-4 w-4" /><T value={"Ganzes Konzert abspielen"} />
              </button>
            )}
            <L as="button"
              onClick={() => setPlaylistCollapsed(v => !v)}
              title={playlistCollapsed ? 'Playlist einblenden' : 'Playlist ausblenden'}
              className="mb-3 flex w-full items-center justify-between gap-2 text-left"
            >
              <span className="flex items-center gap-1.5 text-sm font-semibold text-gray-700 dark:text-gray-200">
                <ChevronIcon open={!playlistCollapsed} className="h-3.5 w-3.5" /><T value={" Playlist "} /></span>
              <span className="text-xs text-gray-400 dark:text-gray-500">{playlistItems.length}<T value={" Videos"} /></span>
            </L>
            {/* Hier ist die Spaltenbreite immer fest (Weitere Videos brauchen
                den Platz noch), daher darf die Liste hier sanft per Höhe
                ein-/ausklappen statt komplett aus dem DOM zu verschwinden. */}
            <div className={`grid transition-all duration-300 ease-in-out ${playlistCollapsed ? 'grid-rows-[0fr] opacity-0' : 'grid-rows-[1fr] opacity-100'}`}>
              <div className="overflow-hidden">
                <div className="flex flex-col gap-1.5 rounded-xl border border-gray-200 dark:border-white/10 bg-gray-50 dark:bg-white/5 p-2">
                  {playlistLoading ? (
                    [1, 2, 3, 4].map(i => <div key={i} className="h-16 animate-pulse rounded-lg bg-gray-100 dark:bg-white/5" />)
                  ) : playlistItems.length === 0 ? (
                    <p className="px-2 py-4 text-center text-xs text-gray-400 dark:text-gray-500"><T value={"Keine Videos gefunden"} /></p>
                  ) : playlistItems.map((item, idx) => (
                    <button
                      key={item.videoId}
                      onClick={() => playSong(item.videoId)}
                      className={`flex gap-2 rounded-lg p-2 text-left transition ${
                        currentVideoId === item.videoId
                          ? 'bg-green-600 text-white'
                          : 'text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-white/10'
                      }`}
                    >
                      <div className="relative h-12 w-20 shrink-0 overflow-hidden rounded bg-gray-200 dark:bg-slate-800">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <L as="img" src={item.thumbnail} alt="" className="h-full w-full object-cover" />
                        <div className="absolute inset-0 flex items-center justify-center bg-black/30">
                          <span className="text-[10px] font-bold text-white">{idx + 1}</span>
                        </div>
                      </div>
                      <p className="min-w-0 flex-1 line-clamp-2 text-xs font-medium">{shortTitle(item.title)}</p>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )
      )}

    </div>
  )

  return (
    <>
      {/* Markiert die ursprüngliche Position des Players für IntersectionObserver + Zurückspringen aus dem Mini-Player */}
      <div ref={sentinelRef} aria-hidden className="scroll-mt-24" />
      <div className="mb-10">
        <div
          className={`mx-auto max-w-5xl ${isPlaylist || theaterMode ? 'lg:mx-0 lg:max-w-none' : ''} flex flex-col gap-6 transition-all duration-300 ${theaterMode ? '' : 'lg:flex-row'}`}
        >
        <div className="min-w-0 lg:flex-1">
          <div ref={slotRef} style={mini ? { height: slotHeightRef.current } : undefined}>
          <div
            ref={boxRef}
            className={mini ? 'fixed z-50 w-60 select-none rounded-xl bg-black shadow-2xl ring-1 ring-black/20 sm:w-80' : undefined}
            style={mini ? (miniPos ? { left: miniPos.left, top: miniPos.top } : { right: 16, bottom: 88 }) : undefined}
          >
          {mini && (
            <div
              onPointerDown={onDragPointerDown}
              onPointerMove={onDragPointerMove}
              onPointerUp={onDragPointerUp}
              onPointerCancel={onDragPointerUp}
              className="flex touch-none items-center gap-1 rounded-t-xl bg-gray-900 px-2 py-1.5 cursor-move"
            >
              <span style={{ color: '#fff' }} className="flex-1 truncate text-xs font-medium">{shortTitle(currentTitle)}</span>
              <L as="button"
                onClick={expandFromMini}
                onPointerDown={(e: React.PointerEvent) => e.stopPropagation()}
                title="Zur normalen Ansicht"
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-gray-300 transition hover:bg-white/10 hover:text-white"
              >
                <FullscreenIcon className="h-3.5 w-3.5" />
              </L>
              <L as="button"
                onClick={closeMini}
                onPointerDown={(e: React.PointerEvent) => e.stopPropagation()}
                title="Schließen"
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-gray-300 transition hover:bg-white/10 hover:text-white"
              >
                <CloseIcon className="h-3.5 w-3.5" />
              </L>
            </div>
          )}
          <div
            className={`relative w-full overflow-hidden bg-black ${mini ? 'rounded-b-xl' : 'shadow-2xl rounded-xl'}`}
            style={{ aspectRatio: '16/9' }}
          >
          {useIframeFallback ? (
            <L as="iframe"
              src={playlistEmbedSrc(activeVideo.youtubeId)}
              title={currentTitle}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
              className="absolute inset-0 h-full w-full border-0"
            />
          ) : currentVideoId ? (
            <YouTubePlayer
              videoId={currentVideoId}
              title={currentTitle}
              thumbnailUrl={currentThumb}
              autoplay={autoplay}
              onReady={p => { playerRef.current = p }}
              onStateChange={handleStateChange}
              onEnded={() => { setAutoplay(true); handleEnded() }}
              className="absolute inset-0 h-full w-full"
            />
          ) : (
            <div className="absolute inset-0 flex items-center justify-center text-sm text-gray-400">
              <T value={playlistLoading ? 'Lade Playlist…' : 'Keine Videos gefunden'} />
            </div>
          )}
          </div>

          </div>
          </div>

          <>
            {/* Titel + Normal/Theater/Mini-Steuerung */}
            <div className="mt-3 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-lg font-semibold text-gray-900 dark:text-white line-clamp-2">{isPlaylist ? shortTitle(currentTitle) : currentTitle}</h2>
                {isPlaylist && (
                  <p className="mt-0.5 text-sm text-gray-500 dark:text-gray-400"><T value={"Playlist · "} />{activeVideo.title}</p>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <L as="button"
                  onClick={() => onTheaterModeChange(!theaterMode)}
                  title={theaterMode ? 'Standardansicht' : 'Kinomodus'}
                  aria-pressed={theaterMode}
                  className={`flex h-9 w-9 items-center justify-center rounded-full transition ${
                    theaterMode
                      ? 'bg-gray-900 text-white dark:bg-white dark:text-gray-900'
                      : 'text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-white/10'
                  }`}
                >
                  <TheaterIcon />
                </L>
                <L as="button"
                  onClick={copyDeepLink}
                  title={linkCopied ? 'Link kopiert!' : 'Link zu diesem Video kopieren'}
                  className="flex h-9 w-9 items-center justify-center rounded-full text-gray-500 dark:text-gray-400 transition hover:bg-gray-100 dark:hover:bg-white/10"
                >
                  {linkCopied ? (
                    <svg className="h-4 w-4 text-green-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
                    </svg>
                  ) : <LinkIcon />}
                </L>
                {systemPipSupported && (
                  <L as="button"
                    onClick={systemPipActive ? closeSystemPip : openSystemPip}
                    title={systemPipActive ? 'Systemweiten Miniplayer schließen' : 'Systemweiter Miniplayer (frei über alle Bildschirme verschiebbar)'}
                    aria-pressed={systemPipActive}
                    className={`flex h-9 w-9 items-center justify-center rounded-full transition ${
                      systemPipActive
                        ? 'bg-gray-900 text-white dark:bg-white dark:text-gray-900'
                        : 'text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-white/10'
                    }`}
                  >
                    <PipIcon />
                  </L>
                )}
                <L as="a"
                  href={currentVideoId ? `https://www.youtube.com/watch?v=${currentVideoId}` : ytUrl(activeVideo)}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="Auf YouTube ansehen"
                  className="flex h-9 w-9 items-center justify-center rounded-full text-gray-500 dark:text-gray-400 transition hover:bg-gray-100 dark:hover:bg-white/10 hover:text-red-500 dark:hover:text-red-400"
                >
                  <YouTubeIcon className="h-4 w-4" />
                </L>
                <L as="button"
                  onClick={onClose}
                  title="Schließen"
                  className="flex h-9 w-9 items-center justify-center rounded-full text-gray-500 dark:text-gray-400 transition hover:bg-gray-100 dark:hover:bg-white/10"
                >
                  <CloseIcon />
                </L>
              </div>
            </div>
            {below}
          </>
        </div>

        {sideRail}
        </div>
      </div>
    </>
  )
}

// ─── Konzerte gruppieren ──────────────────────────────────────────────────────

interface Group {
  key: string
  cat: VideoEntry['category']
  year: string | null
  name: string
  entries: VideoEntry[]
}

function groupKey(v: VideoEntry): string | null {
  if (v.category === 'WEITERE') return v.subcategory ? `WEITERE__${v.subcategory}` : null
  return v.year ? `${v.category}__${v.year}` : null
}

function selectionKey(sel: Selection): string {
  return sel.cat === 'WEITERE' ? `WEITERE__${sel.sub}` : `${sel.cat}__${sel.year}`
}

// Tage in Wochenreihenfolge, dann Zeitabschnitt; Eintraege ohne Tag (z.B. Vlog) hinten
function entryRank(v: VideoEntry): number {
  if (v.category === 'WEITERE') return 0
  const day = v.day ? DAYS_ORDER.indexOf(v.day) : DAYS_ORDER.length
  const slot = v.subcategory ? TIME_SLOT_ORDER.indexOf(v.subcategory) + 1 : 0
  return day * 10 + slot
}

function buildGroups(videos: VideoEntry[]): Group[] {
  const map = new Map<string, Group>()
  for (const v of videos) {
    const key = groupKey(v)
    if (!key) continue
    let g = map.get(key)
    if (!g) {
      const name = v.category === 'WEITERE' ? v.subcategory! : `${v.category === 'SOMMER' ? 'Sommerkonzert' : 'Winterkonzert'} ${v.year}`
      g = { key, cat: v.category, year: v.year, name, entries: [] }
      map.set(key, g)
    }
    g.entries.push(v)
  }
  const groups = Array.from(map.values())
  groups.forEach(g => g.entries.sort((a, b) => entryRank(a) - entryRank(b) || a.position - b.position))
  return groups.sort((a, b) => (b.year ?? '').localeCompare(a.year ?? '') || a.name.localeCompare(b.name))
}

/** Liedtitel ohne den Konzert-Anhang, der schon in der Ueberschrift steht. */
function shortTitle(title: string): string {
  return title.replace(/\s*[-–]\s*(Winter|Sommer)konzert\s+\d{4}\s*(\[[^\]]*\])?\s*$/, '') || title
}

function tabLabel(g: Group, v: VideoEntry): string {
  if (g.cat === 'WEITERE') return v.title
  if (!v.day) return v.type === 'VIDEO' && /vlog/i.test(v.title) ? 'Vlog' : v.title
  return v.subcategory ? `${v.day} ${v.subcategory}` : v.day
}

function entryHref(g: Group, v: VideoEntry, videoId?: string): string {
  const sel: Selection = v.category === 'WEITERE'
    ? { cat: 'WEITERE', sub: v.subcategory! }
    : { cat: v.category, year: v.year!, day: v.day, slot: v.day ? v.subcategory : null }
  return `?v=${encodeSelection(sel)}&e=${v.id}${videoId ? `&video=${videoId}` : ''}`
}

function addedAt(v: VideoEntry): number {
  const t = new Date(v.releaseAt || v.createdAt || '').getTime()
  return Number.isNaN(t) || v.released === false ? 0 : t
}

// 5 Minuten merken (wie der Server), damit die Uebersicht nicht jedes Mal neu laedt
const playlistCache = new Map<string, { at: number; items: Promise<PlaylistItem[]> }>()

function fetchPlaylist(playlistId: string): Promise<PlaylistItem[]> {
  const hit = playlistCache.get(playlistId)
  if (hit && Date.now() - hit.at < 5 * 60_000) return hit.items
  const items: Promise<PlaylistItem[]> = fetch(`${API_BASE}/api/intern/videos/playlist/${playlistId}`, { credentials: 'include' })
    .then(r => r.ok ? r.json() : [])
    .catch(() => [])
    .then((list: PlaylistItem[]) => {
      if (list.length === 0) playlistCache.delete(playlistId)
      return list
    })
  playlistCache.set(playlistId, { at: Date.now(), items })
  return items
}

// ─── Uebersicht: Kacheln ──────────────────────────────────────────────────────

const TILE = 'group overflow-hidden rounded-xl border border-gray-200 dark:border-white/10 bg-white dark:bg-slate-900 text-left shadow-sm transition hover:border-green-500'

function Picture({ src }: { src: string | null }) {
  return (
    <div className="relative aspect-video w-full overflow-hidden bg-gray-100 dark:bg-slate-800">
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" loading="lazy" className="h-full w-full object-cover transition duration-300 group-hover:scale-105" />
      ) : (
        <div className="flex h-full w-full items-center justify-center">
          <PlaylistIcon className="h-8 w-8 text-gray-400 dark:text-slate-600" />
        </div>
      )}
    </div>
  )
}

function GroupTile({ group, songs, onOpen }: { group: Group; songs: Record<string, PlaylistItem[]> | null; onOpen: (href: string) => void }) {
  const released = group.entries.filter(v => v.released !== false)
  const locked = group.entries.filter(v => v.released === false)
  const label = group.cat === 'WEITERE' ? group.name : group.year
  if (released.length === 0) {
    return (
      <div className="overflow-hidden rounded-xl border border-dashed border-gray-300 dark:border-white/15">
        <div className="flex aspect-video w-full items-center justify-center bg-gray-100 dark:bg-slate-800 text-3xl" aria-hidden>⏳</div>
        <div className="p-3">
          <p className="font-semibold text-gray-500 dark:text-gray-400"><T value={label!} /></p>
          <p className="text-xs text-amber-600 dark:text-amber-400"><T value={releaseLabel(locked[0])} /></p>
        </div>
      </div>
    )
  }
  const days = new Set(released.map(v => v.day).filter(Boolean)).size
  // Erst anzeigen, wenn alle Listen da sind: lieber keine Zahl als eine falsche
  const complete = songs && released.every(v => v.type !== 'PLAYLIST' || songs[v.id]?.length)
  const count = complete ? released.reduce((sum, v) => sum + (v.type === 'PLAYLIST' ? songs[v.id].length : 1), 0) : null
  const thumb = released.map(thumbnailFor).find(Boolean) ?? null
  return (
    <button onClick={() => onOpen(entryHref(group, released[0]))} className={TILE}>
      <Picture src={thumb} />
      <div className="p-3">
        <p className="font-semibold text-gray-800 dark:text-white"><T value={label!} /></p>
        <p className="min-h-[1rem] text-xs text-gray-400 dark:text-gray-500">
          {days > 1 && <>{days} <T value="Tage" />{count !== null && ' · '}</>}
          {count !== null && <>{count} <T value={count === 1 ? 'Video' : 'Videos'} /></>}
        </p>
        {locked.map(v => <p key={v.id} className="text-xs text-amber-600 dark:text-amber-400">⏳ <T value={tabLabel(group, v)} />: <T value={releaseLabel(v)} /></p>)}
        {released.some(isFresh) && <p className="text-xs font-semibold text-green-600 dark:text-green-400">🆕 <T value={"Neu"} /></p>}
      </div>
    </button>
  )
}

function Overview({ groups, onOpen }: { groups: Group[]; onOpen: (href: string) => void }) {
  const [query, setQuery] = useState('')
  const [songs, setSongs] = useState<Record<string, PlaylistItem[]> | null>(null)
  const inputRef = React.useRef<HTMLInputElement>(null)
  const searching = query.trim().length > 1

  // Inhalt aller Playlisten: Anzahl auf den Kacheln und Liedtitel fuer die Suche
  useEffect(() => {
    let cancelled = false
    const playlists = groups.flatMap(g => g.entries).filter(v => v.type === 'PLAYLIST' && v.released !== false)
    Promise.all(playlists.map(async v => [v.id, await fetchPlaylist(v.youtubeId)] as const))
      .then(all => { if (!cancelled) setSongs(Object.fromEntries(all)) })
    return () => { cancelled = true }
  }, [groups])

  const words = query.trim().toLowerCase().split(/\s+/)
  const matches = (text: string) => words.every(word => text.toLowerCase().includes(word))
  const hits: { key: string; href: string; title: string; sub: string; thumb: string | null }[] = []
  if (searching) {
    for (const g of groups) {
      for (const v of g.entries) {
        if (v.released === false) continue
        if (matches(`${v.title} ${g.name}`)) hits.push({ key: v.id, href: entryHref(g, v), title: v.title, sub: g.name, thumb: thumbnailFor(v) })
        for (const s of songs?.[v.id] ?? []) {
          if (matches(`${s.title} ${v.title}`)) {
            hits.push({ key: `${v.id}_${s.videoId}`, href: entryHref(g, v, s.videoId), title: shortTitle(s.title), sub: v.title, thumb: s.thumbnail })
          }
        }
      }
    }
  }

  const newest = groups.flatMap(g => g.entries.map(v => ({ g, v }))).filter(x => addedAt(x.v) > 0)
    .sort((a, b) => addedAt(b.v) - addedAt(a.v))[0]
  const sections: [string, Group[]][] = [
    ['Winterkonzerte', groups.filter(g => g.cat === 'WINTER')],
    ['Sommerkonzerte', groups.filter(g => g.cat === 'SOMMER')],
    ['Weitere Auftritte', groups.filter(g => g.cat === 'WEITERE')],
  ]

  return (
    <>
      <div className="relative mb-6">
        <L as="input"
          ref={inputRef}
          value={query}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => setQuery(e.target.value)}
          onKeyDown={(e: React.KeyboardEvent) => { if (e.key === 'Escape') setQuery('') }}
          placeholder="Lied oder Jahr suchen"
          autoComplete="off"
          className="w-full rounded-xl border border-gray-200 dark:border-white/10 bg-white dark:bg-slate-900 py-3 pl-4 pr-12 text-sm text-gray-900 dark:text-white outline-none focus:border-green-500"
        />
        {query && (
          <L as="button"
            onClick={() => { setQuery(''); inputRef.current?.focus() }}
            title="Eingabe löschen"
            aria-label="Eingabe löschen"
            className="absolute right-1.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-gray-400 hover:bg-gray-100 dark:hover:bg-white/10 hover:text-gray-700 dark:hover:text-white"
          >
            <CloseIcon />
          </L>
        )}
      </div>

      {searching ? (
        <>
          <p className="mb-3 text-sm text-gray-500 dark:text-gray-400">
            {songs ? <>{hits.length} <T value="Treffer" /></> : <T value="Suche läuft…" />}
          </p>
          <div className="flex flex-col gap-1">
            {hits.slice(0, 60).map(h => (
              <button key={h.key} onClick={() => onOpen(h.href)} className="flex items-center gap-3 rounded-lg p-2 text-left transition hover:bg-gray-100 dark:hover:bg-white/10">
                <div className="aspect-video w-24 shrink-0 overflow-hidden rounded bg-gray-200 dark:bg-slate-800">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {h.thumb && <img src={h.thumb} alt="" loading="lazy" className="h-full w-full object-cover" />}
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-medium text-gray-800 dark:text-gray-100">{h.title}</p>
                  <p className="text-xs text-gray-400 dark:text-gray-500">{h.sub}</p>
                </div>
              </button>
            ))}
          </div>
        </>
      ) : (
        <>
          {newest && (
            <button onClick={() => onOpen(entryHref(newest.g, newest.v))} className={`${TILE} mb-8 grid w-full sm:grid-cols-[1.3fr_1fr] sm:items-center`}>
              <Picture src={thumbnailFor(newest.v)} />
              <div className="p-4 sm:p-6">
                <span className="rounded-full bg-green-100 dark:bg-green-500/15 px-3 py-1 text-xs font-medium text-green-800 dark:text-green-300">
                  <T value={isFresh(newest.v) ? 'Neu' : 'Zuletzt dazugekommen'} />
                </span>
                <p className="mt-3 text-lg font-semibold text-gray-900 dark:text-white">{newest.v.title}</p>
              </div>
            </button>
          )}
          {sections.filter(([, list]) => list.length > 0).map(([title, list]) => (
            <section key={title} className="mb-8">
              <h2 className="mb-3 text-base font-semibold text-gray-800 dark:text-white"><T value={title} /></h2>
              <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
                {list.map(g => <GroupTile key={g.key} group={g} songs={songs} onOpen={onOpen} />)}
              </div>
            </section>
          ))}
        </>
      )}
    </>
  )
}

// ─── Main ─────────────────────────────────────────────────────────────────────

interface View { group: Group; entry: VideoEntry; startVideoId?: string; autoplay: boolean }

function VideosPageInner() {
  const { user, loading } = useAuth()
  const router = useRouter()
  const searchParams = useSearchParams()

  const [videos, setVideos] = useState<VideoEntry[] | null>(null)
  const [view, setView] = useState<View | null>(null)
  const [theaterMode, setTheaterMode] = useState(false)
  const groups = React.useMemo(() => buildGroups(videos ?? []), [videos])

  useEffect(() => { document.title = 'Videos - Schwalmtalzupfer' }, [])

  useEffect(() => {
    if (!loading && !user) router.push('/login')
  }, [user, loading, router])

  useEffect(() => {
    if (!user) return
    let cancelled = false
    fetch(`${API_BASE}/api/intern/videos`, { credentials: 'include' })
      .then(r => r.ok ? r.json() : [])
      .then((data: VideoEntry[]) => { if (!cancelled) setVideos(data) })
      .catch(() => { if (!cancelled) setVideos([]) })
    return () => { cancelled = true }
  }, [user])

  // Die Adresse bestimmt die Ansicht: ?v=Auswahl, &e=Eintrag, &video=YouTube-ID
  useEffect(() => {
    if (!videos) return
    let cancelled = false
    const sel = decodeSelection(searchParams.get('v'))
    const entryId = searchParams.get('e')
    const videoParam = searchParams.get('video')
    const selected = sel ? groups.find(g => g.key === selectionKey(sel)) : undefined

    function show(entry: VideoEntry, startVideoId?: string, autoplay = false) {
      const group = groups.find(g => g.entries.includes(entry))
      if (!cancelled && group) setView({ group, entry, startVideoId, autoplay })
    }

    function selectedEntry(): VideoEntry | undefined {
      if (!selected) return undefined
      const wantsDay = (v: VideoEntry) => !sel || sel.cat === 'WEITERE'
        || ((!sel.day || v.day === sel.day) && (!sel.slot || v.subcategory === sel.slot))
      return selected.entries.find(v => v.id === entryId)
        ?? selected.entries.find(v => wantsDay(v) && v.released !== false)
        ?? selected.entries.find(wantsDay)
        ?? selected.entries[0]
    }

    async function resolve() {
      if (videoParam) {
        // Links aus Suche/Aenderungsprotokoll kennen nur die YouTube-ID
        const scope = selected ? selected.entries : groups.flatMap(g => g.entries)
        const chosen = scope.find(v => v.id === entryId)
        const direct = scope.find(v => v.youtubeId === videoParam)
        if (direct) return show(direct, undefined, direct.type === 'VIDEO')
        for (const entry of chosen ? [chosen] : scope.filter(v => v.type === 'PLAYLIST')) {
          const items = await fetchPlaylist(entry.youtubeId)
          if (cancelled) return
          if (items.some(i => i.videoId === videoParam)) return show(entry, videoParam, true)
        }
      }
      const entry = selectedEntry()
      if (entry) show(entry)
      else if (!cancelled) setView(null)
    }

    resolve()
    return () => { cancelled = true }
  }, [videos, groups, searchParams])

  const open = useCallback((href: string) => {
    router.push(href, { scroll: false })
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior })
  }, [router])
  const home = useCallback(() => open('/intern/videos'), [open])

  if (loading) return <div className="flex min-h-[60vh] items-center justify-center text-gray-400"><T value={"Laden…"} /></div>
  if (!user) return null

  const tabs = view && view.group.entries.length > 1 && (
    <div className="mt-4 flex flex-wrap gap-2">
      {view.group.entries.map(v => (
        <button
          key={v.id}
          onClick={() => router.replace(entryHref(view.group, v), { scroll: false })}
          className={`min-w-[4.5rem] flex-1 rounded-lg border px-2 py-2.5 text-sm font-medium transition ${
            v.id === view.entry.id
              ? 'border-green-600 bg-green-600 text-white'
              : 'border-gray-200 dark:border-white/10 bg-white dark:bg-slate-900 text-gray-700 dark:text-gray-200 hover:border-green-500'
          }`}
        >
          {v.released === false && <span aria-hidden>⏳ </span>}<T value={tabLabel(view.group, v)} />
        </button>
      ))}
    </div>
  )

  return (
    <div className={`mx-auto px-4 py-8 transition-[max-width] duration-300 sm:px-6 ${theaterMode && view ? 'max-w-[1800px]' : 'max-w-7xl'}`}>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="mb-2 flex items-center gap-2 text-sm text-gray-400">
            <Link href="/intern" className="transition hover:text-green-500 dark:hover:text-green-400"><T value={"Intern"} /></Link>
            <span>/</span>
            {view
              ? <button onClick={home} className="transition hover:text-green-500 dark:hover:text-green-400"><T value={"Videos"} /></button>
              : <span className="text-gray-500 dark:text-gray-300"><T value={"Videos"} /></span>}
          </div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white sm:text-3xl"><T value={view ? view.group.name : 'Video-Archiv'} /></h1>
        </div>
        <div className={`flex flex-wrap items-center gap-2 ${view ? 'w-full sm:w-auto' : ''}`}>
          {view && (
            <>
              <button onClick={home} className="rounded-lg border border-gray-200 dark:border-white/10 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-gray-600 dark:text-gray-300 transition hover:border-green-500">
                <T value={"‹ Alle Konzerte"} />
              </button>
              <L as="select"
                value={view.group.key}
                aria-label="Anderes Konzert"
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) => {
                  const g = groups.find(x => x.key === e.target.value)
                  if (g) open(entryHref(g, g.entries.find(v => v.released !== false) ?? g.entries[0]))
                }}
                className="min-w-0 flex-1 rounded-lg border border-gray-200 dark:border-white/10 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-gray-700 dark:text-gray-200"
              >
                {groups.map(g => <option key={g.key} value={g.key}>{g.name}</option>)}
              </L>
            </>
          )}
          {isBoard(user) && (
            <a href="/admin?tab=videos"
              className={`${view ? 'hidden sm:flex' : 'flex'} items-center gap-1.5 rounded-lg border border-gray-200 dark:border-white/10 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-gray-500 dark:text-gray-400 transition hover:border-green-500/40 hover:text-green-500 dark:hover:text-green-400`}>
              <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
              </svg><T value={" Videos verwalten "} /></a>
          )}
        </div>
      </div>

      {videos === null ? (
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
          {[1, 2, 3, 4, 5, 6, 7, 8].map(i => <div key={i} className="aspect-video animate-pulse rounded-xl bg-gray-100 dark:bg-slate-800" />)}
        </div>
      ) : view ? (
        view.entry.released === false ? (
          <div className="max-w-3xl">
            <LockedCard video={view.entry} />
            {tabs}
          </div>
        ) : (
          <WatchArea
            key={`${view.entry.id}__${view.startVideoId ?? ''}`}
            video={view.entry}
            initialPlaylistVideoId={view.startVideoId}
            initialAutoplay={view.autoplay}
            onClose={home}
            theaterMode={theaterMode}
            onTheaterModeChange={setTheaterMode}
            selectionParam={encodeSelection(selectionFor(view.entry)!)}
            below={tabs}
          />
        )
      ) : groups.length > 0 ? (
        <Overview groups={groups} onOpen={open} />
      ) : (
        <div className="rounded-2xl border border-dashed border-gray-200 dark:border-white/10 py-24 text-center">
          <p className="font-medium text-gray-700 dark:text-gray-300"><T value={"Noch keine Videos"} /></p>
          <p className="mt-1 text-sm text-gray-400 dark:text-gray-500"><T value={"Videos können im Admin-Bereich hinzugefügt werden."} /></p>
        </div>
      )}
    </div>
  )
}

export default function VideosPage() {
  return (
    <Suspense fallback={<div className="flex min-h-[60vh] items-center justify-center text-gray-400"><T value={"Laden…"} /></div>}>
      <VideosPageInner />
    </Suspense>
  )
}
