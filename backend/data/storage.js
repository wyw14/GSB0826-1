const fs = require('fs');
const path = require('path');
const { v4: uuidv4 } = require('uuid');

const DATA_DIR = process.env.ARCHIVE_DATA_DIR
  ? path.resolve(process.env.ARCHIVE_DATA_DIR)
  : path.join(__dirname);
const UPLOADS_DIR = path.join(__dirname, '..', 'uploads');
const JOURNAL_DIR = path.join(DATA_DIR, '.txn');

const FILES = {
  items: path.join(DATA_DIR, 'items.json'),
  family: path.join(DATA_DIR, 'family.json'),
  logs: path.join(DATA_DIR, 'logs.json'),
  valuations: path.join(DATA_DIR, 'valuations.json'),
  reminders: path.join(DATA_DIR, 'reminders.json'),
  transfers: path.join(DATA_DIR, 'transfers.json')
};

function ensureDir(dir) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function initData() {
  ensureDir(DATA_DIR);
  ensureDir(UPLOADS_DIR);

  Object.entries(FILES).forEach(([key, filePath]) => {
    if (!fs.existsSync(filePath)) {
      const initialData = key === 'family' ? getDefaultFamily() : [];
      fs.writeFileSync(filePath, JSON.stringify(initialData, null, 2));
    }
  });

  recoverTransactions();
}

function journalPath(txnId) {
  return path.join(JOURNAL_DIR, `${txnId}.json`);
}

// 撤销日志本身也用“临时文件 + 原子替换”写入，避免崩溃留下半份日志
function writeJournalFile(txnId, payload) {
  ensureDir(JOURNAL_DIR);
  const target = journalPath(txnId);
  const tmp = `${target}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2)}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(payload, null, 2));
  try {
    fs.renameSync(tmp, target);
  } catch (err) {
    try {
      fs.copyFileSync(tmp, target);
      fs.unlinkSync(tmp);
    } catch (fallbackErr) {
      try { fs.unlinkSync(tmp); } catch (_) { /* ignore */ }
      throw fallbackErr;
    }
  }
}

function writeJournal(txnId, snapshots) {
  writeJournalFile(txnId, {
    id: txnId,
    createdAt: new Date().toISOString(),
    committed: false,
    committedAt: null,
    snapshots
  });
}

function markJournalCommitted(txnId, snapshots) {
  writeJournalFile(txnId, {
    id: txnId,
    committed: true,
    committedAt: new Date().toISOString(),
    snapshots
  });
}

function removeJournal(txnId) {
  try {
    fs.unlinkSync(journalPath(txnId));
    return true;
  } catch (err) {
    console.warn(
      `[storage] 事务 ${txnId} 的撤销日志清理失败（不影响已提交数据），将在下次操作或重启时重试: ${err.message}`
    );
    return false;
  }
}

function rollbackTransaction(keys, snapshots, txnId) {
  let rollbackOk = true;
  keys.slice().reverse().forEach(key => {
    try {
      module.exports.writeDataAtomic(key, snapshots[key]);
    } catch (_) {
      rollbackOk = false;
    }
  });
  if (rollbackOk) {
    // 未提交事务的日志此时已无作用；删不掉则留给下次恢复按快照重放（结果相同）
    try { fs.unlinkSync(journalPath(txnId)); } catch (_) { /* 留给 recoverTransactions */ }
  }
}

function recoverTransactions() {
  if (!fs.existsSync(JOURNAL_DIR)) return;
  const journals = fs.readdirSync(JOURNAL_DIR)
    .filter(file => file.endsWith('.json'))
    .sort();
  journals.forEach(file => {
    const fullPath = path.join(JOURNAL_DIR, file);
    let journal;
    try {
      journal = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
    } catch (_) {
      // 日志损坏，无法判定，保留等待人工/下次处理
      return;
    }

    // 已成功提交的事务绝不能回滚：只做日志清理，清理失败保留待下次重试
    if (journal.committed === true) {
      try {
        fs.unlinkSync(fullPath);
      } catch (err) {
        console.warn(
          `[storage] 已提交事务 ${journal.id} 的撤销日志清理失败（数据已提交，不会回滚），将在下次重试: ${err.message}`
        );
      }
      return;
    }

    // 未提交：把数据恢复到事务开始前的快照
    try {
      Object.entries(journal.snapshots || {}).forEach(([key, snapshot]) => {
        if (FILES[key]) {
          module.exports.writeDataAtomic(key, snapshot);
        }
      });
      fs.unlinkSync(fullPath);
    } catch (_) {
      // 恢复失败则保留日志，等待下次启动重试
    }
  });
}

function withTransaction(keys, produceWrites) {
  // 新事务开始前（调用方已持有全局写锁），先处理遗留撤销日志：
  // 已提交的仅清理，未提交的回滚到其操作前快照
  recoverTransactions();

  const txnId = uuidv4();
  const snapshots = {};
  keys.forEach(key => {
    snapshots[key] = JSON.parse(JSON.stringify(module.exports.readData(key)));
  });
  writeJournal(txnId, snapshots);

  let writes;
  try {
    writes = produceWrites() || {};
    keys.forEach(key => {
      if (Object.prototype.hasOwnProperty.call(writes, key)) {
        module.exports.writeDataAtomic(key, writes[key]);
      }
    });
  } catch (err) {
    rollbackTransaction(keys, snapshots, txnId);
    throw err;
  }

  // 数据已持久化：用 committed 标记让“提交成功”可被可靠判定。
  // 标记写入失败时按提交失败处理——整体回滚，由调用方重试。
  try {
    markJournalCommitted(txnId, snapshots);
  } catch (err) {
    rollbackTransaction(keys, snapshots, txnId);
    throw err;
  }

  // 到此事务已确定提交；日志清理失败只告警，不允许回滚已返回成功的操作
  removeJournal(txnId);
  return writes;
}

function getDefaultFamily() {
  return [
    { id: uuidv4(), name: '爷爷', relation: '祖父', birthYear: 1945, isAlive: false, photo: null },
    { id: uuidv4(), name: '奶奶', relation: '祖母', birthYear: 1947, isAlive: true, photo: null },
    { id: uuidv4(), name: '爸爸', relation: '父亲', birthYear: 1972, isAlive: true, photo: null },
    { id: uuidv4(), name: '妈妈', relation: '母亲', birthYear: 1974, isAlive: true, photo: null },
    { id: uuidv4(), name: '我', relation: '本人', birthYear: 1998, isAlive: true, photo: null }
  ];
}

function readData(fileKey) {
  const filePath = FILES[fileKey];
  if (!fs.existsSync(filePath)) return [];
  const content = fs.readFileSync(filePath, 'utf8');
  return JSON.parse(content || '[]');
}

function writeData(fileKey, data) {
  const filePath = FILES[fileKey];
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2));
}

function writeDataAtomic(fileKey, data) {
  const filePath = FILES[fileKey];
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2)}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2));
  try {
    fs.renameSync(tmpPath, filePath);
  } catch (err) {
    try {
      fs.copyFileSync(tmpPath, filePath);
      fs.unlinkSync(tmpPath);
    } catch (fallbackErr) {
      try { fs.unlinkSync(tmpPath); } catch (_) { /* ignore */ }
      throw fallbackErr;
    }
  }
}

function migrateData() {
  const items = readData('items');
  let itemsChanged = false;
  items.forEach(item => {
    if (!Array.isArray(item.custodyChain)) {
      item.custodyChain = [];
      if (item.receiverId) {
        item.custodyChain.push({
          id: uuidv4(),
          transferId: null,
          fromMemberId: null,
          toMemberId: item.receiverId,
          action: 'initial',
          note: '历史数据迁移：建立保管权基线',
          date: new Date().toISOString()
        });
      }
      itemsChanged = true;
    }
  });
  if (itemsChanged) {
    writeDataAtomic('items', items);
  }
}

function getAll(fileKey) {
  return readData(fileKey);
}

function getById(fileKey, id) {
  const data = readData(fileKey);
  return data.find(item => item.id === id);
}

function create(fileKey, item) {
  const data = readData(fileKey);
  const newItem = { id: uuidv4(), createdAt: new Date().toISOString(), ...item };
  data.push(newItem);
  writeData(fileKey, data);
  return newItem;
}

function update(fileKey, id, updates) {
  const data = readData(fileKey);
  const index = data.findIndex(item => item.id === id);
  if (index === -1) return null;
  data[index] = { ...data[index], ...updates, updatedAt: new Date().toISOString() };
  writeData(fileKey, data);
  return data[index];
}

function remove(fileKey, id) {
  const data = readData(fileKey);
  const filtered = data.filter(item => item.id !== id);
  if (filtered.length === data.length) return false;
  writeData(fileKey, filtered);
  return true;
}

module.exports = {
  initData,
  migrateData,
  recoverTransactions,
  withTransaction,
  UPLOADS_DIR,
  getAll,
  getById,
  create,
  update,
  remove,
  readData,
  writeData,
  writeDataAtomic
};
