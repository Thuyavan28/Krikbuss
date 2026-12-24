import { Game, Delivery } from '../models/collections.ts'
import type { Match, Ball } from '../../../shared/model.ts'
export const state = async (): Promise<Match> =>
  (await Game.findOne({ id: 'demo' }, { state: 1 }).lean<{ state: Match }>())!.state
export async function history(m: Match): Promise<Ball[]> {
  return Delivery.find({ cycleId: m.cycleId, seq: { $lte: m.seq } }, { _id: 0 })
    .sort({ seq: 1 })
    .lean<Ball[]>()
}
