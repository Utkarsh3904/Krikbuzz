import { EventEmitter } from 'node:events';
import Redis from 'ioredis';

const CHANNEL_PREFIX = 'krikbuzz:match:';

/**
 * Per-match event bus.
 * Uses Redis Pub/Sub when `redisUrl` is provided (G1 2-instance scale-out),
 * and falls back to an in-memory EventEmitter otherwise.
 */
export function createEventBus({
  redisUrl = '',
  createRedisClient = (url) => new Redis(url, { maxRetriesPerRequest: null }),
} = {}) {
  const emitter = new EventEmitter();
  emitter.setMaxListeners(0);

  if (!redisUrl) {
    return {
      mode: 'memory',
      redisClient: null,
      async publish(matchId, payload) {
        emitter.emit(`${CHANNEL_PREFIX}${matchId}`, payload);
      },
      subscribe(matchId, handler) {
        const channel = `${CHANNEL_PREFIX}${matchId}`;
        emitter.on(channel, handler);
        return () => emitter.off(channel, handler);
      },
      async close() {
        emitter.removeAllListeners();
      },
    };
  }

  const pub = createRedisClient(redisUrl);
  const sub = createRedisClient(redisUrl);
  const activeChannels = new Set();

  sub.on('message', (channel, raw) => {
    try {
      const payload = JSON.parse(raw);
      emitter.emit(channel, payload);
    } catch {
      // Ignore malformed pub/sub payloads
    }
  });

  return {
    mode: 'redis',
    redisClient: pub,

    async publish(matchId, payload) {
      await pub.publish(`${CHANNEL_PREFIX}${matchId}`, JSON.stringify(payload));
    },

    subscribe(matchId, handler) {
      const channel = `${CHANNEL_PREFIX}${matchId}`;
      if (!activeChannels.has(channel)) {
        activeChannels.add(channel);
        sub.subscribe(channel).catch(() => {});
      }
      emitter.on(channel, handler);
      return () => {
        emitter.off(channel, handler);
        if (emitter.listenerCount(channel) === 0 && activeChannels.has(channel)) {
          activeChannels.delete(channel);
          sub.unsubscribe(channel).catch(() => {});
        }
      };
    },

    async close() {
      emitter.removeAllListeners();
      activeChannels.clear();
      await Promise.allSettled([sub.quit(), pub.quit()]);
    },
  };
}
