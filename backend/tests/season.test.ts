import { expect, test } from 'vitest'
import { advance, initial } from '../src/simulator/engine.ts'
import { pairing, sidesOf, teams, tossText } from '../../shared/model.ts'
import { matchAlert } from '../../shared/alerts.ts'
import { awards, badge, profiles } from '../../shared/roster.ts'
test('15 distinct fixtures use both playing XIs and actual winners across six clubs', () => {
  const seen = new Set<string>()
  for (let id = 1; id <= 15; id++) {
    const pair = pairing(id)
    expect(pair[0]).not.toBe(pair[1])
    seen.add(pair.slice().sort().join(','))
    let m = initial(0, id)
    const pairTeams = sidesOf(m)
    expect(m.players.map((x) => x.map((p) => p.name))).toEqual(pairTeams.map((t) => t.players))
    for (const side of m.players) {
      expect(side.map((p) => badge(p.name, m)).filter((b) => b.includes('WK'))).toHaveLength(1)
      expect(side.map((p) => badge(p.name, m)).filter((b) => b.startsWith('C'))).toHaveLength(1)
    }
    const first = advance(m, 'wd')
    m = first.match
    expect(matchAlert(m, first.ball)).toMatchObject({ kind: 'start', path: '/lineups' })
    expect(matchAlert(m, first.ball)?.body).toContain(tossText(m))
    const start = m.startedAt
    for (let n = 0; n < 10; n++) m = advance(m, 'W').match
    const last = advance(m, 4)
    expect(last.match.result).toContain(teams[pair[last.match.sides[1].team]].name)
    expect(last.match.startedAt).toBe(start)
    expect(matchAlert(last.match, last.ball)).toMatchObject({
      kind: 'result',
      body: last.match.result,
      path: '/archive/' + id,
    })
    expect(pair).toContain(profiles[awards(last.match).player.name].teamIndex)
  }
  expect(seen.size).toBe(15)
})
test('legacy snapshots stay Mumbai and Chennai even after the schedule changes', () => {
  const m = initial(45, 20, [0, 1])
  delete m.clubs
  delete m.toss
  expect(sidesOf(m).map((t) => t.short)).toEqual(['MUM', 'CHE'])
  expect(advance(m, 1).ball.batter).toBe('Vijay Raman')
})
