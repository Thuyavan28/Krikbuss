import type { Ball, Stat, Innings } from '../../../shared/model.ts'
import { profiles } from '../../../shared/roster.ts'
import { mark } from '../../../shared/model.ts'
// Positions use a right-handed reference frame, clockwise from the straight boundary.
// Store the actual physical endpoint including the batter's hand at delivery time.
export function track(b: Ball, bat: Stat, bowler: Stat, i: Innings, rng: () => number) {
  const p = profiles[b.batter],
    style = profiles[b.bowler].bowlingStyle
  const spin = style.includes('spin'),
    hand = p.battingStyle.startsWith('Left') ? -1 : 1
  const attack =
    (b.over > 15 ? 0.35 : b.over <= 6 ? 0.2 : 0.08) + p.battingSkill / 250 - i.wickets * 0.018
  const short = rng() < (spin ? 0.13 : 0.27),
    full = !short && rng() < (b.over > 15 ? 0.6 : 0.36)
  const y = short ? 12 + rng() * 25 : full ? 68 + rng() * 26 : 37 + rng() * 31
  const lateral = b.extraType === 'wd' ? (rng() < 0.5 ? -47 : 47) : (rng() - 0.55) * 54
  b.pitch = {
    x: Math.round(50 + lateral * hand),
    y: Math.round(y),
    line:
      lateral < -32
        ? 'Wide outside off'
        : lateral < -8
          ? 'Off stump'
          : lateral > 32
            ? 'Wide down leg'
            : lateral > 8
              ? 'Leg stump'
              : 'Middle stump',
    length: y > 86 ? 'Yorker' : short ? 'Short' : full ? 'Full' : 'Good length',
    bowlingType: style,
    speed: Math.round((spin ? 74 : style.includes('medium') ? 113 : 128) + rng() * 16),
    outcome: mark(b),
  }
  if (!b.wicket && !b.extraType) {
    const n = b.batRuns
    const options: [string, string, number][] = short
      ? [
          ['Cut shot', 'Point', -93],
          ['Pull shot', 'Deep mid-wicket', 66],
          ['Hook shot', 'Fine leg', 140],
          ['Late cut', 'Third man', -142],
        ]
      : spin && rng() < 0.56
        ? [
            ['Sweep shot', 'Square leg', 95],
            ['Reverse sweep', 'Deep point', -99],
            ['Sweep shot', 'Deep square leg', 114],
          ]
        : [
            ['Cover drive', 'Deep cover', -57],
            ['Straight drive', 'Straight boundary', 0],
            ['Flick', 'Mid-wicket', 58],
            ['Drive', 'Long-off', -21],
            ['Flick', 'Long-on', 22],
            ['Cover drive', 'Cover', -47],
          ]
    const lane = options[Math.floor(rng() * options.length)]
    const angle = hand * (lane[2] + (rng() - 0.5) * 16)
    const dist =
      n === 0
        ? 3 + rng() * 7
        : n === 4
          ? 70
          : n === 6
            ? 74 + rng() * (7 + attack * 12)
            : [0, 16, 32, 48][n] + rng() * 16
    const loft = n === 6 || (n === 4 && rng() < attack)
    const theta = (angle * Math.PI) / 180
    b.shot = {
      shotType: n === 0 ? 'Defensive shot' : loft && Math.abs(angle) < 48 ? 'Lofted drive' : lane[0],
      direction: lane[1],
      angle: +angle.toFixed(2),
      distance: +dist.toFixed(1),
      endpointX: +(Math.sin(theta) * dist).toFixed(2),
      endpointY: +(-Math.cos(theta) * dist).toFixed(2),
      trajectoryType: loft ? 'Aerial' : 'Ground',
      battingHand: p.battingStyle,
    }
  }
  const notes: string[] = []
  for (const n of [50, 100]) {
    if (bat.runs >= n && bat.runs - b.batRuns < n)
      notes.push(bat.name + ' · ' + (n === 50 ? 'Half-century' : 'Century'))
    if (i.stand >= n && i.stand - b.total < n) notes.push(n + ' partnership')
  }
  if (b.wicket && [3, 5].includes(bowler.wickets))
    notes.push(bowler.name + ' · ' + bowler.wickets + ' wickets')
  if (notes.length) b.milestones = notes
}
