const { Pool } = require('pg');

function toVectorLiteral(vector) {
  return `[${vector.map((n) => Number(n)).join(',')}]`;
}

function formatRecordChunk(record) {
  return `Вид робіт: ${record.workType}. Дата: ${record.date}. Пробіг: ${record.mileage} км. Вартість: ${record.cost} грн.`;
}

class VectorStore {
  constructor(connectionString = process.env.DATABASE_URL || 'postgres://postgres:postgres@localhost:5433/postgres') {
    this.pool = new Pool({ connectionString });
  }

  async save(recordId, content, vector) {
    const literal = toVectorLiteral(vector);
    await this.pool.query(
      `INSERT INTO record_embeddings (record_id, content, embedding)
       VALUES ($1, $2, $3::vector)
       ON CONFLICT (record_id)
       DO UPDATE SET content = EXCLUDED.content, embedding = EXCLUDED.embedding`,
      [String(recordId), content, literal]
    );
  }

  async delete(recordId) {
    await this.pool.query(
      'DELETE FROM record_embeddings WHERE record_id = $1',
      [String(recordId)]
    );
  }

  async search(questionVector, k = 3) {
    const literal = toVectorLiteral(questionVector);
    const { rows } = await this.pool.query(
      `SELECT record_id, content
       FROM record_embeddings
       ORDER BY embedding <=> $1::vector
       LIMIT $2`,
      [literal, k]
    );
    return rows;
  }
}

module.exports = { VectorStore, formatRecordChunk };