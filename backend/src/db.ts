import { rosters, clubXI } from '../../shared/roster.ts'
import './env.ts'
import { productionIssues } from './config.ts'
import mongoose, { Schema } from 'mongoose'
import { randomBytes } from 'node:crypto'
import { mkdirSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import * as push from 'web-push'
import { Redis } from 'ioredis'
import pino from 'pino'
import { teams } from '../../shared/model.ts'
export const env = process.env,
  prod = env.NODE_ENV === 'production' || process.env.KRIKBUZZ_HTTP_ONLY === 'true',
  log = pino({ level: env.VITEST ? 'silent' : 'info' })
if (prod) {
  const issues = productionIssues(env)
  if (issues.length) throw Error('Missing or invalid settings: ' + issues.join(', '))
}
const localDir = resolve(import.meta.dirname, '../../.local')
if (!prod) {
  mkdirSync(localDir, { recursive: true })
  const f = resolve(localDir, 'keys.json')
  if (!existsSync(f))
    writeFileSync(
      f,
      JSON.stringify({ ...push.generateVAPIDKeys(), jwt: randomBytes(48).toString('hex') }),
      { mode: 0o600 },
    )
  const keys = JSON.parse(readFileSync(f, 'utf8'))
  env.JWT_SECRET ||= keys.jwt
  env.VAPID_PUBLIC_KEY ||= keys.publicKey
  env.VAPID_PRIVATE_KEY ||= keys.privateKey
}
export const secret = env.JWT_SECRET!
if (secret.length < 32) throw Error('Use a long JWT secret')
push.setVapidDetails(
  env.VAPID_SUBJECT || 'mailto:dev@localhost.local',
  env.VAPID_PUBLIC_KEY!,
  env.VAPID_PRIVATE_KEY!,
)
export const redis = env.REDIS_URL
  ? new Redis(env.REDIS_URL, {
      maxRetriesPerRequest: 1,
      lazyConnect: process.env.KRIKBUZZ_HTTP_ONLY === 'true',
      connectTimeout: 8000,
    })
  : null
redis?.on('error', () => log.warn('Redis connection unavailable'))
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
export const Outbox = model('outboxEvents', { ...event, payload: Object }, delivery, { seq: 1 })
export const tx = <T>(fn: (s: mongoose.ClientSession) => Promise<T>) =>
  mongoose.connection.transaction(fn)
// MongoDB 8 added a single bulk write command spanning multiple collections.
export let canBatchCollections = false
let closeLocal: (() => Promise<unknown>) | undefined
export async function connect() {
  let uri = env.MONGODB_URI
  if (process.env.KRIKBUZZ_HTTP_ONLY !== 'true' && !uri) {
    const { MongoMemoryReplSet } = await import('mongodb-memory-server-core')
    const dbPath = resolve(localDir, 'mongo')
    mkdirSync(dbPath, { recursive: true })
    const local = await MongoMemoryReplSet.create({
      binary: { version: '8.2.6' },
      instanceOpts: [{ port: 27187, dbPath }],
      replSet: { count: 1, storageEngine: 'wiredTiger' },
    })
    uri = local.getUri('krikbuzz')
    closeLocal = () => local.stop({ doCleanup: false })
  }
  if (!uri) throw new Error('Missing MONGODB_URI')
  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 8000,
    ...(process.env.KRIKBUZZ_HTTP_ONLY === 'true' ? { maxPoolSize: 5, maxIdleTimeMS: 60000 } : {}),
  })
  const hello = await mongoose.connection.db!.command({ hello: 1 })
  canBatchCollections = hello.maxWireVersion >= 25
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()))
  if (process.env.KRIKBUZZ_HTTP_ONLY !== 'true') await seedRoster()
}
export async function seedRoster() {
  for (const [k, t] of teams.entries()) {
    await Team.updateOne(
      { short: t.short },
      { $set: { short: t.short, name: t.name, lineup: clubXI(k) } },
      { upsert: true },
    )
    await Player.bulkWrite(
      rosters[k].map(({ teamIndex, ...meta }) => ({
        updateOne: { filter: { name: meta.name, team: t.short }, update: { $set: meta }, upsert: true },
      })),
    )
  }
}
export async function disconnect() {
  await mongoose.disconnect()
  await redis?.quit()
  await closeLocal?.()
}
