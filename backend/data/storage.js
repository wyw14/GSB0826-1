const fs = require('fs');
const path = require('path');
const { v4: uuidv4 } = require('uuid');

const DEFAULT_DATA_DIR = __dirname;
const UPLOADS_DIR = path.join(__dirname, '..', 'uploads');

const FILE_NAMES = {
  items: 'items.json',
  family: 'family.json',
  logs: 'logs.json',
  valuations: 'valuations.json',
  reminders: 'reminders.json',
  transfers: 'transfers.json',
  custodyRecords: 'custodyRecords.json'
};

let DATA_DIR = DEFAULT_DATA_DIR;
let FILES = buildFiles(DATA_DIR);

function buildFiles(dir) {
  const files = {};
  Object.entries(FILE_NAMES).forEach(([key, name]) => {
    files[key] = path.join(dir, name);
  });
  return files;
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
      fs.writeFileSync(filePath, JSON.stringify(initialData, null, 2));
    }
  });
}

// 仅用于测试：切换数据目录并重新初始化，实现测试数据隔离
function useDataDir(dir) {
  DATA_DIR = dir;
  FILES = buildFiles(dir);
  initData();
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

// 原子写入：先写临时文件，再重命名替换目标文件，避免写一半留下损坏文件
function writeData(fileKey, data) {
  const filePath = FILES[fileKey];
  const tmpPath = `${filePath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2));
  fs.renameSync(tmpPath, filePath);
}

// 多文件原子提交：先写入全部临时文件，再统一重命名。
// 任一环节失败时用内存快照回滚已替换的文件，保证不会只成功一半。
function writeMultipleAtomic(entries) {
  const keys = Object.keys(entries);
  const backups = {};
  const tmpPaths = {};
  const renamed = [];

  try {
    keys.forEach(key => {
      const filePath = FILES[key];
      backups[key] = fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf8') : null;
      const tmpPath = `${filePath}.tx-${uuidv4()}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(entries[key], null, 2));
      tmpPaths[key] = tmpPath;
    });
    keys.forEach(key => {
      fs.renameSync(tmpPaths[key], FILES[key]);
      renamed.push(key);
    });
  } catch (err) {
    renamed.forEach(key => {
      const restoreTmp = `${FILES[key]}.rollback-${uuidv4()}.tmp`;
      fs.writeFileSync(restoreTmp, backups[key] === null ? '[]' : backups[key]);
      fs.renameSync(restoreTmp, FILES[key]);
    });
    Object.values(tmpPaths).forEach(tmp => {
      if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
    });
    throw err;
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
  useDataDir,
  UPLOADS_DIR,
  getAll,
  getById,
  create,
  update,
  remove,
  readData,
  writeData,
  writeMultipleAtomic
};
