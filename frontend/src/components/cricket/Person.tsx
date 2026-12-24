import { useContext, memo } from 'react'
import { type Match, type Snapshot } from '../../../../shared/model'
import { badge } from '../../../../shared/roster'
import { patch, sheet, useLive, read } from '../../stores/live'
import { Bat } from './TeamIcons'
import { ArchiveContext } from '../../context/ArchiveContext'
export function openPlayer(name: string, archive?: Snapshot) {
  if (archive) patch({ archive })
  const player = (read().archive || read().snapshot)?.match.players.flat().find((p) => p.name === name)
  if (player) {
    patch({ player })
    sheet(name)
  }
}
export function Badge({ name, m }: { name: string; m?: Match }) {
  const archived = useContext(ArchiveContext)
  const lineup = useLive((s) => (archived || s.archive || s.snapshot)?.match.lineups)
  const tag = badge(name, m || ({ lineups: lineup } as Match))
  return tag ? <span className="badge">{tag}</span> : null
}
export const Person = memo(function Person({
  name,
  small = false,
  active = false,
}: {
  name: string
  small?: boolean
  active?: boolean
}) {
  const archived = useContext(ArchiveContext)
  return (
    <button
      className={'player person ' + (small ? 'short' : '')}
      onClick={() => openPlayer(name, archived)}
    >
      <span>
        {name} {!small && <Badge name={name} />}
      </span>
      {active && <Bat />}
    </button>
  )
})
