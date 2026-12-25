import { Router } from 'express';
import { Match, Ball, InningsSummary } from '../models/index.js';
import { requireAuth } from '../auth/middleware.js';
import { answerMatchQuestion } from '../ai/askEngine.js';

export function createAskRouter({
  MatchModel = Match,
  BallModel = Ball,
  InningsSummaryModel = InningsSummary,
  answerFn = answerMatchQuestion,
} = {}) {
  const router = Router();

  router.post('/:id/ask', requireAuth, async (req, res, next) => {
    try {
      const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
      if (!question || question.length > 300) {
        return res.status(400).json({ error: 'Question must be between 1 and 300 characters' });
      }

      const match = await MatchModel.findById(req.params.id).lean();
      if (!match) {
        return res.status(404).json({ error: 'Match not found' });
      }

      const [cycleBalls, summaries] = await Promise.all([
        BallModel.find({ matchId: match._id, cycle: match.cycle }).sort({ seq: 1 }).lean(),
        InningsSummaryModel.find({ matchId: match._id, cycle: match.cycle })
          .sort({ innings: 1 })
          .lean(),
      ]);

      const result = await answerFn({
        question,
        match,
        cycleBalls,
        summaries,
      });

      return res.json(result);
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
