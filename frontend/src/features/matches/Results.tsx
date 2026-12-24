import { useQuery } from '@tanstack/react-query'
import { awards, profiles } from '../../../../shared/roster'
import { teams, sidesOf, overs, type Snapshot } from '../../../../shared/model'
import { Crest } from '../../components/cricket/TeamIcons'
import { Scorecard } from '../../components/cricket/Scoreboard'
import { ArchiveContext } from '../../context/ArchiveContext'
import { Person } from '../../components/cricket/Person'
import { api } from '../../services/api'
import { useLive } from '../../stores/live'
import { Trace } from '../../components/loaders/Trace'
type Archive = Snapshot & {
  standings: { name: string; _id: string; points: number }[]
  summaries: { highlights: string[]; source: string }[]
}
export function Results({ snapshot, latest }: { snapshot: Snapshot; latest: boolean }) {
  const user = useLive((s) => s.session?.user)
  const { data, isLoading, error } = useQuery<Archive | null>({
    queryKey: ['results', snapshot.match.cycleId, !!snapshot.match.result],
    queryFn: () => api('/results'),
    enabled: latest || !!snapshot.match.result,
  })

  if (latest && isLoading) return <Trace label="Fetching final scores" />
  if (latest && !data)
    return <p>{error?.message || 'Results will appear when the first match finishes.'}</p>
  const match = latest ? data!.match : snapshot.match,
    balls = latest ? data!.balls : snapshot.balls
  const finished = data?.match.cycleId === match.cycleId ? data : null
  const { player, bat, bowl } = awards(match)
  const winner = teams.findIndex((t) => match.result.startsWith(t.name))
  const summary = finished?.summaries.at(-1)
  const highlights = summary?.highlights || [
    bat.name + ' has scored ' + bat.runs + ' runs.',
    bowl ? bowl.name + ' has taken ' + bowl.wickets + ' wickets.' : 'No bowling figures yet.',
    balls.filter((b) => b.batRuns >= 4).length + ' boundaries recorded.',
  ]
  return (
    <ArchiveContext.Provider value={latest ? data || undefined : undefined}>
      <div className="stack result">
        <div className={'teamInfo colors' + winner}>
          {winner >= 0 && <Crest team={winner} />}
          <div>
            <small>MATCH {match.cycleId}</small>
            <h2>{match.result || 'Match in progress'}</h2>
            {match.sides.map((i) => (
              <p key={i.team}>
                {sidesOf(match)[i.team].short} {i.runs}/{i.wickets} ({overs(i.legal)})
              </p>
            ))}
          </div>
        </div>
        {match.result && (
          <div className="award">
            <h3>Player of the Match</h3>
            <Person name={player.name} />
            <p>
              {player.runs} runs · {player.wickets} wickets ·{' '}
              {teams[profiles[player.name].teamIndex].short}
            </p>
          </div>
        )}
        <div className="item">
          <span>Leading batter</span>
          <Person name={bat.name} small />
          <b>{bat.runs}</b>
        </div>
        {bowl && (
          <div className="item">
            <span>Best bowling</span>
            <Person name={bowl.name} small />
            <b>
              {bowl.wickets}/{bowl.conceded}
            </b>
          </div>
        )}
        <div>
          <h3>{summary?.source || 'Match data'} · Highlights</h3>
          {highlights.map((x) => (
            <p key={x}>{x}</p>
          ))}
        </div>
        {finished && (
          <>
            <h3>Final standings</h3>
            {user && (
              <b>Your points · {finished.standings.find((s) => s._id === user.id)?.points || 0}</b>
            )}
            {finished.standings.length ? (
              finished.standings.map((s, k) => (
                <div className="item" key={s._id}>
                  {k + 1}. {s.name}
                  <b>{s.points} pts</b>
                </div>
              ))
            ) : (
              <p>No settled predictions.</p>
            )}
            <Scorecard match={match} balls={balls} />
          </>
        )}
      </div>
    </ArchiveContext.Provider>
  )
}
