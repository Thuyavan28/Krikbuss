import { track } from './tracking.ts'
import { defaultXI } from '../../../shared/roster.ts'
import {
  sidesOf,
  pairing,
  type Pair,
  current,
  type Match,
  type Innings,
  type Extra,
  type Ball,
  type Stat,
} from '../../../shared/model.ts'
const innings = (team: number): Innings => ({
  team,
  runs: 0,
  wickets: 0,
  legal: 0,
  striker: 0,
  other: 1,
  bowler: 6,
  free: false,
  overRuns: 0,
  charged: 0,
  attempts: 0,
  stand: 0,
  standBalls: 0,
  extras: { wd: 0, nb: 0, b: 0, lb: 0 },
  done: false,
})
export function initial(seq = 0, cycleId = 1, clubs: Pair = pairing(cycleId)): Match {
  const players = sidesOf({ clubs }).map((t) =>
    t.players.map((name): Stat => ({
      name,
      runs: 0,
      balls: 0,
      fours: 0,
      sixes: 0,
      out: '',
      bowled: 0,
      conceded: 0,
      wickets: 0,
      maidens: 0,
      wd: 0,
      nb: 0,
    })),
  )
  return {
    id: 'demo',
    seq,
    cycleId,
    version: seq,
    players,
    clubs,
    toss: cycleId % 3 === 0 ? cycleId % 2 : (cycleId - 1) % 2,
    lineups: defaultXI(clubs),
    sides: [innings((cycleId - 1) % 2)],
    result: '',
    target: 0,
    innings: 1,
    updatedAt: Date.now(),
  }
}
type Outcome = number | Extra | 'W'
export function sample(m: Match, rng: () => number): Outcome {
  const i = current(m),
    rate = (i.runs * 6) / Math.max(i.legal, 1),
    required = m.target ? ((m.target - i.runs) * 6) / (120 - i.legal) : 8
  const skill = (10 - i.striker) * 0.016 - (i.bowler - 6) * 0.025
  const aggression = Math.min(
    1.7,
    Math.max(
      0.65,
      1 +
        (required - rate) * 0.035 +
        (i.legal >= 90 ? 0.33 : i.legal < 36 ? 0.09 : 0) -
        i.wickets * 0.035,
    ),
  )
  const weights: [Outcome, number][] = [
    [0, 32 / aggression],
    [1, 34],
    [2, 9],
    [3, 1],
    [4, 11 * (aggression + skill)],
    [6, 5 * (aggression + skill)],
    ['W', i.free ? 0 : 4.4 * (aggression - skill)],
    ['wd', 2.4],
    ['nb', 0.9],
    ['b', 0.6],
    ['lb', 1],
  ]
  let x = rng() * weights.reduce((n, w) => n + w[1], 0)
  for (const [out, w] of weights) if ((x -= w) < 0) return out
  return 1
}
// One pure state transition. A finished innings stays visible until the next delivery.
export function advance(previous: Match, outcome?: Outcome, rng = Math.random) {
  const m = previous.result ? initial(previous.seq, previous.cycleId + 1) : structuredClone(previous)
  m.lineups ??= defaultXI(m.clubs)
  const teams = sidesOf(m)
  if (current(m).done) {
    m.innings = 2
    m.sides.push(innings(1 - current({ ...m, innings: 1 }).team))
  }
  const i = current(m),
    bat = m.players[i.team][i.striker],
    bowl = m.players[1 - i.team][i.bowler]
  const out = outcome ?? sample(m, rng)
  const extraType: Extra | undefined = typeof out === 'string' && out !== 'W' ? out : undefined
  const legal = out !== 'wd' && out !== 'nb',
    wicket = out === 'W' && !i.free,
    batRuns = typeof out === 'number' ? out : 0
  const extras = extraType ? 1 : 0,
    total = extras + batRuns,
    charged = batRuns + Number(!legal)
  const over = Math.floor(i.legal / 6) + 1,
    label = over - 1 + '.' + ((i.legal % 6) + 1)
  if (legal) {
    i.legal++
    i.standBalls++
    bowl.bowled++
    i.free = false
  }
  if (out === 'nb') i.free = true
  if (out !== 'wd') bat.balls++
  if (extraType) i.extras[extraType]++
  if (!legal) bowl[out]++
  bat.runs += batRuns
  bat.fours += Number(out === 4)
  bat.sixes += Number(out === 6)
  bowl.conceded += charged
  i.charged += charged
  i.attempts++
  i.runs += total
  i.overRuns += total
  i.stand += total
  const swap = () => {
    ;[i.striker, i.other] = [i.other, i.striker]
  }
  if (wicket) {
    bat.out = 'b ' + bowl.name
    bowl.wickets++
    i.wickets++
    i.stand = i.standBalls = 0
    if (i.wickets < 10) i.striker = i.wickets + 1
  } else if (legal && total % 2) swap()
  const overEnd = legal && i.legal % 6 === 0,
    overRuns = i.overRuns
  i.done = i.wickets === 10 || i.legal === 120 || Boolean(m.target && i.runs >= m.target)
  if (overEnd) {
    if (!i.charged) bowl.maidens++
    i.attempts = i.overRuns = i.charged = 0
    if (!i.done) {
      swap()
      i.bowler = 6 + (over % 5)
    }
  }
  if (i.done) {
    if (m.innings === 1) m.target = i.runs + 1
    else
      m.result =
        i.runs >= m.target
          ? teams[i.team].name + ' won by ' + (10 - i.wickets) + ' wickets'
          : i.runs === m.target - 1
            ? 'Match tied'
            : teams[1 - i.team].name + ' won by ' + (m.target - 1 - i.runs) + ' runs'
  }
  m.seq++
  m.version++
  m.updatedAt = Date.now()
  if (!m.startedAt && m.innings === 1 && i.legal <= 1 && i.attempts === 1 && over === 1)
    m.startedAt = m.updatedAt
  const ball: Ball = {
    matchId: 'demo',
    cycleId: m.cycleId,
    seq: m.seq,
    innings: m.innings,
    over,
    label,
    batter: bat.name,
    bowler: bowl.name,
    batRuns,
    extraType,
    extras,
    total,
    legal,
    wicket,
    score: i.runs,
    wickets: i.wickets,
    legalBalls: i.legal,
    at: m.updatedAt,
    overEnd,
    overRuns,
    end: i.done,
    source: 'pending',
  }
  track(ball, bat, bowl, i, rng)
  return { match: m, ball }
}
