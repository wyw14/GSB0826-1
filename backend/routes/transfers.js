const custody = require('../services/custodyService');

function sendDomainError(reply, err) {
  if (err instanceof custody.DomainError) {
    return reply.code(err.statusCode).send({ error: err.message, code: err.code });
  }
  reply.log && reply.log.error(err);
  return reply.code(500).send({ error: '服务器内部错误' });
}

async function routes(fastify, options) {
  // List transfers, optionally filtered by item.
  fastify.get('/api/transfers', async (request, reply) => {
    const { itemId } = request.query;
    return custody.listTransfers(itemId);
  });

  // Custody ledger (immutable) for an item.
  fastify.get('/api/items/:id/custody-records', async (request, reply) => {
    return custody.listCustodyRecords(request.params.id);
  });

  // Initiate a transfer request from the current custodian to another member.
  fastify.post('/api/items/:id/transfers', async (request, reply) => {
    try {
      const { fromId, toId } = request.body || {};
      const transfer = custody.requestTransfer(request.params.id, { fromId, toId });
      return reply.code(201).send(transfer);
    } catch (err) {
      return sendDomainError(reply, err);
    }
  });

  // Accept: the only path that moves custody and appends a ledger record.
  // Only the receiver may accept; identity comes from the request body.
  fastify.post('/api/transfers/:transferId/accept', async (request, reply) => {
    try {
      const { operatorId } = request.body || {};
      const result = custody.acceptTransfer(request.params.transferId, operatorId);
      return reply.send(result);
    } catch (err) {
      return sendDomainError(reply, err);
    }
  });

  // Reject: only the receiver may reject.
  fastify.post('/api/transfers/:transferId/reject', async (request, reply) => {
    try {
      const { operatorId } = request.body || {};
      const result = custody.rejectTransfer(request.params.transferId, operatorId);
      return reply.send(result);
    } catch (err) {
      return sendDomainError(reply, err);
    }
  });

  // Cancel: only the initiator may cancel.
  fastify.post('/api/transfers/:transferId/cancel', async (request, reply) => {
    try {
      const { operatorId } = request.body || {};
      const result = custody.cancelTransfer(request.params.transferId, operatorId);
      return reply.send(result);
    } catch (err) {
      return sendDomainError(reply, err);
    }
  });
}

module.exports = routes;
