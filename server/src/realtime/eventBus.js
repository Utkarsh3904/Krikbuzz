import { EventEmitter } from 'node:events';

/**
 * In-memory per-match event bus. Replaced/extended by Redis Pub/Sub in Phase 7.
 */
export function createEventBus() {
  const emitter = new EventEmitter();
  emitter.setMaxListeners(0);

  return {
    async publish(matchId, payload) {
      emitter.emit(`match:${matchId}`, payload);
    },

    subscribe(matchId, handler) {
      const channel = `match:${matchId}`;
      emitter.on(channel, handler);
      return () => {
        emitter.off(channel, handler);
      };
    },

    async close() {
      emitter.removeAllListeners();
    },
  };
}
