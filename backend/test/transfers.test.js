const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'archive-test-'));
process.env.ARCHIVE_DATA_DIR = tmpDir;

const storage = require('../data/storage');
const buildApp = require('../server');

const FAMILY = [
  { id: 'm-a', name: '甲', relation: '父亲', birthYear: 1970, isAlive: true, photo: null },
  { id: 'm-b', name: '乙', relation: '母亲', birthYear: 1972, isAlive: true, photo: null },
  { id: 'm-c', name: '丙', relation: '本人', birthYear: 1998, isAlive: true, photo: null }
];

let app;

function seed() {
  fs.rmSync(path.join(tmpDir, '.txn'), { recursive: true, force: true });
  storage.writeData('family', FAMILY.map(f => ({ ...f })));
  storage.writeData('items', []);
  storage.writeData('transfers', []);
  storage.writeData('logs', []);
  storage.writeData('valuations', []);
  storage.writeData('reminders', []);
}

test.before(async () => {
  storage.initData();
  seed();
  app = buildApp();
  await app.ready();
});

test.after(async () => {
  await app.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test.beforeEach(() => {
  seed();
});

async function call(method, url, payload) {
  const res = await app.inject({ method, url, payload });
  let body;
  try {
    body = res.json();
  } catch (_) {
    body = res.body;
  }
  return { status: res.statusCode, body };
}

async function createItem(receiverId = 'm-a') {
  const res = await call('POST', '/api/items', { name: '测试怀表', category: '其他', receiverId });
  assert.strictEqual(res.status, 201);
  return res.body;
}

async function createTransfer(itemId, from, to, note = '转交保管') {
  return call('POST', `/api/items/${itemId}/transfers`, {
    fromMemberId: from,
    toMemberId: to,
    note
  });
}

async function act(action, transferId, actorId) {
  return call('POST', `/api/transfers/${transferId}/${action}`, { actorId });
}

function getItem(itemId) {
  return storage.getById('items', itemId);
}

function transferRecords(item) {
  return (item.custodyChain || []).filter(r => r.action === 'transfer');
}

test('接受转移：保管人更新且追加不可修改的流转记录', async () => {
  const item = await createItem('m-a');
  const t = await createTransfer(item.id, 'm-a', 'm-b', '交给母亲保管');
  assert.strictEqual(t.status, 201);
  assert.strictEqual(t.body.status, 'pending');

  const before = getItem(item.id);
  assert.strictEqual(before.receiverId, 'm-a');
  assert.strictEqual(transferRecords(before).length, 0);

  const r = await act('accept', t.body.id, 'm-b');
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.body.status, 'accepted');

  const after = getItem(item.id);
  assert.strictEqual(after.receiverId, 'm-b');
  assert.strictEqual(after.custodyChain.length, 2);
  const record = after.custodyChain[1];
  assert.strictEqual(record.action, 'transfer');
  assert.strictEqual(record.fromMemberId, 'm-a');
  assert.strictEqual(record.toMemberId, 'm-b');
  assert.strictEqual(record.transferId, t.body.id);
  assert.strictEqual(record.note, '交给母亲保管');

  const detail = await call('GET', `/api/items/${item.id}`);
  assert.strictEqual(detail.body.receiver.id, 'm-b');
  assert.strictEqual(detail.body.pendingTransfer, null);
  assert.strictEqual(detail.body.custodyChain.length, 2);
});

test('拒绝转移：保管权不变，不追加流转记录', async () => {
  const item = await createItem('m-a');
  const t = await createTransfer(item.id, 'm-a', 'm-b');

  const r = await act('reject', t.body.id, 'm-b');
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.body.status, 'rejected');

  const after = getItem(item.id);
  assert.strictEqual(after.receiverId, 'm-a');
  assert.strictEqual(transferRecords(after).length, 0);
  assert.strictEqual(after.custodyChain.length, 1);

  const transfers = storage.readData('transfers');
  assert.strictEqual(transfers[0].status, 'rejected');
  assert.ok(transfers[0].resolvedAt);
});

test('撤销转移：发起方可在处理前撤销，保管权不变且可重新发起', async () => {
  const item = await createItem('m-a');
  const t = await createTransfer(item.id, 'm-a', 'm-b');

  const r = await act('cancel', t.body.id, 'm-a');
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.body.status, 'cancelled');
  assert.strictEqual(getItem(item.id).receiverId, 'm-a');

  const again = await createTransfer(item.id, 'm-a', 'm-c');
  assert.strictEqual(again.status, 201);
  assert.strictEqual(again.body.status, 'pending');
});

test('重复请求：已处理申请返回原结果，不重复写记录', async () => {
  const item = await createItem('m-a');
  const t = await createTransfer(item.id, 'm-a', 'm-b');
  const r1 = await act('accept', t.body.id, 'm-b');
  assert.strictEqual(r1.status, 200);

  const r2 = await act('accept', t.body.id, 'm-b');
  assert.strictEqual(r2.status, 200);
  assert.strictEqual(r2.body.status, 'accepted');
  assert.strictEqual(r2.body.idempotent, true);
  assert.strictEqual(transferRecords(getItem(item.id)).length, 1);

  const item2 = await createItem('m-a');
  const t2 = (await createTransfer(item2.id, 'm-a', 'm-b')).body;
  await act('reject', t2.id, 'm-b');
  const rj2 = await act('reject', t2.id, 'm-b');
  assert.strictEqual(rj2.status, 200);
  assert.strictEqual(rj2.body.idempotent, true);
  assert.strictEqual(transferRecords(getItem(item2.id)).length, 0);

  const item3 = await createItem('m-a');
  const t3 = (await createTransfer(item3.id, 'm-a', 'm-b')).body;
  await act('cancel', t3.id, 'm-a');
  const c2 = await act('cancel', t3.id, 'm-a');
  assert.strictEqual(c2.status, 200);
  assert.strictEqual(c2.body.idempotent, true);

  const cross = await act('accept', t2.id, 'm-b');
  assert.strictEqual(cross.status, 409);
});

test('同一物品同时只能有一个待处理申请', async () => {
  const item = await createItem('m-a');
  const first = await createTransfer(item.id, 'm-a', 'm-b');
  assert.strictEqual(first.status, 201);
  const dup = await createTransfer(item.id, 'm-a', 'm-c');
  assert.strictEqual(dup.status, 409);
});

test('并发接受：只有一次真正生效，不重复写流转记录', async () => {
  const item = await createItem('m-a');
  const t = (await createTransfer(item.id, 'm-a', 'm-b')).body;

  const [r1, r2] = await Promise.all([
    act('accept', t.id, 'm-b'),
    act('accept', t.id, 'm-b')
  ]);
  assert.strictEqual(r1.status, 200);
  assert.strictEqual(r2.status, 200);

  const after = getItem(item.id);
  assert.strictEqual(after.receiverId, 'm-b');
  assert.strictEqual(transferRecords(after).length, 1);
  const idempotentCount = [r1.body.idempotent, r2.body.idempotent].filter(Boolean).length;
  assert.strictEqual(idempotentCount, 1);
});

test('并发发起：只有一个申请成立，另一个冲突失败', async () => {
  const item = await createItem('m-a');
  const [r1, r2] = await Promise.all([
    createTransfer(item.id, 'm-a', 'm-b'),
    createTransfer(item.id, 'm-a', 'm-c')
  ]);
  assert.deepStrictEqual([r1.status, r2.status].sort(), [201, 409]);
  const pending = storage.readData('transfers').filter(x => x.status === 'pending');
  assert.strictEqual(pending.length, 1);
});

test('非法成员与越权操作被拒绝', async () => {
  const item = await createItem('m-a');

  assert.strictEqual((await createTransfer(item.id, 'm-a', 'm-a')).status, 400);
  assert.strictEqual((await createTransfer(item.id, 'm-a', 'm-x')).status, 400);
  assert.strictEqual((await createTransfer(item.id, 'm-x', 'm-b')).status, 400);
  assert.strictEqual((await createTransfer(item.id, 'm-b', 'm-c')).status, 409);

  const t = (await createTransfer(item.id, 'm-a', 'm-b')).body;
  assert.strictEqual((await act('accept', t.id, null)).status, 400);
  assert.strictEqual((await act('accept', t.id, 'm-c')).status, 403);
  assert.strictEqual((await act('reject', t.id, 'm-a')).status, 403);
  assert.strictEqual((await act('cancel', t.id, 'm-b')).status, 403);

  const del = await call('DELETE', '/api/family/m-b');
  assert.strictEqual(del.status, 200);

  const staleAccept = await act('accept', t.id, 'm-b');
  assert.strictEqual(staleAccept.status, 409);

  const list = await call('GET', `/api/items/${item.id}/transfers`);
  assert.strictEqual(list.status, 200);
  assert.strictEqual(list.body[0].status, 'cancelled');

  const toDeleted = await createTransfer(item.id, 'm-a', 'm-b');
  assert.strictEqual(toDeleted.status, 400);
});

function patchWriteFailure(failingKey) {
  const original = storage.writeDataAtomic;
  storage.writeDataAtomic = (key, data) => {
    if (key === failingKey) throw new Error(`mock EIO: ${failingKey}`);
    return original.call(storage, key, data);
  };
  return () => { storage.writeDataAtomic = original; };
}

test('写入失败：第二阶段 transfers 写入失败时，items/申请状态/流转记录全部回滚到操作前快照', async () => {
  const item = await createItem('m-a');
  const t = (await createTransfer(item.id, 'm-a', 'm-b', '交给母亲保管')).body;

  const restore = patchWriteFailure('transfers');
  const r = await act('accept', t.id, 'm-b');
  assert.strictEqual(r.status, 500);
  restore();

  const after = getItem(item.id);
  assert.strictEqual(after.receiverId, 'm-a', '失败后保管人必须仍是A');
  assert.strictEqual(transferRecords(after).length, 0, '失败后不得留下流转记录');
  assert.strictEqual(after.custodyChain.length, 1, '只剩建档基线记录');
  assert.strictEqual(storage.readData('transfers')[0].status, 'pending', '申请必须仍为pending');

  // 模拟服务重启：撤销日志回放后状态仍保持操作前快照
  storage.recoverTransactions();
  assert.strictEqual(getItem(item.id).receiverId, 'm-a');
  assert.strictEqual(transferRecords(getItem(item.id)).length, 0);
  assert.strictEqual(storage.readData('transfers')[0].status, 'pending');

  // 失败后重试：完成一次转移，且只产生一条流转记录
  const retry = await act('accept', t.id, 'm-b');
  assert.strictEqual(retry.status, 200);
  assert.strictEqual(retry.body.status, 'accepted');
  const done = getItem(item.id);
  assert.strictEqual(done.receiverId, 'm-b');
  assert.strictEqual(transferRecords(done).length, 1);
  assert.strictEqual(storage.readData('transfers')[0].status, 'accepted');
});

test('写入失败：第一阶段 items 写入失败时不落任何变更，重启恢复后重试成功且仅一条记录', async () => {
  const item = await createItem('m-a');
  const t = (await createTransfer(item.id, 'm-a', 'm-b')).body;

  const restore = patchWriteFailure('items');
  const r = await act('accept', t.id, 'm-b');
  assert.strictEqual(r.status, 500);
  restore();

  const after = getItem(item.id);
  assert.strictEqual(after.receiverId, 'm-a');
  assert.strictEqual(transferRecords(after).length, 0);
  assert.strictEqual(storage.readData('transfers')[0].status, 'pending');

  storage.recoverTransactions();
  assert.strictEqual(getItem(item.id).receiverId, 'm-a');
  assert.strictEqual(storage.readData('transfers')[0].status, 'pending');

  const retry = await act('accept', t.id, 'm-b');
  assert.strictEqual(retry.status, 200);
  const done = getItem(item.id);
  assert.strictEqual(done.receiverId, 'm-b');
  assert.strictEqual(transferRecords(done).length, 1);
  assert.strictEqual(storage.readData('transfers')[0].status, 'accepted');
});

function leftoverJournals() {
  const txnDir = path.join(tmpDir, '.txn');
  if (!fs.existsSync(txnDir)) return [];
  return fs.readdirSync(txnDir).filter(f => f.endsWith('.json'));
}

test('事务一致性：撤销/拒绝写入失败同样回滚，申请保持 pending 且可继续处理', async () => {
  const item = await createItem('m-a');
  const t = (await createTransfer(item.id, 'm-a', 'm-b')).body;

  const restore = patchWriteFailure('transfers');
  const cancel = await act('cancel', t.id, 'm-a');
  assert.strictEqual(cancel.status, 500);
  restore();

  assert.strictEqual(storage.readData('transfers')[0].status, 'pending');

  const retry = await act('reject', t.id, 'm-b');
  assert.strictEqual(retry.status, 200);
  assert.strictEqual(retry.body.status, 'rejected');
  assert.strictEqual(getItem(item.id).receiverId, 'm-a');
  assert.strictEqual(transferRecords(getItem(item.id)).length, 0);
  assert.strictEqual(leftoverJournals().length, 0, '成功提交后不得遗留撤销日志');
});

test('启动恢复：半提交现场（items已变更、申请仍pending）在初始化时凭撤销日志回滚到快照', async () => {
  const item = await createItem('m-a');
  const t = (await createTransfer(item.id, 'm-a', 'm-b')).body;

  const snapshotItems = JSON.parse(JSON.stringify(storage.readData('items')));
  const snapshotTransfers = JSON.parse(JSON.stringify(storage.readData('transfers')));

  const halfDone = storage.readData('items');
  const target = halfDone.find(i => i.id === item.id);
  target.receiverId = 'm-b';
  target.custodyChain.push({
    id: 'fake-record',
    transferId: t.id,
    fromMemberId: 'm-a',
    toMemberId: 'm-b',
    action: 'transfer',
    note: '',
    date: new Date().toISOString()
  });
  storage.writeDataAtomic('items', halfDone);

  const txnDir = path.join(tmpDir, '.txn');
  fs.mkdirSync(txnDir, { recursive: true });
  fs.writeFileSync(path.join(txnDir, 'crashed-txn.json'), JSON.stringify({
    id: 'crashed-txn',
    createdAt: new Date().toISOString(),
    snapshots: { items: snapshotItems, transfers: snapshotTransfers }
  }));

  assert.strictEqual(getItem(item.id).receiverId, 'm-b');
  assert.strictEqual(transferRecords(getItem(item.id)).length, 1);

  storage.initData();

  const restored = getItem(item.id);
  assert.strictEqual(restored.receiverId, 'm-a');
  assert.strictEqual(transferRecords(restored).length, 0);
  assert.strictEqual(storage.readData('transfers')[0].status, 'pending');
  assert.strictEqual(leftoverJournals().length, 0);

  const retry = await act('accept', t.id, 'm-b');
  assert.strictEqual(retry.status, 200);
  assert.strictEqual(getItem(item.id).receiverId, 'm-b');
  assert.strictEqual(transferRecords(getItem(item.id)).length, 1);
});

function journalFiles() {
  const txnDir = path.join(tmpDir, '.txn');
  if (!fs.existsSync(txnDir)) return [];
  return fs.readdirSync(txnDir)
    .filter(f => f.endsWith('.json'))
    .map(f => path.join(txnDir, f));
}

function patchJournalUnlinkFailure() {
  const original = fs.unlinkSync;
  fs.unlinkSync = function (p) {
    if (String(p).includes('.txn')) {
      throw new Error('mock EACCES: journal unlink');
    }
    return original.call(fs, p);
  };
  return () => { fs.unlinkSync = original; };
}

test('提交后日志删除失败：接口仍返回200并告警，残留日志不回滚已提交操作（继续请求与重启均不退回）', async () => {
  const item = await createItem('m-a');
  const t = (await createTransfer(item.id, 'm-a', 'm-b')).body;

  const warnings = [];
  const originalWarn = console.warn;
  console.warn = (...args) => warnings.push(args.join(' '));
  const restoreUnlink = patchJournalUnlinkFailure();

  const r = await act('accept', t.id, 'm-b');
  assert.strictEqual(r.status, 200, '数据已提交，接口必须返回200');
  assert.strictEqual(r.body.status, 'accepted');
  assert.ok(warnings.some(w => w.includes('撤销日志清理失败')), '日志清理失败必须告警，不能静默');

  const after = getItem(item.id);
  assert.strictEqual(after.receiverId, 'm-b');
  assert.strictEqual(transferRecords(after).length, 1);

  const left = journalFiles();
  assert.strictEqual(left.length, 1, '撤销日志残留');
  const journal = JSON.parse(fs.readFileSync(left[0], 'utf8'));
  assert.strictEqual(journal.committed, true, '残留日志必须带有已提交标记');

  // 模拟服务重启恢复：已提交日志只清理不回滚（此处环境仍删除失败，状态也必须保持）
  storage.recoverTransactions();
  assert.strictEqual(getItem(item.id).receiverId, 'm-b');
  assert.strictEqual(transferRecords(getItem(item.id)).length, 1);
  assert.strictEqual(storage.readData('transfers')[0].status, 'accepted');
  assert.strictEqual(journalFiles().length, 1);

  // 在残留日志存在的情况下继续发起并接受下一次转移 B→C，不得把 A→B 退回 pending
  const t2 = (await createTransfer(item.id, 'm-b', 'm-c')).body;
  const r2 = await act('accept', t2.id, 'm-c');
  assert.strictEqual(r2.status, 200);
  const moved = getItem(item.id);
  assert.strictEqual(moved.receiverId, 'm-c');
  assert.strictEqual(transferRecords(moved).length, 2, '两次成功转移各一条记录，回退会导致记录丢失');
  const transferStatuses = storage.readData('transfers').map(x => x.status).sort();
  assert.deepStrictEqual(transferStatuses, ['accepted', 'accepted']);

  // 环境恢复后，重启清理日志，数据保持最终状态
  restoreUnlink();
  console.warn = originalWarn;
  storage.initData();
  assert.strictEqual(journalFiles().length, 0);
  assert.strictEqual(getItem(item.id).receiverId, 'm-c');
  assert.strictEqual(transferRecords(getItem(item.id)).length, 2);
});

test('提交标记写入失败：按提交失败整体回滚，重试成功且仅一条记录', async () => {
  const item = await createItem('m-a');
  const t = (await createTransfer(item.id, 'm-a', 'm-b')).body;

  const originalWrite = fs.writeFileSync;
  fs.writeFileSync = function (p, content, ...rest) {
    if (String(p).includes('.txn') && typeof content === 'string' && content.includes('"committed": true')) {
      throw new Error('mock EIO: commit marker');
    }
    return originalWrite.call(fs, p, content, ...rest);
  };

  const r = await act('accept', t.id, 'm-b');
  assert.strictEqual(r.status, 500);
  fs.writeFileSync = originalWrite;

  const after = getItem(item.id);
  assert.strictEqual(after.receiverId, 'm-a', '提交标记失败必须回滚保管人');
  assert.strictEqual(transferRecords(after).length, 0);
  assert.strictEqual(storage.readData('transfers')[0].status, 'pending');

  storage.recoverTransactions();
  assert.strictEqual(getItem(item.id).receiverId, 'm-a');

  const retry = await act('accept', t.id, 'm-b');
  assert.strictEqual(retry.status, 200);
  const done = getItem(item.id);
  assert.strictEqual(done.receiverId, 'm-b');
  assert.strictEqual(transferRecords(done).length, 1);
  assert.strictEqual(journalFiles().length, 0);
});

test('通用物品更新接口不能绕过转移流程修改 receiverId', async () => {
  const item = await createItem('m-a');

  const blocked = await call('PUT', `/api/items/${item.id}`, { receiverId: 'm-c', name: '被篡改的名字' });
  assert.strictEqual(blocked.status, 403);
  const after = getItem(item.id);
  assert.strictEqual(after.receiverId, 'm-a');
  assert.strictEqual(after.name, '测试怀表');

  const injected = await call('PUT', `/api/items/${item.id}`, { name: '合法改名', custodyChain: [] });
  assert.strictEqual(injected.status, 200);
  assert.strictEqual(getItem(item.id).name, '合法改名');
  assert.ok(getItem(item.id).custodyChain.length >= 1);

  const same = await call('PUT', `/api/items/${item.id}`, { receiverId: 'm-a', location: '主卧抽屉' });
  assert.strictEqual(same.status, 200);
  assert.strictEqual(getItem(item.id).location, '主卧抽屉');
});

test('过期申请：保管人已变更时接受以冲突失败，申请作废且可重新发起', async () => {
  const item = await createItem('m-a');
  const t = (await createTransfer(item.id, 'm-a', 'm-b')).body;

  storage.update('items', item.id, { receiverId: 'm-c' });

  const r = await act('accept', t.id, 'm-b');
  assert.strictEqual(r.status, 409);

  const after = getItem(item.id);
  assert.strictEqual(after.receiverId, 'm-c');
  assert.strictEqual(transferRecords(after).length, 0);
  assert.strictEqual(storage.readData('transfers')[0].status, 'expired');

  const fresh = await createTransfer(item.id, 'm-c', 'm-a');
  assert.strictEqual(fresh.status, 201);
});

test('迁移：旧物品自动补建保管权基线，迁移可重复执行', () => {
  storage.writeData('items', [
    { id: 'old-1', name: '旧物品', receiverId: 'm-a' },
    { id: 'old-2', name: '无主物品', receiverId: null }
  ]);
  storage.migrateData();

  const items = storage.readData('items');
  const old1 = items.find(i => i.id === 'old-1');
  assert.ok(Array.isArray(old1.custodyChain));
  assert.strictEqual(old1.custodyChain.length, 1);
  assert.strictEqual(old1.custodyChain[0].action, 'initial');
  assert.strictEqual(old1.custodyChain[0].toMemberId, 'm-a');

  const old2 = items.find(i => i.id === 'old-2');
  assert.deepStrictEqual(old2.custodyChain, []);

  storage.migrateData();
  assert.strictEqual(storage.readData('items').find(i => i.id === 'old-1').custodyChain.length, 1);
});

test('删除物品时清理其转移申请', async () => {
  const item = await createItem('m-a');
  await createTransfer(item.id, 'm-a', 'm-b');
  assert.strictEqual(storage.readData('transfers').length, 1);

  const del = await call('DELETE', `/api/items/${item.id}`);
  assert.strictEqual(del.status, 200);
  assert.strictEqual(storage.readData('transfers').length, 0);
  assert.strictEqual(getItem(item.id), undefined);
});
