import jwt from 'jsonwebtoken';
import { config } from '../config.js';

/**
 * Signs an HS256 JWT containing the user's id, identity, and role.
 */
export function signToken(user) {
  return jwt.sign(
    {
      sub: user.id || user._id.toString(),
      email: user.email,
      name: user.name,
      role: user.role,
    },
    config.jwtSecret,
    {
      algorithm: 'HS256',
      expiresIn: config.jwtExpiresIn,
    }
  );
}

/**
 * Verifies an HS256 JWT and returns the normalized user object.
 */
export function verifyToken(token) {
  const payload = jwt.verify(token, config.jwtSecret, {
    algorithms: ['HS256'],
  });
  return {
    id: payload.sub,
    email: payload.email,
    name: payload.name,
    role: payload.role,
  };
}
