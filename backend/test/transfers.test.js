const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

// 在加载 app 之前切换到隔离的临时数据目录
const storage = require('../data/storage');
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'family-archive-test-'));
storage.useDataDir(tmpDir);

const app = require('../app');

function seed() {
  const alice = storage.create('family', { name: '阿丽', relation: '母亲' });
  const bob = storage.create('family', { name: '阿波', relation: '儿子' });
  const carol = storage.create('family', { name: '阿珊', relation: '女儿' });
  const item = storage.create('items', {
    name: '怀表', receiverId: alice.id, giverId: null, inheritorId: bob.id
  });
  return { alice, bob, carol, item };
}

function cleanup() {
  ['items', 'family', 'logs', 'valuations', 'transfers', 'custodyRecords'].forEach(k => {
    storage.writeData(k, []);
  });
}

async function createTransfer(itemId, payload) {
  return app.inject({ method: 'POST', url: `/api/items/${itemId}/transfers`, payload });
}

test.beforeEach(cleanup);

test('发起申请 -> 接受：保管人更新并追加一条流转记录', async () => {
  const { alice, bob, item } = seed();
  const created = await createTransfer(item.id, { fromMemberId: alice.id, toMemberId: bob.id, note: '成人礼' });
  assert.equal(created.statusCode, 201);
  const transfer = created.json().transfer;
  assert.equal(transfer.status, 'pending');

  const accepted = await app.inject({ method: 'POST', url: `/api/transfers/${transfer.id}/accept`, payload: { memberId: bob.id } });
  assert.equal(accepted.statusCode, 200);
  assert.equal(accepted.json().transfer.status, 'accepted');

  const detail = (await app.inject({ method: 'GET', url: `/api/items/${item.id}` })).json();
  assert.equal(detail.receiverId, bob.id, '接受后保管人应更新');
  assert.equal(detail.custodyRecords.length, 1);
  assert.equal(detail.custodyRecords[0].fromMemberId, alice.id);
  assert.equal(detail.custodyRecords[0].toMemberId, bob.id);
  assert.equal(detail.pendingTransfer, null);
});

test('拒绝：保管权不变，重复拒绝返回原结果', async () => {
  const { alice, bob, item } = seed();
  const transfer = (await createTransfer(item.id, { fromMemberId: alice.id, toMemberId: bob.id })).json().transfer;

  const rejected = await app.inject({ method: 'POST', url: `/api/transfers/${transfer.id}/reject`, payload: { memberId: bob.id } });
  assert.equal(rejected.statusCode, 200);
  assert.equal(rejected.json().transfer.status, 'rejected');

  const again = await app.inject({ method: 'POST', url: `/api/transfers/${transfer.id}/reject`, payload: { memberId: bob.id } });
  assert.equal(again.statusCode, 200);
  assert.equal(again.json().replayed, true);
  assert.equal(again.json().transfer.processedAt, rejected.json().transfer.processedAt);

  const detail = (await app.inject({ method: 'GET', url: `/api/items/${item.id}` })).json();
  assert.equal(detail.receiverId, alice.id, '拒绝不得改变保管权');
  assert.equal(detail.custodyRecords.length, 0);
});

test('发起方撤销：保管权不变，重复撤销返回原结果；非发起方撤销被拒绝', async () => {
  const { alice, bob, item } = seed();
  const t1 = (await createTransfer(item.id, { fromMemberId: alice.id, toMemberId: bob.id })).json().transfer;

  const forbidden = await app.inject({ method: 'POST', url: `/api/transfers/${t1.id}/cancel`, payload: { memberId: bob.id } });
  assert.equal(forbidden.statusCode, 403);

  const cancelled = await app.inject({ method: 'POST', url: `/api/transfers/${t1.id}/cancel`, payload: { memberId: alice.id } });
  assert.equal(cancelled.statusCode, 200);
  assert.equal(cancelled.json().transfer.status, 'cancelled');

  const again = await app.inject({ method: 'POST', url: `/api/transfers/${t1.id}/cancel`, payload: { memberId: alice.id } });
  assert.equal(again.json().replayed, true);

  const detail = (await app.inject({ method: 'GET', url: `/api/items/${item.id}` })).json();
  assert.equal(detail.receiverId, alice.id);
  assert.equal(detail.custodyRecords.length, 0);
});

test('重复请求：待处理期间再次申请返回 409；相同 requestId 幂等返回原申请', async () => {
  const { alice, bob, carol, item } = seed();
  const first = await createTransfer(item.id, { fromMemberId: alice.id, toMemberId: bob.id, requestId: 'req-1' });
  assert.equal(first.statusCode, 201);

  const conflict = await createTransfer(item.id, { fromMemberId: alice.id, toMemberId: carol.id });
  assert.equal(conflict.statusCode, 409);

  const dup = await createTransfer(item.id, { fromMemberId: alice.id, toMemberId: bob.id, requestId: 'req-1' });
  assert.equal(dup.statusCode, 200);
  assert.equal(dup.json().transfer.id, first.json().transfer.id);
  assert.equal(storage.getAll('transfers').length, 1);
});

test('并发接受：两次接受返回同一结果，只写入一条流转记录', async () => {
  const { alice, bob, item } = seed();
  const transfer = (await createTransfer(item.id, { fromMemberId: alice.id, toMemberId: bob.id })).json().transfer;

  const [r1, r2] = await Promise.all([
    app.inject({ method: 'POST', url: `/api/transfers/${transfer.id}/accept`, payload: { memberId: bob.id } }),
    app.inject({ method: 'POST', url: `/api/transfers/${transfer.id}/accept`, payload: { memberId: bob.id } })
  ]);
  assert.equal(r1.statusCode, 200);
  assert.equal(r2.statusCode, 200);
  assert.equal(r1.json().record.id, r2.json().record.id);
  assert.equal(storage.getAll('custodyRecords').length, 1);
  assert.equal(storage.getById('items', item.id).receiverId, bob.id);
});

test('非法成员：不能转给自己、不存在的成员或已删除成员', async () => {
  const { alice, bob, item } = seed();

  const self = await createTransfer(item.id, { fromMemberId: alice.id, toMemberId: alice.id });
  assert.equal(self.statusCode, 400);

  const ghost = await createTransfer(item.id, { fromMemberId: alice.id, toMemberId: 'no-such-member' });
  assert.equal(ghost.statusCode, 400);

  storage.remove('family', bob.id);
  const deleted = await createTransfer(item.id, { fromMemberId: alice.id, toMemberId: bob.id });
  assert.equal(deleted.statusCode, 400);
});

test('过期申请：基于旧保管人的申请与接受均以 409 冲突失败', async () => {
  const { alice, bob, carol, item } = seed();

  // 发起方已不是当前保管人 -> 409
  const staleCreate = await createTransfer(item.id, { fromMemberId: bob.id, toMemberId: carol.id });
  assert.equal(staleCreate.statusCode, 409);

  // 申请后保管人发生变更（模拟外部修改） -> 接受时 409
  const transfer = (await createTransfer(item.id, { fromMemberId: alice.id, toMemberId: bob.id })).json().transfer;
  const items = storage.getAll('items').map(i => i.id === item.id ? { ...i, receiverId: carol.id } : i);
  storage.writeData('items', items);
  const staleAccept = await app.inject({ method: 'POST', url: `/api/transfers/${transfer.id}/accept`, payload: { memberId: bob.id } });
  assert.equal(staleAccept.statusCode, 409);
  assert.equal(storage.getAll('custodyRecords').length, 0);

  // 接受前接收方被删除 -> 409
  storage.writeData('items', storage.getAll('items').map(i => i.id === item.id ? { ...i, receiverId: alice.id } : i));
  storage.writeData('transfers', []);
  const t2 = (await createTransfer(item.id, { fromMemberId: alice.id, toMemberId: bob.id })).json().transfer;
  storage.remove('family', bob.id);
  const goneAccept = await app.inject({ method: 'POST', url: `/api/transfers/${t2.id}/accept`, payload: { memberId: bob.id } });
  assert.equal(goneAccept.statusCode, 409);
});

test('接受时写入失败：返回 500 且状态完全一致回滚，申请可重试', async () => {
  const { alice, bob, item } = seed();
  const transfer = (await createTransfer(item.id, { fromMemberId: alice.id, toMemberId: bob.id })).json().transfer;

  const original = storage.writeMultipleAtomic;
  storage.writeMultipleAtomic = () => { throw new Error('模拟磁盘写入失败'); };
  try {
    const res = await app.inject({ method: 'POST', url: `/api/transfers/${transfer.id}/accept`, payload: { memberId: bob.id } });
    assert.equal(res.statusCode, 500);
  } finally {
    storage.writeMultipleAtomic = original;
  }

  assert.equal(storage.getById('items', item.id).receiverId, alice.id, '保管人不应变更');
  assert.equal(storage.getAll('custodyRecords').length, 0, '不应追加流转记录');
  assert.equal(storage.getById('transfers', transfer.id).status, 'pending', '申请应保持待处理');

  // 恢复后可成功重试
  const retry = await app.inject({ method: 'POST', url: `/api/transfers/${transfer.id}/accept`, payload: { memberId: bob.id } });
  assert.equal(retry.statusCode, 200);
  assert.equal(storage.getById('items', item.id).receiverId, bob.id);
});

test('多文件提交：重命名中途失败时回滚已替换文件', () => {
  const { alice, bob, item } = seed();
  const beforeItems = fs.readFileSync(path.join(tmpDir, 'items.json'), 'utf8');
  const beforeRecords = fs.readFileSync(path.join(tmpDir, 'custodyRecords.json'), 'utf8');

  const originalRename = fs.renameSync;
  let calls = 0;
  fs.renameSync = (...args) => {
    calls += 1;
    if (calls === 2) throw new Error('模拟第二次重命名失败');
    return originalRename(...args);
  };
  try {
    assert.throws(() => storage.writeMultipleAtomic({
      items: [...storage.getAll('items')],
      custodyRecords: [...storage.getAll('custodyRecords'), { id: 'x', itemId: item.id, fromMemberId: alice.id, toMemberId: bob.id }]
    }), /模拟第二次重命名失败/);
  } finally {
    fs.renameSync = originalRename;
  }

  assert.equal(fs.readFileSync(path.join(tmpDir, 'items.json'), 'utf8'), beforeItems, 'items 应回滚');
  assert.equal(fs.readFileSync(path.join(tmpDir, 'custodyRecords.json'), 'utf8'), beforeRecords, 'records 应回滚');
});

test('身份校验：缺少 memberId 调用接受/拒绝/撤销返回 400，且不修改任何数据', async () => {
  const { alice, bob, item } = seed();
  const transfer = (await createTransfer(item.id, { fromMemberId: alice.id, toMemberId: bob.id })).json().transfer;

  for (const action of ['accept', 'reject', 'cancel']) {
    const res = await app.inject({ method: 'POST', url: `/api/transfers/${transfer.id}/${action}`, payload: {} });
    assert.equal(res.statusCode, 400, `${action} 缺少 memberId 应返回 400`);
  }

  assert.equal(storage.getById('transfers', transfer.id).status, 'pending');
  assert.equal(storage.getById('items', item.id).receiverId, alice.id);
  assert.equal(storage.getAll('custodyRecords').length, 0);
});

test('身份校验：错误身份调用返回 403，且不修改任何数据', async () => {
  const { alice, bob, item } = seed();
  const transfer = (await createTransfer(item.id, { fromMemberId: alice.id, toMemberId: bob.id })).json().transfer;

  // 发起方不能接受/拒绝，接收方不能撤销
  const acceptByA = await app.inject({ method: 'POST', url: `/api/transfers/${transfer.id}/accept`, payload: { memberId: alice.id } });
  assert.equal(acceptByA.statusCode, 403);
  const rejectByA = await app.inject({ method: 'POST', url: `/api/transfers/${transfer.id}/reject`, payload: { memberId: alice.id } });
  assert.equal(rejectByA.statusCode, 403);
  const cancelByB = await app.inject({ method: 'POST', url: `/api/transfers/${transfer.id}/cancel`, payload: { memberId: bob.id } });
  assert.equal(cancelByB.statusCode, 403);
  // 无关成员同样被拒绝
  const acceptByOther = await app.inject({ method: 'POST', url: `/api/transfers/${transfer.id}/accept`, payload: { memberId: 'someone-else' } });
  assert.equal(acceptByOther.statusCode, 403);

  assert.equal(storage.getById('transfers', transfer.id).status, 'pending');
  assert.equal(storage.getById('items', item.id).receiverId, alice.id);
  assert.equal(storage.getAll('custodyRecords').length, 0);
});

test('已处理申请：相同动作由正确身份重试幂等，不同动作返回 409', async () => {
  const { alice, bob, item } = seed();
  const t1 = (await createTransfer(item.id, { fromMemberId: alice.id, toMemberId: bob.id })).json().transfer;

  // 接受后：再次接受 -> 幂等重放；拒绝/撤销 -> 409
  await app.inject({ method: 'POST', url: `/api/transfers/${t1.id}/accept`, payload: { memberId: bob.id } });
  const replayAccept = await app.inject({ method: 'POST', url: `/api/transfers/${t1.id}/accept`, payload: { memberId: bob.id } });
  assert.equal(replayAccept.statusCode, 200);
  assert.equal(replayAccept.json().replayed, true);
  const rejectAfterAccept = await app.inject({ method: 'POST', url: `/api/transfers/${t1.id}/reject`, payload: { memberId: bob.id } });
  assert.equal(rejectAfterAccept.statusCode, 409);
  const cancelAfterAccept = await app.inject({ method: 'POST', url: `/api/transfers/${t1.id}/cancel`, payload: { memberId: alice.id } });
  assert.equal(cancelAfterAccept.statusCode, 409);
  assert.equal(storage.getById('items', item.id).receiverId, bob.id);
  assert.equal(storage.getAll('custodyRecords').length, 1);

  // 拒绝后：再次拒绝 -> 幂等；接受/撤销 -> 409
  const t2 = (await createTransfer(item.id, { fromMemberId: bob.id, toMemberId: alice.id })).json().transfer;
  await app.inject({ method: 'POST', url: `/api/transfers/${t2.id}/reject`, payload: { memberId: alice.id } });
  const replayReject = await app.inject({ method: 'POST', url: `/api/transfers/${t2.id}/reject`, payload: { memberId: alice.id } });
  assert.equal(replayReject.statusCode, 200);
  assert.equal(replayReject.json().replayed, true);
  const acceptAfterReject = await app.inject({ method: 'POST', url: `/api/transfers/${t2.id}/accept`, payload: { memberId: alice.id } });
  assert.equal(acceptAfterReject.statusCode, 409);
  const cancelAfterReject = await app.inject({ method: 'POST', url: `/api/transfers/${t2.id}/cancel`, payload: { memberId: bob.id } });
  assert.equal(cancelAfterReject.statusCode, 409);

  // 撤销后：再次撤销 -> 幂等；接受/拒绝 -> 409
  const t3 = (await createTransfer(item.id, { fromMemberId: bob.id, toMemberId: alice.id })).json().transfer;
  await app.inject({ method: 'POST', url: `/api/transfers/${t3.id}/cancel`, payload: { memberId: bob.id } });
  const replayCancel = await app.inject({ method: 'POST', url: `/api/transfers/${t3.id}/cancel`, payload: { memberId: bob.id } });
  assert.equal(replayCancel.statusCode, 200);
  assert.equal(replayCancel.json().replayed, true);
  const acceptAfterCancel = await app.inject({ method: 'POST', url: `/api/transfers/${t3.id}/accept`, payload: { memberId: alice.id } });
  assert.equal(acceptAfterCancel.statusCode, 409);
  const rejectAfterCancel = await app.inject({ method: 'POST', url: `/api/transfers/${t3.id}/reject`, payload: { memberId: alice.id } });
  assert.equal(rejectAfterCancel.statusCode, 409);

  assert.equal(storage.getById('items', item.id).receiverId, bob.id);
  assert.equal(storage.getAll('custodyRecords').length, 1);
});

test('通用物品更新接口不得修改 receiverId', async () => {
  const { alice, bob, item } = seed();

  const blocked = await app.inject({ method: 'PUT', url: `/api/items/${item.id}`, payload: { name: '新名字', receiverId: bob.id } });
  assert.equal(blocked.statusCode, 400);
  assert.equal(storage.getById('items', item.id).receiverId, alice.id);

  const okSame = await app.inject({ method: 'PUT', url: `/api/items/${item.id}`, payload: { name: '新名字', receiverId: alice.id } });
  assert.equal(okSame.statusCode, 200);

  const okNoField = await app.inject({ method: 'PUT', url: `/api/items/${item.id}`, payload: { name: '另一个名字' } });
  assert.equal(okNoField.statusCode, 200);
  assert.equal(okNoField.json().receiverId, alice.id);
});

test('兼容：物品详情仍包含赠送者/继承人/日志/估值', async () => {
  const { alice, bob, item } = seed();
  storage.create('logs', { itemId: item.id, type: '维修', description: '上油' });
  storage.create('valuations', { itemId: item.id, value: 500, currency: 'CNY' });

  const res = await app.inject({ method: 'GET', url: `/api/items/${item.id}` });
  assert.equal(res.statusCode, 200);
  const detail = res.json();
  assert.equal(detail.inheritor.id, bob.id);
  assert.equal(detail.receiver.id, alice.id);
  assert.equal(detail.logs.length, 1);
  assert.equal(detail.valuations.length, 1);
  assert.ok(Array.isArray(detail.custodyRecords));
});

test('流转记录不提供修改/删除入口', async () => {
  const put = await app.inject({ method: 'PUT', url: '/api/custody-records/any', payload: {} });
  const del = await app.inject({ method: 'DELETE', url: '/api/custody-records/any' });
  assert.equal(put.statusCode, 404);
  assert.equal(del.statusCode, 404);
});
