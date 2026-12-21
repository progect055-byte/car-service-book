const { AiService } = require('./aiService');
const { AgentTools, TOOL_DEFINITIONS } = require('./agentTools');

const MAX_ITERATIONS = 5;

class AgentService {
  constructor(aiService = new AiService(), deps = {}) {
    this.aiService = aiService;
    this.toolDeps = deps;
  }

  async run(instructions, userText) {
    const tools = new AgentTools(this.toolDeps);
    const messages = [
      { role: 'system', content: instructions },
      { role: 'user', content: userText.trim() }
    ];

    let finalAnswer = '';

    for (let step = 0; step < MAX_ITERATIONS; step += 1) {
      const assistantMessage = await this.aiService.chatWithTools(messages, TOOL_DEFINITIONS);
      messages.push(assistantMessage);

      const toolCalls = Array.isArray(assistantMessage.tool_calls)
        ? assistantMessage.tool_calls
        : [];

      if (toolCalls.length === 0) {
        finalAnswer = String(assistantMessage.content || '').trim();
        break;
      }

      for (const call of toolCalls) {
        const fnName = call?.function?.name || '';
        const fnArgs = call?.function?.arguments || {};
        const output = await tools.execute(fnName, fnArgs);

        messages.push({
          role: 'tool',
          tool_name: fnName,
          content: String(output)
        });
      }
    }

    if (!finalAnswer) {
      finalAnswer = 'Агент досяг ліміту кроків без фінальної відповіді. Перевірте виконані дії.';
    }

    return {
      answer: finalAnswer,
      actions: tools.actions
    };
  }
}

module.exports = { AgentService, MAX_ITERATIONS };