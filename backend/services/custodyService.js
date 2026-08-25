const storage = require('../data/storage');
const { v4: uuidv4 } = require('uuid');

// Transfer / custody state lives in two JSON collections:
//   transfers       - the request log (one row per initiated transfer)
//   custodyRecords  - the immutable ledger of completed hand-overs
// The item's `receiverId` is the single source of truth for "current custodian".

const TRANSFER_STATUS = Object.freeze({
  PENDING: 'pending',
  ACCEPTED: 'accepted',
  REJECTED: 'rejected',
  CANCELLED: 'cancelled'
});

class DomainError extends Error {
  constructor(statusCode, code, message) {
    super(message);
    this.name = 'DomainError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

function nowIso() {
  return new Date().toISOString();
}

function isDeleted(member) {
  // A member that no longer exists in the family table is "deleted"; a member
  // explicitly marked isAlive === false is treated as unavailable as well.
  return !member;
}

function requireItem(itemId) {
  const item = storage.getById('items', itemId);
  if (!item) throw new DomainError(404, 'ITEM_NOT_FOUND', '物品不存在');
  return item;
}

function currentCustodianId(item) {
  return item.receiverId || null;
}

function pendingTransferForItem(itemId) {
  return storage.getAll('transfers')
    .find(t => t.itemId === itemId && t.status === TRANSFER_STATUS.PENDING) || null;
}

// --- initiate --------------------------------------------------------------
function requestTransfer(itemId, { fromId, toId }) {
  const item = requireItem(itemId);
  const family = storage.getAll('family');

  const custodian = currentCustodianId(item);
  if (!custodian) {
    throw new DomainError(409, 'NO_CUSTODIAN', '该物品当前没有保管人，无法发起转移');
  }
  if (!fromId || fromId !== custodian) {
    // Requests must come from the up-to-date custodian; a request built on a
    // stale custodian is rejected as a conflict.
    throw new DomainError(409, 'STALE_CUSTODIAN', '发起方不是当前保管人，请求已过期');
  }
  if (!toId) {
    throw new DomainError(400, 'INVALID_TARGET', '必须指定接收方');
  }
  if (toId === fromId) {
    throw new DomainError(400, 'SELF_TRANSFER', '不能将物品转移给自己');
  }

  const fromMember = family.find(m => m.id === fromId);
  if (isDeleted(fromMember)) {
    throw new DomainError(409, 'FROM_MISSING', '当前保管人已不存在');
  }
  const toMember = family.find(m => m.id === toId);
  if (isDeleted(toMember)) {
    throw new DomainError(400, 'TARGET_MISSING', '接收方不存在或已被删除');
  }
  if (toMember.isAlive === false) {
    throw new DomainError(400, 'TARGET_NOT_ALIVE', '接收方已不在世，无法接收保管权');
  }

  if (pendingTransferForItem(itemId)) {
    throw new DomainError(409, 'PENDING_EXISTS', '该物品已有待处理的转移申请');
  }

  const transfer = storage.create('transfers', {
    itemId,
    fromId,
    toId,
    status: TRANSFER_STATUS.PENDING,
    resolvedAt: null,
    custodyRecordId: null
  });
  return transfer;
}

function requireTransfer(transferId) {
  const transfer = storage.getById('transfers', transferId);
  if (!transfer) throw new DomainError(404, 'TRANSFER_NOT_FOUND', '转移申请不存在');
  return transfer;
}

// Access-control gate for the three handlers. `role` is 'to' (the receiver may
// accept/reject) or 'from' (the initiator may cancel). This runs BEFORE any
// idempotent-replay or state check, so a missing / wrong / invalidated identity
// can never obtain an idempotent success or mutate anything.
function authorizeOperator(transfer, operatorId, role) {
  if (!operatorId) {
    throw new DomainError(400, 'MISSING_OPERATOR', '缺少操作者身份');
  }
  // The operator must still be an existing family member; a deleted member is
  // an invalidated ("失效") identity.
  const member = storage.getAll('family').find(m => m.id === operatorId);
  if (isDeleted(member)) {
    throw new DomainError(403, 'INVALID_OPERATOR', '操作者身份无效或已被删除');
  }
  const expectedId = role === 'from' ? transfer.fromId : transfer.toId;
  if (operatorId !== expectedId) {
    const who = role === 'from' ? '发起方' : '接收方';
    throw new DomainError(403, 'FORBIDDEN_OPERATOR', `只有${who}才能执行该操作`);
  }
}

// --- accept ----------------------------------------------------------------
// The only place custody actually changes hands. Updates the item's custodian
// AND appends the immutable ledger record in a single all-or-nothing write.
// Only the receiver (transfer.toId) may accept.
function acceptTransfer(transferId, operatorId) {
  const transfer = requireTransfer(transferId);
  authorizeOperator(transfer, operatorId, 'to');

  // Idempotent replay of the same operation: return the original outcome
  // without writing a second ledger record.
  if (transfer.status === TRANSFER_STATUS.ACCEPTED) {
    const record = storage.getById('custodyRecords', transfer.custodyRecordId) || null;
    return { transfer, record, idempotent: true };
  }
  if (transfer.status !== TRANSFER_STATUS.PENDING) {
    throw new DomainError(409, 'ALREADY_RESOLVED', `申请已${statusText(transfer.status)}，无法接受`);
  }

  const item = requireItem(transfer.itemId);
  // Expired request: custodian moved on since this transfer was created.
  if (currentCustodianId(item) !== transfer.fromId) {
    throw new DomainError(409, 'STALE_TRANSFER', '保管人已变更，该申请已过期');
  }

  // The target may have been deleted or marked deceased after the request was
  // raised; do not hand custody to an invalid member.
  const toMember = storage.getAll('family').find(m => m.id === transfer.toId);
  if (isDeleted(toMember)) {
    throw new DomainError(409, 'TARGET_MISSING', '接收方已不存在，无法完成转移');
  }
  if (toMember.isAlive === false) {
    throw new DomainError(409, 'TARGET_NOT_ALIVE', '接收方已不在世，无法完成转移');
  }

  const ts = nowIso();
  const recordId = uuidv4();

  const custodyRecords = storage.getAll('custodyRecords');
  const record = {
    id: recordId,
    itemId: transfer.itemId,
    fromId: transfer.fromId,
    toId: transfer.toId,
    transferId: transfer.id,
    transferredAt: ts,
    createdAt: ts
  };
  custodyRecords.push(record);

  const items = storage.getAll('items');
  const itemIndex = items.findIndex(i => i.id === transfer.itemId);
  items[itemIndex] = { ...items[itemIndex], receiverId: transfer.toId, updatedAt: ts };

  const transfers = storage.getAll('transfers');
  const tIndex = transfers.findIndex(t => t.id === transfer.id);
  transfers[tIndex] = {
    ...transfers[tIndex],
    status: TRANSFER_STATUS.ACCEPTED,
    resolvedAt: ts,
    custodyRecordId: recordId,
    updatedAt: ts
  };

  // Atomic across the three files: either the custodian update, the ledger
  // append and the status flip all land, or none do.
  storage.writeManyAtomic([
    { fileKey: 'items', data: items },
    { fileKey: 'custodyRecords', data: custodyRecords },
    { fileKey: 'transfers', data: transfers }
  ]);

  return { transfer: transfers[tIndex], record, idempotent: false };
}

// --- reject ----------------------------------------------------------------
// Only the receiver (transfer.toId) may reject.
function rejectTransfer(transferId, operatorId) {
  const transfer = requireTransfer(transferId);
  authorizeOperator(transfer, operatorId, 'to');
  if (transfer.status === TRANSFER_STATUS.REJECTED) {
    return { transfer, idempotent: true };
  }
  if (transfer.status !== TRANSFER_STATUS.PENDING) {
    throw new DomainError(409, 'ALREADY_RESOLVED', `申请已${statusText(transfer.status)}，无法拒绝`);
  }
  const ts = nowIso();
  const updated = storage.update('transfers', transferId, {
    status: TRANSFER_STATUS.REJECTED,
    resolvedAt: ts
  });
  return { transfer: updated, idempotent: false };
}

// --- cancel ----------------------------------------------------------------
// Only the initiator (transfer.fromId) may cancel.
function cancelTransfer(transferId, operatorId) {
  const transfer = requireTransfer(transferId);
  authorizeOperator(transfer, operatorId, 'from');
  if (transfer.status === TRANSFER_STATUS.CANCELLED) {
    return { transfer, idempotent: true };
  }
  if (transfer.status !== TRANSFER_STATUS.PENDING) {
    throw new DomainError(409, 'ALREADY_RESOLVED', `申请已${statusText(transfer.status)}，无法撤销`);
  }
  const ts = nowIso();
  const updated = storage.update('transfers', transferId, {
    status: TRANSFER_STATUS.CANCELLED,
    resolvedAt: ts
  });
  return { transfer: updated, idempotent: false };
}

function statusText(status) {
  return {
    [TRANSFER_STATUS.ACCEPTED]: '接受',
    [TRANSFER_STATUS.REJECTED]: '拒绝',
    [TRANSFER_STATUS.CANCELLED]: '撤销',
    [TRANSFER_STATUS.PENDING]: '待处理'
  }[status] || status;
}

function listTransfers(itemId) {
  let transfers = storage.getAll('transfers');
  if (itemId) transfers = transfers.filter(t => t.itemId === itemId);
  return transfers.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}

function listCustodyRecords(itemId) {
  let records = storage.getAll('custodyRecords');
  if (itemId) records = records.filter(r => r.itemId === itemId);
  return records.sort((a, b) => new Date(a.transferredAt) - new Date(b.transferredAt));
}

module.exports = {
  TRANSFER_STATUS,
  DomainError,
  requestTransfer,
  acceptTransfer,
  rejectTransfer,
  cancelTransfer,
  listTransfers,
  listCustodyRecords,
  currentCustodianId
};
