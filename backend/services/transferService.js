const { v4: uuidv4 } = require('uuid');
const storage = require('../data/storage');

// 领域错误：携带 HTTP 状态码，由路由层转换为响应
class DomainError extends Error {
  constructor(statusCode, message) {
    super(message);
    this.statusCode = statusCode;
  }
}

const STATUS_LABELS = { accepted: '接受', rejected: '拒绝', cancelled: '撤销' };

// 操作者身份校验：缺少或错误身份一律 4xx，在任何状态判断与写操作之前抛出
function requireActor(memberId, expectedId, roleLabel, actionLabel) {
  if (!memberId) {
    throw new DomainError(400, `缺少操作者身份 memberId，只有${roleLabel}可以${actionLabel}`);
  }
  if (memberId !== expectedId) {
    throw new DomainError(403, `只有${roleLabel}可以${actionLabel}`);
  }
}

// 已处理申请的重试判断：相同动作幂等返回原结果，不同动作 409 冲突
function replayOrConflict(transfer, expectedStatus, actionLabel) {
  if (transfer.status === expectedStatus) {
    return replayResult(transfer);
  }
  throw new DomainError(
    409,
    `申请已被${STATUS_LABELS[transfer.status] || '处理'}，不能${actionLabel}`
  );
}
function replayResult(transfer) {
  return {
    replayed: true,
    ...(transfer.result || { transfer })
  };
}

function getItemOrThrow(itemId) {
  const item = storage.getById('items', itemId);
  if (!item) throw new DomainError(404, '物品不存在');
  return item;
}

function getTransferOrThrow(transferId) {
  const transfer = storage.getById('transfers', transferId);
  if (!transfer) throw new DomainError(404, '转移申请不存在');
  return transfer;
}

function getPendingTransfer(itemId) {
  return storage.getAll('transfers')
    .find(t => t.itemId === itemId && t.status === 'pending') || null;
}

// 发起转移申请：当前保管人 -> 另一名仍存在的家庭成员
function createTransfer(itemId, { fromMemberId, toMemberId, note, requestId }) {
  const item = getItemOrThrow(itemId);

  // 幂等键：相同 requestId 的重复提交直接返回首次创建的申请
  if (requestId) {
    const existing = storage.getAll('transfers')
      .find(t => t.requestId === requestId && t.itemId === itemId);
    if (existing) return { transfer: existing, duplicated: true };
  }

  if (!fromMemberId || !toMemberId) {
    throw new DomainError(400, '必须指定发起方与接收方');
  }
  if (fromMemberId !== item.receiverId) {
    throw new DomainError(409, '发起方不是当前保管人，申请已过期');
  }
  if (toMemberId === fromMemberId) {
    throw new DomainError(400, '不能转移给自己');
  }
  const toMember = storage.getById('family', toMemberId);
  if (!toMember) {
    throw new DomainError(400, '接收方不存在或已被删除');
  }
  if (getPendingTransfer(itemId)) {
    throw new DomainError(409, '该物品已存在待处理的转移申请');
  }

  const transfer = {
    id: uuidv4(),
    itemId,
    fromMemberId,
    toMemberId,
    note: note || '',
    status: 'pending',
    requestId: requestId || null,
    result: null,
    createdAt: new Date().toISOString(),
    processedAt: null
  };
  const transfers = storage.getAll('transfers');
  transfers.push(transfer);
  storage.writeData('transfers', transfers);
  return { transfer, duplicated: false };
}

// 接受申请：更新保管人 + 追加流转记录 + 更新申请状态，三文件原子提交
function acceptTransfer(transferId, { memberId } = {}) {
  const transfer = getTransferOrThrow(transferId);

  requireActor(memberId, transfer.toMemberId, '接收方', '接受该申请');
  if (transfer.status !== 'pending') {
    return replayOrConflict(transfer, 'accepted', '重复接受');
  }

  const item = getItemOrThrow(transfer.itemId);
  if (item.receiverId !== transfer.fromMemberId) {
    throw new DomainError(409, '物品保管人已变更，该申请已过期');
  }
  if (!storage.getById('family', transfer.toMemberId)) {
    throw new DomainError(409, '接收方已不存在，无法接受');
  }

  const now = new Date().toISOString();
  const record = {
    id: uuidv4(),
    itemId: transfer.itemId,
    transferId: transfer.id,
    fromMemberId: transfer.fromMemberId,
    toMemberId: transfer.toMemberId,
    note: transfer.note || '',
    transferredAt: now
  };

  const items = storage.getAll('items').map(i =>
    i.id === item.id ? { ...i, receiverId: transfer.toMemberId, updatedAt: now } : i
  );
  const custodyRecords = [...storage.getAll('custodyRecords'), record];

  const acceptedTransfer = { ...transfer, status: 'accepted', processedAt: now };
  const recordSnapshot = { ...record };
  acceptedTransfer.result = { transfer: { ...acceptedTransfer, result: null }, record: recordSnapshot };
  const result = { transfer: acceptedTransfer, record, item: items.find(i => i.id === item.id) };
  const transfers = storage.getAll('transfers').map(t =>
    t.id === transfer.id ? acceptedTransfer : t
  );

  // 原子提交：任一文件写入失败时整体回滚，不会只成功一半
  storage.writeMultipleAtomic({ items, custodyRecords, transfers });
  return result;
}

// 拒绝申请：仅迁移申请状态，不改变保管权
function rejectTransfer(transferId, { memberId } = {}) {
  const transfer = getTransferOrThrow(transferId);
  requireActor(memberId, transfer.toMemberId, '接收方', '拒绝该申请');
  if (transfer.status !== 'pending') {
    return replayOrConflict(transfer, 'rejected', '重复拒绝');
  }
  return resolveTransfer(transfer, 'rejected');
}

// 撤销申请：仅迁移申请状态，不改变保管权
function cancelTransfer(transferId, { memberId } = {}) {
  const transfer = getTransferOrThrow(transferId);
  requireActor(memberId, transfer.fromMemberId, '发起方', '撤销该申请');
  if (transfer.status !== 'pending') {
    return replayOrConflict(transfer, 'cancelled', '重复撤销');
  }
  return resolveTransfer(transfer, 'cancelled');
}

function resolveTransfer(transfer, nextStatus) {
  const now = new Date().toISOString();
  const resolved = { ...transfer, status: nextStatus, processedAt: now };
  resolved.result = { transfer: { ...resolved, result: null } };
  const transfers = storage.getAll('transfers').map(t =>
    t.id === transfer.id ? resolved : t
  );
  storage.writeData('transfers', transfers);
  return { transfer: resolved };
}

function listTransfersForItem(itemId) {
  return storage.getAll('transfers')
    .filter(t => t.itemId === itemId)
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}

function listCustodyRecordsForItem(itemId) {
  return storage.getAll('custodyRecords')
    .filter(r => r.itemId === itemId)
    .sort((a, b) => (a.transferredAt < b.transferredAt ? -1 : 1));
}

module.exports = {
  DomainError,
  createTransfer,
  acceptTransfer,
  rejectTransfer,
  cancelTransfer,
  getPendingTransfer,
  listTransfersForItem,
  listCustodyRecordsForItem
};
