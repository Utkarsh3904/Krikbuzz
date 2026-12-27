import { Router } from 'express';
import { Match, ChatMessage } from '../models/index.js';
import { requireAuth } from '../auth/middleware.js';
import { createSlidingWindowLimiter } from '../middleware/rateLimiter.js';
import { moderateChatMessage } from '../ai/moderation.js';

export function createChatRouter({
  MatchModel = Match,
  ChatMessageModel = ChatMessage,
  eventBus = null,
  moderateFn = moderateChatMessage,
  rateLimiter = createSlidingWindowLimiter({ maxRequests: 5, windowMs: 10_000 }),
} = {}) {
  const router = Router();

  router.get('/:id/chat', async (req, res, next) => {
    try {
      const match = await MatchModel.findById(req.params.id).select('_id cycle').lean();
      if (!match) {
        return res.status(404).json({ error: 'Match not found' });
      }

      const cycle = match.cycle || 1;
      const recent = await ChatMessageModel.find({ matchId: req.params.id, cycle })
        .sort({ createdAt: -1 })
        .limit(50)
        .lean();

      return res.json({ cycle, messages: recent.reverse() });
    } catch (err) {
      return next(err);
    }
  });

  // Order: Auth -> Rate limit (5/10s -> 429) -> Input check (400) -> AI Moderation (422) -> Save & WS fan-out
  router.post('/:id/chat', requireAuth, rateLimiter, async (req, res, next) => {
    try {
      const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
      if (!text || text.length > 500) {
        return res.status(400).json({ error: 'Chat text must be between 1 and 500 characters' });
      }

      const match = await MatchModel.findById(req.params.id).select('_id cycle').lean();
      if (!match) {
        return res.status(404).json({ error: 'Match not found' });
      }

      const modResult = await moderateFn(text);
      if (!modResult.allowed) {
        return res.status(422).json({
          error: 'Message blocked by moderation',
          reason: modResult.reason,
        });
      }

      const cycle = match.cycle || 1;
      const saved = await ChatMessageModel.create({
        matchId: req.params.id,
        cycle,
        userId: req.user.id,
        userName: req.user.name,
        userRole: req.user.role,
        text,
      });

      const message = saved.toObject ? saved.toObject() : saved;
      if (eventBus) {
        await eventBus.publish(req.params.id, { type: 'chat', message });
      }

      return res.status(201).json({ message });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
