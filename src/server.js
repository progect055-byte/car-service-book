const express = require('express');
const { randomUUID } = require('node:crypto');
const path = require('node:path');
const ServiceRecord = require('./models/serviceRecord');
const {
  addServiceRecord,
  deleteServiceRecord,
  getServiceRecords,
  updateServiceRecord
} = require('./storage/serviceRecordStorage');

function createServiceRecord(id, body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new TypeError('Надішліть дані запису у форматі JSON-об’єкта.');
  }

  return new ServiceRecord({
    id,
    date: body.date,
    mileage: body.mileage,
    workType: body.workType,
    cost: body.cost
  });
}

function sendValidationError(response, error) {
  if (!(error instanceof TypeError)) {
    throw error;
  }

  return response.status(400).json({ error: error.message });
}

function createApp() {
  const app = express();

  app.use(express.json());
  app.use(express.static(path.join(__dirname, 'public')));

  app.get('/api/service-records', (_request, response) => {
    const records = getServiceRecords()
      .sort((firstRecord, secondRecord) => secondRecord.mileage - firstRecord.mileage);

    response.json(records);
  });

  app.post('/api/service-records', (request, response) => {
    let serviceRecord;

    try {
      serviceRecord = createServiceRecord(randomUUID(), request.body);
    } catch (error) {
      return sendValidationError(response, error);
    }

    const savedRecord = addServiceRecord(serviceRecord);
    return response.status(201).json(savedRecord);
  });

  app.put('/api/service-records/:id', (request, response) => {
    let serviceRecord;

    try {
      serviceRecord = createServiceRecord(request.params.id, request.body);
    } catch (error) {
      return sendValidationError(response, error);
    }

    const updatedRecord = updateServiceRecord(request.params.id, serviceRecord);

    if (!updatedRecord) {
      return response.status(404).json({ error: 'Запис не знайдено.' });
    }

    return response.json(updatedRecord);
  });

  app.delete('/api/service-records/:id', (request, response) => {
    const deleted = deleteServiceRecord(request.params.id);

    if (!deleted) {
      return response.status(404).json({ error: 'Запис не знайдено.' });
    }

    return response.status(204).end();
  });

  app.use((error, _request, response, next) => {
    if (response.headersSent) {
      return next(error);
    }

    if (error.type === 'entity.too.large') {
      return response.status(413).json({ error: 'Занадто великий JSON-запит.' });
    }

    if (error.type === 'entity.parse.failed') {
      return response.status(400).json({ error: 'Запит містить некоректний JSON.' });
    }

    console.error(error);
    return response.status(500).json({ error: 'Не вдалося обробити запит. Спробуйте пізніше.' });
  });

  return app;
}

if (require.main === module) {
  const port = Number(process.env.PORT || 3000);
  createApp().listen(port, () => {
    console.log(`Car service book is running at http://localhost:${port}`);
  });
}

app.get('/ai/test', async (_request, response) => {
  try {
    const text = await aiService.askRaw('You are a helpful assistant.', 'Say hello in one short sentence.');
    response.json({ reply: text });
  } catch (error) {
    response.status(503).json({ error: 'AI-функція тимчасово недоступна, спробуйте пізніше.' });
  }
});

module.exports = { createApp };