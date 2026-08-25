const { v4: uuidv4 } = require('uuid');
const storage = require('../data/storage');

const TRANSFER_STATUS = {
  PENDING: 'pending',
  ACCEPTED: 'accepted',
  REJECTED: 'rejected',
  CANCELLED: 'cancelled'
};

class TransferError extends Error {
  constructor(message, code, statusCode = 400) {
    super(message);
    this.name = 'TransferError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

function _getFamilyMember(memberId) {
  if (!memberId) return null;
  const family = storage.getAll('family');
  return family.find(m => m.id === memberId) || null;
}

function _getItem(itemId) {
  return storage.getById('items', itemId);
}

function _getTransfer(transferId) {
  const transfers = storage.getAll('transfers');
  return transfers.find(t => t.id === transferId) || null;
}

function _findPendingTransferForItem(itemId) {
  const transfers = storage.getAll('transfers');
  return transfers.find(t => t.itemId === itemId && t.status === TRANSFER_STATUS.PENDING) || null;
}

function _validateMember(memberId, { requireAlive = true } = {}) {
  if (!memberId) {
    throw new TransferError('成员ID不能为空', 'INVALID_MEMBER');
  }
  const member = _getFamilyMember(memberId);
  if (!member) {
    throw new TransferError('家庭成员不存在', 'MEMBER_NOT_FOUND', 404);
  }
  if (requireAlive && member.isAlive === false) {
    throw new TransferError('不能向已删除/过世的成员转移保管权', 'MEMBER_DELETED');
  }
  return member;
}

const STATUS_ACTION_MAP = {
  [TRANSFER_STATUS.ACCEPTED]: 'accept',
  [TRANSFER_STATUS.REJECTED]: 'reject',
  [TRANSFER_STATUS.CANCELLED]: 'cancel'
};

const ACTION_LABEL_MAP = {
  accept: '接受',
  reject: '拒绝',
  cancel: '撤销'
};

function _checkProcessedState(transfer, attemptedAction) {
  if (transfer.status === TRANSFER_STATUS.PENDING) {
    return;
  }
  const processedAction = STATUS_ACTION_MAP[transfer.status];
  if (processedAction !== attemptedAction) {
    throw new TransferError(
      `该申请已被${ACTION_LABEL_MAP[processedAction] || '处理'}，无法再执行${ACTION_LABEL_MAP[attemptedAction] || attemptedAction}操作`,
      'ALREADY_PROCESSED',
      409
    );
  }
  return { transfer, alreadyProcessed: true };
}

function initiateTransfer(itemId, fromUserId, toUserId) {
  const item = _getItem(itemId);
  if (!item) {
    throw new TransferError('物品不存在', 'ITEM_NOT_FOUND', 404);
  }

  const currentCustodianId = item.receiverId;
  if (!currentCustodianId) {
    throw new TransferError('该物品尚未设置保管人，无法发起转移', 'NO_CUSTODIAN');
  }

  if (currentCustodianId !== fromUserId) {
    throw new TransferError('只有当前保管人才能发起转移', 'NOT_CURRENT_CUSTODIAN', 403);
  }

  if (!toUserId) {
    throw new TransferError('必须指定接收方', 'INVALID_RECEIVER');
  }

  if (fromUserId === toUserId) {
    throw new TransferError('不能将保管权转给自己', 'SELF_TRANSFER');
  }

  _validateMember(toUserId, { requireAlive: true });

  const pending = _findPendingTransferForItem(itemId);
  if (pending) {
    throw new TransferError('该物品已有待处理的转移申请', 'PENDING_TRANSFER_EXISTS', 409);
  }

  const transfer = {
    id: uuidv4(),
    itemId,
    fromUserId,
    toUserId,
    status: TRANSFER_STATUS.PENDING,
    createdAt: new Date().toISOString(),
    processedAt: null,
    fromCustodianSnapshot: currentCustodianId
  };

  const transfers = storage.getAll('transfers');
  transfers.push(transfer);
  storage.writeData('transfers', transfers);

  return transfer;
}

function acceptTransfer(transferId, userId) {
  const transfer = _getTransfer(transferId);
  if (!transfer) {
    throw new TransferError('转移申请不存在', 'TRANSFER_NOT_FOUND', 404);
  }

  const processed = _checkProcessedState(transfer, 'accept');
  if (processed) return processed;

  if (transfer.toUserId !== userId) {
    throw new TransferError('只有接收方才能接受转移', 'NOT_RECEIVER', 403);
  }

  const item = _getItem(transfer.itemId);
  if (!item) {
    throw new TransferError('物品不存在', 'ITEM_NOT_FOUND', 404);
  }

  if (item.receiverId !== transfer.fromCustodianSnapshot) {
    const conflictTransfer = { ...transfer, status: TRANSFER_STATUS.CANCELLED };
    const transfers = storage.getAll('transfers');
    const idx = transfers.findIndex(t => t.id === transferId);
    if (idx !== -1) {
      transfers[idx] = {
        ...transfers[idx],
        status: TRANSFER_STATUS.CANCELLED,
        processedAt: new Date().toISOString(),
        conflictReason: 'custodian_changed'
      };
      storage.writeData('transfers', transfers);
    }
    throw new TransferError('保管人已发生变化，该转移申请已过期', 'TRANSFER_EXPIRED', 409);
  }

  const toMember = _getFamilyMember(transfer.toUserId);
  if (!toMember || toMember.isAlive === false) {
    throw new TransferError('接收方成员不存在或已删除', 'RECEIVER_INVALID');
  }

  const now = new Date().toISOString();

  const updatedTransfer = {
    ...transfer,
    status: TRANSFER_STATUS.ACCEPTED,
    processedAt: now
  };

  const custodyRecord = {
    id: uuidv4(),
    itemId: transfer.itemId,
    transferId: transfer.id,
    fromUserId: transfer.fromUserId,
    toUserId: transfer.toUserId,
    date: now,
    note: ''
  };

  const items = storage.getAll('items');
  const itemIdx = items.findIndex(i => i.id === transfer.itemId);
  if (itemIdx === -1) {
    throw new TransferError('物品不存在', 'ITEM_NOT_FOUND', 404);
  }
  items[itemIdx] = {
    ...items[itemIdx],
    receiverId: transfer.toUserId,
    updatedAt: now
  };

  const transfers = storage.getAll('transfers');
  const tIdx = transfers.findIndex(t => t.id === transferId);
  transfers[tIdx] = updatedTransfer;

  const custodyRecords = storage.getAll('custodyRecords');
  custodyRecords.push(custodyRecord);

  storage.writeDataAtomic([
    ['items', items],
    ['transfers', transfers],
    ['custodyRecords', custodyRecords]
  ]);

  return { transfer: updatedTransfer, custodyRecord, alreadyProcessed: false };
}

function rejectTransfer(transferId, userId) {
  const transfer = _getTransfer(transferId);
  if (!transfer) {
    throw new TransferError('转移申请不存在', 'TRANSFER_NOT_FOUND', 404);
  }

  const processed = _checkProcessedState(transfer, 'reject');
  if (processed) return processed;

  if (transfer.toUserId !== userId) {
    throw new TransferError('只有接收方才能拒绝转移', 'NOT_RECEIVER', 403);
  }

  const now = new Date().toISOString();
  const updatedTransfer = {
    ...transfer,
    status: TRANSFER_STATUS.REJECTED,
    processedAt: now
  };

  const transfers = storage.getAll('transfers');
  const idx = transfers.findIndex(t => t.id === transferId);
  transfers[idx] = updatedTransfer;
  storage.writeData('transfers', transfers);

  return { transfer: updatedTransfer, alreadyProcessed: false };
}

function cancelTransfer(transferId, userId) {
  const transfer = _getTransfer(transferId);
  if (!transfer) {
    throw new TransferError('转移申请不存在', 'TRANSFER_NOT_FOUND', 404);
  }

  const processed = _checkProcessedState(transfer, 'cancel');
  if (processed) return processed;

  if (transfer.fromUserId !== userId) {
    throw new TransferError('只有发起方才能撤销转移', 'NOT_INITIATOR', 403);
  }

  const now = new Date().toISOString();
  const updatedTransfer = {
    ...transfer,
    status: TRANSFER_STATUS.CANCELLED,
    processedAt: now
  };

  const transfers = storage.getAll('transfers');
  const idx = transfers.findIndex(t => t.id === transferId);
  transfers[idx] = updatedTransfer;
  storage.writeData('transfers', transfers);

  return { transfer: updatedTransfer, alreadyProcessed: false };
}

function getTransfersForItem(itemId) {
  const transfers = storage.getAll('transfers');
  const family = storage.getAll('family');
  return transfers
    .filter(t => t.itemId === itemId)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
    .map(t => ({
      ...t,
      fromUser: family.find(f => f.id === t.fromUserId) || null,
      toUser: family.find(f => f.id === t.toUserId) || null
    }));
}

function getCustodyHistory(itemId) {
  const records = storage.getAll('custodyRecords');
  const family = storage.getAll('family');
  return records
    .filter(r => r.itemId === itemId)
    .sort((a, b) => new Date(a.date) - new Date(b.date))
    .map(r => ({
      ...r,
      fromUser: family.find(f => f.id === r.fromUserId) || null,
      toUser: family.find(f => f.id === r.toUserId) || null
    }));
}

function getPendingTransferForItem(itemId) {
  const t = _findPendingTransferForItem(itemId);
  if (!t) return null;
  const family = storage.getAll('family');
  return {
    ...t,
    fromUser: family.find(f => f.id === t.fromUserId) || null,
    toUser: family.find(f => f.id === t.toUserId) || null
  };
}

module.exports = {
  TRANSFER_STATUS,
  TransferError,
  initiateTransfer,
  acceptTransfer,
  rejectTransfer,
  cancelTransfer,
  getTransfersForItem,
  getCustodyHistory,
  getPendingTransferForItem
};
