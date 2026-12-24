export function Trace({ label, compact = false }: { label: string; compact?: boolean }) {
  return (
    <span className={'seam ' + (compact ? 'compact' : '')} role="status">
      <svg viewBox="0 0 100 40" width="84" height="34" aria-hidden="true">
        <path stroke="currentColor" strokeWidth="2" d="M12 2v36M88 2v36" />
        <path d="M13 8H87V32H13Z" stroke="currentColor" strokeDasharray="3 2" fill="none" />
        <g>
          <circle r="6" fill="currentColor" />
          <path d="M-4 -4Q2 -1 3 5M-2 -5Q4 -1 5 3" stroke="var(--blue)" fill="none" />
        </g>
      </svg>
      {label}
    </span>
  )
}
