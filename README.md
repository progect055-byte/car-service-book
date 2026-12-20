# car-service-book# Сервісна книжка автомобіля

Короткий опис: застосунок для власника автомобіля, який допомагає вести облік технічного обслуговування (дата, пробіг, вид робіт, вартість) та отримувати AI-підказки щодо несправностей.

## Функції MVP
- Додавання запису про обслуговування
- Перегляд списку записів
- Редагування запису
- Видалення запису
- Визначення вузла авто та терміновості за описом несправності (AI-1)

## Заплановані AI-функції
- Відповіді на запитання за історією обслуговування (AI-2)
- Перевірка записів і створення нагадувань за запитом «Що зробити найближчим часом?» (AI-3)

## Технології
- Клієнт: веб-інтерфейс (HTML, CSS, JavaScript)
- Сервер: Node.js (REST API)
- Поточне сховище: JSON-файл `src/data/service-records.json` (тимчасово, до підключення SQLite)
- AI-сервіс: мовна модель (LLM, ключ лише на сервері)

## Як запустити
Запустіть застосунок з кореня проєкту командою `npm --prefix src start` і відкрийте `http://localhost:3000`.
Щоб виконати перевірки, запустіть `npm --prefix src test`.

## RAG / pgvector setup

```bash
docker run -d --name ragdb -e POSTGRES_PASSWORD=postgres -p 5433:5432 pgvector/pgvector:pg17
docker exec ragdb psql -U postgres -c "CREATE EXTENSION IF NOT EXISTS vector;"
docker exec ragdb psql -U postgres -c "CREATE TABLE IF NOT EXISTS record_embeddings (record_id text PRIMARY KEY, content text NOT NULL, embedding vector(768) NOT NULL);"
docker exec -it ollama ollama pull embeddinggemma