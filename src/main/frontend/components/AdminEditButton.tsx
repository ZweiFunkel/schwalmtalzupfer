'use client'
import { T } from '@/lib/i18n/LanguageProvider'
import { usePathname } from 'next/navigation'
import { isAdmin, useAuth } from '@/lib/auth'

/** Seiten ohne CMS-Inhalt: dort gibt es im Admin nichts zu bearbeiten. */
const FIXED = ['admin', 'beitritt', 'gitarrenunterricht', 'impressum', 'kontakt', 'login', 'noten', 'profil', 'register', 'suche', 'page-shell-x7f2']

function target(path: string): { href: string; label: string } | null {
  const [first = '', ...rest] = path.split('/').filter(Boolean)
  const page = (slug: string) => ({ href: `/admin?tab=pages&page=${encodeURIComponent(slug)}`, label: 'Seite bearbeiten' })
  const files = { href: '/admin?tab=assets', label: 'Dateien verwalten' }
  if (first === '') return page('home')
  if (first === 'intern') {
    if (rest.length === 0) return page('intern')
    // Videos haben ihren eigenen Knopf, Merch hat keinen Admin-Bereich
    return rest[0] === 'kalender' ? { href: '/admin?tab=kalender', label: 'Kalender verwalten' } : null
  }
  if (first === 'galerie-intern') return files
  if (first === 'galerie') return rest.length === 0 ? page('galerie') : files
  return rest.length === 0 && !FIXED.includes(first) ? page(first) : null
}

export default function AdminEditButton() {
  const { user } = useAuth()
  const pathname = usePathname()
  const link = isAdmin(user) ? target(pathname ?? '/') : null
  if (!link) return null
  return (
    // bewusst <a>: der Admin liest ?tab=/?page= beim ersten Rendern, beim Wechsel per <Link> steht
    // dort noch die alte Adresse und man landet im zuletzt benutzten Reiter
    <a href={link.href}
      className="absolute right-4 top-3 z-30 rounded-lg border border-gray-200 dark:border-white/10 bg-white/90 dark:bg-slate-900/90 px-3 py-1.5 text-xs text-gray-600 dark:text-gray-300 shadow-sm hover:border-green-500/40 hover:text-green-500 transition">
      ✏️ <T value={link.label} />
    </a>
  )
}
