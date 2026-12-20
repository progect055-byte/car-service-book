const express = require('express');
const { randomUUID } = require('node:crypto');
const path = require('node:path');
const ServiceRecord = require('./models/serviceRecord');
const { addServiceRecord, getServiceRecords } = require('./storage/serviceRecordStorage');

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
    if (!request.body || typeof request.body !== 'object' || Array.isArray(request.body)) {
      return response.status(400).json({ error: 'Надішліть дані запису у форматі JSON-об’єкта.' });
    }

    let serviceRecord;

    try {
      serviceRecord = new ServiceRecord({
        id: randomUUID(),
        date: request.body.date,
        mileage: request.body.mileage,
        workType: request.body.workType,
        cost: request.body.cost
      });
    } catch (error) {
      if (!(error instanceof TypeError)) {
        throw error;
      }

      return response.status(400).json({ error: error.message });
    }

    const savedRecord = addServiceRecord(serviceRecord);
    return response.status(201).json(savedRecord);
  });

  app.use((error, _request, response, next) => {
    if (response.headersSent) {
      return next(error);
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

module.exports = { createApp };
