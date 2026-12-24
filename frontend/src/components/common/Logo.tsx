import { Link } from 'react-router-dom'
export function Logo() {
  return (
    <Link to="/" className="brand" aria-label="Krikbuzz Live home">
      <svg viewBox="0 0 44 34" width="42" fill="currentColor">
        <path d="M0 27 13 6h6L6 27zm9 0L22 6h6L15 27z" />
        <circle cx="31" cy="16.5" r="12" />
        <path
          d="M23 8q12 4 15 17m-17-14q11 4 14 16"
          stroke="var(--blue)"
          strokeWidth="1.9"
          strokeDasharray="2 1"
          fill="none"
        />
      </svg>
      KRIKBUZZ <span>LIVE</span>
    </Link>
  )
}
