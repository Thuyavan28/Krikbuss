import { rosters, clubXI } from '../../../shared/roster.ts'
import { teams } from '../../../shared/model.ts'
import { Team, Player } from '../models/collections.ts'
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
