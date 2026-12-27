import { Prediction, ScoredOver } from '../models/index.js';

export const BUCKETS = ['0-5', '6-10', '11+'];

/**
 * Maps total runs scored in an over to its prediction bucket.
 */
export function getBucketForRuns(runs) {
  if (runs <= 5) return '0-5';
  if (runs <= 10) return '6-10';
  return '11+';
}

/**
 * Returns 10 for an exact bucket match, 3 for an adjacent bucket, 0 otherwise.
 */
export function calculatePredictionPoints(predictedBucket, actualBucket) {
  const predIdx = BUCKETS.indexOf(predictedBucket);
  const actualIdx = BUCKETS.indexOf(actualBucket);
  if (predIdx === -1 || actualIdx === -1) return 0;

  const diff = Math.abs(predIdx - actualIdx);
  if (diff === 0) return 10;
  if (diff === 1) return 3;
  return 0;
}

/**
 * Scores all pending predictions for a completed over in crash-safe order:
 * 1) Update pending predictions FIRST (filtering status: "pending")
 * 2) Insert ScoredOver LAST so a mid-flight crash can safely retry.
 */
export async function scoreCompletedOver({
  matchId,
  cycle,
  innings,
  over,
  actualRuns,
  PredictionModel = Prediction,
  ScoredOverModel = ScoredOver,
}) {
  const existingLedger = await ScoredOverModel.findOne({
    matchId,
    cycle,
    innings,
    over,
  }).lean();

  if (existingLedger) {
    return { alreadyScored: true, updatedCount: 0 };
  }

  const actualBucket = getBucketForRuns(actualRuns);
  const scoredAt = new Date();
  let updatedCount = 0;

  for (const bucket of BUCKETS) {
    const pointsAwarded = calculatePredictionPoints(bucket, actualBucket);
    const result = await PredictionModel.updateMany(
      { matchId, cycle, innings, over, status: 'pending', bucket },
      {
        $set: {
          status: 'scored',
          actualRuns,
          actualBucket,
          pointsAwarded,
          scoredAt,
        },
      }
    );
    updatedCount += result?.modifiedCount || 0;
  }

  try {
    await ScoredOverModel.create({
      matchId,
      cycle,
      innings,
      over,
      actualRuns,
      actualBucket,
      scoredAt,
    });
  } catch (err) {
    if (err?.code !== 11000) {
      throw err;
    }
  }

  return {
    alreadyScored: false,
    actualRuns,
    actualBucket,
    updatedCount,
  };
}

/**
 * Aggregates the live leaderboard directly from scored predictions for the active cycle.
 */
export async function getMatchLeaderboard({ matchId, cycle = null, PredictionModel = Prediction }) {
  const matchFilter = { matchId, status: 'scored' };
  if (cycle !== null && cycle !== undefined) {
    matchFilter.cycle = cycle;
  }

  const rows = await PredictionModel.aggregate([
    { $match: matchFilter },
    {
      $group: {
        _id: '$userId',
        name: { $last: '$userName' },
        points: { $sum: '$pointsAwarded' },
        exactHits: {
          $sum: { $cond: [{ $eq: ['$pointsAwarded', 10] }, 1, 0] },
        },
        adjacentHits: {
          $sum: { $cond: [{ $eq: ['$pointsAwarded', 3] }, 1, 0] },
        },
        predictionsScored: { $sum: 1 },
      },
    },
    { $sort: { points: -1, exactHits: -1, predictionsScored: 1, name: 1 } },
  ]);

  return rows.map((row, idx) => ({
    rank: idx + 1,
    userId: row._id.toString(),
    name: row.name,
    points: row.points,
    exactHits: row.exactHits,
    adjacentHits: row.adjacentHits,
    predictionsScored: row.predictionsScored,
  }));
}
