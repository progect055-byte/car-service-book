const test = require('node:test');
const assert = require('node:assert/strict');
const { AgentTools } = require('../src/services/agentTools');

test('createService_InvalidMileage_ReturnsErrorWithoutSaving', async () => {
  const saved = [];
  const tools = new AgentTools({
    getRecords: () => [],
    addRecord: (rec) => {
      saved.push(rec);
      return rec;
    },
    syncEmbedding: false
  });

  const result = await tools.createService({
    date: '2026-12-21',
    mileage: -50,
    work: 'Заміна масла',
    cost: 1200
  });

  assert.match(result, /^Error:/);
  assert.equal(saved.length, 0);
});

test('createService_ValidInput_SavesAndLogsAction', async () => {
  const saved = [];
  const tools = new AgentTools({
    getRecords: () => [],
    addRecord: (rec) => {
      saved.push(rec);
      return rec;
    },
    syncEmbedding: false
  });

  const result = await tools.createService({
    date: '2026-12-21',
    mileage: 66000,
    work: 'Планове ТО',
    cost: 3000
  });

  assert.match(result, /^Created service record with id /);
  assert.equal(saved.length, 1);
  assert.equal(tools.actions.length, 1);
});

test('listServices_ReturnsSortedRecords', () => {
  const tools = new AgentTools({
    getRecords: () => [
      { id: '1', mileage: 40000 },
      { id: '2', mileage: 65000 }
    ],
    syncEmbedding: false
  });

  const parsed = JSON.parse(tools.listServices());
  assert.deepEqual(parsed.map((r) => r.mileage), [65000, 40000]);
});