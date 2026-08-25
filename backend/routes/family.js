const storage = require('../data/storage');

async function routes(fastify, options) {
  fastify.get('/api/family', async (request, reply) => {
    return storage.getAll('family');
  });

  fastify.get('/api/family/:id', async (request, reply) => {
    const { id } = request.params;
    const member = storage.getById('family', id);
    if (!member) {
      return reply.code(404).send({ error: '家庭成员不存在' });
    }
    const items = storage.getAll('items');
    return {
      ...member,
      itemsGiven: items.filter(i => i.giverId === id),
      itemsReceived: items.filter(i => i.receiverId === id),
      itemsInherited: items.filter(i => i.inheritorId === id)
    };
  });

  fastify.post('/api/family', async (request, reply) => {
    const memberData = request.body;
    const member = storage.create('family', {
      name: memberData.name,
      relation: memberData.relation || '',
      birthYear: memberData.birthYear || null,
      deathYear: memberData.deathYear || null,
      isAlive: memberData.isAlive !== undefined ? memberData.isAlive : true,
      photo: memberData.photo || null,
      bio: memberData.bio || '',
      parentId: memberData.parentId || null,
      spouseId: memberData.spouseId || null
    });
    return reply.code(201).send(member);
  });

  fastify.put('/api/family/:id', async (request, reply) => {
    const { id } = request.params;
    const updated = storage.update('family', id, request.body);
    if (!updated) {
      return reply.code(404).send({ error: '家庭成员不存在' });
    }
    return updated;
  });

  fastify.delete('/api/family/:id', async (request, reply) => {
    const { id } = request.params;
    const items = storage.getAll('items');
    items.forEach(item => {
      const updates = {};
      if (item.giverId === id) updates.giverId = null;
      if (item.receiverId === id) updates.receiverId = null;
      if (item.inheritorId === id) updates.inheritorId = null;
      if (Object.keys(updates).length > 0) {
        storage.update('items', item.id, updates);
      }
    });

    const transfers = storage.getAll('transfers');
    const now = new Date().toISOString();
    let transfersChanged = false;
    const updatedTransfers = transfers.map(t => {
      if (t.status === 'pending' && (t.fromUserId === id || t.toUserId === id)) {
        transfersChanged = true;
        return {
          ...t,
          status: 'cancelled',
          processedAt: now,
          conflictReason: 'member_deleted'
        };
      }
      return t;
    });
    if (transfersChanged) {
      storage.writeData('transfers', updatedTransfers);
    }

    const deleted = storage.remove('family', id);
    if (!deleted) {
      return reply.code(404).send({ error: '家庭成员不存在' });
    }
    return { success: true };
  });
}

module.exports = routes;
