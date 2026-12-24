import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';

import { hashPassword, verifyPassword } from '../../src/auth/password.js';
import { signToken, verifyToken } from '../../src/auth/jwt.js';
import { requireAuth, requireRole } from '../../src/auth/middleware.js';
import {
  Ball,
  BALL_TTL_SECONDS_CONST,
  Prediction,
  ScoredOver,
  InningsSummary,
  Match,
} from '../../src/models/index.js';
import { createApp } from '../../src/app.js';

function createFakeUserModel() {
  const byEmail = new Map();
  let seq = 1;

  return {
    findOne(filter) {
      const user = byEmail.get(filter.email) || null;
      const promise = Promise.resolve(user);
      promise.select = () => promise;
      return promise;
    },
    async create(doc) {
      if (byEmail.has(doc.email)) {
        const err = new Error('Duplicate key');
        err.code = 11000;
        throw err;
      }
      const saved = {
        _id: `user-${seq++}`,
        email: doc.email,
        name: doc.name,
        passwordHash: doc.passwordHash,
        role: doc.role,
        createdAt: new Date(),
        toSafeJSON() {
          return {
            id: this._id,
            email: this.email,
            name: this.name,
            role: this.role,
            createdAt: this.createdAt,
          };
        },
      };
      byEmail.set(doc.email, saved);
      return saved;
    },
  };
}

async function reqJson(baseUrl, path, { method = 'GET', body, token } = {}) {
  const headers = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (token) headers.authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const json = await res.json();
  return { status: res.status, json };
}

describe('Phase 1: Password & JWT helpers', () => {
  it('hashes and verifies passwords with random salts', async () => {
    const h1 = await hashPassword('secret123');
    const h2 = await hashPassword('secret123');
    assert.notEqual(h1, h2);
    assert.equal(await verifyPassword('secret123', h1), true);
    assert.equal(await verifyPassword('wrong', h1), false);
    assert.equal(await verifyPassword('secret123', 'malformed'), false);
  });

  it('signs and verifies HS256 JWT tokens', () => {
    const token = signToken({ id: 'u1', email: 'a@b.com', name: 'Virat', role: 'fan' });
    const decoded = verifyToken(token);
    assert.equal(decoded.id, 'u1');
    assert.equal(decoded.role, 'fan');
    assert.throws(() => verifyToken(`${token}tamper`));
  });

  it('enforces requireRole on middleware', () => {
    const res = {
      statusCode: 0,
      body: null,
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(payload) {
        this.body = payload;
        return this;
      },
    };
    let called = false;
    requireRole('admin')({ user: { id: '1', role: 'fan' } }, res, () => {
      called = true;
    });
    assert.equal(called, false);
    assert.equal(res.statusCode, 403);

    requireRole('admin')({ user: { id: '2', role: 'admin' } }, res, () => {
      called = true;
    });
    assert.equal(called, true);
  });

  it('rejects missing bearer token in requireAuth', () => {
    const res = {
      statusCode: 0,
      status(code) {
        this.statusCode = code;
        return this;
      },
      json() {
        return this;
      },
    };
    requireAuth({ headers: {} }, res, () => assert.fail('should not call next'));
    assert.equal(res.statusCode, 401);
  });
});

describe('Phase 1: Mongoose schemas & critical indexes', () => {
  it('defines a 6-hour TTL index on Ball.createdAt and unique (matchId, seq)', () => {
    const indexes = Ball.schema.indexes();
    const ttlIndex = indexes.find(
      ([spec, opts]) => spec.createdAt === 1 && opts?.expireAfterSeconds
    );
    assert.ok(ttlIndex, 'Expected TTL index on Ball.createdAt');
    assert.equal(ttlIndex[1].expireAfterSeconds, 21600);
    assert.equal(BALL_TTL_SECONDS_CONST, 21600);

    const uniqueSeq = indexes.find(
      ([spec, opts]) => spec.matchId === 1 && spec.seq === 1 && opts?.unique
    );
    assert.ok(uniqueSeq, 'Expected unique index on (matchId, seq)');
  });

  it('defines unique cycle-scoped indexes on Prediction, ScoredOver, and InningsSummary', () => {
    for (const model of [ScoredOver, InningsSummary]) {
      const idx = model.schema
        .indexes()
        .find(
          ([spec, opts]) =>
            spec.matchId === 1 && spec.cycle === 1 && spec.innings === 1 && opts?.unique
        );
      assert.ok(idx, `Expected unique cycle index on ${model.modelName}`);
    }

    const predIdx = Prediction.schema
      .indexes()
      .find(
        ([spec, opts]) =>
          spec.matchId === 1 &&
          spec.cycle === 1 &&
          spec.userId === 1 &&
          spec.innings === 1 &&
          spec.over === 1 &&
          opts?.unique
      );
    assert.ok(predIdx, 'Expected unique per-cycle per-user index on Prediction');
  });

  it('includes openPrediction atomic lock field on Match schema', () => {
    assert.ok(Match.schema.path('openPrediction.cycle'));
    assert.ok(Match.schema.path('openPrediction.innings'));
    assert.ok(Match.schema.path('openPrediction.over'));
    assert.ok(Match.schema.path('openPrediction.locked'));
  });
});

describe('Phase 1: Health & Auth HTTP contract', () => {
  let server;
  let baseUrl;

  before(async () => {
    const app = createApp({ UserModel: createFakeUserModel() });
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  it('GET /api/health returns status ok', async () => {
    const { status, json } = await reqJson(baseUrl, '/api/health');
    assert.equal(status, 200);
    assert.equal(json.status, 'ok');
  });

  it('POST /api/auth/signup creates a fan even if role=admin is passed', async () => {
    const { status, json } = await reqJson(baseUrl, '/api/auth/signup', {
      method: 'POST',
      body: { email: 'Fan@Example.com', password: 'password123', name: 'Rohit Fan', role: 'admin' },
    });
    assert.equal(status, 201);
    assert.ok(json.token);
    assert.equal(json.user.email, 'fan@example.com');
    assert.equal(json.user.role, 'fan');
  });

  it('rejects duplicate signup with 409', async () => {
    const { status } = await reqJson(baseUrl, '/api/auth/signup', {
      method: 'POST',
      body: { email: 'fan@example.com', password: 'password123', name: 'Dup User' },
    });
    assert.equal(status, 409);
  });

  it('logs in with valid creds and rejects invalid creds with 401', async () => {
    const bad = await reqJson(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'fan@example.com', password: 'wrongpassword' },
    });
    assert.equal(bad.status, 401);

    const ok = await reqJson(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'fan@example.com', password: 'password123' },
    });
    assert.equal(ok.status, 200);
    assert.ok(ok.json.token);
    assert.equal(ok.json.user.role, 'fan');

    const me = await reqJson(baseUrl, '/api/auth/me', { token: ok.json.token });
    assert.equal(me.status, 200);
    assert.equal(me.json.user.email, 'fan@example.com');

    const unauth = await reqJson(baseUrl, '/api/auth/me');
    assert.equal(unauth.status, 401);
  });
});
