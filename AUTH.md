# Authentication & Authorization

This document describes the auth architecture shipped in the 7-phase
refactor on the `pranay-kt` branch. It is aimed at engineers who need to
understand *why* the code looks the way it does, not just what it does —
so it leans heavier on rationale than on boilerplate.

Everything here replaces the older cookie-storage + per-view guard
design. If you find a view that does not match this document (open-coded
`if not payload:` checks, cookie storage, etc.), that is a bug — see the
phase commits below for how it was meant to be wired.

---

## Table of contents

1. [Goals](#goals)
2. [Frontend: PKCE + localStorage](#frontend-pkce--localstorage)
3. [Google OAuth first-login routing (`/select`)](#google-oauth-first-login-routing-select)
4. [Backend: dependency layering](#backend-dependency-layering)
5. [Role source-of-truth: DB, not JWT](#role-source-of-truth-db-not-jwt)
6. [`/api/create-user` and privilege escalation](#apicreate-user-and-privilege-escalation)
7. [CORS allowlist](#cors-allowlist)
8. [Security headers middleware](#security-headers-middleware)
9. [Automated tests](#automated-tests)
10. [Environment variables](#environment-variables)
11. [Phase commit map](#phase-commit-map)
12. [Open items](#open-items)

---

## Goals

The old auth path had three properties we wanted to eliminate:

1. **Silent bypass risk.** `verify_supabase_token` returned `None` on a
   missing header, so every view had to remember to guard with
   `if not payload: raise HTTPException(401)`. A single missed guard
   silently let unauthenticated traffic reach business logic.
2. **Role-in-body trust.** The old `/api/create-user` accepted a
   `userType` field and upserted on the user id. An already-authenticated
   student could re-POST as `'instructor'` and escalate — the token/body
   id match still held because they were targeting themselves.
3. **Wide-open CORS.** `allow_origins=["*"]` combined with
   `allow_credentials=True` is silently rejected by browsers, so CORS
   "worked" in unauthenticated dev but broke in authenticated prod.

The refactor addresses all three, adds security headers and an automated
test suite, and standardises the frontend session lifecycle.

---

## Frontend: PKCE + localStorage

**File:** `frontend/src/lib/supabaseClient.ts`

```ts
export const supabase = createClient(url, anon, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    // detectSessionInUrl: left at the SDK default (true); see below
    flowType: 'pkce',
    storage: window.localStorage,
  },
});
```

- **PKCE** (Proof Key for Code Exchange) is the OAuth flow for public
  clients. It adds a per-request `code_verifier` that only the browser
  tab that started the flow knows, which defeats auth-code interception.
- **localStorage** is the Supabase default. It's visible to any script
  that runs on our origin, and the frontend ships no Content-Security-Policy
  today (Vercel serves it without one; `frontend/nginx.conf` is only the
  Docker fallback), so keeping third-party scripts out of the bundle is
  what protects it. A CSP via `vercel.json` headers is an open item. A
  previous iteration used a custom `cookieStorage`
  adapter stuffed into a single `__Host-session` cookie; it had two
  unfixable bugs (sessions >4KB silently dropped, and
  `__Host-`/`Secure` attributes behave inconsistently on `http://localhost`),
  so it was removed. See the history block at the top of
  `supabaseClient.ts`. If we ever adopt a real backend-for-frontend
  pattern we'll reintroduce cookie-based storage via HttpOnly
  server-set cookies.
- **`detectSessionInUrl`** stays at the SDK default (`true`): when
  `/auth/callback` loads, the SDK exchanges the `?code=` itself and
  `AuthCallback.tsx` waits for the `SIGNED_IN` event before it routes
  first-time OAuth users to the role-selection page
  (`frontend/src/lib/supabaseClient.ts`, `AuthCallback.tsx`).

### Session lifecycle

`frontend/src/lib/auth.tsx` owns the `AuthProvider`. The only source of
truth for session state is `supabase.auth.onAuthStateChange`:

```
INITIAL_SESSION  — first load, session restored from localStorage
SIGNED_IN        — successful sign-in
SIGNED_OUT       — explicit signOut() or token invalidated
TOKEN_REFRESHED  — silent refresh produced a new access token
USER_UPDATED     — email/password/metadata updated
```

Because localStorage is shared across tabs of the same origin, these
events propagate cross-tab for free: signing out in tab A triggers
`SIGNED_OUT` in tab B on the next render tick, which clears `session`
and bumps `ProtectedRoute` to `/login`. No `BroadcastChannel` needed.

`getToken()` on the context reaches for the cached session first, then
falls back to `supabase.auth.refreshSession()` once before returning
`null`. This closes the "user is truthy but access token is null" race
where the access token expired between renders but the SDK hadn't yet
issued a silent refresh.

---

## Google OAuth first-login routing (`/select`)

**Files:** `frontend/src/features/auth/pages/AuthCallback.tsx`,
`frontend/src/features/auth/pages/RoleSelection.tsx`,
`frontend/src/features/auth/components/SignUp.tsx`

Google sign-in has no `userType` input — we can't ask Google whether
this is a student or an instructor. The flow is:

1. `SignUp.tsx` kicks off OAuth with
   `redirectTo: ${origin}/auth/callback`.
2. Google redirects back with `?code=...`.
3. The SDK exchanges the code itself (`detectSessionInUrl` is on) and
   `AuthCallback.tsx` waits for the `SIGNED_IN` event.
4. It then calls `api.loginCheck()`. `loginCheck` returns `role: null`
   when the profile has no role yet. The `handle_new_user` trigger creates
   the `profiles` row at signup with the role from the signup form's
   metadata; a Google signup carries none, so its role stays `NULL`
   (`2026-09-21_role_chosen_by_its_owner.sql` — before it,
   `profiles_role_sanitizer` turned that `NULL` into `'student'`, which made
   this chooser unreachable after Google sign-in). On PROD that migration is
   still pending (its header's `Applied:` line), so a Google signup there still
   lands as a student.
5. If `role` is null → navigate to `/select` (or, when the flow started from
   the login page, back to `/login` with "please sign up first"). If non-null
   → navigate to `/app/home`.
6. `RoleSelection.tsx` shows the student/instructor chooser, then POSTs
   to `/api/create-user` with the chosen `userType`. The endpoint writes the
   role once (`UPDATE … WHERE role IS NULL`), the page calls
   `refreshRole()` on the auth provider, and the user goes on to
   `/complete-profile` for their name (and a student's roster email).

`ProtectedRoute` enforces the same thing from the other side: a signed-in
user whose profile answered with no role (`needsRole`) is redirected to
`/select`, because every role-gated endpoint would refuse them in the app.
A profile that merely could not be fetched never counts as role-less.

`RoleSelection.tsx` also runs `loginCheck()` on mount and redirects
users who already have a role, which guards against:

- A user who manually navigates to `/select` after signup.
- The race where `AuthCallback` has exchanged the code but the user
  hand-refreshes onto `/select` before `/app/home`.

Email/password signup goes through `SignUpOrchestrator.tsx` and posts
to the same `/api/create-user` endpoint — the role is collected up-front
in the form, so the `/select` detour is OAuth-only. With email confirmation
on, that post happens once the link is opened, not at the form: see
[Password sign-up and email confirmation](#password-sign-up-and-email-confirmation).

## Password sign-up and email confirmation

**Files:** `frontend/src/features/auth/components/SignUp.tsx`,
`frontend/src/features/auth/afterSignIn.ts`, `frontend/src/features/auth/pages/AuthConfirm.tsx`,
`frontend/src/features/auth/pages/AuthCallback.tsx`, `backend/app/emails/previews.py`

Supabase Auth's **Confirm email** setting is on, on DEV and PROD (`DEPLOY.md`, "Email
confirmation", has the templates and the order to switch it on). The flow:

1. `SignUp.tsx` calls `supabase.auth.signUp` with the role in the metadata and
   `emailRedirectTo: ${origin}/auth/callback?source=signup`. The `handle_new_user` trigger
   inserts the `profiles` row `(id, email, role)` at once; it sets no `edu_email` and no name.
2. With confirmation on, `signUp` returns a user and no session. The form gives way to "Check
   your email" (the address, Resend, Start over, Back to login); Resend calls
   `supabase.auth.resend({ type: 'signup', … })` with the same `emailRedirectTo` and waits 60
   seconds before it can be pressed again. An address that already has an account comes back
   the same way (a user with no identities, and Supabase sends nothing) and gets the same panel,
   so the form never says whether an address is taken.
3. The committed "Confirm signup" template links to
   `/auth/confirm?token_hash=…&type=email`. `AuthConfirm.tsx` verifies it with `verifyOtp`,
   which works in any browser, and for `type` `email` or `signup` ignores `next` and runs
   `pathAfterConfirmedSignUp` (`afterSignIn.ts`): `POST /api/create-user` with the token's email
   and the metadata's role (a 409 is the usual answer, since the trigger made the row; for a
   school login email create-user backfills `edu_email` before answering it), then
   `/complete-profile` while the first or last name is empty, else the remembered return path
   or `/app/home`. A refused link says it is invalid or expired and offers Log in and Sign up
   again.
4. A dashboard still on Supabase's default `{{ .ConfirmationURL }}` sends a PKCE link that
   lands on `/auth/callback?source=signup` in the browser that signed up. `AuthCallback.tsx`
   runs the same helper for a session whose provider is `email`; a Google sign-up, provider
   `google`, routes as above.

With confirmation off, `signUp` returns a session and SignUp posts create-user itself and moves
to the details step, as it always has. Supabase's minimum password length is 6 on both projects;
SignUp asks for 8.

---

## Backend: dependency layering

**File:** `backend/app/dependencies.py`

The backend uses three stacked FastAPI dependencies instead of one:

```
verify_supabase_token   → parses & cryptographically verifies the JWT;
                          raises 401 on missing/malformed/invalid.
                          Returns the decoded payload dict.

require_user_payload    → thin pass-through that yields the full payload.
                          Use when a view needs claims beyond `sub`.

require_user            → extracts the `sub` claim. Use when a view only
                          needs the user id. This is the common case.

require_instructor      → builds on require_user, then looks up the role
                          in the `profiles` table. Raises 403 if the
                          caller is not an instructor. Returns user_id.
                          Used only by `POST /api/classes`: a class's own
                          endpoints check that the caller created the class.
```

### Why layered?

Before the refactor, `verify_supabase_token` returned `None` on a
missing header. This meant every view had to remember:

```python
# OLD — error-prone
def list_projects(payload: dict = Depends(verify_supabase_token)):
    if not payload:
        raise HTTPException(status_code=401, detail="Unauthorized")
    user_id = payload.get("sub")
    ...
```

~40 views had that guard, and a single missed one would silently let
unauthenticated traffic through. The new shape is:

```python
# NEW — authenticated by default
def list_projects(user_id: str = Depends(require_user)):
    ...
```

A view without `Depends(require_user)` (or another dependency built on
`verify_supabase_token`) is a public route, and neither Python nor FastAPI
objects. The guard is a test:
`test_every_operation_outside_the_public_list_needs_a_signed_in_user` in
`backend/tests/test_api_surface.py` calls every registered route with no token
and fails on any that does not answer 401. A route that is public on purpose
(`/health`, `GET /api/calendar/{token}.ics`) is added to that file's `PUBLIC` set.

### JWT verification internals

`verify_supabase_token` handles both HS256 (symmetric, shared secret)
and RS256/ES256 (asymmetric, fetched via JWKS). The JWKS client is
initialised lazily once per process and points at
`{SUPABASE_URL}/auth/v1/.well-known/jwks.json`, sending the anon key as
`apikey` (the old `/auth/v1/keys` path 404s). If the JWKS lookup fails *and*
`SUPABASE_JWK_JSON` is set (a static inline JWK for air-gapped envs),
it falls back to that. HS256 requires `SUPABASE_JWT_SECRET` to be set.

`options={"verify_aud": False}` is intentional: Supabase issues tokens
with `aud: "authenticated"` for every authenticated user, which is not
useful as a discriminator. We verify the signature and the `exp` claim
and derive authorisation from `sub` + the `profiles.role` lookup.

---

## Role source-of-truth: DB, not JWT

`require_instructor` reads the role from `profiles.role`
(`app.auth.controller.get_user_role`), never from `user_metadata.role` on
the JWT. This is deliberate:

- **Role changes don't invalidate tokens.** If we ever demote an
  instructor, their existing access token would keep claiming
  `role: instructor` for up to an hour until the next refresh.
  Trusting the JWT would give them an hour of lingering elevated
  access.
- **JWT user_metadata is mutable by the user.** Any signed-in user can
  rewrite their own `user_metadata` with `supabase.auth.updateUser({ data })`
  and the public anon key. The `profiles` table is server-managed.

`get_user_role` keeps a per-process cache (`_ROLE_CACHE_TTL_SECONDS`, 60 s).
Only a chosen role is cached: no profile row, or a row with no role yet, is
read again on every request, and a failed read raises rather than being
cached. `/api/create-user` drops the cached entry whenever it writes a role.
A maintainer's flip in SQL clears no cache, so for up to 60 s an instance
that cached the old role keeps serving it: a demoted instructor can still
pass `require_instructor` there for that long. Each process has its own
cache, so instances do not share it.

`require_instructor` uses a lazy import of
`app.auth.controller.get_user_role` to avoid a circular import between
`app.dependencies` and the controller (which imports the database
client which imports config which ... etc.).

---

## `/api/create-user` and privilege escalation

**File:** `backend/app/auth/views.py`

### The bug (pre-refactor)

The old endpoint was a single `upsert` keyed on the user id:

```python
# OLD — vulnerable
supabase.table('profiles').upsert(
    {"id": user_id, "email": email, "role": user_type},
    on_conflict='id',
).execute()
```

An already-authenticated student could POST to `/api/create-user` with
`{ userId: their_own_sub, userType: 'instructor' }`. The token/body
user id match check passed (they were targeting themselves) and the
upsert overwrote their existing `role: student` profile row.

### The fix

1. **The role is written once.** The endpoint does a `select` first. A
   profile with a role answers `409 Conflict`; a profile whose role is still
   empty (a Google signup that has not chosen yet) gets the requested role
   through an update conditional on `role IS NULL`, so two racing requests
   cannot both land. No profile at all: insert.
2. **`userType` whitelist.** Validated server-side against
   `{'student', 'instructor'}` — we don't just echo the body field.
3. **Token/body id match.** Preserved from the old code.
4. **The email is the token's.** `profiles.email` and, for a school email
   (`.edu` or an institution's `email_domains`), `profiles.edu_email` are the
   two columns a roster row is matched by. They
   used to be copied from the request body, so any signed-in user could claim
   a classmate's address (and with it their roster row) by POSTing it. The
   endpoint now takes the address from the verified token's `email` claim and
   answers 403 when the body disagrees or the token carries none.
5. **Frontend re-entry guard.** `RoleSelection.tsx` calls `loginCheck()`
   on mount and redirects users who already have a role, so the
   endpoint is never called twice from the happy path.

**One exception: the 60-second correction.** When the existing row says
`student`, the request asks for `instructor`, the row was created less than
60 seconds ago, and the token's `user_metadata.role` is `instructor`,
`create_user` (`backend/app/auth/views.py`) updates the role to `instructor`
instead of answering 409. It exists for a `handle_new_user` trigger that
wrote `student` at signup whatever role the form sent (the one before
`2026-06/2026-06-21_fix_instructor_role_trigger.sql`); the trigger PROD ran
when last checked (2026-10-11, per the header below) still falls back to
`student` when the metadata has no valid role. It grants nothing a new
account could not choose anyway: the instructor role is self-service at
signup, and `user_metadata` is the user's own to set. It can be deleted once
`2026-09/2026-09-21_role_chosen_by_its_owner.sql` is on PROD (its header's
`Applied:` line says it is still pending there): from then on the trigger
stores the form's role, or `NULL`, and never a `student` default.

Outside that window a student cannot become an instructor through
`/api/create-user`: the request answers 409. Role changes are a maintainer
step (see Open items).

---

## CORS allowlist

**File:** `backend/app/config.py` (`_parse_origins`, `CORS_ORIGINS`)

```python
def _parse_origins(raw: str | None) -> list[str]:
    if not raw:
        return []
    origins = [o.strip() for o in raw.split(",") if o.strip()]
    if "*" in origins:
        raise ValueError(
            "CORS_ORIGINS cannot contain '*' when credentials are allowed."
        )
    return origins
```

- `CORS_ORIGINS` is a comma-separated env var. The parser rejects `*`
  at load time, so a misconfigured prod env fails loudly on startup
  instead of silently breaking in the browser.
- If `CORS_ORIGINS` is unset or blank the backend falls back to a dev
  allowlist covering `http://localhost:5173`, `http://127.0.0.1:5173`, and
  the `:3000` variants, in every environment, and nothing raises: the list
  is never empty, so the empty-list check in `settings.validate()` cannot
  fire. A Vercel deployment without `CORS_ORIGINS` starts normally and then
  fails CORS on every browser call until the variable is set and the
  project redeployed.
- `CORS_METHODS` is the explicit list
  `[GET, POST, PATCH, PUT, DELETE, OPTIONS]` and `CORS_HEADERS` is
  narrowed to `[Authorization, Content-Type, Accept]`.

### Why not wildcard?

Because `allow_credentials=True` and `allow_origins=["*"]` are mutually
exclusive in the Fetch spec: the browser refuses preflight with that
combination. So the "wildcard CORS" we shipped before was actually
silently broken for any authenticated request — tests passed because
they hit unauthenticated endpoints, and authenticated calls failed in
a way that was easy to misattribute to token handling.

---

## Security headers middleware

**File:** `backend/app/middleware/security.py`

`SecurityHeadersMiddleware` adds the following to every response:

| Header | Value |
|---|---|
| `Strict-Transport-Security` | `max-age=31536000; includeSubDomains` |
| `X-Content-Type-Options` | `nosniff` |
| `X-Frame-Options` | `DENY` |
| `Referrer-Policy` | `no-referrer` |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=(), payment=()` |
| `Content-Security-Policy` | `default-src 'none'; frame-ancestors 'none'` |

These don't do much for JSON payloads on their own, but they matter if
the API is ever served from the same origin as the SPA (e.g. behind
nginx) because they also apply to error pages the API itself renders
and to any HTML surface (docs, `/redoc`) the host exposes. The CSP here
is intentionally minimal and covers the API host only; the frontend has
no CSP of its own yet (see localStorage above). Do **not** relax this CSP
to allow scripts; the FastAPI host
should never serve executable JS.

### Middleware order

Starlette runs middleware in **reverse registration order** — the last
`add_middleware` call is the outermost. In `backend/app/main.py` the order is:

```python
app.add_middleware(CORSMiddleware, ...)        # registered first: innermost
app.add_middleware(SecurityHeadersMiddleware)
app.add_middleware(SlowAPIMiddleware)
app.add_middleware(SentryFlushMiddleware)      # only with SENTRY_DSN; outermost
```

So a preflight `OPTIONS` passes through the Sentry flush, rate-limit and
security-header layers before CORS answers it, and the security headers
are added to CORS's responses on the way out. Whether CORS should move
outermost, so preflights skip the other layers, is an open code question;
this paragraph describes what ships.

---

## Automated tests

> ⚠️ **Scheduled for removal** (proposed 2026-10-17 in the docs-cleanup PR): it describes the April 2026 test layout (an `/api/test-auth` probe, `TestCorsAllowlist`, test dependencies in `requirements.txt`), none of which is current. `backend/README.md`, "Testing", is the maintained description. Say so on that PR if anything here is still needed.

**Files:** `backend/pytest.ini`, `backend/tests/conftest.py`,
`backend/tests/test_auth_dependencies.py`

Before the refactor the backend had zero tests. Phase 6 added 17 cases
covering the pieces most likely to regress silently:

- `TestRequireUser` — missing header, malformed header, bearer with no
  token, bad signature, expired `exp`, valid token. Uses the real
  `/api/test-auth` view as the probe so the dependency → view → response
  wiring is exercised end-to-end, not just the dependency in isolation.
- `TestRequireInstructor` — instructor → 200, student → 403,
  `None` role → 403. Mocks `app.auth.controller.get_user_role` so the
  test doesn't need a live `profiles` table.
- `TestCorsAllowlist` — preflight from `http://localhost:5173` is
  allowed; preflight from `http://evil.example.com` does not get an
  `Access-Control-Allow-Origin` header.
- `TestSecurityHeaders` — parametrised over all six headers, asserts
  each one on a `GET /health` response.

### Running

```bash
cd backend
source .venv/bin/activate
pytest
```

`conftest.py` sets `SUPABASE_URL`, `SUPABASE_KEY`, `SUPABASE_JWT_SECRET`,
and `CORS_ORIGINS` *before* importing the app, so tests never hit a
real Supabase project. Valid tokens are minted with `make_token(sub)`
which hand-signs an HS256 JWT using the test secret. Invalid tokens
use `make_token(..., secret='wrong-secret')` or
`make_token(..., expired=True)`.

Test-only dependencies (`pytest`, `pytest-cov`, and `httpx2`, the
transport FastAPI's `TestClient` uses) are listed in
`backend/requirements-dev.txt`, which installs `requirements.txt` first.

---

## Environment variables

The backend's and the frontend's variables, auth's among them, are listed
in one place: `DEPLOY.md`, "Environment variables" (and, with comments,
`.env.example` at the repo root).

---

## Phase commit map

> ⚠️ **Scheduled for removal** (proposed 2026-10-17 in the docs-cleanup PR): a record of the April 2026 refactor's commits; git history holds it. Say so on that PR if anything here is still needed.

| Phase | Commit | What it did |
|---|---|---|
| 1 | `83361d5` | PKCE flow, localStorage storage, `/auth/callback` race fix |
| 2 | `4275c47` | `require_user` / `require_instructor` dependencies; removed ~40 `if not payload` guards |
| 3 | `42463c1` | Google first-login routes through `/select`; `/api/create-user` is INSERT-only; `userType` whitelist; `RoleSelection.tsx` re-entry guard |
| 4 | `f950ed4` | `CORS_ORIGINS` allowlist with `*` rejection; `SecurityHeadersMiddleware` |
| 5 | `bfaa6c5` | `onAuthStateChange` dev-only logging; removed cookieStorage-era `signOut` workaround on Login; documented cross-tab propagation |
| 6 | `ebc280c` | `pytest` + 17-case auth dependency / CORS / headers test suite |
| 7 | (this commit) | `AUTH.md` + `CODE_REVIEW.md` status updates |

---

## The roster school email is proven, never typed in

`profiles.edu_email` wins over the login email when a roster is matched to
accounts, so whoever holds an address there owns that student's roster row.
It is written in exactly two places:

- `/api/create-user`, from the **token's** email when that is a school email
  (`.edu` or an institution's `email_domains`);
- `POST /api/profiles/verify-edu-email`, after a 6-digit code emailed to the
  address comes back.

`PATCH /api/profiles/me` refuses to set it (400) and can only clear it. The
code flow (`app/profiles/controller.py`): one pending row per user in
`edu_email_verifications` (a module-level dict cannot work on serverless),
only `sha256(user_id:edu_email:code)` is stored, codes expire after ten
minutes, a new one can be requested once a minute, and five wrong guesses
delete the code. Each guess claims its attempt with an update conditional on
the count it read **before** the code is compared, so parallel guesses cannot
share an attempt. With no email provider configured a deployment answers 503; a
developer machine logs the code instead (never returns it) so the flow stays testable.
If the provider refuses or fails the send, the pending code is forgotten (so the
once-a-minute limit does not lock the user out) and the answer is 502.

Still trusting: a school **login** email — `.edu` or an institution's
`email_domains` — is only as verified as Supabase's email confirmation makes
it. Adding a domain to `institutions.email_domains` widens that trust with no
code review, since it is a maintainer data change, not a deploy. Confirmation is
on, on DEV and PROD ([Password sign-up and email confirmation](#password-sign-up-and-email-confirmation));
it is a dashboard setting, not code, and if it is ever switched off a password
signup can name an address its owner has never seen, which becomes their
`profiles.email`, their `edu_email` and their roster match.

## Changing the login email

**Files:** `frontend/src/features/app/components/Settings/ChangeEmailModal.tsx`,
`frontend/src/features/auth/pages/AuthConfirm.tsx`, `backend/app/profiles/views.py`

The login email is Supabase Auth's. Settings → Profile → **Change** calls
`supabase.auth.updateUser({ email })` after `/api/check-email` says the address is
free; Supabase emails the new address a confirmation link (its "Change Email
Address" template) and applies the change only when the link is opened. With
"Secure email change" on (the default) the current address gets a link too and
both must be opened; the modal's copy says so. The link lands on
`/auth/callback?source=email-change` (the default template, PKCE `code`, same
browser only) or on `/auth/confirm?token_hash=…&type=email_change` (a
`token_hash` template, any browser), and both end at `/app/home`.

`profiles.email` is never written from a request body. It mirrors the token:
`create_user` writes it once, and `GET /api/profiles/me` rewrites it when the
verified token's `email` claim differs (lower-cased), so the row heals on the first
profile read after the change, on whichever device opened the link. `edu_email` is
untouched; it is proven separately. Design notes:
`docs/superpowers/specs/2026-10-05-login-email-change-design.md`.

## The browser has no table access

All table access goes through the backend's service-role client. The browser
uses Supabase for Auth, Storage and Realtime only, and
`2026-09-21_lock_down_direct_table_access.sql` makes the database agree:
`anon` holds nothing in `public`, `authenticated` holds `SELECT` on the tables
Realtime delivers from (`messages`, `notifications`, `conversations`,
`conversation_participants`) and nothing else, and tables created later start
with no client privileges. Before it, Supabase's default `GRANT ALL` plus four
early write policies let any signed-in user set their own
`profiles.role = 'instructor'` with the public anon key, and create classes or
projects directly. To let the browser read another table, add a `SELECT`
policy scoped by `auth.uid()` **and** `GRANT SELECT … TO authenticated`.

## Join codes

`POST /api/classes/join` normalises the code (trim, upper case), requires it to
be eight characters from the generator's alphabet (`app/utils/generators.py`),
and matches it with `eq`. It used to be an `ilike`, which made `%` a "code"
that joined the first class PostgREST returned, and `Q%` a way to aim.
`classes_course_code_upper_uq` keeps codes unique whatever their case.

## Open items

These are documented as known gaps so no one re-discovers them:

- **Authorization is in Python, by design.** Controllers reach tables with
  the service-role client and check membership or ownership themselves
  (`app.core.authz`). RLS is on for every table as default-deny defence in
  depth, and the browser roles hold almost no table grants ([The browser has
  no table access](#the-browser-has-no-table-access)). Moving authorization
  into RLS through per-request JWT clients was considered and declined
  (CODE_REVIEW.md #4, `docs/agents/backend.md`).
- **No `@ucsc.edu` restriction.** Any Google or email account can sign up;
  nothing in the code or the database checks the domain (left as it is on
  purpose, 2026-09-21). Enforcing it belongs in a Supabase
  "before user created" auth hook, with `hd` on the Google button as a hint.
- **The instructor role is self-service.** Anyone can pick it at signup.
- **Role changes are a maintainer step.** `/api/create-user` writes the role once (apart
  from the 60-second correction in [`/api/create-user` and privilege
  escalation](#apicreate-user-and-privilege-escalation)); a
  maintainer flips `student → instructor` with the SQL in `supabase/README.md`
  ("Letting an existing account create classes"). The account role only gates
  class creation, so the flip changes nothing else.
