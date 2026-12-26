# OPEN MIND AI

A runnable, modular open-source AI workspace foundation.

## Included
- Responsive Next.js chat interface.
- FastAPI backend and OpenAI-compatible model gateway.
- SQLite conversation persistence primitives.
- Docker Compose deployment.
- Backend-only provider secrets and setup documentation.

This is a real starter implementation, not a finished universal-AI system. Authentication, RAG, autonomous agents, tool execution, streaming, and production PostgreSQL are future phases.

## Quick start
1. Copy `.env.example` to `.env`.
2. Configure `AI_BASE_URL`, `AI_API_KEY`, and `AI_MODEL`.
3. Run `docker compose up --build`.
4. Open http://localhost:3000.

For local development, run the backend from `backend`: `pip install -r requirements.txt && uvicorn app.main:app --reload --port 8000`. Run the frontend from the repository root: `npm install && npm run dev`.

A compatible local endpoint such as `http://localhost:11434/v1` can be used if your Ollama installation exposes the OpenAI-compatible API and the selected model is installed.

## API
- GET `/api/health`
- GET `/api/providers`
- GET `/api/conversations`
- POST `/api/conversations`
- GET `/api/conversations/{id}/messages`
- POST `/api/chat`

## Security
Keep API keys on the backend. Do not expose this service publicly without TLS, authentication, authorization, rate limiting, and production database configuration. Model output is untrusted. Arbitrary tool and code execution are intentionally disabled in this foundation.

## License
MIT for this project code. Model and third-party licenses remain separate.

## Version 0.2 additions
- Persistent recent conversations with load/delete and rename API.
- Configurable model allowlist through `AI_MODELS` and an in-app model selector.
- Chat requests validate model names against the backend allowlist.

## Android app (v0.3.0)
A native Kotlin + Jetpack Compose client is included in `android/`. Open that folder in Android Studio, sync Gradle, and build a debug APK. See `android/README.md` for device/server connection details.
