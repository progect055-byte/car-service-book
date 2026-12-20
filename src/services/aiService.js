const fs = require('node:fs');
const path = require('node:path');
const { ollamaConfig } = require('../config/ollamaConfig');

const ALLOWED_URGENCIES = new Set(['low', 'medium', 'high']);

function loadAi1Prompt() {
  const promptPath = path.join(process.cwd(), 'Prompts', 'ai1-system.txt');
  return fs.readFileSync(promptPath, 'utf8');
}

class AiService {
  constructor(config = ollamaConfig) {
    this.config = config;
    this.systemPrompt = loadAi1Prompt();
  }

  async askRaw(instructions, userText) {
    const response = await fetch(`${this.config.endpoint}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(this.config.timeoutMs),
      body: JSON.stringify({
        model: this.config.model,
        stream: false,
        options: { temperature: 0.7 },
        messages: [
          { role: 'system', content: instructions },
          { role: 'user', content: userText }
        ]
      })
    });

    if (!response.ok) {
      const error = new Error(`Ollama HTTP ${response.status}`);
      error.code = response.status === 404 ? 'MODEL_NOT_FOUND' : 'OLLAMA_HTTP_ERROR';
      throw error;
    }

    const data = await response.json();
    return data?.message?.content ?? '';
  }
}

module.exports = { AiService, ALLOWED_URGENCIES };