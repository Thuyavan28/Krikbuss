import { Rank } from '../../models/collections.ts'
export const standings = () =>
  Rank.aggregate([
    { $sort: { points: -1, exact: -1, userId: 1 } },
    {
      $addFields: {
        accuracy: { $round: [{ $multiply: [100, { $divide: ['$exact', '$count'] }] }, 1] },
      },
    },
  ])
