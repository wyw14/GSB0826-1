const transferService = require('../services/transferService');

function handleDomainError(reply, err) {
  if (err && err.statusCode) {
    return reply.code(err.statusCode).send({ error: err.message });
  }
  throw err;
}

async function routes(fastify, options) {
  // 发起转移申请
  fastify.post('/api/items/:id/transfers', async (request, reply) => {
    try {
      const { fromMemberId, toMemberId, note, requestId } = request.body || {};
      const { transfer, duplicated } = transferService.createTransfer(request.params.id, {
        fromMemberId, toMemberId, note, requestId
      });
      return reply.code(duplicated ? 200 : 201).send({ transfer });
    } catch (err) {
      return handleDomainError(reply, err);
    }
  });

  // 物品的转移申请列表（含待处理与历史）
  fastify.get('/api/items/:id/transfers', async (request, reply) => {
    return { transfers: transferService.listTransfersForItem(request.params.id) };
  });

  // 物品的保管权流转记录（只读，不可修改、不可删除）
  fastify.get('/api/items/:id/custody-records', async (request, reply) => {
    return { records: transferService.listCustodyRecordsForItem(request.params.id) };
  });

  fastify.post('/api/transfers/:id/accept', async (request, reply) => {
    try {
      const result = transferService.acceptTransfer(request.params.id, request.body || {});
      return result;
    } catch (err) {
      return handleDomainError(reply, err);
    }
  });

  fastify.post('/api/transfers/:id/reject', async (request, reply) => {
    try {
      return transferService.rejectTransfer(request.params.id, request.body || {});
    } catch (err) {
      return handleDomainError(reply, err);
    }
  });

  fastify.post('/api/transfers/:id/cancel', async (request, reply) => {
    try {
      return transferService.cancelTransfer(request.params.id, request.body || {});
    } catch (err) {
      return handleDomainError(reply, err);
    }
  });
}

module.exports = routes;
