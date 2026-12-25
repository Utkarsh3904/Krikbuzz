import { Router } from 'express';
import { Match, Ball, InningsSummary } from '../models/index.js';
import { computeMatchSnapshot } from '../cricket/engine.js';

export function createMatchesRouter({
  MatchModel = Match,
  BallModel = Ball,
  InningsSummaryModel = InningsSummary,
} = {}) {
  const router = Router();

  router.get('/', async (_req, res, next) => {
    try {
      const matches = await MatchModel.find().sort({ _id: 1 }).lean();
      const snapshots = await Promise.all(
        matches.map(async (match) => {
          const cycleBalls = await BallModel.find({
            matchId: match._id,
            cycle: match.cycle,
          })
            .sort({ seq: 1 })
            .lean();
          return computeMatchSnapshot(match, cycleBalls);
        })
      );
      return res.json({ matches: snapshots });
    } catch (err) {
      return next(err);
    }
  });

  router.get('/:id', async (req, res, next) => {
    try {
      const match = await MatchModel.findById(req.params.id).lean();
      if (!match) {
        return res.status(404).json({ error: 'Match not found' });
      }
      const [cycleBalls, summaries] = await Promise.all([
        BallModel.find({
          matchId: match._id,
          cycle: match.cycle,
        })
          .sort({ seq: 1 })
          .lean(),
        InningsSummaryModel
          ? InningsSummaryModel.find({ matchId: match._id, cycle: match.cycle })
              .sort({ innings: 1 })
              .lean()
          : Promise.resolve([]),
      ]);
      return res.json({
        match: {
          ...computeMatchSnapshot(match, cycleBalls),
          summaries,
        },
      });
    } catch (err) {
      return next(err);
    }
  });

  router.get('/:id/balls', async (req, res, next) => {
    try {
      const match = await MatchModel.findById(req.params.id).select('_id').lean();
      if (!match) {
        return res.status(404).json({ error: 'Match not found' });
      }

      const rawSince = req.query.since;
      let since = 0;
      if (rawSince !== undefined && rawSince !== '') {
        since = Number(rawSince);
        if (!Number.isInteger(since) || since < 0) {
          return res
            .status(400)
            .json({ error: 'Query parameter "since" must be a non-negative integer' });
        }
      }

      const balls = await BallModel.find({
        matchId: req.params.id,
        seq: { $gt: since },
      })
        .sort({ seq: 1 })
        .lean();

      return res.json({ balls });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
