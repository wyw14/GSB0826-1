const fs = require('fs');
const path = require('path');
const { v4: uuidv4 } = require('uuid');

let DATA_DIR = process.env.ARCHIVE_DATA_DIR
  ? path.resolve(process.env.ARCHIVE_DATA_DIR)
  : path.join(__dirname);
let UPLOADS_DIR = path.join(DATA_DIR, '..', 'uploads');
let FILES = buildFiles(DATA_DIR);

// Test-only failpoint. When `renameFailKey` is set, writeManyAtomic simulates a
// persistence failure at that file's commit. `renameFailAfter` chooses whether
// the failure fires just BEFORE the rename (default) or immediately AFTER the
// rename lands on disk — the latter proves rollback reverts a file whose own
// write actually succeeded, not just staged temps.
let renameFailKey = null;
let renameFailAfter = false;

function buildFiles(dir) {
  return {
    items: path.join(dir, 'items.json'),
    family: path.join(dir, 'family.json'),
    logs: path.join(dir, 'logs.json'),
    valuations: path.join(dir, 'valuations.json'),
    reminders: path.join(dir, 'reminders.json'),
    transfers: path.join(dir, 'transfers.json'),
    custodyRecords: path.join(dir, 'custodyRecords.json')
  };
}

// Allows tests to point storage at a scratch directory without touching the
// real data files. Also used to re-derive paths after DATA_DIR changes.
function configure(dir) {
  DATA_DIR = path.resolve(dir);
  UPLOADS_DIR = path.join(DATA_DIR, '..', 'uploads');
  FILES = buildFiles(DATA_DIR);
}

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
      writeDataAtomic(key, initialData);
    }
  });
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

// Durable single-file write: serialize to a temp file, then atomically rename
// it over the target so a reader never observes a half-written file.
function writeDataAtomic(fileKey, data) {
  const filePath = FILES[fileKey];
  const tmp = `${filePath}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2)}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, filePath);
}

// Backwards-compatible name used by legacy callers.
function writeData(fileKey, data) {
  writeDataAtomic(fileKey, data);
}

// All-or-nothing write across several JSON files. This is a small transaction:
//
//   1. Snapshot the raw bytes of every target file BEFORE touching disk.
//   2. Serialize every payload to its own temp file.
//   3. Rename the temps into place one by one (each rename is itself atomic).
//   4. If ANY rename fails, roll every already-committed file back to its
//      pre-operation snapshot using the same durable temp-file + rename, then
//      re-throw so the caller sees the failure.
//
// The snapshot is captured up front and in memory, so a mid-sequence failure
// (e.g. the custodian file committed but the ledger/transfer write fails) can
// never leave a partial commit: callers always observe either the complete new
// state or the exact pre-operation state.
function writeManyAtomic(updates) {
  // 1. Pre-operation snapshots (raw bytes, or null when the file is absent).
  const snapshots = updates.map(({ fileKey }) => {
    const filePath = FILES[fileKey];
    return {
      fileKey,
      filePath,
      existed: fs.existsSync(filePath),
      content: fs.existsSync(filePath) ? fs.readFileSync(filePath) : null
    };
  });

  // 2. Stage every payload to a temp file first.
  const tmps = [];
  try {
    for (const { fileKey, data } of updates) {
      const filePath = FILES[fileKey];
      const tmp = tmpName(filePath);
      fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
      tmps.push({ tmp, filePath, fileKey });
    }
  } catch (err) {
    tmps.forEach(t => safeUnlink(t.tmp));
    throw err;
  }

  // 3. Commit phase: rename temps into place.
  const committed = [];
  try {
    for (const t of tmps) {
      const failHere = renameFailKey && renameFailKey === t.fileKey;
      if (failHere && !renameFailAfter) {
        // Fail before the rename: this file never commits.
        throw new Error(`simulated write failure for "${t.fileKey}"`);
      }
      fs.renameSync(t.tmp, t.filePath);
      committed.push(t.fileKey);
      if (failHere && renameFailAfter) {
        // Fail after the rename landed: this file IS committed, so rollback
        // must revert it (and every earlier file) to the snapshot.
        throw new Error(`simulated write failure after commit for "${t.fileKey}"`);
      }
    }
  } catch (err) {
    // 4. Roll every committed file back to its pre-operation snapshot.
    rollback(snapshots, committed);
    // Discard any temps that never made it into place.
    tmps.forEach(t => safeUnlink(t.tmp));
    throw err;
  }
}

function tmpName(filePath) {
  return `${filePath}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2)}.tmp`;
}

// Restore each committed file to its captured snapshot using a durable
// temp-file + rename so the rollback itself cannot leave a half-written file.
function rollback(snapshots, committedKeys) {
  committedKeys.forEach(fileKey => {
    const snap = snapshots.find(s => s.fileKey === fileKey);
    if (!snap) return;
    if (snap.existed) {
      const tmp = tmpName(snap.filePath);
      fs.writeFileSync(tmp, snap.content);
      fs.renameSync(tmp, snap.filePath);
    } else {
      // File did not exist before the operation; remove what we created.
      safeUnlink(snap.filePath);
    }
  });
}

function safeUnlink(p) {
  try {
    if (fs.existsSync(p)) fs.unlinkSync(p);
  } catch (_) { /* ignore */ }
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
  writeDataAtomic(fileKey, data);
  return newItem;
}

function update(fileKey, id, updates) {
  const data = readData(fileKey);
  const index = data.findIndex(item => item.id === id);
  if (index === -1) return null;
  data[index] = { ...data[index], ...updates, updatedAt: new Date().toISOString() };
  writeDataAtomic(fileKey, data);
  return data[index];
}

function remove(fileKey, id) {
  const data = readData(fileKey);
  const filtered = data.filter(item => item.id !== id);
  if (filtered.length === data.length) return false;
  writeDataAtomic(fileKey, filtered);
  return true;
}

// Test helpers -------------------------------------------------------------
// `after=false` (default): fail before committing `fileKey` (earlier files
// already on disk). `after=true`: fail after `fileKey`'s rename lands, so the
// file is genuinely committed and must be rolled back.
function __setRenameFailure(fileKey, after = false) {
  renameFailKey = fileKey;
  renameFailAfter = !!after;
}

function __getDataDir() {
  return DATA_DIR;
}

module.exports = {
  initData,
  configure,
  get UPLOADS_DIR() { return UPLOADS_DIR; },
  getAll,
  getById,
  create,
  update,
  remove,
  readData,
  writeData,
  writeDataAtomic,
  writeManyAtomic,
  __setRenameFailure,
  __getDataDir
};
