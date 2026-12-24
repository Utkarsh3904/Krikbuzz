import { Router } from 'express';
import { User } from '../models/index.js';
import { hashPassword, verifyPassword } from '../auth/password.js';
import { signToken } from '../auth/jwt.js';
import { requireAuth } from '../auth/middleware.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function createAuthRouter({ UserModel = User } = {}) {
  const router = Router();

  router.post('/signup', async (req, res, next) => {
    try {
      const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';

      if (!EMAIL_RE.test(email)) {
        return res.status(400).json({ error: 'Valid email is required' });
      }
      if (password.length < 6) {
        return res.status(400).json({ error: 'Password must be at least 6 characters' });
      }
      if (name.length < 2 || name.length > 60) {
        return res.status(400).json({ error: 'Name must be between 2 and 60 characters' });
      }

      const existing = await UserModel.findOne({ email });
      if (existing) {
        return res.status(409).json({ error: 'Email is already registered' });
      }

      const passwordHash = await hashPassword(password);
      // Security: always force role to "fan"; ignore any client-supplied role
      const user = await UserModel.create({
        email,
        name,
        passwordHash,
        role: 'fan',
      });

      const safeUser = user.toSafeJSON ? user.toSafeJSON() : {
        id: user._id.toString(),
        email: user.email,
        name: user.name,
        role: user.role,
        createdAt: user.createdAt,
      };
      const token = signToken(safeUser);
      return res.status(201).json({ token, user: safeUser });
    } catch (err) {
      if (err && err.code === 11000) {
        return res.status(409).json({ error: 'Email is already registered' });
      }
      return next(err);
    }
  });

  router.post('/login', async (req, res, next) => {
    try {
      const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
      const password = typeof req.body?.password === 'string' ? req.body.password : '';

      if (!email || !password) {
        return res.status(400).json({ error: 'Email and password are required' });
      }

      const query = UserModel.findOne({ email });
      const user = typeof query?.select === 'function' ? await query.select('+passwordHash') : await query;
      if (!user) {
        return res.status(401).json({ error: 'Invalid email or password' });
      }

      const ok = await verifyPassword(password, user.passwordHash);
      if (!ok) {
        return res.status(401).json({ error: 'Invalid email or password' });
      }

      const safeUser = user.toSafeJSON ? user.toSafeJSON() : {
        id: user._id.toString(),
        email: user.email,
        name: user.name,
        role: user.role,
        createdAt: user.createdAt,
      };
      const token = signToken(safeUser);
      return res.json({ token, user: safeUser });
    } catch (err) {
      return next(err);
    }
  });

  router.get('/me', requireAuth, (req, res) => {
    return res.json({ user: req.user });
  });

  return router;
}

export const authRouter = createAuthRouter();
