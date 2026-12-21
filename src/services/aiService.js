const DEFAULT_ENDPOINT = 'http://localhost:11434';
const DEFAULT_MODEL = 'qwen3:4b-instruct';
const DEFAULT_TIMEOUT_MS = 60000;

const ALLOWED_URGENCIES = new Set(['low', 'medium', 'high']);

const SYSTEM_PROMPT = [
  'Ти — помічник сервісної книжки автомобіля.',
  'Проаналізуй опис несправності та поверни ТІЛЬКИ валідний JSON без markdown-блоків.',
  'Формат відповіді: {"component":"...","urgency":"low|medium|high","advice":"..."}.',
  'Мова значень: українська. Не вигадуй зайвих полів.'
].join(' ');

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

class AiService {
  constructor(config = {}) {
    this.config = {
      endpoint: (config.endpoint || process.env.OLLAMA_ENDPOINT || DEFAULT_ENDPOINT).replace(/\/+$/, ''),
      model: config.model || process.env.OLLAMA_MODEL || DEFAULT_MODEL,
      timeoutMs: Number(config.timeoutMs || process.env.OLLAMA_TIMEOUT_MS || DEFAULT_TIMEOUT_MS)
    };
  }

  async diagnoseFault(description) {
    const response = await fetch(`${this.config.endpoint}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(this.config.timeoutMs),
      body: JSON.stringify({
        model: this.config.model,
        stream: false,
        format: 'json',
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: description.trim() }
        ]
      })
    });

    if (!response.ok) {
      const error = new Error(`Ollama chat HTTP ${response.status}`);
      error.code = response.status === 404 ? 'MODEL_NOT_FOUND' : 'OLLAMA_HTTP_ERROR';
      throw error;
    }

    const data = await response.json();
    return extractJsonObject(data?.message?.content);
  }

  async askRaw(systemPrompt, userMessage) {
    const response = await fetch(`${this.config.endpoint}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(this.config.timeoutMs),
      body: JSON.stringify({
        model: this.config.model,
        stream: false,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userMessage }
        ]
      })
    });

    if (!response.ok) {
      const error = new Error(`Ollama chat HTTP ${response.status}`);
      error.code = response.status === 404 ? 'MODEL_NOT_FOUND' : 'OLLAMA_HTTP_ERROR';
      throw error;
    }

    const data = await response.json();
    return String(data?.message?.content || '').trim();
  }

  async chatWithTools(messages, tools) {
    const response = await fetch(`${this.config.endpoint}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(this.config.timeoutMs),
      body: JSON.stringify({
        model: this.config.model,
        stream: false,
        messages,
        tools
      })
    });

    if (!response.ok) {
      const error = new Error(`Ollama tools HTTP ${response.status}`);
      error.code = response.status === 404 ? 'MODEL_NOT_FOUND' : 'OLLAMA_HTTP_ERROR';
      throw error;
    }

    const data = await response.json();
    return data?.message || { role: 'assistant', content: '' };
  }
}

module.exports = { AiService, ALLOWED_URGENCIES, extractJsonObject };