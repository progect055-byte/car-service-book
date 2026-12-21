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
const { AgentService } = require('./services/agentService');
const { wrapPromptData } = require('./services/promptData');

const MAX_SHORT_INPUT_CHARS = 1000;
const MAX_LONG_INPUT_CHARS = 4000;
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 10;

function createAiRateLimiter() {
  const buckets = new Map();

  return (request, response, next) => {
    const now = Date.now();
    const clientKey = request.ip || request.socket?.remoteAddress || 'local';
    const current = buckets.get(clientKey);

    if (!current || now - current.windowStart >= RATE_LIMIT_WINDOW_MS) {
      buckets.set(clientKey, { windowStart: now, count: 1 });
      return next();
    }

    if (current.count >= RATE_LIMIT_MAX_REQUESTS) {
      return response.status(429).json({
        error: 'Забагато запитів, спробуйте за хвилину.'
      });
    }

    current.count += 1;
    return next();
  };
}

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

function loadPromptFile(fileName, fallbackText) {
  const promptPath = path.join(process.cwd(), 'Prompts', fileName);
  if (!fs.existsSync(promptPath)) {
    return fallbackText;
  }
  return fs.readFileSync(promptPath, 'utf8');
}

function sendAiError(response, error, fallbackMessage) {
  if (error.name === 'TimeoutError' || error.name === 'AbortError' || error.code === 'OLLAMA_TIMEOUT') {
    return response.status(503).json({
      error: 'AI-функція тимчасово недоступна, решта застосунку працює.'
    });
  }
  if (
    error.cause?.code === 'ECONNREFUSED' ||
    error.code === 'MODEL_NOT_FOUND' ||
    error.code === 'OLLAMA_HTTP_ERROR' ||
    error.code === 'OLLAMA_RETRYABLE'
  ) {
    return response.status(503).json({
      error: 'AI-функція тимчасово недоступна, решта застосунку працює.'
    });
  }
  if (error instanceof SyntaxError) {
    return response.status(502).json({ error: 'Модель повернула некоректний JSON, спробуйте ще раз.' });
  }
  console.error(error);
  return response.status(503).json({ error: fallbackMessage });
}

function createApp() {
  const app = express();
  const aiService = new AiService();
  const embeddingService = new EmbeddingService();
  const vectorStore = new VectorStore();
  const agentService = new AgentService(aiService, {
    embeddings: embeddingService,
    vectorStore
  });
  const aiRateLimiter = createAiRateLimiter();

  const ai2SystemPrompt = loadPromptFile(
    'ai2-system.txt',
    'Answer in Ukrainian using only <context>. Cite [1], [2].'
  );
  const ai3SystemPrompt = loadPromptFile(
    'ai3-system.txt',
    'You are an agent inside Car Service Book. Answer in Ukrainian. Never delete records.'
  );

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
  app.use(express.json({ limit: '100kb' }));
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

  app.post('/api/ai/diagnose', aiRateLimiter, async (request, response) => {
    const description = request.body?.description;

    if (typeof description !== 'string' || description.trim().length === 0) {
      return response.status(400).json({ error: 'Введіть опис несправності.' });
    }
    if (description.length > MAX_LONG_INPUT_CHARS) {
      return response.status(400).json({ error: 'Текст занадто довгий (максимум 4000 символів).' });
    }

    try {
      const diagnosis = await aiService.diagnoseFault(description, 'ai-1');

      if (!validateDiagnosis(diagnosis)) {
        return response.status(422).json({
          error: 'Модель повернула неповну або некоректну відповідь. Перевірте опис або заповніть поля вручну.'
        });
      }

      return response.json(diagnosis);
    } catch (error) {
      return sendAiError(response, error, 'AI-функція тимчасово недоступна, решта застосунку працює.');
    }
  });

  app.post('/api/ai/ask', aiRateLimiter, async (request, response) => {
    const question = request.body?.question;

    if (typeof question !== 'string' || question.trim().length === 0) {
      return response.status(400).json({ error: 'Введіть запитання.' });
    }
    if (question.length > MAX_SHORT_INPUT_CHARS) {
      return response.status(400).json({ error: 'Запитання занадто довге (максимум 1000 символів).' });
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

      const contextText = found
        .map((row, index) => `[${index + 1}] ${row.content}`)
        .join('\n');

      const promptMessage = [
        wrapPromptData('context', contextText),
        wrapPromptData('question', question.trim())
      ].join('\n');

      const answer = await aiService.askRaw(ai2SystemPrompt, promptMessage, 'ai-2');

      return response.json({ answer, sources: found });
    } catch (error) {
      return sendAiError(response, error, 'AI-функція тимчасово недоступна, решта застосунку працює.');
    }
  });

  app.post('/api/ai/agent', aiRateLimiter, async (request, response) => {
    const text = request.body?.text;

    if (typeof text !== 'string' || text.trim().length === 0) {
      return response.status(400).json({ error: 'Введіть запит для агента.' });
    }
    if (text.length > MAX_SHORT_INPUT_CHARS) {
      return response.status(400).json({ error: 'Запит занадто довгий (максимум 1000 символів).' });
    }

    try {
      const result = await agentService.run(ai3SystemPrompt, text);
      return response.json(result);
    } catch (error) {
      return sendAiError(response, error, 'AI-функція тимчасово недоступна, решта застосунку працює.');
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    app.get('/api/ai/eval', aiRateLimiter, async (_request, response) => {
      const evalPath = path.join(process.cwd(), 'Eval', 'ai1-cases.json');
      if (!fs.existsSync(evalPath)) {
        return response.status(404).json({ error: 'Файл Eval/ai1-cases.json не знайдено.' });
      }

      const cases = JSON.parse(fs.readFileSync(evalPath, 'utf8'));
      const report = [];
      let passed = 0;

      for (const testCase of cases) {
        let ok = false;
        try {
          const res = await aiService.diagnoseFault(testCase.input, 'eval-ai-1');
          ok = validateDiagnosis(res);
        } catch {
          ok = false;
        }
        if (ok) passed += 1;
        report.push(`${ok ? 'PASS' : 'FAIL'} ${testCase.name}`);
      }

      report.push(`Pass rate: ${passed}/${cases.length}`);
      return response.json({ report });
    });
  }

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