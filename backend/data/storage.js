const fs = require('fs');
const path = require('path');
const { v4: uuidv4 } = require('uuid');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname);
const UPLOADS_DIR = process.env.UPLOADS_DIR || path.join(__dirname, '..', 'uploads');

const FILES = {
  items: path.join(DATA_DIR, 'items.json'),
  family: path.join(DATA_DIR, 'family.json'),
  logs: path.join(DATA_DIR, 'logs.json'),
  valuations: path.join(DATA_DIR, 'valuations.json'),
  reminders: path.join(DATA_DIR, 'reminders.json'),
  transfers: path.join(DATA_DIR, 'transfers.json'),
  custodyRecords: path.join(DATA_DIR, 'custody_records.json')
};

function ensureDir(dir) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function initData() {
  ensureDir(DATA_DIR);
  ensureDir(UPLOADS_DIR);

  recoverFromCrash();

  Object.entries(FILES).forEach(([key, filePath]) => {
    if (!fs.existsSync(filePath)) {
      const initialData = key === 'family' ? getDefaultFamily() : [];
      fs.writeFileSync(filePath, JSON.stringify(initialData, null, 2));
    }
  });
}

function recoverFromCrash() {
  if (!fs.existsSync(DATA_DIR)) return;
  const entries = fs.readdirSync(DATA_DIR);

  for (const name of entries) {
    if (name.endsWith('.tmp') || name.includes('.tmp.')) {
      try { fs.unlinkSync(path.join(DATA_DIR, name)); } catch (e) {}
    }
  }

  for (const [, filePath] of Object.entries(FILES)) {
    const baseName = path.basename(filePath);
    const dirName = path.dirname(filePath);
    let bakFiles = [];
    try {
      const allInDir = fs.readdirSync(dirName);
      bakFiles = allInDir
        .filter(n => n.startsWith(baseName + '.bak.'))
        .map(n => {
          const full = path.join(dirName, n);
          let mtime = 0;
          try { mtime = fs.statSync(full).mtimeMs; } catch (e) {}
          return { name: n, full, mtime };
        })
        .sort((a, b) => b.mtime - a.mtime);
    } catch (e) {
      continue;
    }

    if (bakFiles.length === 0) continue;

    const finalExists = fs.existsSync(filePath);

    if (!finalExists) {
      try {
        fs.renameSync(bakFiles[0].full, filePath);
        for (let i = 1; i < bakFiles.length; i++) {
          try { fs.unlinkSync(bakFiles[i].full); } catch (e) {}
        }
      } catch (e) {
        try { if (fs.existsSync(bakFiles[0].full)) fs.unlinkSync(bakFiles[0].full); } catch (e2) {}
      }
    } else {
      for (const bak of bakFiles) {
        try { fs.unlinkSync(bak.full); } catch (e) {}
      }
    }
  }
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
  const tmpPath = filePath + '.tmp';
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2));
  fs.renameSync(tmpPath, filePath);
}

function writeDataAtomic(operations) {
  const staged = [];
  const backupSuffix = '.bak.' + uuidv4();

  try {
    for (const [fileKey, data] of operations) {
      const filePath = FILES[fileKey];
      const tmpPath = filePath + '.tmp.' + uuidv4();
      fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2));
      staged.push({
        fileKey,
        filePath,
        tmpPath,
        bakPath: filePath + backupSuffix,
        hadOriginal: fs.existsSync(filePath)
      });
    }

    for (const op of staged) {
      if (op.hadOriginal) {
        fs.renameSync(op.filePath, op.bakPath);
      }
    }

    for (const op of staged) {
      fs.renameSync(op.tmpPath, op.filePath);
    }

    for (const op of staged) {
      if (op.hadOriginal) {
        try { fs.unlinkSync(op.bakPath); } catch (e) {}
      }
    }
  } catch (err) {
    for (const op of staged) {
      try { if (fs.existsSync(op.tmpPath)) fs.unlinkSync(op.tmpPath); } catch (e) {}
    }

    for (const op of staged) {
      try {
        const bakExists = op.hadOriginal && fs.existsSync(op.bakPath);

        if (bakExists) {
          fs.renameSync(op.bakPath, op.filePath);
        } else if (!op.hadOriginal && fs.existsSync(op.filePath)) {
          fs.unlinkSync(op.filePath);
        }
      } catch (recoveryErr) {
        throw {
          originalError: err,
          recoveryError: recoveryErr,
          message: 'Atomic write failed and recovery was incomplete: ' + err.message
        };
      }
    }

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
  UPLOADS_DIR,
  FILES,
  getAll,
  getById,
  create,
  update,
  remove,
  readData,
  writeData,
  writeDataAtomic
};
