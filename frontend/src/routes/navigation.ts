import { House, Radio, Target, MessagesSquare, Trophy } from 'lucide-react'
export const top = [
  ['/live', 'Overview'],
  ['/commentary', 'Commentary'],
  ['/scorecard', 'Scorecard'],
  ['/analytics', 'Analytics'],
  ['/lineups', 'Lineups'],
]
export const destinations = [
  ['/', 'Home', House],
  ['/matches', 'Matches', Radio],
  ['/predictions', 'Predictions', Target],
  ['/leaderboard', 'Leaderboard', Trophy],
  ['/fans', 'Fan Zone', MessagesSquare],
] as const
