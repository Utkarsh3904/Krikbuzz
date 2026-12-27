import { SimulatorLease } from '../models/index.js';

/**
 * Atomically acquires or renews the simulator leader lease for a match.
 * Prevents two server instances sharing MongoDB from bowling duplicate balls.
 */
export async function tryAcquireOrRenewLease({
  matchId,
  ownerId,
  ttlMs = 10_000,
  LeaseModel = SimulatorLease,
  now = new Date(),
}) {
  const leaseUntil = new Date(now.getTime() + ttlMs);

  try {
    const doc = await LeaseModel.findOneAndUpdate(
      {
        _id: matchId,
        $or: [{ ownerId }, { leaseUntil: { $lt: now } }],
      },
      {
        $set: { ownerId, leaseUntil },
      },
      { upsert: true, new: true }
    );

    return Boolean(doc && doc.ownerId === ownerId);
  } catch (err) {
    // Another instance currently holds a non-expired lease (upsert hit duplicate _id)
    if (err?.code === 11000) {
      return false;
    }
    throw err;
  }
}

/**
 * Releases the leader lease on graceful shutdown so a standby instance can take over immediately.
 */
export async function releaseLease({ matchId, ownerId, LeaseModel = SimulatorLease }) {
  await LeaseModel.deleteOne({ _id: matchId, ownerId });
}
