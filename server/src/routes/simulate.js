import { Router } from 'express';
import { requireAuth, requireRole } from '../auth/middleware.js';
import { createMatchSimulator } from '../simulator/matchSimulator.js';

export function createSimulateRouter({ getSimulator } = {}) {
  const router = Router();

  // Admin-only endpoint to step, inject a custom delivery, pause, resume, or reset
  router.post('/:id/simulate', requireAuth, requireRole('admin'), async (req, res, next) => {
    try {
      const matchId = req.params.id;
      const sim = getSimulator ? getSimulator(matchId) : createMatchSimulator({ matchId });

      const action = req.body?.action;
      if (action === 'pause') {
        const match = await sim.setPaused(true);
        return res.json({ match });
      }
      if (action === 'resume') {
        const match = await sim.setPaused(false);
        return res.json({ match });
      }
      if (action === 'reset') {
        const match = await sim.resetCycle();
        return res.json({ match });
      }

      const hasCustomBall =
        req.body &&
        (req.body.runs !== undefined ||
          req.body.runsBat !== undefined ||
          req.body.extrasType !== undefined ||
          req.body.isWicket !== undefined ||
          req.body.batter !== undefined ||
          req.body.bowler !== undefined);

      const result = await sim.bowlNextBall(hasCustomBall ? req.body : null);
      if (!result) {
        return res.status(409).json({ error: 'Simulator step already in progress' });
      }
      return res.json(result);
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
