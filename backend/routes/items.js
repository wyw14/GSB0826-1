const storage = require('../data/storage');
const custody = require('../services/custodyService');
const fs = require('fs');
const path = require('path');

async function routes(fastify, options) {
  fastify.get('/api/items', async (request, reply) => {
    const items = storage.getAll('items');
    const family = storage.getAll('family');
    const logs = storage.getAll('logs');

    return items.map(item => ({
      ...item,
      giver: family.find(f => f.id === item.giverId) || null,
      receiver: family.find(f => f.id === item.receiverId) || null,
      inheritor: family.find(f => f.id === item.inheritorId) || null,
      logs: logs.filter(l => l.itemId === item.id)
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

    return {
      ...item,
      giver: family.find(f => f.id === item.giverId) || null,
      receiver: family.find(f => f.id === item.receiverId) || null,
      inheritor: family.find(f => f.id === item.inheritorId) || null,
      logs: logs.filter(l => l.itemId === id),
      valuations: valuations.filter(v => v.itemId === id),
      transfers: custody.listTransfers(id),
      custodyRecords: custody.listCustodyRecords(id)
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
      tags: itemData.tags || []
    });
    return reply.code(201).send(item);
  });

  fastify.put('/api/items/:id', async (request, reply) => {
    const { id } = request.params;
    const existing = storage.getById('items', id);
    if (!existing) {
      return reply.code(404).send({ error: '物品不存在' });
    }
    // Custody (receiverId) may only change through the transfer flow. Reject
    // any generic update that tries to move it to a different custodian so the
    // ledger can never be bypassed.
    const updates = { ...request.body };
    if ('receiverId' in updates && updates.receiverId !== existing.receiverId) {
      return reply.code(409).send({
        error: '保管人只能通过转移流程变更，不能直接编辑',
        code: 'CUSTODY_LOCKED'
      });
    }
    delete updates.receiverId;
    const updated = storage.update('items', id, updates);
    return updated;
  });

  fastify.delete('/api/items/:id', async (request, reply) => {
    const { id } = request.params;
    const logs = storage.getAll('logs').filter(l => l.itemId === id);
    logs.forEach(log => storage.remove('logs', log.id));
    const valuations = storage.getAll('valuations').filter(v => v.itemId === id);
    valuations.forEach(v => storage.remove('valuations', v.id));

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
