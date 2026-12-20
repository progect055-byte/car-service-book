const ollamaConfig = {
  endpoint: process.env.OLLAMA_ENDPOINT || 'http://localhost:11434',
  model: process.env.OLLAMA_CHAT_MODEL || 'qwen3:4b-instruct',
  embeddingModel: process.env.OLLAMA_EMBEDDING_MODEL || 'embeddinggemma',
  timeoutMs: 180000
};

module.exports = { ollamaConfig };