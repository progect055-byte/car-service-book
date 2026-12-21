# Car Service Book (Сервісна книжка автомобіля)

A full-stack web application for tracking vehicle maintenance history with local LLM capabilities: structured fault triage (AI-1), RAG Q&A over service history (AI-2), and a tool-calling maintenance agent (AI-3).

![Main screen](docs/screenshots/main.png)

## Features
- Full CRUD for service records (date, mileage, work type, cost) with validation and mileage sorting
- AI-1 (Fault triage): analyzes fault descriptions and returns JSON (`component`, `urgency` in `low|medium|high`, `advice`)
- AI-2 (RAG): semantic search over PostgreSQL `pgvector` embeddings with source citations
- AI-3 (Agent): tool-calling agent (`get_today`, `list_services`, `create_service`) limited to 5 steps, no delete permissions
- AI Reliability & Security: timeouts, retries, rate limiting (10 req/min), latency/token logging, `<tag>` wrapping against prompt injection, and `/api/ai/eval`

## Tech stack
- Runtime & Web: Node.js, Express, HTML5, CSS3, Vanilla JavaScript
- Database & Vector Store: PostgreSQL 17 + `pgvector` (`ragdb`), Docker
- Local AI: Ollama (`qwen3:4b-instruct`, `embeddinggemma`)
- Testing: Node Test Runner (`node --test`)

## Architecture
```mermaid
flowchart LR
  User[User / Browser] --> App[Express Server, Node.js]
  App --> CRUD[Service Records API & Storage]
  App --> AI1[AI-1: Fault Triage]
  App --> AI2[AI-2: RAG Pipeline]
  App --> AI3[AI-3: Tool-Calling Agent]
  AI1 --> Chat[Ollama: qwen3:4b-instruct]
  AI3 --> Chat
  AI2 --> Chat
  AI2 --> Embed[Ollama: embeddinggemma]
  CRUD --> Embed
  Embed --> Pg[(PostgreSQL + pgvector)]
  AI3 --> CRUD