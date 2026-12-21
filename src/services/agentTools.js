const { randomUUID } = require('node:crypto');
const ServiceRecord = require('../models/serviceRecord');
const {
  addServiceRecord,
  getServiceRecords
} = require('../storage/serviceRecordStorage');
const { EmbeddingService } = require('./embeddingService');
const { VectorStore, formatRecordChunk } = require('./vectorStore');
const { wrapPromptData } = require('./promptData');

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const TOOL_DEFINITIONS = [
  {
    type: 'function',
    function: {
      name: 'get_today',
      description: 'Returns today date in yyyy-MM-dd format.',
      parameters: { type: 'object', properties: {}, required: [] }
    }
  },
  {
    type: 'function',
    function: {
      name: 'list_services',
      description: 'Returns the list of existing service records ordered by mileage descending.',
      parameters: { type: 'object', properties: {}, required: [] }
    }
  },
  {
    type: 'function',
    function: {
      name: 'create_service',
      description: 'Creates a planned service record. date must be yyyy-MM-dd, mileage >= 0, cost >= 0, work is required.',
      parameters: {
        type: 'object',
        properties: {
          date: { type: 'string', description: 'Service date in yyyy-MM-dd format' },
          mileage: { type: 'number', description: 'Mileage in km, >= 0' },
          work: { type: 'string', description: 'Work description / component' },
          cost: { type: 'number', description: 'Cost in UAH, >= 0' }
        },
        required: ['date', 'mileage', 'work', 'cost']
      }
    }
  }
];

class AgentTools {
  constructor(deps = {}) {
    this.getRecords = deps.getRecords || getServiceRecords;
    this.addRecord = deps.addRecord || addServiceRecord;
    this.embeddings = deps.embeddings || new EmbeddingService();
    this.vectorStore = deps.vectorStore || new VectorStore();
    this.syncEmbedding = deps.syncEmbedding !== undefined ? deps.syncEmbedding : true;
    this.actions = [];
  }

  getToday() {
    const today = new Date().toISOString().slice(0, 10);
    this.actions.push(`get_today() -> ${today}`);
    return wrapPromptData('tool_result', today);
  }

  listServices() {
    const records = [...this.getRecords()].sort((a, b) => b.mileage - a.mileage);
    this.actions.push(`list_services() -> ${records.length} records`);
    return wrapPromptData('tool_result', JSON.stringify(records));
  }

  async createService(args = {}) {
    const date = typeof args.date === 'string' ? args.date.trim() : '';
    const mileage = Number(args.mileage);
    const work = typeof args.work === 'string' ? args.work.trim() : '';
    const cost = Number(args.cost);

    this.actions.push(`create_service(${date}, ${mileage}, ${work}, ${cost})`);

    if (!ISO_DATE_REGEX.test(date)) {
      return wrapPromptData('tool_result', 'Error: date must be in yyyy-MM-dd format.');
    }
    if (!Number.isFinite(mileage) || mileage < 0) {
      return wrapPromptData('tool_result', 'Error: mileage must be a number >= 0.');
    }
    if (work.length < 3) {
      return wrapPromptData('tool_result', 'Error: work is required and must be at least 3 characters.');
    }
    if (!Number.isFinite(cost) || cost < 0) {
      return wrapPromptData('tool_result', 'Error: cost must be a number >= 0.');
    }

    let record;
    try {
      record = new ServiceRecord({
        id: randomUUID(),
        date,
        mileage,
        workType: work,
        cost
      });
    } catch (error) {
      return wrapPromptData('tool_result', `Error: ${error.message}`);
    }

    const saved = this.addRecord(record);

    if (this.syncEmbedding) {
      try {
        const content = formatRecordChunk(saved);
        const vector = await this.embeddings.createEmbedding(content);
        await this.vectorStore.save(saved.id, content, vector);
      } catch (error) {
        console.error('Failed to index new agent record:', error);
      }
    }

    return wrapPromptData('tool_result', `Created service record with id ${saved.id}.`);
  }

  async execute(name, rawArgs) {
    let args = {};
    if (typeof rawArgs === 'string' && rawArgs.trim().length > 0) {
      try {
        args = JSON.parse(rawArgs);
      } catch {
        return wrapPromptData('tool_result', 'Error: invalid JSON arguments.');
      }
    } else if (rawArgs && typeof rawArgs === 'object') {
      args = rawArgs;
    }

    switch (name) {
      case 'get_today':
        return this.getToday();
      case 'list_services':
        return this.listServices();
      case 'create_service':
        return await this.createService(args);
      default:
        return wrapPromptData('tool_result', `Error: unknown tool "${name}".`);
    }
  }
}

module.exports = { AgentTools, TOOL_DEFINITIONS };