# SupportDesk AI

A multi-tenant customer-support platform where **AI assists and humans decide**.
Customers open tickets; AI classifies each one (category, sentiment, suggested priority, summary) and drafts a reply
**from your own knowledge base, with citations**; a support agent reviews, edits and sends it. Nothing is ever sent
to a customer automatically, and an agent's priority choice always overrides the AI's.

| Layer | Technology |
|---|---|
| Frontend | Next.js 14 (App Router), TypeScript, Tailwind CSS, Recharts |
| Backend | Python, FastAPI, SQLAlchemy, Pydantic |
| Database | PostgreSQL 16 + **pgvector** (tickets *and* embeddings in one database) |
| Auth | JWT + bcrypt, role-based access (admin / agent / customer) |
| AI | Pluggable LLM provider: `mock` (default, no key) · `openai` · `anthropic` |
| RAG | Chunking → embeddings → hybrid search (pgvector cosine + Postgres full-text, fused with RRF) → cited drafts |
| Documents | PDF, DOCX, TXT, Markdown text extraction |
| Tests | pytest (backend, real Postgres) · Vitest (frontend) |
| CI | GitHub Actions (lint, format, type-check, tests, build) |

## Screenshots

| | |
|---|---|
| ![Dashboard](docs/screenshots/dashboard.png) | ![Tickets](docs/screenshots/tickets.png) |
| ![Ticket with AI draft](docs/screenshots/ticket-detail.png) | ![Knowledge base](docs/screenshots/knowledge-base.png) |
| ![Analytics](docs/screenshots/analytics.png) | ![Sign in](docs/screenshots/login.png) |

## What each role can do

- **Customer**: register with a workspace code; create tickets; see **only their own** tickets and public replies; reply.
- **Agent**: see all workspace tickets; assign, change status/priority/category; reply publicly or leave internal notes;
  review, edit, regenerate or discard AI drafts; upload knowledge documents; see analytics.
- **Admin**: everything above, plus manage members and roles, workspace settings (SLA targets, categories, AI on/off),
  delete documents, and read the audit trail.

## Workflow

1. Customer creates a ticket (subject, description, category, details).
2. **AI classification** runs in the background: category, sentiment, suggested priority, short summary.
   The suggestion is stored separately; the working priority starts as the AI value and **a human change always wins**
   (re-analysing never overwrites it).
3. **RAG retrieval** finds relevant passages in the workspace's own documents (never another company's).
4. AI prepares a **draft with citations** (`[1]`, source document and page). If nothing relevant is found it writes
   **no draft** instead of guessing.
5. The agent reviews, edits and sends. Sending records whether the draft was used unchanged or edited.
6. **Analytics** update: first-response time, resolution time, SLA compliance, per-agent performance, AI acceptance rate.

## Quick start

You need **Python 3.12 or 3.13**, **Node 20+**, and **PostgreSQL with the pgvector extension**.

### 1. Database (pick one)

- **Docker (easiest):** `docker run -d --name sd-db -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=supportdesk -p 5432:5432 pgvector/pgvector:pg16`
- **Supabase / Neon:** create a project; pgvector is available. The app runs `CREATE EXTENSION IF NOT EXISTS vector` itself.
- **Local Windows Postgres:** the standard installer does **not** include pgvector, so use Docker or a hosted database instead.

### 2. Backend

```bash
cd backend
python -m venv venv
venv\scripts\activate.ps1          # Windows PowerShell: venv\Scripts\Activate.ps1
pip install -r requirements.txt
cp .env.example .env                # then edit DATABASE_URL and JWT_SECRET_KEY
python -m app.seed                  # optional: demo workspace with 48 tickets and a knowledge base
uvicorn app.main:app --reload --port 8000
```

API docs: http://localhost:8000/docs. The venv must be **activated** (you should see `(venv)` in your prompt).

### 3. Frontend

```bash
cd frontend
npm install
cp .env.example .env.local          # set NEXT_PUBLIC_DEMO=true to get one-click demo logins
npm run dev                         # http://localhost:3000
```

### Or run everything with Docker Compose

```bash
JWT_SECRET_KEY=$(python -c "import secrets;print(secrets.token_hex(32))") docker compose up --build
```

### Demo accounts (created by `python -m app.seed`, local demo data only)

| Role | Email | Password |
|---|---|---|
| Admin | admin@acme-cloud.io | Demo@12345 |
| Agent | ava@acme-cloud.io | Demo@12345 |
| Customer | jordan@customer-mail.io
Customers register with workspace code `acme-cloud`. **Never run the seed against a production database.**

## Using a real LLM

The default `LLM_PROVIDER=mock` is a **deterministic rule-based stand-in, not a language model**: keyword
classification and extractive drafts. It exists so the whole pipeline works without a key and tests are reproducible.
Its drafts are noticeably plainer than a real model's, and the UI labels it as such.

Set `LLM_PROVIDER=openai` (with `OPENAI_API_KEY`) or `anthropic` (with `ANTHROPIC_API_KEY`) to use real models.
Optionally set `EMBEDDING_PROVIDER=openai`, and then retune `RETRIEVAL_MIN_SCORE`, because real embeddings score
differently from the default hashing embeddings. Drafts from real models are still restricted to retrieved sources,
must cite them, and are never auto-sent.

## Security model

- **Tenant isolation:** every query is filtered by `team_id`; other companies' tickets/documents return 404, and
  retrieval, analytics and audit are scoped the same way. Covered by tests.
- **RBAC:** enforced on the server for every endpoint; customers cannot see internal notes, AI fields or other customers' tickets.
- **Prompt-injection defense:** retrieved document text is treated as untrusted data. Instruction-like content is
  neutralized, flagged, and never used to draft a reply (tested with a poisoned document).
- **Secrets redaction** on retrieved text; passwords hashed with bcrypt; JWT expiry; login throttling (10 attempts/min/email);
  upload type, size and content checks; append-only activity/audit log.

## Tests and quality

```bash
cd backend  && pytest -q && ruff check . && black --check .     # 58 tests, real Postgres + pgvector
cd frontend && npm test && npm run lint && npm run format:check && npx tsc --noEmit && npm run build
```

Backend tests need Postgres with pgvector reachable at `postgres:devpass@localhost:5432/supportdesk_test`
(see `backend/tests/conftest.py`). They cover auth, throttling, tenant isolation, RBAC, ticket lifecycle, AI
human-in-the-loop rules, document ingestion (PDF/DOCX/MD/TXT), cited drafts, prompt injection, analytics maths and
the audit trail. The retrieval and mock-classifier checks are **sanity checks tuned on the demo data, not benchmarks**.
Jest/Supertest are Node tools and do not apply to a FastAPI backend, so pytest is used instead.

## Deployment (not performed, steps for you)

1. **Database:** Supabase or Neon (pgvector enabled). Set `DATABASE_URL`.
2. **Backend:** Render/Railway/Fly using `backend/Dockerfile`. Set `DATABASE_URL`, `JWT_SECRET_KEY`, `CORS_ORIGINS`
   (your frontend URL), and optionally LLM keys.
3. **Frontend:** Vercel with root directory `frontend`. Set `NEXT_PUBLIC_API_URL` to the backend URL (build-time variable).
4. Leave `NEXT_PUBLIC_DEMO=false` in production and do not run the seed script.

The Dockerfiles and compose file are provided but were **not run** in the environment this was built in (no Docker there).

## Known limitations

- **No email delivery**: replies appear in-app only; there is no password-reset email or invitation email
  (admins set a temporary password when adding members).
- AI jobs and document processing use FastAPI background tasks, not a durable queue; a server restart can drop an
  in-flight job (the ticket/document stays usable and can be re-processed).
- Login throttling is in-memory, so it resets on restart and is per-process.
- Scanned/image-only PDFs are not supported (no OCR). Documents over 10 MB are rejected.
- The OpenAI/Anthropic code paths were written to each provider's documented API but **could not be exercised without API keys**.
- Customer sign-up requires the workspace code; there is no email verification.
- Ticket analytics are computed in Python per request, which is fine for thousands of tickets but should move to SQL
  aggregates at larger scale.
