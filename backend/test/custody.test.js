const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const storage = require('../data/storage');
const custody = require('../services/custodyService');

// Each test runs against a fresh scratch data directory so the real archive
// files are never touched and cases stay isolated.
function seed(members, items) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'custody-test-'));
  storage.configure(dir);
  storage.writeDataAtomic('family', members);
  storage.writeDataAtomic('items', items);
  storage.writeDataAtomic('transfers', []);
  storage.writeDataAtomic('custodyRecords', []);
  storage.__setRenameFailure(null);
  return dir;
}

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

function itemHeldBy(custodianId) {
  return [{ id: 'item-1', name: '怀表', receiverId: custodianId, giverId: null, inheritorId: null }];
}

test('accept moves custody and appends exactly one immutable ledger record', () => {
  seed(baseFamily(), itemHeldBy(ALICE));
  const t = custody.requestTransfer('item-1', { fromId: ALICE, toId: BOB });
  const res = custody.acceptTransfer(t.id, BOB);

  assert.strictEqual(res.idempotent, false);
  assert.strictEqual(storage.getById('items', 'item-1').receiverId, BOB);
  const records = storage.getAll('custodyRecords');
  assert.strictEqual(records.length, 1);
  assert.strictEqual(records[0].fromId, ALICE);
  assert.strictEqual(records[0].toId, BOB);
  assert.strictEqual(storage.getById('transfers', t.id).status, 'accepted');
});

test('reject does not change custody and writes no ledger record', () => {
  seed(baseFamily(), itemHeldBy(ALICE));
  const t = custody.requestTransfer('item-1', { fromId: ALICE, toId: BOB });
  const res = custody.rejectTransfer(t.id, BOB);

  assert.strictEqual(res.transfer.status, 'rejected');
  assert.strictEqual(storage.getById('items', 'item-1').receiverId, ALICE);
  assert.strictEqual(storage.getAll('custodyRecords').length, 0);
});

test('cancel by initiator keeps custody unchanged', () => {
  seed(baseFamily(), itemHeldBy(ALICE));
  const t = custody.requestTransfer('item-1', { fromId: ALICE, toId: BOB });
  const res = custody.cancelTransfer(t.id, ALICE);

  assert.strictEqual(res.transfer.status, 'cancelled');
  assert.strictEqual(storage.getById('items', 'item-1').receiverId, ALICE);
  assert.strictEqual(storage.getAll('custodyRecords').length, 0);
});

test('repeating the same resolved operation returns original result without new records', () => {
  seed(baseFamily(), itemHeldBy(ALICE));
  const t = custody.requestTransfer('item-1', { fromId: ALICE, toId: BOB });
  const first = custody.acceptTransfer(t.id, BOB);
  const second = custody.acceptTransfer(t.id, BOB);

  assert.strictEqual(second.idempotent, true);
  assert.strictEqual(second.record.id, first.record.id);
  assert.strictEqual(storage.getAll('custodyRecords').length, 1);

  // Reject/cancel replays are idempotent too.
  seed(baseFamily(), itemHeldBy(ALICE));
  const t2 = custody.requestTransfer('item-1', { fromId: ALICE, toId: BOB });
  custody.rejectTransfer(t2.id, BOB);
  assert.strictEqual(custody.rejectTransfer(t2.id, BOB).idempotent, true);
});

test('a different operation on an already-resolved request conflicts', () => {
  seed(baseFamily(), itemHeldBy(ALICE));
  const t = custody.requestTransfer('item-1', { fromId: ALICE, toId: BOB });
  custody.rejectTransfer(t.id, BOB);
  assert.throws(() => custody.acceptTransfer(t.id, BOB), e => e.code === 'ALREADY_RESOLVED');
});

test('concurrent accept: only the first commits, second is idempotent replay', () => {
  seed(baseFamily(), itemHeldBy(ALICE));
  const t = custody.requestTransfer('item-1', { fromId: ALICE, toId: BOB });
  const r1 = custody.acceptTransfer(t.id, BOB);
  const r2 = custody.acceptTransfer(t.id, BOB);

  assert.strictEqual(r1.idempotent, false);
  assert.strictEqual(r2.idempotent, true);
  assert.strictEqual(storage.getAll('custodyRecords').length, 1);
  assert.strictEqual(storage.getById('items', 'item-1').receiverId, BOB);
});

test('only one pending request per item at a time', () => {
  seed(baseFamily(), itemHeldBy(ALICE));
  custody.requestTransfer('item-1', { fromId: ALICE, toId: BOB });
  assert.throws(
    () => custody.requestTransfer('item-1', { fromId: ALICE, toId: CAROL }),
    e => e.code === 'PENDING_EXISTS'
  );
});

test('illegal targets are rejected: self, missing, and deleted members', () => {
  seed(baseFamily(), itemHeldBy(ALICE));
  assert.throws(() => custody.requestTransfer('item-1', { fromId: ALICE, toId: ALICE }),
    e => e.code === 'SELF_TRANSFER');
  assert.throws(() => custody.requestTransfer('item-1', { fromId: ALICE, toId: 'ghost' }),
    e => e.code === 'TARGET_MISSING');

  // Deceased member cannot receive.
  const fam = baseFamily();
  fam[1].isAlive = false;
  seed(fam, itemHeldBy(ALICE));
  assert.throws(() => custody.requestTransfer('item-1', { fromId: ALICE, toId: BOB }),
    e => e.code === 'TARGET_NOT_ALIVE');
});

test('request from a non-custodian (stale custodian) fails with conflict', () => {
  seed(baseFamily(), itemHeldBy(ALICE));
  assert.throws(() => custody.requestTransfer('item-1', { fromId: BOB, toId: CAROL }),
    e => e.code === 'STALE_CUSTODIAN' && e.statusCode === 409);
});

test('stale request (custodian changed) fails on accept with conflict', () => {
  seed(baseFamily(), itemHeldBy(ALICE));
  // Alice -> Bob accepted, custody now Bob.
  const t1 = custody.requestTransfer('item-1', { fromId: ALICE, toId: BOB });
  custody.acceptTransfer(t1.id, BOB);
  // A separately-built request still based on Alice as custodian is now stale.
  storage.writeDataAtomic('transfers', [
    { id: 'stale', itemId: 'item-1', fromId: ALICE, toId: CAROL, status: 'pending', resolvedAt: null, custodyRecordId: null, createdAt: new Date().toISOString() }
  ]);
  assert.throws(() => custody.acceptTransfer('stale', CAROL), e => e.code === 'STALE_TRANSFER' && e.statusCode === 409);
});

test('write failure during accept leaves no partial commit (rollback)', () => {
  seed(baseFamily(), itemHeldBy(ALICE));
  const t = custody.requestTransfer('item-1', { fromId: ALICE, toId: BOB });

  // Fail while committing the ledger file, after items may already be staged.
  storage.__setRenameFailure('custodyRecords');
  assert.throws(() => custody.acceptTransfer(t.id, BOB));
  storage.__setRenameFailure(null);

  // Nothing changed: custody still Alice, no records, transfer still pending.
  assert.strictEqual(storage.getById('items', 'item-1').receiverId, ALICE);
  assert.strictEqual(storage.getAll('custodyRecords').length, 0);
  assert.strictEqual(storage.getById('transfers', t.id).status, 'pending');

  // And a subsequent real accept still succeeds cleanly.
  const res = custody.acceptTransfer(t.id, BOB);
  assert.strictEqual(res.idempotent, false);
  assert.strictEqual(storage.getById('items', 'item-1').receiverId, BOB);
  assert.strictEqual(storage.getAll('custodyRecords').length, 1);
});

// Reported scenario: A holds the item, A->B pending. On accept, the SECOND
// persistence file (transfers) fails to write. Items must NOT already show B,
// no ledger record may be appended, and the transfer must stay pending.
test('transfers-file write failure during accept rolls items + records + status back to snapshot', () => {
  seed(baseFamily(), itemHeldBy(ALICE));
  const t = custody.requestTransfer('item-1', { fromId: ALICE, toId: BOB });

  // The accept order is [items, custodyRecords, transfers]; failing on the
  // transfers commit means items + custodyRecords are already renamed on disk.
  storage.__setRenameFailure('transfers');
  assert.throws(() => custody.acceptTransfer(t.id, BOB));
  storage.__setRenameFailure(null);

  // Pre-operation snapshot must be fully restored.
  assert.strictEqual(storage.getById('items', 'item-1').receiverId, ALICE);
  assert.strictEqual(storage.getAll('custodyRecords').length, 0);
  assert.strictEqual(storage.getById('transfers', t.id).status, 'pending');
  assert.strictEqual(storage.getById('transfers', t.id).custodyRecordId, null);
});

// Same scenario but the failure fires AFTER the file's rename lands on disk,
// proving rollback reverts files whose own write actually succeeded.
test('post-commit write failure on transfers still rolls every file back', () => {
  seed(baseFamily(), itemHeldBy(ALICE));
  const t = custody.requestTransfer('item-1', { fromId: ALICE, toId: BOB });

  storage.__setRenameFailure('transfers', true);
  assert.throws(() => custody.acceptTransfer(t.id, BOB));
  storage.__setRenameFailure(null);

  assert.strictEqual(storage.getById('items', 'item-1').receiverId, ALICE);
  assert.strictEqual(storage.getAll('custodyRecords').length, 0);
  assert.strictEqual(storage.getById('transfers', t.id).status, 'pending');
});

// After a failed accept, retrying must complete exactly one transfer and
// produce exactly one immutable ledger record (no duplicate from the retry).
test('retry after write failure completes one transfer with a single record', () => {
  seed(baseFamily(), itemHeldBy(ALICE));
  const t = custody.requestTransfer('item-1', { fromId: ALICE, toId: BOB });

  storage.__setRenameFailure('transfers');
  assert.throws(() => custody.acceptTransfer(t.id, BOB));
  storage.__setRenameFailure(null);

  const res = custody.acceptTransfer(t.id, BOB);
  assert.strictEqual(res.idempotent, false);
  assert.strictEqual(storage.getById('items', 'item-1').receiverId, BOB);
  assert.strictEqual(storage.getById('transfers', t.id).status, 'accepted');

  const records = storage.getAll('custodyRecords');
  assert.strictEqual(records.length, 1);
  assert.strictEqual(records[0].fromId, ALICE);
  assert.strictEqual(records[0].toId, BOB);

  // A further accept is now an idempotent replay — still one record.
  const replay = custody.acceptTransfer(t.id, BOB);
  assert.strictEqual(replay.idempotent, true);
  assert.strictEqual(storage.getAll('custodyRecords').length, 1);
});

// --- operator identity enforcement (service layer) -------------------------

// Snapshot helper: assert the request/item/ledger are exactly unchanged.
function assertUnchanged(transferId, expectedStatus) {
  assert.strictEqual(storage.getById('items', 'item-1').receiverId, ALICE);
  assert.strictEqual(storage.getAll('custodyRecords').length, 0);
  assert.strictEqual(storage.getById('transfers', transferId).status, expectedStatus);
}

test('accept requires the receiver identity; missing/wrong/invalid are rejected and change nothing', () => {
  seed(baseFamily(), itemHeldBy(ALICE));
  const t = custody.requestTransfer('item-1', { fromId: ALICE, toId: BOB });

  // Missing identity -> 400.
  assert.throws(() => custody.acceptTransfer(t.id), e => e.code === 'MISSING_OPERATOR' && e.statusCode === 400);
  assertUnchanged(t.id, 'pending');

  // Wrong identity (initiator tries to accept) -> 403.
  assert.throws(() => custody.acceptTransfer(t.id, ALICE), e => e.code === 'FORBIDDEN_OPERATOR' && e.statusCode === 403);
  assertUnchanged(t.id, 'pending');

  // Unrelated member -> 403.
  assert.throws(() => custody.acceptTransfer(t.id, CAROL), e => e.code === 'FORBIDDEN_OPERATOR' && e.statusCode === 403);
  assertUnchanged(t.id, 'pending');

  // Invalidated identity (receiver deleted from family) -> 403.
  storage.writeDataAtomic('family', baseFamily().filter(m => m.id !== BOB));
  assert.throws(() => custody.acceptTransfer(t.id, BOB), e => e.code === 'INVALID_OPERATOR' && e.statusCode === 403);
  assertUnchanged(t.id, 'pending');
});

test('reject requires the receiver identity; only B may reject', () => {
  seed(baseFamily(), itemHeldBy(ALICE));
  const t = custody.requestTransfer('item-1', { fromId: ALICE, toId: BOB });

  assert.throws(() => custody.rejectTransfer(t.id), e => e.code === 'MISSING_OPERATOR');
  assert.throws(() => custody.rejectTransfer(t.id, ALICE), e => e.code === 'FORBIDDEN_OPERATOR');
  assert.throws(() => custody.rejectTransfer(t.id, CAROL), e => e.code === 'FORBIDDEN_OPERATOR');
  assertUnchanged(t.id, 'pending');

  const res = custody.rejectTransfer(t.id, BOB);
  assert.strictEqual(res.transfer.status, 'rejected');
});

test('cancel requires the initiator identity; only A may cancel', () => {
  seed(baseFamily(), itemHeldBy(ALICE));
  const t = custody.requestTransfer('item-1', { fromId: ALICE, toId: BOB });

  assert.throws(() => custody.cancelTransfer(t.id), e => e.code === 'MISSING_OPERATOR');
  // The receiver cannot cancel.
  assert.throws(() => custody.cancelTransfer(t.id, BOB), e => e.code === 'FORBIDDEN_OPERATOR');
  assert.throws(() => custody.cancelTransfer(t.id, CAROL), e => e.code === 'FORBIDDEN_OPERATOR');
  assertUnchanged(t.id, 'pending');

  const res = custody.cancelTransfer(t.id, ALICE);
  assert.strictEqual(res.transfer.status, 'cancelled');
});

test('idempotent replay only for the correct identity; wrong identity never gets an idempotent success', () => {
  seed(baseFamily(), itemHeldBy(ALICE));
  const t = custody.requestTransfer('item-1', { fromId: ALICE, toId: BOB });
  custody.acceptTransfer(t.id, BOB);

  // Correct identity replays idempotently.
  const replay = custody.acceptTransfer(t.id, BOB);
  assert.strictEqual(replay.idempotent, true);

  // Wrong identity is rejected even though the request is already accepted,
  // and it must not be treated as an idempotent success.
  assert.throws(() => custody.acceptTransfer(t.id, ALICE), e => e.code === 'FORBIDDEN_OPERATOR');
  assert.throws(() => custody.acceptTransfer(t.id, CAROL), e => e.code === 'FORBIDDEN_OPERATOR');
  assert.strictEqual(storage.getAll('custodyRecords').length, 1);
});
