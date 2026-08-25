const custodyTransfer = require('../services/custodyTransfer');

async function routes(fastify, options) {
  fastify.post('/api/items/:id/transfers', async (request, reply) => {
    try {
      const { id } = request.params;
      const { fromUserId, toUserId } = request.body || {};
      const transfer = custodyTransfer.initiateTransfer(id, fromUserId, toUserId);
      return reply.code(201).send(transfer);
    } catch (err) {
      if (err.name === 'TransferError') {
        return reply.code(err.statusCode).send({ error: err.message, code: err.code });
      }
      fastify.log.error(err);
      return reply.code(500).send({ error: '服务器内部错误' });
    }
  });

  fastify.get('/api/items/:id/transfers', async (request, reply) => {
    const { id } = request.params;
    return custodyTransfer.getTransfersForItem(id);
  });

  fastify.get('/api/items/:id/custody-history', async (request, reply) => {
    const { id } = request.params;
    return custodyTransfer.getCustodyHistory(id);
  });

  fastify.get('/api/items/:id/pending-transfer', async (request, reply) => {
    const { id } = request.params;
    const pending = custodyTransfer.getPendingTransferForItem(id);
    return pending || { status: 'none' };
  });

  fastify.post('/api/transfers/:id/accept', async (request, reply) => {
    try {
      const { id } = request.params;
      const { userId } = request.body || {};
      const result = custodyTransfer.acceptTransfer(id, userId);
      return reply.code(200).send(result);
    } catch (err) {
      if (err.name === 'TransferError') {
        return reply.code(err.statusCode).send({ error: err.message, code: err.code });
      }
      fastify.log.error(err);
      return reply.code(500).send({ error: '服务器内部错误' });
    }
  });

  fastify.post('/api/transfers/:id/reject', async (request, reply) => {
    try {
      const { id } = request.params;
      const { userId } = request.body || {};
      const result = custodyTransfer.rejectTransfer(id, userId);
      return reply.code(200).send(result);
    } catch (err) {
      if (err.name === 'TransferError') {
        return reply.code(err.statusCode).send({ error: err.message, code: err.code });
      }
      fastify.log.error(err);
      return reply.code(500).send({ error: '服务器内部错误' });
    }
  });

  fastify.post('/api/transfers/:id/cancel', async (request, reply) => {
    try {
      const { id } = request.params;
      const { userId } = request.body || {};
      const result = custodyTransfer.cancelTransfer(id, userId);
      return reply.code(200).send(result);
    } catch (err) {
      if (err.name === 'TransferError') {
        return reply.code(err.statusCode).send({ error: err.message, code: err.code });
      }
      fastify.log.error(err);
      return reply.code(500).send({ error: '服务器内部错误' });
    }
  });
}

module.exports = routes;
