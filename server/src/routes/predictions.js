import { Router } from 'express';
import { Match, Prediction } from '../models/index.js';
import { requireAuth } from '../auth/middleware.js';
import { BUCKETS, getMatchLeaderboard } from '../cricket/predictions.js';

export function createPredictionsRouter({ MatchModel = Match, PredictionModel = Prediction } = {}) {
  const router = Router();

  router.post('/:id/predictions', requireAuth, async (req, res, next) => {
    try {
      const matchId = req.params.id;
      const innings = Number(req.body?.innings);
      const over = Number(req.body?.over);
      const bucket = typeof req.body?.bucket === 'string' ? req.body.bucket.trim() : '';

      if (!Number.isInteger(innings) || (innings !== 1 && innings !== 2)) {
        return res.status(400).json({ error: 'innings must be 1 or 2' });
      }
      if (!Number.isInteger(over) || over < 1) {
        return res.status(400).json({ error: 'over must be a positive integer' });
      }
      if (!BUCKETS.includes(bucket)) {
        return res.status(400).json({ error: 'bucket must be one of: 0-5, 6-10, 11+' });
      }

      const match = await MatchModel.findById(matchId).lean();
      if (!match) {
        return res.status(404).json({ error: 'Match not found' });
      }

      const open = match.openPrediction;
      if (!open || open.locked) {
        return res.status(409).json({
          error: 'Current prediction window is locked; wait for the next over to open',
        });
      }

      if (open.innings !== innings || open.over !== over) {
        return res.status(409).json({
          error: `Predictions are only open for Innings ${open.innings}, Over ${open.over}`,
          openPrediction: open,
        });
      }

      const prediction = await PredictionModel.create({
        matchId,
        cycle: open.cycle,
        userId: req.user.id,
        userName: req.user.name,
        innings,
        over,
        bucket,
        status: 'pending',
      });

      return res.status(201).json({ prediction });
    } catch (err) {
      if (err?.code === 11000) {
        return res.status(409).json({ error: 'You have already predicted this over' });
      }
      return next(err);
    }
  });

  router.get('/:id/predictions/me', requireAuth, async (req, res, next) => {
    try {
      const match = await MatchModel.findById(req.params.id).select('_id openPrediction').lean();
      if (!match) {
        return res.status(404).json({ error: 'Match not found' });
      }

      const predictions = await PredictionModel.find({
        matchId: req.params.id,
        userId: req.user.id,
      })
        .sort({ createdAt: -1 })
        .limit(50)
        .lean();

      return res.json({
        openPrediction: match.openPrediction,
        predictions,
      });
    } catch (err) {
      return next(err);
    }
  });

  router.get('/:id/leaderboard', async (req, res, next) => {
    try {
      const match = await MatchModel.findById(req.params.id).select('_id cycle').lean();
      if (!match) {
        return res.status(404).json({ error: 'Match not found' });
      }

      const leaderboard = await getMatchLeaderboard({
        matchId: req.params.id,
        cycle: match.cycle || 1,
        PredictionModel,
      });

      return res.json({ cycle: match.cycle || 1, leaderboard });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
