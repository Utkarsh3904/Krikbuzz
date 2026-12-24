import crypto from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(crypto.scrypt);
const KEY_LENGTH = 64;

/**
 * Hashes a plain password using scrypt with a random 16-byte salt.
 * Stored format: "<saltHex>:<hashHex>".
 */
export async function hashPassword(plainPassword) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derivedKey = await scrypt(plainPassword, salt, KEY_LENGTH);
  return `${salt}:${derivedKey.toString('hex')}`;
}

/**
 * Verifies a plain password against a stored "<saltHex>:<hashHex>" hash
 * using constant-time comparison to prevent timing attacks.
 */
export async function verifyPassword(plainPassword, storedHash) {
  if (typeof plainPassword !== 'string' || typeof storedHash !== 'string') {
    return false;
  }

  const [salt, expectedHex] = storedHash.split(':');
  if (!salt || !expectedHex) {
    return false;
  }

  const expectedKey = Buffer.from(expectedHex, 'hex');
  const derivedKey = await scrypt(plainPassword, salt, expectedKey.length);

  if (derivedKey.length !== expectedKey.length) {
    return false;
  }

  return crypto.timingSafeEqual(derivedKey, expectedKey);
}
