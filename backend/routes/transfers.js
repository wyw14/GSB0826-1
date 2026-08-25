const storage = require('../data/storage');
const transferService = require('../services/transferService');

function sendError(reply, err) {
  if (err && err.status) {
    return reply.code(err.status).send({ error: err.message, code: err.code });
  }
  throw err;
}

async function routes(fastify, options) {
  fastify.get('/api/items/:id/transfers', async (request, reply) => {
    try {
      const { id } = request.params;
      const item = storage.getById('items', id);
      if (!item) {
        return reply.code(404).send({ error: '物品不存在' });
      }
      return transferService.listTransfers({ itemId: id });
    } catch (err) {
      return sendError(reply, err);
    }
  });

  fastify.post('/api/items/:id/transfers', async (request, reply) => {
    try {
      const { id } = request.params;
      const body = request.body || {};
      const transfer = await transferService.createTransfer({
        itemId: id,
        fromMemberId: body.fromMemberId,
        toMemberId: body.toMemberId,
        note: body.note
      });
      return reply.code(201).send(transfer);
    } catch (err) {
      return sendError(reply, err);
    }
  });

  fastify.post('/api/transfers/:transferId/accept', async (request, reply) => {
    try {
      const { transferId } = request.params;
      const actorId = (request.body && request.body.actorId) || null;
      const result = await transferService.respondTransfer(transferId, 'accept', actorId);
      return reply.code(result.idempotent ? 200 : 200).send({
        ...result.transfer,
        idempotent: result.idempotent
      });
    } catch (err) {
      return sendError(reply, err);
    }
  });

  fastify.post('/api/transfers/:transferId/reject', async (request, reply) => {
    try {
      const { transferId } = request.params;
      const actorId = (request.body && request.body.actorId) || null;
      const result = await transferService.respondTransfer(transferId, 'reject', actorId);
      return reply.code(200).send({
        ...result.transfer,
        idempotent: result.idempotent
      });
    } catch (err) {
      return sendError(reply, err);
    }
  });

  fastify.post('/api/transfers/:transferId/cancel', async (request, reply) => {
    try {
      const { transferId } = request.params;
      const actorId = (request.body && request.body.actorId) || null;
      const result = await transferService.respondTransfer(transferId, 'cancel', actorId);
      return reply.code(200).send({
        ...result.transfer,
        idempotent: result.idempotent
      });
    } catch (err) {
      return sendError(reply, err);
    }
  });
}

module.exports = routes;
