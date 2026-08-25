const storage = require('../data/storage');
const transferService = require('../services/transferService');
const fs = require('fs');
const path = require('path');

async function routes(fastify, options) {
  fastify.get('/api/items', async (request, reply) => {
    const items = storage.getAll('items');
    const family = storage.getAll('family');
    const logs = storage.getAll('logs');
    const familyMap = new Map(family.map(f => [f.id, f]));
    const pendingByItem = new Map();
    transferService.listPending().forEach(t => pendingByItem.set(t.itemId, t));

    return items.map(item => ({
      ...item,
      giver: familyMap.get(item.giverId) || null,
      receiver: familyMap.get(item.receiverId) || null,
      inheritor: familyMap.get(item.inheritorId) || null,
      logs: logs.filter(l => l.itemId === item.id),
      pendingTransfer: pendingByItem.has(item.id)
        ? transferService.serializeTransfer(pendingByItem.get(item.id), familyMap)
        : null
    }));
  });

  fastify.get('/api/items/:id', async (request, reply) => {
    const { id } = request.params;
    const item = storage.getById('items', id);
    if (!item) {
      return reply.code(404).send({ error: '物品不存在' });
    }
    const family = storage.getAll('family');
    const logs = storage.getAll('logs');
    const valuations = storage.getAll('valuations');
    const familyMap = new Map(family.map(f => [f.id, f]));

    return {
      ...item,
      giver: family.find(f => f.id === item.giverId) || null,
      receiver: family.find(f => f.id === item.receiverId) || null,
      inheritor: family.find(f => f.id === item.inheritorId) || null,
      logs: logs.filter(l => l.itemId === id),
      valuations: valuations.filter(v => v.itemId === id),
      custodyChain: Array.isArray(item.custodyChain) ? item.custodyChain : [],
      pendingTransfer: transferService.getPendingByItem(id)
    };
  });

  fastify.post('/api/items', async (request, reply) => {
    const itemData = request.body;
    const item = storage.create('items', {
      name: itemData.name,
      description: itemData.description || '',
      category: itemData.category || '其他',
      photos: itemData.photos || [],
      purchaseDate: itemData.purchaseDate || null,
      price: itemData.price || 0,
      sourceStory: itemData.sourceStory || '',
      emotionalValue: itemData.emotionalValue || 3,
      giverId: itemData.giverId || null,
      receiverId: itemData.receiverId || null,
      inheritorId: itemData.inheritorId || null,
      inheritanceNote: itemData.inheritanceNote || '',
      status: itemData.status || '正常',
      location: itemData.location || '',
      tags: itemData.tags || [],
      custodyChain: transferService.buildInitialChain(itemData.receiverId || null)
    });
    return reply.code(201).send(item);
  });

  fastify.put('/api/items/:id', async (request, reply) => {
    const { id } = request.params;
    const existing = storage.getById('items', id);
    if (!existing) {
      return reply.code(404).send({ error: '物品不存在' });
    }

    const updates = { ...(request.body || {}) };

    if (Object.prototype.hasOwnProperty.call(updates, 'receiverId')) {
      if (updates.receiverId !== existing.receiverId) {
        return reply.code(403).send({
          error: '保管人（receiverId）只能通过保管权转移流程变更，请使用转移申请接口',
          code: 'RECEIVER_LOCKED'
        });
      }
      delete updates.receiverId;
    }
    delete updates.custodyChain;

    const updated = storage.update('items', id, updates);
    return updated;
  });

  fastify.delete('/api/items/:id', async (request, reply) => {
    const { id } = request.params;
    const logs = storage.getAll('logs').filter(l => l.itemId === id);
    logs.forEach(log => storage.remove('logs', log.id));
    const valuations = storage.getAll('valuations').filter(v => v.itemId === id);
    valuations.forEach(v => storage.remove('valuations', v.id));
    await transferService.removeForItem(id);

    const deleted = storage.remove('items', id);
    if (!deleted) {
      return reply.code(404).send({ error: '物品不存在' });
    }
    return { success: true };
  });

  fastify.post('/api/items/upload', async (request, reply) => {
    const parts = request.parts();
    const uploadedFiles = [];

    for await (const part of parts) {
      if (part.file) {
        const fileName = `${Date.now()}_${part.filename}`;
        const filePath = path.join(storage.UPLOADS_DIR, fileName);
        const writeStream = fs.createWriteStream(filePath);
        await part.file.pipe(writeStream);
        uploadedFiles.push(`/uploads/${fileName}`);
      }
    }

    return { files: uploadedFiles };
  });
}

module.exports = routes;
