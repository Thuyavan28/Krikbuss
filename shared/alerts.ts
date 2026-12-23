import { sidesOf, tossText, type Match, type Ball } from './model.ts'
export type MatchAlert = {
  title: string
  body: string
  path: string
  kind: 'result' | 'start' | 'wicket'
}
export function matchAlert(m: Match, b: Ball): MatchAlert | undefined {
  if (m.result && b.end && b.innings === 2)
    return {
      kind: 'result',
      title: 'Match ' + m.cycleId + ' · Final',
      body: m.result,
      path: '/archive/' + m.cycleId,
    }
  if (m.startedAt === b.at)
    return {
      kind: 'start',
      title:
        'Match ' +
        m.cycleId +
        ' · ' +
        sidesOf(m)
          .map((t) => t.short)
          .join(' v '),
      body: tossText(m) + '. See the playing XI.',
      path: '/lineups',
    }
}
export const wicketAlert = (ball: Ball): MatchAlert => ({
  kind: 'wicket',
  title: 'Wicket · ' + ball.score + '/' + ball.wickets,
  body: ball.batter + ' bowled by ' + ball.bowler + ' · ' + ball.label + ' overs',
  path: '/commentary',
})
