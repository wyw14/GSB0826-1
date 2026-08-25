const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const storage = require('../data/storage');

const ALICE = 'alice-id';
const BOB = 'bob-id';
const CAROL = 'carol-id';

function baseFamily() {
  return [
    { id: ALICE, name: 'Alice', relation: '本人', isAlive: true },
    { id: BOB, name: 'Bob', relation: '父亲', isAlive: true },
    { id: CAROL, name: 'Carol', relation: '母亲', isAlive: true }
  ];
}

// Build a Fastify app wired to the transfer + item routes against a fresh
// scratch data dir, seeded with Alice holding item-1.
function buildApp() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'custody-http-'));
  storage.configure(dir);
  storage.__setRenameFailure(null);
  storage.writeDataAtomic('family', baseFamily());
  storage.writeDataAtomic('items', [{ id: 'item-1', name: '怀表', receiverId: ALICE, giverId: null, inheritorId: null }]);
  storage.writeDataAtomic('transfers', []);
  storage.writeDataAtomic('custodyRecords', []);

  const app = require('fastify')({ logger: false });
  app.register(require('../routes/items'));
  app.register(require('../routes/transfers'));
  return app;
}

async function createPending(app) {
  const r = await app.inject({
    method: 'POST', url: '/api/items/item-1/transfers',
    payload: { fromId: ALICE, toId: BOB }
  });
  assert.strictEqual(r.statusCode, 201);
  return JSON.parse(r.body).id;
}

function itemState() {
  return {
    receiverId: storage.getById('items', 'item-1').receiverId,
    records: storage.getAll('custodyRecords').length
  };
}

test('HTTP accept: missing operator -> 400, nothing changes', async () => {
  const app = buildApp();
  const tid = await createPending(app);

  const r = await app.inject({ method: 'POST', url: `/api/transfers/${tid}/accept`, payload: {} });
  assert.strictEqual(r.statusCode, 400);
  assert.strictEqual(JSON.parse(r.body).code, 'MISSING_OPERATOR');
  assert.deepStrictEqual(itemState(), { receiverId: ALICE, records: 0 });
  assert.strictEqual(storage.getById('transfers', tid).status, 'pending');
  await app.close();
});

test('HTTP accept: wrong operator (A) -> 403, nothing changes', async () => {
  const app = buildApp();
  const tid = await createPending(app);

  const r = await app.inject({ method: 'POST', url: `/api/transfers/${tid}/accept`, payload: { operatorId: ALICE } });
  assert.strictEqual(r.statusCode, 403);
  assert.strictEqual(JSON.parse(r.body).code, 'FORBIDDEN_OPERATOR');
  assert.deepStrictEqual(itemState(), { receiverId: ALICE, records: 0 });
  assert.strictEqual(storage.getById('transfers', tid).status, 'pending');
  await app.close();
});

test('HTTP accept: receiver (B) -> 200, custody moves and one record appended', async () => {
  const app = buildApp();
  const tid = await createPending(app);

  const r = await app.inject({ method: 'POST', url: `/api/transfers/${tid}/accept`, payload: { operatorId: BOB } });
  assert.strictEqual(r.statusCode, 200);
  assert.strictEqual(JSON.parse(r.body).idempotent, false);
  assert.deepStrictEqual(itemState(), { receiverId: BOB, records: 1 });

  // Idempotent replay by B stays 200 with a single record.
  const r2 = await app.inject({ method: 'POST', url: `/api/transfers/${tid}/accept`, payload: { operatorId: BOB } });
  assert.strictEqual(r2.statusCode, 200);
  assert.strictEqual(JSON.parse(r2.body).idempotent, true);
  assert.strictEqual(storage.getAll('custodyRecords').length, 1);
  await app.close();
});

test('HTTP reject: only receiver (B) may reject; wrong/missing -> 4xx', async () => {
  const app = buildApp();
  const tid = await createPending(app);

  let r = await app.inject({ method: 'POST', url: `/api/transfers/${tid}/reject`, payload: {} });
  assert.strictEqual(r.statusCode, 400);
  r = await app.inject({ method: 'POST', url: `/api/transfers/${tid}/reject`, payload: { operatorId: ALICE } });
  assert.strictEqual(r.statusCode, 403);
  assert.strictEqual(storage.getById('transfers', tid).status, 'pending');

  r = await app.inject({ method: 'POST', url: `/api/transfers/${tid}/reject`, payload: { operatorId: BOB } });
  assert.strictEqual(r.statusCode, 200);
  assert.strictEqual(storage.getById('transfers', tid).status, 'rejected');
  assert.deepStrictEqual(itemState(), { receiverId: ALICE, records: 0 });
  await app.close();
});

test('HTTP cancel: only initiator (A) may cancel; receiver (B) -> 403', async () => {
  const app = buildApp();
  const tid = await createPending(app);

  let r = await app.inject({ method: 'POST', url: `/api/transfers/${tid}/cancel`, payload: { operatorId: BOB } });
  assert.strictEqual(r.statusCode, 403);
  assert.strictEqual(storage.getById('transfers', tid).status, 'pending');

  r = await app.inject({ method: 'POST', url: `/api/transfers/${tid}/cancel`, payload: { operatorId: ALICE } });
  assert.strictEqual(r.statusCode, 200);
  assert.strictEqual(storage.getById('transfers', tid).status, 'cancelled');
  assert.deepStrictEqual(itemState(), { receiverId: ALICE, records: 0 });
  await app.close();
});

test('HTTP: invalidated operator (deleted member) -> 403', async () => {
  const app = buildApp();
  const tid = await createPending(app);
  // Delete Bob from the family after the request was raised.
  storage.writeDataAtomic('family', baseFamily().filter(m => m.id !== BOB));

  const r = await app.inject({ method: 'POST', url: `/api/transfers/${tid}/accept`, payload: { operatorId: BOB } });
  assert.strictEqual(r.statusCode, 403);
  assert.strictEqual(JSON.parse(r.body).code, 'INVALID_OPERATOR');
  assert.deepStrictEqual(itemState(), { receiverId: ALICE, records: 0 });
  assert.strictEqual(storage.getById('transfers', tid).status, 'pending');
  await app.close();
});

test('HTTP: PUT item cannot bypass transfer flow to change receiverId', async () => {
  const app = buildApp();
  const r = await app.inject({ method: 'PUT', url: '/api/items/item-1', payload: { receiverId: BOB } });
  assert.strictEqual(r.statusCode, 409);
  assert.strictEqual(JSON.parse(r.body).code, 'CUSTODY_LOCKED');
  assert.strictEqual(storage.getById('items', 'item-1').receiverId, ALICE);
  await app.close();
});
