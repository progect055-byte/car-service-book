const { wrapPromptData, SECURITY_APPENDIX } = require('./promptData');

const DEFAULT_ENDPOINT = 'http://localhost:11434';
const DEFAULT_MODEL = 'qwen3:4b-instruct';
const DEFAULT_TIMEOUT_MS = 90000;
const DEFAULT_MAX_RETRIES = 2;
const DEFAULT_NUM_PREDICT = 500;

const ALLOWED_URGENCIES = new Set(['low', 'medium', 'high']);

const DIAGNOSIS_SYSTEM_PROMPT = [
  'Ти — помічник сервісної книжки автомобіля.',
  'Проаналізуй опис несправності та поверни ТІЛЬКИ валідний JSON без markdown-блоків.',
  'Формат відповіді: {"component":"...","urgency":"low|medium|high","advice":"..."}.',
  'Мова значень: українська. Не вигадуй зайвих полів.',
  SECURITY_APPENDIX
].join('\n');

function extractJsonObject(text) {
  if (typeof text !== 'string') {
    throw new SyntaxError('Empty model response');
  }

  const trimmed = text.trim();
  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  const candidate = fencedMatch ? fencedMatch[1].trim() : trimmed;

  try {
    return JSON.parse(candidate);
  } catch {
    const firstBrace = candidate.indexOf('{');
    const lastBrace = candidate.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
    }
    throw new SyntaxError('Model did not return valid JSON');
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRetryableError(error) {
  if (!error) return false;
  if (error.code === 'MODEL_NOT_FOUND' || error.code === 'OLLAMA_BAD_REQUEST') return false;
  if (error.name === 'TimeoutError' || error.name === 'AbortError') return true;
  if (error.code === 'OLLAMA_RETRYABLE') return true;
  const netCode = error.cause?.code || error.code;
  return ['ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'EAI_AGAIN'].includes(netCode);
}

class AiService {
  constructor(config = {}) {
    this.config = {
      endpoint: (config.endpoint || process.env.OLLAMA_ENDPOINT || DEFAULT_ENDPOINT).replace(/\/+$/, ''),
      model: config.model || process.env.OLLAMA_MODEL || DEFAULT_MODEL,
      timeoutMs: Number(config.timeoutMs || process.env.OLLAMA_TIMEOUT_MS || DEFAULT_TIMEOUT_MS),
      maxRetries: Number(config.maxRetries ?? process.env.OLLAMA_MAX_RETRIES ?? DEFAULT_MAX_RETRIES),
      numPredict: Number(config.numPredict ?? process.env.OLLAMA_NUM_PREDICT ?? DEFAULT_NUM_PREDICT)
    };
    this.logger = config.logger || console;
  }

  logCall(feature, startedAt, data) {
    const elapsedMs = Date.now() - startedAt;
    const inTokens = data?.prompt_eval_count;
    const outTokens = data?.eval_count;

    if (typeof inTokens === 'number' || typeof outTokens === 'number') {
      this.logger.info(
        `AI ${feature}: ${elapsedMs} ms, input ${inTokens ?? '-'} tokens, output ${outTokens ?? '-'} tokens`
      );
    } else {
      this.logger.info(`AI ${feature}: ${elapsedMs} ms`);
    }
  }

  async postChatWithRetry(payload, feature) {
    const startedAt = Date.now();
    let lastError;

    for (let attempt = 0; attempt <= this.config.maxRetries; attempt += 1) {
      try {
        const response = await fetch(`${this.config.endpoint}/api/chat`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(this.config.timeoutMs),
          body: JSON.stringify(payload)
        });

        if (!response.ok) {
          const error = new Error(`Ollama chat HTTP ${response.status}`);
          if (response.status === 404) {
            error.code = 'MODEL_NOT_FOUND';
          } else if (response.status === 429 || response.status >= 500) {
            error.code = 'OLLAMA_RETRYABLE';
          } else {
            error.code = 'OLLAMA_BAD_REQUEST';
          }
          throw error;
        }

        const data = await response.json();
        this.logCall(feature, startedAt, data);
        return data;
      } catch (error) {
        lastError = error;
        if (attempt < this.config.maxRetries && isRetryableError(error)) {
          await sleep(500 * (attempt + 1));
          continue;
        }
        if (!error.code && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
          error.code = 'OLLAMA_TIMEOUT';
        }
        if (!error.code && responseNotOkFallback(error)) {
          error.code = 'OLLAMA_HTTP_ERROR';
        }
        throw error;
      }
    }

    throw lastError;
  }

  async diagnoseFault(description, feature = 'ai-1') {
    const wrappedInput = wrapPromptData('user_text', description.trim());
    const data = await this.postChatWithRetry(
      {
        model: this.config.model,
        stream: false,
        format: 'json',
        options: { num_predict: this.config.numPredict },
        messages: [
          { role: 'system', content: DIAGNOSIS_SYSTEM_PROMPT },
          { role: 'user', content: wrappedInput }
        ]
      },
      feature
    );

    return extractJsonObject(data?.message?.content);
  }

  async askRaw(systemPrompt, userMessage, feature = 'ai-2') {
    const data = await this.postChatWithRetry(
      {
        model: this.config.model,
        stream: false,
        options: { num_predict: this.config.numPredict },
        messages: [
          { role: 'system', content: `${systemPrompt}\n\n${SECURITY_APPENDIX}` },
          { role: 'user', content: userMessage }
        ]
      },
      feature
    );

    return String(data?.message?.content || '').trim();
  }

  async chatWithTools(messages, tools, feature = 'ai-3') {
    const data = await this.postChatWithRetry(
      {
        model: this.config.model,
        stream: false,
        options: { num_predict: this.config.numPredict },
        messages,
        tools
      },
      feature
    );

    return data?.message || { role: 'assistant', content: '' };
  }
}

function responseNotOkFallback(error) {
  return Boolean(error && error.message && error.message.startsWith('Ollama chat HTTP'));
}

module.exports = { AiService, ALLOWED_URGENCIES, extractJsonObject };