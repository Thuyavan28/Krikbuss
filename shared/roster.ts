import { teams, type Match, type Stat } from './model.ts'
const roles = [
  'Opening batter',
  'Opening batter',
  'Top-order batter',
  'Middle-order batter',
  'Wicketkeeper-batter',
  'All-rounder',
  'All-rounder',
  'Fast bowler',
  'Spin bowler',
  'Medium-pace bowler',
  'Fast bowler',
]
const bowling = [
  '',
  '',
  '',
  '',
  '',
  'Right-arm off spin',
  'Left-arm spin',
  'Right-arm fast',
  'Leg spin',
  'Right-arm medium',
  'Left-arm fast',
]
export const rosters = teams.map((team, t) =>
  team.players.map((name, i) => {
    const playerId = team.short + '-' + (i + 1)
    return {
      playerId,
      name,
      teamId: team.short,
      teamIndex: t,
      portraitUrl: t < 2 ? '/players/' + playerId + '.webp' : '',
      jerseyNumber: [
        [18, 7, 34, 10, 21, 32, 48, 19, 56, 11, 99],
        [9, 23, 45, 17, 8, 5, 71, 22, 54, 77, 12],
      ][t % 2][i],
      primaryRole: roles[i],
      battingStyle: ([1, 4, 8, 10].includes((i + t) % 11) ? 'Left' : 'Right') + '-handed',
      bowlingStyle: bowling[i],
      battingSkill: 93 - i * 5 + t,
      bowlingSkill: i >= 6 ? 82 + i - t : 28 + 5 * i,
      fieldingSkill: 72 + ((i * 7 + t) % 23),
    }
  }),
)
export const profiles = Object.fromEntries(rosters.flat().map((p) => [p.name, p]))
export type Lineup = { xi: string[]; captain: string; vice: string; keeper: string }
export function validate(lineups: Lineup[], clubs: number[] = [0, 1]) {
  if (lineups.length !== 2) throw Error('Two teams required')
  lineups.forEach(({ xi, captain, vice, keeper }, t) => {
    if (
      xi.length !== 11 ||
      new Set(xi).size !== 11 ||
      !rosters[clubs[t]].every((p) => xi.includes(p.playerId)) ||
      captain === vice ||
      ![captain, vice, keeper].every((id) => xi.includes(id))
    )
      throw Error('Invalid playing XI')
  })
  return lineups
}
export const clubXI = (t: number) => {
  const r = rosters[t]
  return {
    xi: r.map((p) => p.playerId),
    captain: r[t % 2 ? 4 : 0].playerId,
    vice: r[t % 2 ? 1 : 4].playerId,
    keeper: r[4].playerId,
  }
}
export const defaultXI = (clubs: number[] = [0, 1]) => validate(clubs.map(clubXI), clubs)
export function badge(name: string, m?: Match) {
  const p = profiles[name],
    l = m?.lineups?.find((x) => x.xi.includes(p.playerId)) ?? clubXI(p.teamIndex)
  return [
    l.captain === p.playerId ? 'C' : l.vice === p.playerId ? 'VC' : '',
    l.keeper === p.playerId ? 'WK' : '',
  ]
    .filter(Boolean)
    .join('/')
}
export const merit = (p: Stat) => p.runs + 25 * p.wickets + p.maidens * 6
export function awards(m: Match) {
  const all = m.players.flat()
  return {
    player: all.slice().sort((a, b) => merit(b) - merit(a) || b.runs - a.runs)[0],
    bat: all.slice().sort((a, b) => b.runs - a.runs || a.balls - b.balls)[0],
    bowl: all
      .filter((p) => p.bowled)
      .sort((a, b) => b.wickets - a.wickets || a.conceded - b.conceded)[0],
  }
}
