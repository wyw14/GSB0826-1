const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { v4: uuidv4 } = require('uuid');

function createTestEnv() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'custody-test-'));

  process.env.DATA_DIR = tmpDir;
  process.env.UPLOADS_DIR = path.join(tmpDir, 'uploads');

  const storagePath = require.resolve('../data/storage');
  const servicePath = require.resolve('../services/custodyTransfer');
  delete require.cache[storagePath];
  delete require.cache[servicePath];

  const storage = require('../data/storage');
  const custodyTransfer = require('../services/custodyTransfer');

  storage.initData();

  return { tmpDir, storage, custodyTransfer, cleanup: () => {
    delete process.env.DATA_DIR;
    delete process.env.UPLOADS_DIR;
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (e) {}
  }};
}

function setupTestData(storage) {
  const memberA = { id: uuidv4(), name: '张三', relation: '父亲', isAlive: true };
  const memberB = { id: uuidv4(), name: '李四', relation: '母亲', isAlive: true };
  const memberC = { id: uuidv4(), name: '王五', relation: '祖父', isAlive: false };
  const memberD = { id: uuidv4(), name: '赵六', relation: '叔叔', isAlive: true };

  storage.writeData('family', [memberA, memberB, memberC, memberD]);

  const item = {
    id: uuidv4(),
    name: '玉佩',
    category: '珠宝首饰',
    receiverId: memberA.id,
    giverId: memberC.id,
    inheritorId: memberD.id
  };
  storage.writeData('items', [item]);

  return { memberA, memberB, memberC, memberD, item };
}

test('initiateTransfer - successfully creates a pending transfer', () => {
  const env = createTestEnv();
  try {
    const { storage, custodyTransfer } = env;
    const { memberA, memberB, item } = setupTestData(storage);

    const transfer = custodyTransfer.initiateTransfer(item.id, memberA.id, memberB.id);

    assert.strictEqual(transfer.status, 'pending');
    assert.strictEqual(transfer.itemId, item.id);
    assert.strictEqual(transfer.fromUserId, memberA.id);
    assert.strictEqual(transfer.toUserId, memberB.id);
    assert.ok(transfer.id);
    assert.ok(transfer.createdAt);
    assert.strictEqual(transfer.processedAt, null);

    const transfers = storage.getAll('transfers');
    assert.strictEqual(transfers.length, 1);
  } finally {
    env.cleanup();
  }
});

test('initiateTransfer - fails when item does not exist', () => {
  const env = createTestEnv();
  try {
    const { storage, custodyTransfer } = env;
    const { memberA, memberB } = setupTestData(storage);

    assert.throws(
      () => custodyTransfer.initiateTransfer(uuidv4(), memberA.id, memberB.id),
      { code: 'ITEM_NOT_FOUND', statusCode: 404 }
    );
  } finally {
    env.cleanup();
  }
});

test('initiateTransfer - fails when from user is not current custodian', () => {
  const env = createTestEnv();
  try {
    const { storage, custodyTransfer } = env;
    const { memberB, memberD, item } = setupTestData(storage);

    assert.throws(
      () => custodyTransfer.initiateTransfer(item.id, memberB.id, memberD.id),
      { code: 'NOT_CURRENT_CUSTODIAN', statusCode: 403 }
    );
  } finally {
    env.cleanup();
  }
});

test('initiateTransfer - fails when transferring to self', () => {
  const env = createTestEnv();
  try {
    const { storage, custodyTransfer } = env;
    const { memberA, item } = setupTestData(storage);

    assert.throws(
      () => custodyTransfer.initiateTransfer(item.id, memberA.id, memberA.id),
      { code: 'SELF_TRANSFER' }
    );
  } finally {
    env.cleanup();
  }
});

test('initiateTransfer - fails when target member does not exist', () => {
  const env = createTestEnv();
  try {
    const { storage, custodyTransfer } = env;
    const { memberA, item } = setupTestData(storage);

    assert.throws(
      () => custodyTransfer.initiateTransfer(item.id, memberA.id, uuidv4()),
      { code: 'MEMBER_NOT_FOUND', statusCode: 404 }
    );
  } finally {
    env.cleanup();
  }
});

test('initiateTransfer - fails when target member is deleted (isAlive=false)', () => {
  const env = createTestEnv();
  try {
    const { storage, custodyTransfer } = env;
    const { memberA, memberC, item } = setupTestData(storage);

    assert.throws(
      () => custodyTransfer.initiateTransfer(item.id, memberA.id, memberC.id),
      { code: 'MEMBER_DELETED' }
    );
  } finally {
    env.cleanup();
  }
});

test('initiateTransfer - fails when there is already a pending transfer', () => {
  const env = createTestEnv();
  try {
    const { storage, custodyTransfer } = env;
    const { memberA, memberB, memberD, item } = setupTestData(storage);

    custodyTransfer.initiateTransfer(item.id, memberA.id, memberB.id);

    assert.throws(
      () => custodyTransfer.initiateTransfer(item.id, memberA.id, memberD.id),
      { code: 'PENDING_TRANSFER_EXISTS', statusCode: 409 }
    );
  } finally {
    env.cleanup();
  }
});

test('initiateTransfer - fails when item has no custodian (receiverId is null)', () => {
  const env = createTestEnv();
  try {
    const { storage, custodyTransfer } = env;
    const { memberA, memberB } = setupTestData(storage);
    const itemNoCustodian = {
      id: uuidv4(),
      name: '无名物品',
      receiverId: null
    };
    storage.writeData('items', [itemNoCustodian]);

    assert.throws(
      () => custodyTransfer.initiateTransfer(itemNoCustodian.id, memberA.id, memberB.id),
      { code: 'NO_CUSTODIAN' }
    );
  } finally {
    env.cleanup();
  }
});

test('acceptTransfer - successfully accepts and updates custodian', () => {
  const env = createTestEnv();
  try {
    const { storage, custodyTransfer } = env;
    const { memberA, memberB, item } = setupTestData(storage);

    const transfer = custodyTransfer.initiateTransfer(item.id, memberA.id, memberB.id);
    const result = custodyTransfer.acceptTransfer(transfer.id, memberB.id);

    assert.strictEqual(result.alreadyProcessed, false);
    assert.strictEqual(result.transfer.status, 'accepted');
    assert.ok(result.transfer.processedAt);
    assert.ok(result.custodyRecord);
    assert.strictEqual(result.custodyRecord.fromUserId, memberA.id);
    assert.strictEqual(result.custodyRecord.toUserId, memberB.id);
    assert.strictEqual(result.custodyRecord.itemId, item.id);
    assert.strictEqual(result.custodyRecord.transferId, transfer.id);

    const updatedItem = storage.getById('items', item.id);
    assert.strictEqual(updatedItem.receiverId, memberB.id);

    const records = storage.getAll('custodyRecords');
    assert.strictEqual(records.length, 1);
    assert.strictEqual(records[0].toUserId, memberB.id);
  } finally {
    env.cleanup();
  }
});

test('acceptTransfer - is idempotent on repeated call', () => {
  const env = createTestEnv();
  try {
    const { storage, custodyTransfer } = env;
    const { memberA, memberB, item } = setupTestData(storage);

    const transfer = custodyTransfer.initiateTransfer(item.id, memberA.id, memberB.id);
    custodyTransfer.acceptTransfer(transfer.id, memberB.id);

    const recordsBefore = storage.getAll('custodyRecords').length;
    const result = custodyTransfer.acceptTransfer(transfer.id, memberB.id);

    assert.strictEqual(result.alreadyProcessed, true);
    assert.strictEqual(result.transfer.status, 'accepted');
    const recordsAfter = storage.getAll('custodyRecords').length;
    assert.strictEqual(recordsBefore, recordsAfter);
  } finally {
    env.cleanup();
  }
});

test('acceptTransfer - fails when non-receiver tries to accept', () => {
  const env = createTestEnv();
  try {
    const { storage, custodyTransfer } = env;
    const { memberA, memberB, memberD, item } = setupTestData(storage);

    const transfer = custodyTransfer.initiateTransfer(item.id, memberA.id, memberB.id);

    assert.throws(
      () => custodyTransfer.acceptTransfer(transfer.id, memberD.id),
      { code: 'NOT_RECEIVER', statusCode: 403 }
    );
  } finally {
    env.cleanup();
  }
});

test('acceptTransfer - fails with conflict when custodian changed (stale/expired request)', () => {
  const env = createTestEnv();
  try {
    const { storage, custodyTransfer } = env;
    const { memberA, memberB, memberD, item } = setupTestData(storage);

    const transfer = custodyTransfer.initiateTransfer(item.id, memberA.id, memberB.id);

    const items = storage.getAll('items');
    const idx = items.findIndex(i => i.id === item.id);
    items[idx].receiverId = memberD.id;
    storage.writeData('items', items);

    assert.throws(
      () => custodyTransfer.acceptTransfer(transfer.id, memberB.id),
      { code: 'TRANSFER_EXPIRED', statusCode: 409 }
    );

    const transfers = storage.getAll('transfers');
    assert.strictEqual(transfers[0].status, 'cancelled');
    assert.strictEqual(transfers[0].conflictReason, 'custodian_changed');
  } finally {
    env.cleanup();
  }
});

test('acceptTransfer - fails when transfer does not exist', () => {
  const env = createTestEnv();
  try {
    const { storage, custodyTransfer } = env;
    const { memberB } = setupTestData(storage);

    assert.throws(
      () => custodyTransfer.acceptTransfer(uuidv4(), memberB.id),
      { code: 'TRANSFER_NOT_FOUND', statusCode: 404 }
    );
  } finally {
    env.cleanup();
  }
});

test('rejectTransfer - successfully rejects without changing custodian', () => {
  const env = createTestEnv();
  try {
    const { storage, custodyTransfer } = env;
    const { memberA, memberB, item } = setupTestData(storage);

    const transfer = custodyTransfer.initiateTransfer(item.id, memberA.id, memberB.id);
    const result = custodyTransfer.rejectTransfer(transfer.id, memberB.id);

    assert.strictEqual(result.alreadyProcessed, false);
    assert.strictEqual(result.transfer.status, 'rejected');
    assert.ok(result.transfer.processedAt);

    const updatedItem = storage.getById('items', item.id);
    assert.strictEqual(updatedItem.receiverId, memberA.id);

    const records = storage.getAll('custodyRecords');
    assert.strictEqual(records.length, 0);
  } finally {
    env.cleanup();
  }
});

test('rejectTransfer - is idempotent on repeated call', () => {
  const env = createTestEnv();
  try {
    const { storage, custodyTransfer } = env;
    const { memberA, memberB, item } = setupTestData(storage);

    const transfer = custodyTransfer.initiateTransfer(item.id, memberA.id, memberB.id);
    custodyTransfer.rejectTransfer(transfer.id, memberB.id);

    const result = custodyTransfer.rejectTransfer(transfer.id, memberB.id);
    assert.strictEqual(result.alreadyProcessed, true);
    assert.strictEqual(result.transfer.status, 'rejected');
  } finally {
    env.cleanup();
  }
});

test('rejectTransfer - fails when non-receiver tries to reject', () => {
  const env = createTestEnv();
  try {
    const { storage, custodyTransfer } = env;
    const { memberA, memberB, memberD, item } = setupTestData(storage);

    const transfer = custodyTransfer.initiateTransfer(item.id, memberA.id, memberB.id);

    assert.throws(
      () => custodyTransfer.rejectTransfer(transfer.id, memberD.id),
      { code: 'NOT_RECEIVER', statusCode: 403 }
    );
  } finally {
    env.cleanup();
  }
});

test('cancelTransfer - successfully cancels without changing custodian', () => {
  const env = createTestEnv();
  try {
    const { storage, custodyTransfer } = env;
    const { memberA, memberB, item } = setupTestData(storage);

    const transfer = custodyTransfer.initiateTransfer(item.id, memberA.id, memberB.id);
    const result = custodyTransfer.cancelTransfer(transfer.id, memberA.id);

    assert.strictEqual(result.alreadyProcessed, false);
    assert.strictEqual(result.transfer.status, 'cancelled');
    assert.ok(result.transfer.processedAt);

    const updatedItem = storage.getById('items', item.id);
    assert.strictEqual(updatedItem.receiverId, memberA.id);
  } finally {
    env.cleanup();
  }
});

test('cancelTransfer - is idempotent on repeated call', () => {
  const env = createTestEnv();
  try {
    const { storage, custodyTransfer } = env;
    const { memberA, memberB, item } = setupTestData(storage);

    const transfer = custodyTransfer.initiateTransfer(item.id, memberA.id, memberB.id);
    custodyTransfer.cancelTransfer(transfer.id, memberA.id);

    const result = custodyTransfer.cancelTransfer(transfer.id, memberA.id);
    assert.strictEqual(result.alreadyProcessed, true);
    assert.strictEqual(result.transfer.status, 'cancelled');
  } finally {
    env.cleanup();
  }
});

test('cancelTransfer - fails when non-initiator tries to cancel', () => {
  const env = createTestEnv();
  try {
    const { storage, custodyTransfer } = env;
    const { memberA, memberB, memberD, item } = setupTestData(storage);

    const transfer = custodyTransfer.initiateTransfer(item.id, memberA.id, memberB.id);

    assert.throws(
      () => custodyTransfer.cancelTransfer(transfer.id, memberD.id),
      { code: 'NOT_INITIATOR', statusCode: 403 }
    );
  } finally {
    env.cleanup();
  }
});

test('accept after reject returns 409 conflict', () => {
  const env = createTestEnv();
  try {
    const { storage, custodyTransfer } = env;
    const { memberA, memberB, item } = setupTestData(storage);

    const transfer = custodyTransfer.initiateTransfer(item.id, memberA.id, memberB.id);
    custodyTransfer.rejectTransfer(transfer.id, memberB.id);

    assert.throws(
      () => custodyTransfer.acceptTransfer(transfer.id, memberB.id),
      { code: 'ALREADY_PROCESSED', statusCode: 409 }
    );

    assert.strictEqual(storage.getById('items', item.id).receiverId, memberA.id);
    assert.strictEqual(storage.getAll('custodyRecords').length, 0);
    assert.strictEqual(storage.getAll('transfers')[0].status, 'rejected');
  } finally {
    env.cleanup();
  }
});

test('reject after accept returns 409 conflict', () => {
  const env = createTestEnv();
  try {
    const { storage, custodyTransfer } = env;
    const { memberA, memberB, item } = setupTestData(storage);

    const transfer = custodyTransfer.initiateTransfer(item.id, memberA.id, memberB.id);
    custodyTransfer.acceptTransfer(transfer.id, memberB.id);

    assert.throws(
      () => custodyTransfer.rejectTransfer(transfer.id, memberB.id),
      { code: 'ALREADY_PROCESSED', statusCode: 409 }
    );

    assert.strictEqual(storage.getById('items', item.id).receiverId, memberB.id);
    assert.strictEqual(storage.getAll('custodyRecords').length, 1);
    assert.strictEqual(storage.getAll('transfers')[0].status, 'accepted');
  } finally {
    env.cleanup();
  }
});

test('cancel after accept returns 409 conflict', () => {
  const env = createTestEnv();
  try {
    const { storage, custodyTransfer } = env;
    const { memberA, memberB, item } = setupTestData(storage);

    const transfer = custodyTransfer.initiateTransfer(item.id, memberA.id, memberB.id);
    custodyTransfer.acceptTransfer(transfer.id, memberB.id);

    assert.throws(
      () => custodyTransfer.cancelTransfer(transfer.id, memberA.id),
      { code: 'ALREADY_PROCESSED', statusCode: 409 }
    );

    assert.strictEqual(storage.getById('items', item.id).receiverId, memberB.id);
    assert.strictEqual(storage.getAll('custodyRecords').length, 1);
    assert.strictEqual(storage.getAll('transfers')[0].status, 'accepted');
  } finally {
    env.cleanup();
  }
});

test('cancel after reject returns 409 conflict', () => {
  const env = createTestEnv();
  try {
    const { storage, custodyTransfer } = env;
    const { memberA, memberB, item } = setupTestData(storage);

    const transfer = custodyTransfer.initiateTransfer(item.id, memberA.id, memberB.id);
    custodyTransfer.rejectTransfer(transfer.id, memberB.id);

    assert.throws(
      () => custodyTransfer.cancelTransfer(transfer.id, memberA.id),
      { code: 'ALREADY_PROCESSED', statusCode: 409 }
    );

    assert.strictEqual(storage.getById('items', item.id).receiverId, memberA.id);
    assert.strictEqual(storage.getAll('custodyRecords').length, 0);
    assert.strictEqual(storage.getAll('transfers')[0].status, 'rejected');
  } finally {
    env.cleanup();
  }
});

test('accept after cancel returns 409 conflict', () => {
  const env = createTestEnv();
  try {
    const { storage, custodyTransfer } = env;
    const { memberA, memberB, item } = setupTestData(storage);

    const transfer = custodyTransfer.initiateTransfer(item.id, memberA.id, memberB.id);
    custodyTransfer.cancelTransfer(transfer.id, memberA.id);

    assert.throws(
      () => custodyTransfer.acceptTransfer(transfer.id, memberB.id),
      { code: 'ALREADY_PROCESSED', statusCode: 409 }
    );

    assert.strictEqual(storage.getById('items', item.id).receiverId, memberA.id);
    assert.strictEqual(storage.getAll('custodyRecords').length, 0);
    assert.strictEqual(storage.getAll('transfers')[0].status, 'cancelled');
  } finally {
    env.cleanup();
  }
});

test('reject after cancel returns 409 conflict', () => {
  const env = createTestEnv();
  try {
    const { storage, custodyTransfer } = env;
    const { memberA, memberB, item } = setupTestData(storage);

    const transfer = custodyTransfer.initiateTransfer(item.id, memberA.id, memberB.id);
    custodyTransfer.cancelTransfer(transfer.id, memberA.id);

    assert.throws(
      () => custodyTransfer.rejectTransfer(transfer.id, memberB.id),
      { code: 'ALREADY_PROCESSED', statusCode: 409 }
    );

    assert.strictEqual(storage.getById('items', item.id).receiverId, memberA.id);
    assert.strictEqual(storage.getAll('custodyRecords').length, 0);
    assert.strictEqual(storage.getAll('transfers')[0].status, 'cancelled');
  } finally {
    env.cleanup();
  }
});

test('same-action retry on accepted transfer is idempotent', () => {
  const env = createTestEnv();
  try {
    const { storage, custodyTransfer } = env;
    const { memberA, memberB, item } = setupTestData(storage);

    const transfer = custodyTransfer.initiateTransfer(item.id, memberA.id, memberB.id);
    custodyTransfer.acceptTransfer(transfer.id, memberB.id);
    const result = custodyTransfer.acceptTransfer(transfer.id, memberB.id);

    assert.strictEqual(result.alreadyProcessed, true);
    assert.strictEqual(result.transfer.status, 'accepted');
    assert.strictEqual(storage.getAll('custodyRecords').length, 1);
  } finally {
    env.cleanup();
  }
});

test('same-action retry on rejected transfer is idempotent', () => {
  const env = createTestEnv();
  try {
    const { storage, custodyTransfer } = env;
    const { memberA, memberB, item } = setupTestData(storage);

    const transfer = custodyTransfer.initiateTransfer(item.id, memberA.id, memberB.id);
    custodyTransfer.rejectTransfer(transfer.id, memberB.id);
    const result = custodyTransfer.rejectTransfer(transfer.id, memberB.id);

    assert.strictEqual(result.alreadyProcessed, true);
    assert.strictEqual(result.transfer.status, 'rejected');
    assert.strictEqual(storage.getAll('custodyRecords').length, 0);
  } finally {
    env.cleanup();
  }
});

test('same-action retry on cancelled transfer is idempotent', () => {
  const env = createTestEnv();
  try {
    const { storage, custodyTransfer } = env;
    const { memberA, memberB, item } = setupTestData(storage);

    const transfer = custodyTransfer.initiateTransfer(item.id, memberA.id, memberB.id);
    custodyTransfer.cancelTransfer(transfer.id, memberA.id);
    const result = custodyTransfer.cancelTransfer(transfer.id, memberA.id);

    assert.strictEqual(result.alreadyProcessed, true);
    assert.strictEqual(result.transfer.status, 'cancelled');
    assert.strictEqual(storage.getAll('custodyRecords').length, 0);
  } finally {
    env.cleanup();
  }
});

test('concurrent accept - second accept after first succeeds returns idempotent result', () => {
  const env = createTestEnv();
  try {
    const { storage, custodyTransfer } = env;
    const { memberA, memberB, item } = setupTestData(storage);

    const transfer = custodyTransfer.initiateTransfer(item.id, memberA.id, memberB.id);

    const result1 = custodyTransfer.acceptTransfer(transfer.id, memberB.id);
    const result2 = custodyTransfer.acceptTransfer(transfer.id, memberB.id);

    assert.strictEqual(result1.alreadyProcessed, false);
    assert.strictEqual(result2.alreadyProcessed, true);

    const records = storage.getAll('custodyRecords');
    assert.strictEqual(records.length, 1);

    const updatedItem = storage.getById('items', item.id);
    assert.strictEqual(updatedItem.receiverId, memberB.id);
  } finally {
    env.cleanup();
  }
});

test('write failure during accept rolls back all changes', () => {
  const env = createTestEnv();
  try {
    const { storage, custodyTransfer } = env;
    const { memberA, memberB, item } = setupTestData(storage);

    const transfer = custodyTransfer.initiateTransfer(item.id, memberA.id, memberB.id);

    const originalWriteDataAtomic = storage.writeDataAtomic;
    storage.writeDataAtomic = function() {
      throw new Error('Simulated disk write failure');
    };

    assert.throws(
      () => custodyTransfer.acceptTransfer(transfer.id, memberB.id),
      /Simulated disk write failure/
    );

    storage.writeDataAtomic = originalWriteDataAtomic;

    const updatedItem = storage.getById('items', item.id);
    assert.strictEqual(updatedItem.receiverId, memberA.id, 'Custodian should not change after failed write');

    const records = storage.getAll('custodyRecords');
    assert.strictEqual(records.length, 0, 'No custody record should be added after failed write');

    const transfers = storage.getAll('transfers');
    assert.strictEqual(transfers[0].status, 'pending', 'Transfer should remain pending after failed write');
  } finally {
    env.cleanup();
  }
});

test('partial commit failure on second file (transfers) rolls back items and records', () => {
  const env = createTestEnv();
  const originalRename = fs.renameSync;
  try {
    const { storage, custodyTransfer, tmpDir } = env;
    const { memberA, memberB, item } = setupTestData(storage);

    const transfer = custodyTransfer.initiateTransfer(item.id, memberA.id, memberB.id);

    let renameCount = 0;
    fs.renameSync = function(...args) {
      renameCount++;
      if (renameCount === 5) {
        const err = new Error('Simulated EIO on transfers rename');
        err.code = 'EIO';
        throw err;
      }
      return originalRename.apply(this, args);
    };

    assert.throws(
      () => custodyTransfer.acceptTransfer(transfer.id, memberB.id),
      /Simulated EIO on transfers rename/
    );

    fs.renameSync = originalRename;

    const updatedItem = storage.getById('items', item.id);
    assert.strictEqual(updatedItem.receiverId, memberA.id,
      'items.receiverId must be rolled back to A after second-file commit failure');

    const transfers = storage.getAll('transfers');
    assert.strictEqual(transfers.length, 1);
    assert.strictEqual(transfers[0].status, 'pending',
      'transfer must remain pending after commit failure');
    assert.strictEqual(transfers[0].processedAt, null);

    const records = storage.getAll('custodyRecords');
    assert.strictEqual(records.length, 0,
      'custody_records must not contain the new record after rollback');

    const leftovers = fs.readdirSync(tmpDir).filter(
      f => f.includes('.tmp.') || f.includes('.bak.')
    );
    assert.strictEqual(leftovers.length, 0,
      'no .tmp or .bak staging files should remain after rollback');
  } finally {
    fs.renameSync = originalRename;
    env.cleanup();
  }
});

test('retry after partial commit failure completes transfer with exactly one record', () => {
  const env = createTestEnv();
  const originalRename = fs.renameSync;
  try {
    const { storage, custodyTransfer } = env;
    const { memberA, memberB, item } = setupTestData(storage);

    const transfer = custodyTransfer.initiateTransfer(item.id, memberA.id, memberB.id);

    let renameCount = 0;
    let failedOnce = false;
    fs.renameSync = function(...args) {
      renameCount++;
      if (!failedOnce && renameCount === 5) {
        failedOnce = true;
        const err = new Error('Simulated transient EIO');
        err.code = 'EIO';
        throw err;
      }
      return originalRename.apply(this, args);
    };

    assert.throws(
      () => custodyTransfer.acceptTransfer(transfer.id, memberB.id),
      /Simulated transient EIO/
    );

    fs.renameSync = originalRename;

    const itemAfterRollback = storage.getById('items', item.id);
    assert.strictEqual(itemAfterRollback.receiverId, memberA.id);

    const result = custodyTransfer.acceptTransfer(transfer.id, memberB.id);
    assert.strictEqual(result.alreadyProcessed, false);
    assert.strictEqual(result.transfer.status, 'accepted');

    const finalItem = storage.getById('items', item.id);
    assert.strictEqual(finalItem.receiverId, memberB.id,
      'custodian must be B after successful retry');

    const finalRecords = storage.getAll('custodyRecords');
    assert.strictEqual(finalRecords.length, 1,
      'exactly one custody record must exist after retry (no duplicates)');
    assert.strictEqual(finalRecords[0].fromUserId, memberA.id);
    assert.strictEqual(finalRecords[0].toUserId, memberB.id);
    assert.strictEqual(finalRecords[0].transferId, transfer.id);

    const finalTransfers = storage.getAll('transfers');
    assert.strictEqual(finalTransfers.length, 1);
    assert.strictEqual(finalTransfers[0].status, 'accepted');
  } finally {
    fs.renameSync = originalRename;
    env.cleanup();
  }
});

test('partial commit failure on first file (items) rolls back everything', () => {
  const env = createTestEnv();
  const originalRename = fs.renameSync;
  try {
    const { storage, custodyTransfer } = env;
    const { memberA, memberB, item } = setupTestData(storage);

    const transfer = custodyTransfer.initiateTransfer(item.id, memberA.id, memberB.id);

    let renameCount = 0;
    fs.renameSync = function(...args) {
      renameCount++;
      if (renameCount === 4) {
        const err = new Error('Simulated EIO on items commit');
        err.code = 'EIO';
        throw err;
      }
      return originalRename.apply(this, args);
    };

    assert.throws(
      () => custodyTransfer.acceptTransfer(transfer.id, memberB.id),
      /Simulated EIO on items commit/
    );

    fs.renameSync = originalRename;

    assert.strictEqual(storage.getById('items', item.id).receiverId, memberA.id);
    assert.strictEqual(storage.getAll('transfers')[0].status, 'pending');
    assert.strictEqual(storage.getAll('custodyRecords').length, 0);
  } finally {
    fs.renameSync = originalRename;
    env.cleanup();
  }
});

test('failure during backup phase restores already-backed-up files', () => {
  const env = createTestEnv();
  const originalRename = fs.renameSync;
  try {
    const { storage, custodyTransfer } = env;
    const { memberA, memberB, item } = setupTestData(storage);

    const transfer = custodyTransfer.initiateTransfer(item.id, memberA.id, memberB.id);

    let renameCount = 0;
    fs.renameSync = function(...args) {
      renameCount++;
      if (renameCount === 2) {
        const err = new Error('Simulated EIO during backup of transfers');
        err.code = 'EIO';
        throw err;
      }
      return originalRename.apply(this, args);
    };

    assert.throws(
      () => custodyTransfer.acceptTransfer(transfer.id, memberB.id),
      /Simulated EIO during backup/
    );

    fs.renameSync = originalRename;

    assert.strictEqual(storage.getById('items', item.id).receiverId, memberA.id,
      'items (already backed up) must be restored');
    assert.strictEqual(storage.getAll('transfers')[0].status, 'pending');
    assert.strictEqual(storage.getAll('custodyRecords').length, 0);
  } finally {
    fs.renameSync = originalRename;
    env.cleanup();
  }
});

test('atomic write does not leave temp files behind', () => {
  const env = createTestEnv();
  try {
    const { storage, tmpDir } = env;
    setupTestData(storage);

    const testItems = [{ id: '1', name: 'test' }];
    const testRecords = [{ id: 'r1' }];

    storage.writeDataAtomic([
      ['items', testItems],
      ['custodyRecords', testRecords]
    ]);

    assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(tmpDir, 'items.json'), 'utf8')), testItems);
    assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(tmpDir, 'custody_records.json'), 'utf8')), testRecords);

    const tmpFiles = fs.readdirSync(tmpDir).filter(f => f.endsWith('.tmp') || f.includes('.tmp.'));
    assert.strictEqual(tmpFiles.length, 0, 'No temp files should remain after successful atomic write');
  } finally {
    env.cleanup();
  }
});

test('getCustodyHistory returns records in chronological order', () => {
  const env = createTestEnv();
  try {
    const { storage, custodyTransfer } = env;
    const { memberA, memberB, memberD, item } = setupTestData(storage);

    const t1 = custodyTransfer.initiateTransfer(item.id, memberA.id, memberB.id);
    custodyTransfer.acceptTransfer(t1.id, memberB.id);

    const t2 = custodyTransfer.initiateTransfer(item.id, memberB.id, memberD.id);
    custodyTransfer.acceptTransfer(t2.id, memberD.id);

    const history = custodyTransfer.getCustodyHistory(item.id);
    assert.strictEqual(history.length, 2);
    assert.strictEqual(history[0].fromUserId, memberA.id);
    assert.strictEqual(history[0].toUserId, memberB.id);
    assert.strictEqual(history[1].fromUserId, memberB.id);
    assert.strictEqual(history[1].toUserId, memberD.id);
  } finally {
    env.cleanup();
  }
});

test('getPendingTransferForItem returns current pending transfer', () => {
  const env = createTestEnv();
  try {
    const { storage, custodyTransfer } = env;
    const { memberA, memberB, item } = setupTestData(storage);

    assert.strictEqual(custodyTransfer.getPendingTransferForItem(item.id), null);

    const transfer = custodyTransfer.initiateTransfer(item.id, memberA.id, memberB.id);
    const pending = custodyTransfer.getPendingTransferForItem(item.id);

    assert.ok(pending);
    assert.strictEqual(pending.id, transfer.id);
    assert.strictEqual(pending.status, 'pending');
    assert.strictEqual(pending.fromUser.name, '张三');
    assert.strictEqual(pending.toUser.name, '李四');
  } finally {
    env.cleanup();
  }
});

test('custody records are append-only through domain service', () => {
  const env = createTestEnv();
  try {
    const { storage, custodyTransfer } = env;
    const { memberA, memberB, item } = setupTestData(storage);

    const t1 = custodyTransfer.initiateTransfer(item.id, memberA.id, memberB.id);
    custodyTransfer.acceptTransfer(t1.id, memberB.id);

    const records = storage.getAll('custodyRecords');
    assert.strictEqual(records.length, 1);
    assert.strictEqual(records[0].transferId, t1.id);
    assert.strictEqual(records[0].fromUserId, memberA.id);
    assert.strictEqual(records[0].toUserId, memberB.id);
    assert.ok(records[0].date);
    assert.ok(records[0].id);

    assert.ok(!custodyTransfer.updateCustodyRecord, 'No update method should exist');
    assert.ok(!custodyTransfer.deleteCustodyRecord, 'No delete method should exist');
  } finally {
    env.cleanup();
  }
});

test('multiple sequential transfers build complete chain', () => {
  const env = createTestEnv();
  try {
    const { storage, custodyTransfer } = env;
    const { memberA, memberB, memberD, item } = setupTestData(storage);

    const t1 = custodyTransfer.initiateTransfer(item.id, memberA.id, memberB.id);
    custodyTransfer.acceptTransfer(t1.id, memberB.id);
    assert.strictEqual(storage.getById('items', item.id).receiverId, memberB.id);

    const t2 = custodyTransfer.initiateTransfer(item.id, memberB.id, memberD.id);
    custodyTransfer.acceptTransfer(t2.id, memberD.id);
    assert.strictEqual(storage.getById('items', item.id).receiverId, memberD.id);

    const t3 = custodyTransfer.initiateTransfer(item.id, memberD.id, memberA.id);
    custodyTransfer.acceptTransfer(t3.id, memberA.id);
    assert.strictEqual(storage.getById('items', item.id).receiverId, memberA.id);

    const history = custodyTransfer.getCustodyHistory(item.id);
    assert.strictEqual(history.length, 3);
    assert.strictEqual(history[0].toUserId, memberB.id);
    assert.strictEqual(history[1].toUserId, memberD.id);
    assert.strictEqual(history[2].toUserId, memberA.id);
  } finally {
    env.cleanup();
  }
});

test('transfer fails when toUserId is null or empty', () => {
  const env = createTestEnv();
  try {
    const { storage, custodyTransfer } = env;
    const { memberA, item } = setupTestData(storage);

    assert.throws(
      () => custodyTransfer.initiateTransfer(item.id, memberA.id, null),
      { code: 'INVALID_RECEIVER' }
    );

    assert.throws(
      () => custodyTransfer.initiateTransfer(item.id, memberA.id, ''),
      { code: 'INVALID_RECEIVER' }
    );
  } finally {
    env.cleanup();
  }
});

function reloadStorage(tmpDir) {
  process.env.DATA_DIR = tmpDir;
  const storagePath = require.resolve('../data/storage');
  const servicePath = require.resolve('../services/custodyTransfer');
  delete require.cache[storagePath];
  delete require.cache[servicePath];
  return require('../data/storage');
}

test('crash recovery: restores all files when finals missing but .bak exist (backup phase crash)', () => {
  const env = createTestEnv();
  try {
    const { storage, tmpDir } = env;
    const { memberA, memberB, item } = setupTestData(storage);
    const transfer = storage.getAll('transfers');
    const records = storage.getAll('custodyRecords');

    const itemsPath = path.join(tmpDir, 'items.json');
    const transfersPath = path.join(tmpDir, 'transfers.json');
    const recordsPath = path.join(tmpDir, 'custody_records.json');

    const itemsBak = itemsPath + '.bak.crash1';
    const transfersBak = transfersPath + '.bak.crash1';
    const recordsBak = recordsPath + '.bak.crash1';

    fs.renameSync(itemsPath, itemsBak);
    fs.renameSync(transfersPath, transfersBak);
    fs.renameSync(recordsPath, recordsBak);

    assert.strictEqual(fs.existsSync(itemsPath), false);
    assert.strictEqual(fs.existsSync(transfersPath), false);
    assert.strictEqual(fs.existsSync(recordsPath), false);

    const recoveredStorage = reloadStorage(tmpDir);
    recoveredStorage.initData();

    assert.ok(fs.existsSync(itemsPath), 'items.json must be restored from .bak');
    assert.ok(fs.existsSync(transfersPath), 'transfers.json must be restored from .bak');
    assert.ok(fs.existsSync(recordsPath), 'custody_records.json must be restored from .bak');

    const recoveredItems = recoveredStorage.getAll('items');
    assert.strictEqual(recoveredItems.length, 1);
    assert.strictEqual(recoveredItems[0].receiverId, memberA.id,
      'custodian must remain A after restore');

    const bakLeftovers = fs.readdirSync(tmpDir).filter(f => f.includes('.bak.'));
    assert.strictEqual(bakLeftovers.length, 0, 'no .bak files should remain after recovery');
  } finally {
    env.cleanup();
  }
});

test('crash recovery: deletes stale .bak when final already exists (cleanup phase crash)', () => {
  const env = createTestEnv();
  try {
    const { storage, tmpDir } = env;
    setupTestData(storage);

    const itemsPath = path.join(tmpDir, 'items.json');
    const staleBak = itemsPath + '.bak.stale';
    fs.writeFileSync(staleBak, fs.readFileSync(itemsPath));

    assert.ok(fs.existsSync(staleBak));

    const recoveredStorage = reloadStorage(tmpDir);
    recoveredStorage.initData();

    assert.ok(fs.existsSync(itemsPath));
    assert.strictEqual(fs.existsSync(staleBak), false,
      'stale .bak must be deleted when final exists');
    assert.strictEqual(recoveredStorage.getAll('items').length, 1);
  } finally {
    env.cleanup();
  }
});

test('crash recovery: removes orphaned .tmp files on startup', () => {
  const env = createTestEnv();
  try {
    const { storage, tmpDir } = env;
    setupTestData(storage);

    const tmpFile = path.join(tmpDir, 'items.json.tmp.orphan');
    fs.writeFileSync(tmpFile, '[]');

    const recoveredStorage = reloadStorage(tmpDir);
    recoveredStorage.initData();

    assert.strictEqual(fs.existsSync(tmpFile), false, 'orphan .tmp must be removed');
    assert.strictEqual(recoveredStorage.getAll('items').length, 1);
  } finally {
    env.cleanup();
  }
});

test('crash recovery: does not recreate empty files when .bak is restored', () => {
  const env = createTestEnv();
  try {
    const { storage, custodyTransfer, tmpDir } = env;
    const { memberA, memberB, item } = setupTestData(storage);
    custodyTransfer.initiateTransfer(item.id, memberA.id, memberB.id);
    assert.strictEqual(storage.getAll('transfers').length, 1);

    const transfersPath = path.join(tmpDir, 'transfers.json');
    const transfersBak = transfersPath + '.bak.crash2';
    fs.renameSync(transfersPath, transfersBak);

    assert.strictEqual(fs.existsSync(transfersPath), false);

    const recoveredStorage = reloadStorage(tmpDir);
    recoveredStorage.initData();

    const recoveredTransfers = recoveredStorage.getAll('transfers');
    assert.strictEqual(recoveredTransfers.length, 1,
      'transfers must be restored from .bak, not recreated as empty');
    assert.strictEqual(recoveredTransfers[0].status, 'pending');
  } finally {
    env.cleanup();
  }
});

test('crash recovery: partial commit restores uncommitted files, keeps committed ones', () => {
  const env = createTestEnv();
  try {
    const { storage, tmpDir } = env;
    const { memberA, memberB, item } = setupTestData(storage);

    const itemsPath = path.join(tmpDir, 'items.json');
    const transfersPath = path.join(tmpDir, 'transfers.json');
    const recordsPath = path.join(tmpDir, 'custody_records.json');

    const itemsBak = itemsPath + '.bak.crash3';
    const transfersBak = transfersPath + '.bak.crash3';
    const recordsBak = recordsPath + '.bak.crash3';

    fs.renameSync(itemsPath, itemsBak);
    fs.renameSync(transfersPath, transfersBak);
    fs.renameSync(recordsPath, recordsBak);

    const newItems = [{ id: item.id, name: item.name, receiverId: memberB.id }];
    fs.writeFileSync(itemsPath, JSON.stringify(newItems, null, 2));

    assert.ok(fs.existsSync(itemsPath));
    assert.strictEqual(fs.existsSync(transfersPath), false);
    assert.strictEqual(fs.existsSync(recordsPath), false);

    const recoveredStorage = reloadStorage(tmpDir);
    recoveredStorage.initData();

    assert.ok(fs.existsSync(itemsPath));
    assert.ok(fs.existsSync(transfersPath), 'transfers must be restored from .bak');
    assert.ok(fs.existsSync(recordsPath), 'custody_records must be restored from .bak');

    const bakLeftovers = fs.readdirSync(tmpDir).filter(f => f.includes('.bak.'));
    assert.strictEqual(bakLeftovers.length, 0);
  } finally {
    env.cleanup();
  }
});

test('after crash recovery, domain service detects stale transfer and returns 409 on retry', () => {
  const env = createTestEnv();
  try {
    const { storage, custodyTransfer, tmpDir } = env;
    const { memberA, memberB, item } = setupTestData(storage);
    const transfer = custodyTransfer.initiateTransfer(item.id, memberA.id, memberB.id);

    const itemsPath = path.join(tmpDir, 'items.json');
    const transfersPath = path.join(tmpDir, 'transfers.json');
    const recordsPath = path.join(tmpDir, 'custody_records.json');

    const itemsBak = itemsPath + '.bak.crash4';
    const transfersBak = transfersPath + '.bak.crash4';
    const recordsBak = recordsPath + '.bak.crash4';

    fs.renameSync(itemsPath, itemsBak);
    fs.renameSync(transfersPath, transfersBak);
    fs.renameSync(recordsPath, recordsBak);

    const newItems = [{ id: item.id, name: item.name, receiverId: memberB.id }];
    fs.writeFileSync(itemsPath, JSON.stringify(newItems, null, 2));

    const recoveredStorage = reloadStorage(tmpDir);
    recoveredStorage.initData();

    delete require.cache[require.resolve('../services/custodyTransfer')];
    const recoveredCustodyTransfer = require('../services/custodyTransfer');

    assert.throws(
      () => recoveredCustodyTransfer.acceptTransfer(transfer.id, memberB.id),
      { code: 'TRANSFER_EXPIRED', statusCode: 409 }
    );

    assert.strictEqual(recoveredStorage.getAll('custodyRecords').length, 0);
  } finally {
    env.cleanup();
  }
});
