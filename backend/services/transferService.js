const storage = require('../data/storage');
const { v4: uuidv4 } = require('uuid');

const STATUS = {
  PENDING: 'pending',
  ACCEPTED: 'accepted',
  REJECTED: 'rejected',
  CANCELLED: 'cancelled',
  EXPIRED: 'expired'
};

const TERMINAL_STATUS = [STATUS.ACCEPTED, STATUS.REJECTED, STATUS.CANCELLED, STATUS.EXPIRED];

class TransferError extends Error {
  constructor(status, code, message) {
    super(message);
    this.name = 'TransferError';
    this.status = status;
    this.code = code;
  }
}

// 所有持久化写操作都基于整文件读-改-写，必须全局串行化
let writeChain = Promise.resolve();

function withWriteLock(task) {
  const result = writeChain.then(task, task);
  writeChain = result.catch(() => {});
  return result;
}

function getFamilyMap() {
  const family = storage.getAll('family');
  return new Map(family.map(member => [member.id, member]));
}

function findItem(items, itemId) {
  const item = items.find(i => i.id === itemId);
  if (!item) {
    throw new TransferError(404, 'ITEM_NOT_FOUND', '物品不存在');
  }
  return item;
}

function findTransfer(transfers, transferId) {
  const transfer = transfers.find(t => t.id === transferId);
  if (!transfer) {
    throw new TransferError(404, 'TRANSFER_NOT_FOUND', '转移申请不存在');
  }
  return transfer;
}

function memberBrief(member) {
  if (!member) return null;
  return {
    id: member.id,
    name: member.name,
    relation: member.relation,
    isAlive: member.isAlive
  };
}

function serializeTransfer(transfer, familyMap) {
  const map = familyMap || getFamilyMap();
  return {
    ...transfer,
    fromMember: memberBrief(map.get(transfer.fromMemberId)),
    toMember: memberBrief(map.get(transfer.toMemberId))
  };
}

function buildInitialChain(toMemberId, note) {
  if (!toMemberId) return [];
  return [{
    id: uuidv4(),
    transferId: null,
    fromMemberId: null,
    toMemberId,
    action: 'initial',
    note: note || '物品建档时的初始保管人',
    date: new Date().toISOString()
  }];
}

function listTransfers({ itemId, status } = {}) {
  let transfers = storage.getAll('transfers');
  if (itemId) transfers = transfers.filter(t => t.itemId === itemId);
  if (status) transfers = transfers.filter(t => t.status === status);
  const familyMap = getFamilyMap();
  return transfers
    .slice()
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
    .map(t => serializeTransfer(t, familyMap));
}

function listPending() {
  return storage.getAll('transfers').filter(t => t.status === STATUS.PENDING);
}

function getPendingByItem(itemId) {
  const pending = listPending().find(t => t.itemId === itemId);
  return pending ? serializeTransfer(pending) : null;
}

function createTransfer({ itemId, fromMemberId, toMemberId, note }) {
  return withWriteLock(() => {
    const items = storage.readData('items');
    const item = findItem(items, itemId);
    const familyMap = getFamilyMap();

    if (!fromMemberId || typeof fromMemberId !== 'string') {
      throw new TransferError(400, 'INVALID_FROM', '缺少发起方（当前保管人）');
    }
    if (!toMemberId || typeof toMemberId !== 'string') {
      throw new TransferError(400, 'INVALID_TO', '缺少接收方成员');
    }
    if (!familyMap.has(fromMemberId)) {
      throw new TransferError(400, 'FROM_NOT_FOUND', '发起方成员不存在或已删除');
    }
    if (!familyMap.has(toMemberId)) {
      throw new TransferError(400, 'TO_NOT_FOUND', '接收方成员不存在或已删除');
    }
    if (fromMemberId === toMemberId) {
      throw new TransferError(400, 'SELF_TRANSFER', '不能把物品转给自己');
    }
    if (item.receiverId !== fromMemberId) {
      throw new TransferError(409, 'NOT_CUSTODIAN', '只有当前保管人才能发起转移申请');
    }

    const transfers = storage.readData('transfers');
    const hasPending = transfers.some(
      t => t.itemId === itemId && t.status === STATUS.PENDING
    );
    if (hasPending) {
      throw new TransferError(409, 'PENDING_EXISTS', '该物品已有待处理的转移申请');
    }

    const transfer = {
      id: uuidv4(),
      itemId,
      fromMemberId,
      toMemberId,
      note: note || '',
      status: STATUS.PENDING,
      createdAt: new Date().toISOString(),
      resolvedAt: null,
      resolvedBy: null
    };
    const newTransfers = transfers.concat([transfer]);

    storage.withTransaction(['transfers'], () => ({ transfers: newTransfers }));
    return serializeTransfer(transfer, familyMap);
  });
}

function respondTransfer(transferId, action, actorId) {
  const expectedStatus = {
    accept: STATUS.ACCEPTED,
    reject: STATUS.REJECTED,
    cancel: STATUS.CANCELLED
  }[action];
  if (!expectedStatus) {
    throw new TransferError(400, 'INVALID_ACTION', '不支持的操作类型');
  }

  return withWriteLock(() => {
    const transfers = storage.readData('transfers');
    const transfer = findTransfer(transfers, transferId);
    const items = storage.readData('items');
    const item = findItem(items, transfer.itemId);
    const familyMap = getFamilyMap();

    if (!actorId || typeof actorId !== 'string') {
      throw new TransferError(400, 'INVALID_ACTOR', '缺少操作人');
    }

    // 幂等：已处理申请重复提交相同操作，返回原结果且不再写任何数据
    if (transfer.status !== STATUS.PENDING) {
      if (transfer.status === expectedStatus) {
        return {
          transfer: serializeTransfer(transfer, familyMap),
          item,
          idempotent: true
        };
      }
      throw new TransferError(
        409,
        'ALREADY_RESOLVED',
        `申请已处理（当前状态：${transfer.status}），无法重复或变更处理结果`
      );
    }

    if (action === 'cancel') {
      if (actorId !== transfer.fromMemberId) {
        throw new TransferError(403, 'NOT_INITIATOR', '只有发起方才能撤销转移申请');
      }
      transfer.status = STATUS.CANCELLED;
      transfer.resolvedAt = new Date().toISOString();
      transfer.resolvedBy = actorId;
      storage.withTransaction(['transfers'], () => ({ transfers }));
      return { transfer: serializeTransfer(transfer, familyMap), item, idempotent: false };
    }

    if (actorId !== transfer.toMemberId) {
      throw new TransferError(403, 'NOT_RECEIVER', '只有接收方才能接受或拒绝转移申请');
    }

    if (action === 'reject') {
      transfer.status = STATUS.REJECTED;
      transfer.resolvedAt = new Date().toISOString();
      transfer.resolvedBy = actorId;
      storage.withTransaction(['transfers'], () => ({ transfers }));
      return { transfer: serializeTransfer(transfer, familyMap), item, idempotent: false };
    }

    // 接受：基于旧保管人的申请若保管人已变更，申请作废（过期冲突），保管权不变
    if (item.receiverId !== transfer.fromMemberId) {
      transfer.status = STATUS.EXPIRED;
      transfer.resolvedAt = new Date().toISOString();
      transfer.resolvedBy = actorId;
      storage.withTransaction(['transfers'], () => ({ transfers }));
      throw new TransferError(409, 'STALE_TRANSFER', '申请已过期：物品保管人已变更，无法基于旧保管人完成转移');
    }

    const now = new Date().toISOString();
    const chainRecord = {
      id: uuidv4(),
      transferId: transfer.id,
      fromMemberId: transfer.fromMemberId,
      toMemberId: transfer.toMemberId,
      action: 'transfer',
      note: transfer.note || '',
      date: now
    };
    // “更新保管人 + 追加流转记录”在同一事务中提交，失败整体回滚
    item.receiverId = transfer.toMemberId;
    item.custodyChain = (Array.isArray(item.custodyChain) ? item.custodyChain : []).concat([chainRecord]);
    item.updatedAt = now;
    transfer.status = STATUS.ACCEPTED;
    transfer.resolvedAt = now;
    transfer.resolvedBy = actorId;

    storage.withTransaction(['items', 'transfers'], () => ({ items, transfers }));
    return { transfer: serializeTransfer(transfer, familyMap), item, chainRecord, idempotent: false };
  });
}

function cancelPendingForMember(memberId, reason) {
  return withWriteLock(() => {
    const transfers = storage.readData('transfers');
    let changed = false;
    transfers.forEach(transfer => {
      if (
        transfer.status === STATUS.PENDING &&
        (transfer.fromMemberId === memberId || transfer.toMemberId === memberId)
      ) {
        transfer.status = STATUS.CANCELLED;
        transfer.resolvedAt = new Date().toISOString();
        transfer.resolvedBy = null;
        if (reason) {
          transfer.note = transfer.note ? `${transfer.note} | ${reason}` : reason;
        }
        changed = true;
      }
    });
    if (changed) {
      storage.withTransaction(['transfers'], () => ({ transfers }));
    }
    return changed;
  });
}

function removeForItem(itemId) {
  return withWriteLock(() => {
    const transfers = storage.readData('transfers');
    const remaining = transfers.filter(t => t.itemId !== itemId);
    if (remaining.length === transfers.length) return false;
    storage.withTransaction(['transfers'], () => ({ transfers: remaining }));
    return true;
  });
}

module.exports = {
  STATUS,
  TERMINAL_STATUS,
  TransferError,
  serializeTransfer,
  buildInitialChain,
  listTransfers,
  listPending,
  getPendingByItem,
  createTransfer,
  respondTransfer,
  cancelPendingForMember,
  removeForItem
};
