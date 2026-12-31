# GrepThink 2.0 Backend

## Documentation for contributors

- **[STYLE_GUIDE.md](STYLE_GUIDE.md)** — layers, auth, database access and batching rules, errors, small examples.
- **[../AGENTS.md](../AGENTS.md)** — architecture, roles and the commit gates; [../docs/agents/backend.md](../docs/agents/backend.md) holds the backend rules and gotchas.
- **Routes** — each feature's `url.py`, and the OpenAPI schema at `/openapi.json` while the
  server runs. The `/docs` and `/redoc` pages show blank in a browser: the API's
  Content-Security-Policy (`app/middleware/security.py`) blocks the scripts they load.

## Table of Contents

- [Documentation for contributors](#documentation-for-contributors)
- [Getting Started](#getting-started)
- [Project Structure](#project-structure)
- [API Overview](#api-overview)
- [Testing](#testing)
- [Style Guide](#style-guide)

## Getting Started

```bash
# From the backend directory (or project root with backend as cwd for run.py)

# Create a virtual environment (Python 3.12 or newer; CI runs 3.12)
python3 -m venv .venv
source .venv/bin/activate   # On Windows: .venv\Scripts\activate

# Install dependencies
pip install -r requirements-dev.txt   # every package, pinned: runtime + pytest/ruff (requirements.txt = runtime only)

# Run the development server (its reloader is watchfiles, which requirements-dev.txt installs)
python run.py
```

**Adding or upgrading a package:** edit `requirements.in` (or `requirements-dev.in` for a tool), never
the `.txt` files. Then, with [uv](https://docs.astral.sh/uv/getting-started/installation/) installed,
run both commands and commit every file they change:

```bash
uv pip compile requirements.in --universal --python-version 3.12 --exclude-newer "7 days" -o requirements.txt
uv pip compile requirements-dev.in --universal --python-version 3.12 --exclude-newer "7 days" -c requirements.txt -o requirements-dev.txt
pip install -r requirements-dev.txt
```

CI fails when the files disagree. The details are in `docs/agents/backend.md`, "Packages".

**Environment:** Copy `.env.example` to `.env` at the **repository root** (parent of `backend/`). `app.config` and `app.database.client` load it from there. Typical variables:

```env
SUPABASE_URL=your_supabase_url
SUPABASE_KEY=your_supabase_anon_key
SUPABASE_SERVICE_ROLE_KEY=your_service_role_key
SUPABASE_JWT_SECRET=your_jwt_secret
PORT=5001
```

The API runs at `http://localhost:5001` by default. Use `GET /health` to confirm it's up.

## Project Structure

The backend is organized by **feature**: each feature has its own folder with routes, views, logic, and request models. Shared infrastructure lives in `app/core`.

```
backend/
├── app/
│   ├── main.py              # App wiring: CORS, security headers, rate limiter, routers
│   ├── config.py            # Settings from the repo-root .env
│   ├── dependencies.py      # require_user / require_instructor (JWT verification)
│   ├── core/
│   │   ├── db.py            # get_client() (failures raise DatabaseError), fan_out(), retries
│   │   ├── authz.py         # Class and project access checks
│   │   ├── errors.py        # DatabaseError types; handlers answer {"detail", "code"}
│   │   └── sentry.py        # Optional Sentry errors and sampled traces (SENTRY_DSN)
│   ├── jobs/
│   │   └── email_dispatch.py   # In-process outbox dispatch, only while EMAIL_DISPATCH_SECRET is unset
│   ├── outbox/              # Email outbox: enqueue, dispatcher, kinds, preferences, Maileroo webhook
│   ├── database/client.py   # Supabase clients (anon + service role)
│   ├── utils/               # Helpers (profiles, code generators)
│   │
│   ├── health/  auth/  profiles/  contact/
│   ├── classes/             # Classes, enrollments, rosters, invites
│   ├── projects/            # Projects, members, roles, join requests
│   ├── assignments/         # Assignments, TSR review, feedback
│   ├── tsr/                 # TSR submission
│   ├── staffing/            # Interest forms, assign / unassign / auto-assign
│   ├── tas/                 # TA roles and final reviews
│   ├── attendance/          # TA meetings and attendance
│   ├── team_meetings/       # A team's one-off meetings (its Product Owner writes them)
│   ├── messages/            # Direct and group messaging
│   └── notifications/       # In-app notifications
│
├── database/migrations/     # SQL by month (<YYYY-MM>/, PROD-only in prod/<YYYY-MM>/), applied by hand
│                            # (dev, then prod); merging does not apply it
├── scripts/
│   └── check_api_client.py  # Web client requests and the action catalog vs the routes
├── tests/
│   ├── conftest.py          # Env stubs, HS256 test tokens
│   ├── fake_supabase.py     # In-memory PostgREST double with a round-trip counter
│   └── test_*.py
├── requirements.in          # Runtime packages the app names (edit this one)
├── requirements-dev.in      # + pytest, ruff (edit this one)
├── requirements.txt         # Generated from requirements.in: every runtime package, pinned
├── requirements-dev.txt     # Generated from requirements-dev.in: the same, plus the tools
└── run.py                   # Entry point (starts uvicorn)
```

Each feature module follows the same pattern:

- **`url.py`** — Path and HTTP method only; one line per route, e.g. `router.get('/path')(views.handler)`.
- **`views.py`** — Parameters (query, body, `Depends`) and the authenticated user; calls the controller and returns response dicts.
- **`controller.py`** — Business logic, authorization and database access (no FastAPI request objects).
- **`models.py`** — Pydantic models for request bodies (and any shared DTOs).

To add a new feature, create a folder under `app/` with `url.py`, `views.py`, `controller.py`, and `models.py`, then register its router in `app/main.py`.

## API overview

**Routes:** each module's `app/<feature>/url.py` is the source of truth. The agent-facing action catalog lives at `frontend/public/.well-known/grepthink-actions.json`; update it and the web client (`frontend/src/lib/api/<domain>.ts`) when you add or change endpoints.

**High-level map:**

| Prefix | Description |
|--------|-------------|
| `/health` | Health check |
| `/api` | Auth helpers (`login-check`, `check-email`, `check-user-exists`, `create-user`, which inserts the `profiles` row or fills a missing role) |
| `/api/classes` | Classes, enrollments, invites, class students and projects |
| `/api/projects` | Projects, members, roles, join requests |
| `/api/assignments` | Assignments; TSR listing/editing under assignment scope (`class_id` query on list) |
| `/api/tsrs` | Submit a TSR |
| `/api/staffing` | Interest forms, instructor preference views, assign / unassign / auto-assign |
| `/api/messages` | Direct and team messaging: inbox, send message, conversation messages, mark read |

This table covers the oldest prefixes. AGENTS.md, "API surface", lists all of them, and each feature's
`url.py` is the source of truth.

## Testing

```bash
cd backend
pip install -r requirements-dev.txt
ruff format . && ruff check .     # lint gate (CI runs `ruff format --check`)
python -m pytest                  # fast; no network, no real Supabase project
```

`tests/conftest.py` stubs the environment and mints HS256 JWTs for route tests.
`tests/fake_supabase.py` is an in-memory PostgREST double (filters, embeds declared with
`relations=`, bulk writes, RPCs) that counts round trips, so data-heavy functions pin a budget:

```python
fake = FakeSupabase(
    relations={("projects", "classes"): ("class_id", "id", False)},
    projects=[...],
    classes=[...],
)
monkeypatch.setattr("app.core.db.service_client", fake, raising=False)
result = controller.some_read(...)
assert fake.executes <= 3
```

Where a test goes, so the suite stays one assertion per fact:

- **One test per call.** What a function returns and what it costs share an arrange and an act,
  so they are one test (`assert out == EXPECTED` and `assert fake.executes <= n`), not a
  `_shape` test and a `_budget` test. Inputs that differ only in data are `parametrize` cases.
- **Who is refused, and how,** lives in `tests/test_authz_status_policy.py` (every module),
  `tests/test_classes_authz.py` (every class route) and `tests/test_scrum_authz.py` (the scrum
  board's member/staff/outsider matrix): status, message, and that nothing was
  written. Do not re-assert a 403 or 404 next to the feature's other tests.
- **What every route guarantees** lives in `tests/test_api_surface.py`: it walks every
  registered route, so a new route is covered by "needs a signed-in user" without a new test.
  A route that is meant to be public has to be added to its `PUBLIC` list.
- **Do not test the framework or a mock:** a controller patched to raise a 403 "answers 403", a
  required query parameter "answers 422", a mocked delete "is idempotent".
- Files are named for the unit under test (`test_<module>_<topic>.py`), never for the ticket,
  review or version that produced the tests.

Coverage is a gate. `.coveragerc` sets branch coverage over `app/` and a `fail_under` threshold
that CI enforces; raise it as coverage grows (94% on 2026-12-26), never lower it. Before removing
or merging tests, check nothing was lost:

```bash
python -m pytest --cov --cov-report=term-missing:skip-covered
```

## Style Guide

See [STYLE_GUIDE.md](STYLE_GUIDE.md) for conventions on module structure, naming, auth, error handling, and adding new features.
