/** Three base vectors on a block. */
export default function Logo({ className = 'w-8 h-8' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={`shrink-0 ${className}`} aria-hidden="true">
      <defs>
        <linearGradient id="sunset" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ff7a59" /><stop offset="0.5" stopColor="#ff5c9d" /><stop offset="1" stopColor="#a06bff" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="6" fill="url(#sunset)" />
      <path d="M0 25h32v1a6 6 0 0 1-6 6H6a6 6 0 0 1-6-6z" fill="#000" opacity="0.18" />
      <path d="M9 23V8M6 11l3-3.5 3 3.5M9 23h15M21 20l3.5 3-3.5 3M9 23 21 11M16.5 10.5H21.5V15.5" fill="none" stroke="#1d0610" strokeWidth="2.75" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
