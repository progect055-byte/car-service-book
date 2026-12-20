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
const { AiService, ALLOWED_URGENCIES } = require('./services/aiService');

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

function validateDiagnosis(result) {
  if (!result || typeof result !== 'object') {
    return false;
  }

  const hasComponent = typeof result.component === 'string' && result.component.trim().length > 0;
  const hasUrgency = ALLOWED_URGENCIES.has(result.urgency);
  const hasAdvice = typeof result.advice === 'string' && result.advice.trim().length > 0;

  return hasComponent && hasUrgency && hasAdvice;
}

function createApp() {
  const app = express();
  const aiService = new AiService();

  app.disable('x-powered-by');
  app.use(express.json());
  app.use(express.static(path.join(__dirname, 'public')));

  app.get('/api/service-records', (_request, response) => {
    const records = [...getServiceRecords()]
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

  app.post('/api/ai/diagnose', async (request, response) => {
    const description = request.body?.description;

    if (typeof description !== 'string' || description.trim().length === 0) {
      return response.status(400).json({ error: 'Введіть опис несправності.' });
    }

    try {
      const diagnosis = await aiService.diagnoseFault(description);

      if (!validateDiagnosis(diagnosis)) {
        return response.status(422).json({
          error: 'Модель повернула неповну або некоректну відповідь. Перевірте опис або заповніть поля вручну.'
        });
      }

      return response.json(diagnosis);
    } catch (error) {
      if (error.name === 'TimeoutError' || error.name === 'AbortError') {
        return response.status(504).json({ error: 'AI-функція не встигла відповісти, спробуйте пізніше.' });
      }
      if (error instanceof SyntaxError) {
        return response.status(502).json({ error: 'Модель повернула некоректний JSON, спробуйте ще раз.' });
      }
      if (
        error.cause?.code === 'ECONNREFUSED' ||
        error.code === 'MODEL_NOT_FOUND' ||
        error.code === 'OLLAMA_HTTP_ERROR'
      ) {
        return response.status(503).json({ error: 'AI-функція тимчасово недоступна, спробуйте пізніше.' });
      }
      console.error(error);
      return response.status(500).json({ error: 'Не вдалося обробити запит. Спробуйте пізніше.' });
    }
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

module.exports = { createApp };