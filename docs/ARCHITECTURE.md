# Architecture
Browser (Next.js) -> FastAPI -> OpenAI-compatible provider endpoint. FastAPI -> SQLite for local development persistence.

Provider credentials remain in backend environment variables. Browser input and model output are untrusted. Tool execution is not enabled in this foundation. Production requires TLS, authentication, authorization, rate limiting and PostgreSQL.
