const storage = require('../data/storage');

async function routes(fastify, options) {
  fastify.get('/api/timeline', async (request, reply) => {
    const items = storage.getAll('items');
    const logs = storage.getAll('logs');
    const valuations = storage.getAll('valuations');
    const family = storage.getAll('family');

    const events = [];

    items.forEach(item => {
      if (item.purchaseDate) {
        events.push({
          id: `item-${item.id}`,
          type: 'item',
          date: item.purchaseDate,
          title: `购入: ${item.name}`,
          description: item.sourceStory || item.description,
          itemId: item.id,
          photos: item.photos,
          item: item
        });
      }
    });

    logs.forEach(log => {
      const item = items.find(i => i.id === log.itemId);
      events.push({
        id: `log-${log.id}`,
        type: 'log',
        logType: log.type,
        date: log.date,
        title: `${log.type}: ${item ? item.name : '未知物品'}`,
        description: log.description,
        itemId: log.itemId,
        photos: log.photos,
        severity: log.severity,
        item: item
      });
    });

    valuations.forEach(val => {
      const item = items.find(i => i.id === val.itemId);
      events.push({
        id: `val-${val.id}`,
        type: 'valuation',
        date: val.date,
        title: `估值: ${item ? item.name : '未知物品'}`,
        description: `${val.value} ${val.currency} - ${val.type}`,
        itemId: val.itemId,
        value: val.value,
        item: item
      });
    });

    family.forEach(member => {
      if (member.birthYear) {
        events.push({
          id: `family-birth-${member.id}`,
          type: 'family',
          eventType: 'birth',
          date: `${member.birthYear}-01-01`,
          title: `${member.name} 出生`,
          description: member.relation,
          memberId: member.id,
          member: member
        });
      }
      if (member.deathYear) {
        events.push({
          id: `family-death-${member.id}`,
          type: 'family',
          eventType: 'death',
          date: `${member.deathYear}-01-01`,
          title: `${member.name} 逝世`,
          description: member.relation,
          memberId: member.id,
          member: member
        });
      }
    });

    events.sort((a, b) => new Date(a.date) - new Date(b.date));

    return events;
  });
}

module.exports = routes;
