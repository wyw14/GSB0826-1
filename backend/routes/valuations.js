const storage = require('../data/storage');

async function routes(fastify, options) {
  fastify.get('/api/valuations', async (request, reply) => {
    const { itemId } = request.query;
    let valuations = storage.getAll('valuations');
    if (itemId) valuations = valuations.filter(v => v.itemId === itemId);
    valuations.sort((a, b) => new Date(b.date) - new Date(a.date));
    return valuations;
  });

  fastify.post('/api/valuations', async (request, reply) => {
    const data = request.body;
    const valuation = storage.create('valuations', {
      itemId: data.itemId,
      date: data.date || new Date().toISOString().split('T')[0],
      value: data.value || 0,
      currency: data.currency || 'CNY',
      type: data.type || '市场估值',
      appraiser: data.appraiser || '',
      notes: data.notes || '',
      insured: data.insured !== undefined ? data.insured : false,
      insuranceCompany: data.insuranceCompany || '',
      policyNumber: data.policyNumber || '',
      premium: data.premium || 0
    });
    return reply.code(201).send(valuation);
  });

  fastify.put('/api/valuations/:id', async (request, reply) => {
    const { id } = request.params;
    const updated = storage.update('valuations', id, request.body);
    if (!updated) {
      return reply.code(404).send({ error: '估值记录不存在' });
    }
    return updated;
  });

  fastify.delete('/api/valuations/:id', async (request, reply) => {
    const { id } = request.params;
    const deleted = storage.remove('valuations', id);
    if (!deleted) {
      return reply.code(404).send({ error: '估值记录不存在' });
    }
    return { success: true };
  });
}

module.exports = routes;
