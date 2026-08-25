const path = require('path');
const storage = require('./data/storage');

function buildApp() {
  storage.initData();
  storage.migrateData();

  const fastify = require('fastify')({ logger: true });

  fastify.register(require('@fastify/cors'), {
    origin: true,
    credentials: true
  });

  fastify.register(require('@fastify/multipart'), {
    limits: {
      fileSize: 10 * 1024 * 1024
    }
  });

  fastify.register(require('@fastify/static'), {
    root: path.join(__dirname, 'uploads'),
    prefix: '/uploads/'
  });

  fastify.register(require('./routes/items'));
  fastify.register(require('./routes/family'));
  fastify.register(require('./routes/logs'));
  fastify.register(require('./routes/valuations'));
  fastify.register(require('./routes/reminders'));
  fastify.register(require('./routes/timeline'));
  fastify.register(require('./routes/transfers'));

  fastify.get('/api/health', async (request, reply) => {
    return { status: 'ok', timestamp: new Date().toISOString() };
  });

  fastify.get('/api/stats', async (request, reply) => {
    const items = storage.getAll('items');
    const family = storage.getAll('family');
    const logs = storage.getAll('logs');
    const valuations = storage.getAll('valuations');
    const reminders = storage.getAll('reminders');

    const totalValue = valuations.reduce((sum, v) => sum + v.value, 0);
    const avgEmotional = items.length > 0
      ? items.reduce((sum, i) => sum + (i.emotionalValue || 0), 0) / items.length
      : 0;

    const categoryStats = {};
    items.forEach(item => {
      const cat = item.category || '其他';
      categoryStats[cat] = (categoryStats[cat] || 0) + 1;
    });

    return {
      items: items.length,
      family: family.length,
      logs: logs.length,
      valuations: valuations.length,
      reminders: reminders.length,
      totalValue,
      avgEmotionalValue: Math.round(avgEmotional * 10) / 10,
      categoryStats
    };
  });

  return fastify;
}

module.exports = buildApp;

if (require.main === module) {
  const start = async () => {
    try {
      const app = buildApp();
      await app.listen({ port: 3001, host: '0.0.0.0' });
      console.log('🚀 后端服务已启动: http://localhost:3001');
    } catch (err) {
      console.error(err);
      process.exit(1);
    }
  };

  start();
}
