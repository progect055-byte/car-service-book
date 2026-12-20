const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const { createApp } = require('../server');
const { storagePath } = require('../storage/serviceRecordStorage');

async function startServer() {
  const server = await new Promise((resolve, reject) => {
    const listener = createApp().listen(0, '127.0.0.1', () => resolve(listener));
    listener.once('error', reject);
  });

  return {
    server,
    url: `http://127.0.0.1:${server.address().port}`
  };
}

async function withEmptyStorage(run) {
  const originalContent = fs.readFileSync(storagePath);
  let server;

  try {
    fs.writeFileSync(storagePath, '[]\n', 'utf8');
    const runningServer = await startServer();
    server = runningServer.server;
    await run(runningServer.url);
  } finally {
    if (server) {
      await new Promise((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve());
      });
    }

    fs.writeFileSync(storagePath, originalContent);
  }
}

test('a created service record is saved and returned in the list', async () => {
  await withEmptyStorage(async (url) => {
    const pageResponse = await fetch(url);
    assert.equal(pageResponse.status, 200);
    assert.match(await pageResponse.text(), /id="service-record-form"/);

    const createResponse = await fetch(`${url}/api/service-records`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        date: '2026-12-20',
        mileage: 45000,
        workType: 'Заміна оливи',
        cost: 1800
      })
    });

    assert.equal(createResponse.status, 201);
    const createdRecord = await createResponse.json();

    const listResponse = await fetch(`${url}/api/service-records`);
    assert.equal(listResponse.status, 200);
    assert.deepEqual(await listResponse.json(), [createdRecord]);

    const persistedRecords = JSON.parse(fs.readFileSync(storagePath, 'utf8'));
    assert.deepEqual(persistedRecords, [createdRecord]);
  });
});

test('the record list includes all fields and sorts higher mileage first', async () => {
  await withEmptyStorage(async (url) => {
    const recordsToCreate = [
      { date: '2026-03-10', mileage: 12000, workType: 'Діагностика', cost: 750 },
      { date: '2026-11-15', mileage: 58000, workType: 'Заміна гальм', cost: 4200 }
    ];

    for (const record of recordsToCreate) {
      const response = await fetch(`${url}/api/service-records`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(record)
      });

      assert.equal(response.status, 201);
    }

    const response = await fetch(`${url}/api/service-records`);
    const records = await response.json();

    assert.deepEqual(
      records.map(({ date, mileage, workType, cost }) => ({ date, mileage, workType, cost })),
      [
        { date: '2026-11-15', mileage: 58000, workType: 'Заміна гальм', cost: 4200 },
        { date: '2026-03-10', mileage: 12000, workType: 'Діагностика', cost: 750 }
      ]
    );
  });
});

test('updating a service record persists the changed fields and returns them in the list', async () => {
  await withEmptyStorage(async (url) => {
    const createResponse = await fetch(`${url}/api/service-records`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        date: '2026-03-10',
        mileage: 12000,
        workType: 'Діагностика',
        cost: 750
      })
    });
    const createdRecord = await createResponse.json();
    const updatedFields = {
      date: '2026-11-15',
      mileage: 58000,
      workType: 'Заміна гальм',
      cost: 4200
    };

    const updateResponse = await fetch(`${url}/api/service-records/${createdRecord.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updatedFields)
    });

    assert.equal(updateResponse.status, 200);
    const updatedRecord = await updateResponse.json();
    assert.deepEqual(updatedRecord, { id: createdRecord.id, ...updatedFields });

    const listResponse = await fetch(`${url}/api/service-records`);
    assert.deepEqual(await listResponse.json(), [updatedRecord]);
    assert.deepEqual(JSON.parse(fs.readFileSync(storagePath, 'utf8')), [updatedRecord]);
  });
});

test('updating with negative mileage or cost is rejected without changing the saved record', async () => {
  await withEmptyStorage(async (url) => {
    const originalRecord = {
      date: '2026-03-10',
      mileage: 12000,
      workType: 'Діагностика',
      cost: 750
    };
    const createResponse = await fetch(`${url}/api/service-records`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(originalRecord)
    });
    const createdRecord = await createResponse.json();

    for (const [field, value, message] of [
      ['mileage', -1, 'Пробіг'],
      ['cost', -1, 'Вартість']
    ]) {
      const response = await fetch(`${url}/api/service-records/${createdRecord.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...originalRecord, [field]: value })
      });

      assert.equal(response.status, 400);
      assert.match((await response.json()).error, new RegExp(message));
    }

    assert.deepEqual(JSON.parse(fs.readFileSync(storagePath, 'utf8')), [createdRecord]);
  });
});

test('deleting a service record removes it from the persisted list', async () => {
  await withEmptyStorage(async (url) => {
    const recordsToCreate = [
      { date: '2026-03-10', mileage: 12000, workType: 'Діагностика', cost: 750 },
      { date: '2026-11-15', mileage: 58000, workType: 'Заміна гальм', cost: 4200 }
    ];
    const createdRecords = [];

    for (const record of recordsToCreate) {
      const response = await fetch(`${url}/api/service-records`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(record)
      });

      createdRecords.push(await response.json());
    }

    const deleteResponse = await fetch(
      `${url}/api/service-records/${createdRecords[0].id}`,
      { method: 'DELETE' }
    );

    assert.equal(deleteResponse.status, 204);
    assert.equal(await deleteResponse.text(), '');

    const refreshedListResponse = await fetch(`${url}/api/service-records`);
    assert.deepEqual(await refreshedListResponse.json(), [createdRecords[1]]);
    assert.deepEqual(JSON.parse(fs.readFileSync(storagePath, 'utf8')), [createdRecords[1]]);

    const repeatedDeleteResponse = await fetch(
      `${url}/api/service-records/${createdRecords[0].id}`,
      { method: 'DELETE' }
    );
    assert.equal(repeatedDeleteResponse.status, 404);
  });
});

test('negative mileage and cost return user-facing validation errors', async () => {
  await withEmptyStorage(async (url) => {
    const baseRecord = {
      date: '2026-12-20',
      mileage: 100,
      workType: 'Перевірка',
      cost: 100
    };

    for (const [field, value, message] of [
      ['mileage', -1, 'Пробіг'],
      ['cost', -1, 'Вартість']
    ]) {
      const response = await fetch(`${url}/api/service-records`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...baseRecord, [field]: value })
      });

      assert.equal(response.status, 400);
      assert.match((await response.json()).error, new RegExp(message));
    }

    assert.deepEqual(JSON.parse(fs.readFileSync(storagePath, 'utf8')), []);
  });
});
