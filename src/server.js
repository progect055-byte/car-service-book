const express = require('express');
const fs = require('node:fs');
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
const { EmbeddingService } = require('./services/embeddingService');
const { VectorStore, formatRecordChunk } = require('./services/vectorStore');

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

function loadAi2SystemPrompt() {
  const promptPath = path.join(process.cwd(), 'Prompts', 'ai2-system.txt');
  if (!fs.existsSync(promptPath)) {
    return [
      'ROLE: You are an assistant inside the app Car Service Book.',
      'TASK: Answer the user question using ONLY the CONTEXT.',
      'RULES:',
      '- Answer in Ukrainian, briefly.',
      '- If the CONTEXT does not contain the answer, say that there is no answer in the user records. Do not invent facts.',
      '- At the end, list the numbers of the context items you used, for example: [1], [3].'
    ].join('\n');
  }

  return fs.readFileSync(promptPath, 'utf8');
}

function createApp() {
  const app = express();
  const aiService = new AiService();
  const embeddingService = new EmbeddingService();
  const vectorStore = new VectorStore();
  const ai2SystemPrompt = loadAi2SystemPrompt();

  async function syncRecordEmbedding(record) {
    try {
      const content = formatRecordChunk(record);
      const vector = await embeddingService.createEmbedding(content);
      await vectorStore.save(record.id, content, vector);
    } catch (error) {
      console.error('Failed to sync record embedding:', error);
    }
  }

  app.disable('x-powered-by');
  app.use(express.json());
  app.use(express.static(path.join(__dirname, 'public')));

  app.get('/api/service-records', (_request, response) => {
    const records = [...getServiceRecords()]
      .sort((firstRecord, secondRecord) => secondRecord.mileage - firstRecord.mileage);

    response.json(records);
  });

  app.post('/api/service-records', async (request, response) => {
    let serviceRecord;

    try {
      serviceRecord = createServiceRecord(randomUUID(), request.body);
    } catch (error) {
      return sendValidationError(response, error);
    }

    const savedRecord = addServiceRecord(serviceRecord);
    await syncRecordEmbedding(savedRecord);
    return response.status(201).json(savedRecord);
  });

  app.put('/api/service-records/:id', async (request, response) => {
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

    await syncRecordEmbedding(updatedRecord);
    return response.json(updatedRecord);
  });

  app.delete('/api/service-records/:id', async (request, response) => {
    const deleted = deleteServiceRecord(request.params.id);

    if (!deleted) {
      return response.status(404).json({ error: 'Запис не знайдено.' });
    }

    try {
      await vectorStore.delete(request.params.id);
    } catch (error) {
      console.error('Failed to delete record embedding:', error);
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

  app.post('/api/ai/ask', async (request, response) => {
    const question = request.body?.question;

    if (typeof question !== 'string' || question.trim().length === 0) {
      return response.status(400).json({ error: 'Введіть запитання.' });
    }

    try {
      const questionVector = await embeddingService.createEmbedding(question.trim());
      const found = await vectorStore.search(questionVector, 3);

      if (found.length === 0) {
        return response.json({
          answer: 'У записах сервісної книжки немає відповіді на це запитання.',
          sources: []
        });
      }

      const context = found
        .map((row, index) => `[${index + 1}] ${row.content}`)
        .join('\n');

      const answer = await aiService.askRaw(
        ai2SystemPrompt,
        `CONTEXT:\n${context}\n\nQUESTION: ${question.trim()}`
      );

      return response.json({ answer, sources: found });
    } catch (error) {
      if (error.name === 'TimeoutError' || error.name === 'AbortError') {
        return response.status(504).json({ error: 'AI-функція не встигла відповісти, спробуйте пізніше.' });
      }
      if (error.cause?.code === 'ECONNREFUSED' || error.code === 'MODEL_NOT_FOUND' || error.code === 'OLLAMA_HTTP_ERROR') {
        return response.status(503).json({ error: 'AI-функція або база знань тимчасово недоступні.' });
      }
      console.error(error);
      return response.status(500).json({ error: 'Не вдалося обробити запитання. Спробуйте пізніше.' });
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