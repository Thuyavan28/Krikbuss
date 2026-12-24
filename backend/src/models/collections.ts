import mongoose, { Schema } from 'mongoose'
function model(
  name: string,
  fields: Record<string, any>,
  unique: string[],
  index?: Record<string, 1 | -1>,
) {
  const schema = new Schema(fields, { collection: name, versionKey: false })
  schema.index(Object.fromEntries(unique.map((k) => [k, 1 as const])), { unique: true })
  if (index) schema.index(index)
  return mongoose.model<any>(name, schema)
}
const cycle = { matchId: String, cycleId: Number },
  inning = { ...cycle, innings: Number },
  event = { ...inning, seq: Number },
  delivery = ['matchId', 'seq'],
  side = ['matchId', 'cycleId', 'innings']
export const User = model(
  'users',
  {
    name: String,
    email: { type: String, required: true },
    password: String,
    passwordHash: String,
    googleId: { type: String, unique: true, sparse: true },
    avatarUrl: String,
    avatarId: Schema.Types.ObjectId,
    themeSelected: Boolean,
    sessionVersion: Number,
    authProviders: [String],
    emailVerified: { type: Boolean, default: false },
    themePreference: { type: String, default: 'system' },
    createdAt: { type: Date, default: Date.now },
    updatedAt: { type: Date, default: Date.now },
    role: { type: String, enum: ['fan', 'admin'] },
  },
  ['email'],
)
export const Team = model('teams', { name: String, short: String, lineup: Object }, ['short'])
export const Player = model(
  'players',
  {
    team: String,
    name: String,
    playerId: { type: String, unique: true, sparse: true },
    teamId: String,
    portraitUrl: String,
    jerseyNumber: Number,
    primaryRole: String,
    battingStyle: String,
    bowlingStyle: String,
    battingSkill: Number,
    bowlingSkill: Number,
    fieldingSkill: Number,
  },
  ['team', 'name'],
)
export const Game = model(
  'matches',
  { id: String, state: Object, version: Number, nextAt: Number, guard: Number },
  ['id'],
)
export const Fixture = model(
  'fixtures',
  { ...cycle, clubs: [Number], first: Number, venue: String, format: String },
  ['matchId', 'cycleId'],
)
export const Cycle = model(
  'matchCycles',
  { ...cycle, result: String, at: Number, final: Object, standings: Array },
  ['matchId', 'cycleId'],
)
export const Side = model('innings', { ...inning, stats: Object }, side)
export const Stats = model('playerStats', { ...cycle, name: String, stats: Object }, [
  'matchId',
  'cycleId',
  'name',
])
export const Delivery = model(
  'balls',
  {
    ...event,
    over: Number,
    label: String,
    batter: String,
    bowler: String,
    batRuns: Number,
    extras: Number,
    extraType: String,
    total: Number,
    legal: Boolean,
    wicket: Boolean,
    score: Number,
    wickets: Number,
    legalBalls: Number,
    at: Number,
    overEnd: Boolean,
    overRuns: Number,
    end: Boolean,
    shot: Object,
    pitch: Object,
    milestones: { type: [String], default: undefined },
    commentary: String,
    source: String,
  },
  delivery,
  { cycleId: 1, innings: 1, seq: 1 },
)
export const Pick = model(
  'predictions',
  {
    ...inning,
    userId: String,
    name: String,
    over: Number,
    bucket: String,
    points: Number,
    status: String,
    runs: Number,
  },
  ['userId', ...side, 'over'],
  { cycleId: 1, innings: 1, status: 1, over: 1 },
)
export const Rank = model(
  'leaderboard',
  {
    matchId: String,
    userId: String,
    name: String,
    points: Number,
    exact: Number,
    count: Number,
    streak: Number,
  },
  ['matchId', 'userId'],
  { points: -1, exact: -1, userId: 1 },
)
export const Chat = model(
  'chatMessages',
  { matchId: String, userId: String, name: String, text: String, at: Number },
  ['matchId', '_id'],
  { matchId: 1, at: -1 },
)
export const Comment = model('commentaries', { ...event, text: String, source: String }, delivery)
export const Summary = model(
  'inningsSummaries',
  { ...event, highlights: [String], source: String },
  side,
)
export const Subscription = model(
  'pushSubscriptions',
  { endpoint: String, keys: Object, lastSeq: Number, matchAlerts: Boolean },
  ['endpoint'],
)
export const Outbox = model(
  'outboxEvents',
  { ...event, payload: Object, leaseUntil: Number },
  delivery,
  { seq: 1 },
)
