export const teams = [
  {
    name: 'Mumbai Falcons',
    short: 'MUM',
    players: [
      'Arjun Mehta',
      'Kabir Shah',
      'Dev Malhotra',
      'Rohan Iyer',
      'Aman Roy',
      'Kunal Singh',
      'Aditya Nair',
      'Yash Rana',
      'Ravi Patel',
      'Mohit Sen',
      'Ali Khan',
    ],
  },
  {
    name: 'Chennai Lions',
    short: 'CHE',
    players: [
      'Vijay Raman',
      'Sai Kumar',
      'Varun Das',
      'Rahul Menon',
      'Nikhil Rao',
      'Arun Dev',
      'Kiran Babu',
      'Ajay Prasad',
      'Surya Raj',
      'Ashwin Ravi',
      'Vikram Paul',
    ],
  },
  {
    name: 'Delhi Kites',
    short: 'DEL',
    players: [
      'Neel Khanna',
      'Dhruv Sethi',
      'Harsh Vaid',
      'Om Batra',
      'Jay Arora',
      'Kartik Gill',
      'Naman Sahni',
      'Abhay Kapoor',
      'Bharat Kohli',
      'Ankit Rathi',
      'Laksh Jain',
    ],
  },
  {
    name: 'Kolkata Tigers',
    short: 'KOL',
    players: [
      'Anirban Dey',
      'Joy Bose',
      'Raj Ghosh',
      'Samir Das',
      'Tapan Kar',
      'Siddharth Pal',
      'Parth Roy',
      'Ritwik Saha',
      'Manav Dutta',
      'Arijit Sen',
      'Abir Basu',
    ],
  },
  {
    name: 'Bengaluru Bulls',
    short: 'BLR',
    players: [
      'Vinay Kamath',
      'Akash Gowda',
      'Rishi Hegde',
      'Shrey Nayak',
      'Akhil Shetty',
      'Deepak Pai',
      'Manoj Bhat',
      'Keshav Rao',
      'Nitin Kumar',
      'Vivek Joshi',
      'Pranav Dev',
    ],
  },
  {
    name: 'Hyderabad Stars',
    short: 'HYD',
    players: [
      'Krish Reddy',
      'Rohan Varma',
      'Tariq Mir',
      'Venu Naidu',
      'Gopal Raj',
      'Mahesh Rao',
      'Samar Ali',
      'Kiran Teja',
      'Ayaan Khan',
      'Vishnu Das',
      'Adil Ahmed',
    ],
  },
]
export type Pair = [number, number]
// Innings index one of the two local slots. The club IDs never change for an archived match.
export function pairing(id: number): Pair {
  const round: Pair[] = [
    [0, 1],
    [2, 3],
    [4, 5],
    [0, 2],
    [1, 4],
    [3, 5],
    [0, 4],
    [1, 3],
    [2, 5],
    [0, 3],
    [1, 5],
    [2, 4],
    [0, 5],
    [1, 2],
    [3, 4],
  ]
  return [...round[(id - 1) % round.length]]
}
export const club = (m: { clubs?: Pair }, slot: number) => m.clubs?.[slot] ?? slot
export const sidesOf = (m: { clubs?: Pair }) => [teams[club(m, 0)], teams[club(m, 1)]]
export const tossText = (m: Match) => {
  const bat = m.sides[0].team,
    toss = m.toss ?? bat
  return sidesOf(m)[toss].name + ' won the toss and chose to ' + (toss === bat ? 'bat' : 'bowl')
}
export const buckets = ['0-5', '6-10', '11+'] as const
export type Bucket = (typeof buckets)[number]
export type Extra = 'wd' | 'nb' | 'b' | 'lb'
export type Stat = {
  name: string
  runs: number
  balls: number
  fours: number
  sixes: number
  out: string
  bowled: number
  conceded: number
  wickets: number
  maidens: number
  wd: number
  nb: number
}
export type Innings = {
  team: number
  runs: number
  wickets: number
  legal: number
  striker: number
  other: number
  bowler: number
  free: boolean
  overRuns: number
  charged: number
  attempts: number
  stand: number
  standBalls: number
  extras: Record<Extra, number>
  done: boolean
}
export type Fixture = { clubs?: Pair; cycleId: number; first: number; venue: string; format: 'T20' }
export type Theme = 'light' | 'dark' | 'system'
export type Lineup = { xi: string[]; captain: string; vice: string; keeper: string }
export type Match = {
  clubs?: Pair
  startedAt?: number
  venue?: string
  toss?: number
  lineups?: Lineup[]
  id: 'demo'
  cycleId: number
  seq: number
  version: number
  innings: number
  result: string
  target: number
  sides: Innings[]
  players: Stat[][]
  updatedAt: number
}
export type Ball = {
  matchId: 'demo'
  cycleId: number
  seq: number
  innings: number
  over: number
  label: string
  batter: string
  bowler: string
  batRuns: number
  extras: number
  extraType?: Extra
  total: number
  legal: boolean
  wicket: boolean
  score: number
  wickets: number
  legalBalls: number
  at: number
  overEnd: boolean
  overRuns: number
  end: boolean
  shot?: {
    shotType: string
    direction: string
    angle: number
    distance: number
    endpointX: number
    endpointY: number
    trajectoryType: string
    battingHand: string
  }
  pitch?: {
    line: string
    length: string
    x: number
    y: number
    bowlingType: string
    speed: number
    outcome: string
  }
  milestones?: string[]
  commentary?: string
  source?: string
}
export type User = {
  email?: string
  createdAt?: string
  authProviders?: string[]
  avatarUrl?: string
  themePreference?: Theme
  themeSelected?: boolean
  id: string
  name: string
  role: 'fan' | 'admin'
}
export type Snapshot = { match: Match; balls: Ball[] }
export const current = (m: Match) => m.sides[m.innings - 1]
export const overs = (n: number) => Math.floor(n / 6) + '.' + (n % 6)
export const rate = (r: number, b: number, scale = 6) => (b ? ((r * scale) / b).toFixed(2) : '—')
export function upcoming(m: Match) {
  const i = current(m)
  if (i.done) return 0
  const over = Math.floor(i.legal / 6) + 1 + Number(i.attempts > 0)
  return over <= 20 ? over : 0
}
export const mark = (b: Ball) =>
  b.wicket ? 'W' : b.extraType ? b.total + b.extraType : String(b.total)
export function fact(b: Ball) {
  if (b.wicket) return b.batter + ' is bowled! ' + b.bowler + ' takes the wicket.'
  if (b.extraType)
    return (
      { wd: 'Wide', nb: 'No-ball', lb: 'Leg bye', b: 'Bye' }[b.extraType] +
      '. ' +
      b.total +
      ' added to the total.' +
      (b.extraType === 'nb' ? ' Free hit next.' : '')
    )
  return b.batRuns === 0
    ? 'No run. ' + b.bowler + ' keeps ' + b.batter + ' scoreless.'
    : b.batter +
        [
          '',
          ' takes a single.',
          ' collects two runs.',
          ' runs three.',
          ' finds the boundary for four.',
          '',
          ' clears the rope for six.',
        ][b.batRuns]
}
