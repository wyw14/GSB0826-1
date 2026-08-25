const storage = require('../data/storage');

async function routes(fastify, options) {
  fastify.get('/api/logs', async (request, reply) => {
    const { itemId, type } = request.query;
    let logs = storage.getAll('logs');
    if (itemId) logs = logs.filter(l => l.itemId === itemId);
    if (type) logs = logs.filter(l => l.type === type);
    logs.sort((a, b) => new Date(b.date) - new Date(a.date));
    return logs;
  });

  fastify.post('/api/logs', async (request, reply) => {
    const logData = request.body;
    const log = storage.create('logs', {
      itemId: logData.itemId,
      type: logData.type || '记录',
      date: logData.date || new Date().toISOString().split('T')[0],
      description: logData.description || '',
      reportedBy: logData.reportedBy || '',
      severity: logData.severity || '一般',
      resolved: logData.resolved !== undefined ? logData.resolved : false,
      resolutionNotes: logData.resolutionNotes || '',
      photos: logData.photos || []
    });
    return reply.code(201).send(log);
  });

  fastify.put('/api/logs/:id', async (request, reply) => {
    const { id } = request.params;
    const updated = storage.update('logs', id, request.body);
    if (!updated) {
      return reply.code(404).send({ error: '日志不存在' });
    }
    return updated;
  });

  fastify.delete('/api/logs/:id', async (request, reply) => {
    const { id } = request.params;
    const deleted = storage.remove('logs', id);
    if (!deleted) {
      return reply.code(404).send({ error: '日志不存在' });
    }
    return { success: true };
  });
}

module.exports = routes;
