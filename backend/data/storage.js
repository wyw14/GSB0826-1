const fs = require('fs');
const path = require('path');
const { v4: uuidv4 } = require('uuid');

const DATA_DIR = path.join(__dirname);
const UPLOADS_DIR = path.join(__dirname, '..', 'uploads');

const FILES = {
  items: path.join(DATA_DIR, 'items.json'),
  family: path.join(DATA_DIR, 'family.json'),
  logs: path.join(DATA_DIR, 'logs.json'),
  valuations: path.join(DATA_DIR, 'valuations.json'),
  reminders: path.join(DATA_DIR, 'reminders.json')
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
  UPLOADS_DIR,
  getAll,
  getById,
  create,
  update,
  remove,
  readData,
  writeData
};
