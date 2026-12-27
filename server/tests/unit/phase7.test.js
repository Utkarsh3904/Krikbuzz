import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';

import { tryAcquireOrRenewLease, releaseLease } from '../../src/simulator/leaderLease.js';
import { createEventBus } from '../../src/realtime/eventBus.js';
import { createSlidingWindowLimiter } from '../../src/middleware/rateLimiter.js';

describe('Phase 7: Simulator Leader Lease', () => {
  it('allows only one active leader at a time and fails over on expiry or release', async () => {
    let leaseDoc = null;

    const fakeLeaseModel = {
      async findOneAndUpdate(filter, update) {
        const matchesOwner = leaseDoc && leaseDoc.ownerId === filter.$or[0].ownerId;
        const isExpired = leaseDoc && leaseDoc.leaseUntil < filter.$or[1].leaseUntil.$lt;

        if (!leaseDoc || matchesOwner || isExpired) {
          leaseDoc = { _id: filter._id, ...update.$set };
          return leaseDoc;
        }
        const err = new Error('Duplicate key');
        err.code = 11000;
        throw err;
      },
      async deleteOne(filter) {
        if (leaseDoc && leaseDoc._id === filter._id && leaseDoc.ownerId === filter.ownerId) {
          leaseDoc = null;
        }
      },
    };

    const t0 = new Date(1000);
    assert.equal(
      await tryAcquireOrRenewLease({
        matchId: 'demo',
        ownerId: 'instance-A',
        ttlMs: 10000,
        LeaseModel: fakeLeaseModel,
        now: t0,
      }),
      true
    );

    // Instance B cannot steal active lease
    assert.equal(
      await tryAcquireOrRenewLease({
        matchId: 'demo',
        ownerId: 'instance-B',
        ttlMs: 10000,
        LeaseModel: fakeLeaseModel,
        now: new Date(5000),
      }),
      false
    );

    // Instance A releases -> Instance B takes over immediately
    await releaseLease({ matchId: 'demo', ownerId: 'instance-A', LeaseModel: fakeLeaseModel });
    assert.equal(
      await tryAcquireOrRenewLease({
        matchId: 'demo',
        ownerId: 'instance-B',
        ttlMs: 10000,
        LeaseModel: fakeLeaseModel,
        now: new Date(5500),
      }),
      true
    );

    // After TTL expires, Instance A can take over
    assert.equal(
      await tryAcquireOrRenewLease({
        matchId: 'demo',
        ownerId: 'instance-A',
        ttlMs: 10000,
        LeaseModel: fakeLeaseModel,
        now: new Date(20000),
      }),
      true
    );
  });
});

describe('Phase 7: Redis Pub/Sub EventBus & Distributed Rate Limiter', () => {
  it('routes events across 2 instances via Redis pub/sub', async () => {
    const broker = new EventEmitter();
    const createMockRedis = () => {
      const client = new EventEmitter();
      const subs = new Set();
      broker.on('pub', ({ channel, message }) => {
        if (subs.has(channel)) {
          client.emit('message', channel, message);
        }
      });
      client.subscribe = async (ch) => subs.add(ch);
      client.unsubscribe = async (ch) => subs.delete(ch);
      client.publish = async (channel, message) => broker.emit('pub', { channel, message });
      client.quit = async () => {};
      return client;
    };

    const busA = createEventBus({
      redisUrl: 'redis://mock:6379',
      createRedisClient: createMockRedis,
    });
    const busB = createEventBus({
      redisUrl: 'redis://mock:6379',
      createRedisClient: createMockRedis,
    });

    assert.equal(busA.mode, 'redis');
    const receivedOnB = [];
    const unsub = busB.subscribe('demo', (msg) => receivedOnB.push(msg));

    await busA.publish('demo', { type: 'ball', seq: 99 });
    assert.equal(receivedOnB.length, 1);
    assert.equal(receivedOnB[0].seq, 99);

    unsub();
    await busA.close();
    await busB.close();
  });

  it('enforces 5-per-10s rate limit via Redis sorted set', async () => {
    const zset = [];
    const fakeRedis = {
      async zremrangebyscore(_k, _min, max) {
        for (let i = zset.length - 1; i >= 0; i--) {
          if (zset[i].score <= max) zset.splice(i, 1);
        }
      },
      async zcard() {
        return zset.length;
      },
      async zrange() {
        return zset[0] ? [zset[0].member, String(zset[0].score)] : [];
      },
      async zadd(_k, score, member) {
        zset.push({ score, member });
      },
      async pexpire() {},
    };

    const limiter = createSlidingWindowLimiter({
      maxRequests: 5,
      windowMs: 10_000,
      redisClient: fakeRedis,
    });

    for (let i = 0; i < 5; i++) {
      let nextCalled = false;
      await limiter(
        { user: { id: 'u1' } },
        { set: () => {}, status: () => ({ json: () => {} }) },
        () => {
          nextCalled = true;
        }
      );
      assert.equal(nextCalled, true);
    }

    let blockedStatus = 0;
    await limiter(
      { user: { id: 'u1' } },
      {
        set: () => {},
        status: (code) => {
          blockedStatus = code;
          return { json: () => {} };
        },
      },
      () => assert.fail('should be rate limited')
    );
    assert.equal(blockedStatus, 429);
  });
});
