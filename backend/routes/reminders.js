const storage = require('../data/storage');

async function routes(fastify, options) {
  fastify.get('/api/reminders', async (request, reply) => {
    const { type, completed } = request.query;
    let reminders = storage.getAll('reminders');
    if (type) reminders = reminders.filter(r => r.type === type);
    if (completed !== undefined) {
      reminders = reminders.filter(r => r.completed === (completed === 'true'));
    }
    reminders.sort((a, b) => new Date(a.dueDate) - new Date(b.dueDate));
    return reminders;
  });

  fastify.post('/api/reminders', async (request, reply) => {
    const data = request.body;
    const reminder = storage.create('reminders', {
      type: data.type || '盘点',
      title: data.title || '',
      description: data.description || '',
      dueDate: data.dueDate || null,
      itemId: data.itemId || null,
      repeatInterval: data.repeatInterval || 'yearly',
      completed: data.completed !== undefined ? data.completed : false,
      completedDate: null
    });
    return reply.code(201).send(reminder);
  });

  fastify.put('/api/reminders/:id', async (request, reply) => {
    const { id } = request.params;
    const updates = request.body;
    if (updates.completed && !updates.completedDate) {
      updates.completedDate = new Date().toISOString();
    }
    const updated = storage.update('reminders', id, updates);
    if (!updated) {
      return reply.code(404).send({ error: '提醒不存在' });
    }
    return updated;
  });

  fastify.delete('/api/reminders/:id', async (request, reply) => {
    const { id } = request.params;
    const deleted = storage.remove('reminders', id);
    if (!deleted) {
      return reply.code(404).send({ error: '提醒不存在' });
    }
    return { success: true };
  });

  fastify.post('/api/reminders/generate-yearly', async (request, reply) => {
    const items = storage.getAll('items');
    const reminders = storage.getAll('reminders');
    const currentYear = new Date().getFullYear();
    const existingInventory = reminders.find(
      r => r.type === '盘点' && r.dueDate && r.dueDate.startsWith(currentYear.toString())
    );

    if (existingInventory) {
      return { message: '年度盘点提醒已存在', reminder: existingInventory };
    }

    const reminder = storage.create('reminders', {
      type: '盘点',
      title: `${currentYear}年度物品盘点`,
      description: `请对家中所有${items.length}件物品进行年度盘点，检查物品状态、存放位置，并更新估值。`,
      dueDate: `${currentYear}-12-31`,
      itemId: null,
      repeatInterval: 'yearly',
      completed: false,
      completedDate: null
    });

    return { message: '已生成年度盘点提醒', reminder };
  });
}

module.exports = routes;
