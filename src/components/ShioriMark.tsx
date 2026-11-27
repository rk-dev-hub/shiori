/** Shiori のマーク（栞の形）。装飾なので読み上げない。 */
export function ShioriMark({ className = 'h-5 w-5' }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={className} fill="none">
      <rect x="4" y="2.5" width="16" height="19" rx="2.5" className="fill-brand-700" />
      <path d="M13 2.5h4v9.5l-2-1.6-2 1.6z" className="fill-shu-500" />
      <path d="M7.5 15.5h9M7.5 18h6" stroke="white" strokeOpacity="0.7" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  )
}
