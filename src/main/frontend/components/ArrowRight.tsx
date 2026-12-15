/** Pfeil hinter Link- und Knopftexten (statt des Schriftzeichens, das je nach Schrift schief sitzt). */
export default function ArrowRight({ className = '' }: { className?: string }) {
  return (
    <svg className={`ml-1.5 inline-block h-[1em] w-[1em] shrink-0 align-[-0.125em] ${className}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.25} aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" d="M4 12h15m-6-6 6 6-6 6" />
    </svg>
  )
}
