import { Origami as KiteIcon, Star, Cat, Shield } from 'lucide-react'
import { teams } from '../../../../shared/model'
export function Crest({ team }: { team: number }) {
  const Mark = team >= 2 ? [KiteIcon, Cat, Shield, Star][team - 2] : undefined
  return (
    <i
      role="img"
      aria-label={teams[team].short}
      className={'crest team' + team + (Mark ? ' emblem' : '')}
    >
      {Mark && <Mark aria-hidden="true" />}
    </i>
  )
}
export function Bat({ variant = 'strike' }: { variant?: 'strike' | 'batter' | 'all-rounder' }) {
  return (
    <svg
      aria-label={variant === 'strike' ? 'On strike' : undefined}
      aria-hidden={variant !== 'strike' || undefined}
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="currentColor"
    >
      <path d="m2 16 12-12 6 6L8 22q-1 1-2 0l-4-4q-1-1 0-2M17 5l4-4 2 2-4 4Z" />
      {variant !== 'batter' && <circle cx="19" cy="19" r="3.5" />}
    </svg>
  )
}
