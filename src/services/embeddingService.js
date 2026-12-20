const { ollamaConfig } = require('../config/ollamaConfig');

class EmbeddingService {
  constructor(config = ollamaConfig) {
    this.config = config;
  }

  async createEmbedding(text) {
    if (typeof text !== 'string' || text.trim().length === 0) {
      throw new Error('Текст для embedding не може бути порожнім.');
    }

    const response = await fetch(`${this.config.endpoint}/api/embed`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(this.config.timeoutMs),
      body: JSON.stringify({
        model: this.config.embeddingModel,
        input: text.trim()
      })
    });

    if (!response.ok) {
      const error = new Error(`Ollama embeddings HTTP ${response.status}`);
      error.code = response.status === 404 ? 'MODEL_NOT_FOUND' : 'OLLAMA_HTTP_ERROR';
      throw error;
    }

    const data = await response.json();
    const vector = data?.embeddings?.[0];
    if (!Array.isArray(vector) || vector.length === 0) {
      throw new Error('Модель embeddings не повернула вектор.');
    }
    return vector;
  }
}

module.exports = { EmbeddingService };