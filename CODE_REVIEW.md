# Code Review: GrepThink 2.0

> **Historical (April 2026).** Code comments cite these items by number (`CODE_REVIEW.md #n`), so the
> numbering stays. Treat the file as a record, not a to-do list. Each item that code or a migration
> cites (#2, #3, #4, #9, #10, #17, #20) keeps its April text under a **Now** line that says where it
> stands today (December 2026). Every other item is cut to its heading and its mark; git history
> holds the original text. Line numbers in the April text predate the September 2026 refactor.

> **Status legend:**
> ✅ = fixed
> 🟡 = partly addressed
> ⬜ = open
> ➖ = declined: the code stays as it is on purpose

---

## Critical

### 1. `print()` used for all error logging  ✅

---

### 2. Wide-open CORS with credentials  ✅

**Now:** fixed. `app/config.py` `_parse_origins` rejects `*` at load time; `backend/tests/test_api_surface.py`
checks that only allowlisted origins pass a preflight (`AUTH.md`, "CORS allowlist").

*(Fixed in Auth Phase 4 — commit f950ed4. `CORS_ORIGINS` is now parsed from the env var and rejects `*` at load time. Default dev allowlist is `localhost:5173`/`127.0.0.1:5173`/`localhost:3000`.)*

---

### 3. Auth middleware returns `None` instead of raising 401  ✅

**Now:** fixed. `verify_supabase_token` raises 401, views take `Depends(require_user)`, and
`backend/tests/test_api_surface.py` fails on any route outside its `PUBLIC` set that answers without a token.

*(Fixed in Auth Phase 2 — commit 4275c47. `verify_supabase_token` now raises 401 on missing/malformed headers. Two higher-level dependencies — `require_user` and `require_instructor` — replaced the `if not payload` boilerplate in all views. See `AUTH.md` §"Dependency layering".)*

---

### 4. Service role key bypasses Row Level Security on every query  ➖

**Now:** declined: authorization stays in Python (`docs/agents/backend.md`, "Authorization and data
safety"). Controllers use the service-role client and check access through `app.core.authz`; RLS is on
for every table as default-deny defence in depth, and the browser roles hold almost no table grants
(`AUTH.md`, "The browser has no table access"). Do not add RLS policies to move authorization into the
database.

```python
# Repeated in every controller function
client = service_client if service_client else supabase
```

The service role key has unrestricted access to all data, bypassing Supabase RLS policies. All authorization is hand-coded in Python controllers. A single missed check exposes data.

**Fix (April, declined):** Use authenticated per-request clients (pass the user's JWT to `create_client()`) so RLS policies enforce access control at the database level. Reserve the service role client for admin-only operations.

---

### 5. No input validation beyond Pydantic type checking  ✅

---

## High

### 6. Massive code duplication in join request handling  ✅

---

### 7. Test endpoint shipped in production  ✅

---

### 8. Bug: `instructor_add_member` updates the wrong user's role  ✅

---

### 9. `_is_admin` checks ownership of ANY project, not the specific one  ✅

**Now:** fixed. `_is_admin` is gone; project roles are read per project (`app.core.authz.get_project_role`,
`load_project`), always filtered by the project's id.

```python
# backend/app/projects/controller.py:39-44
enrollment_result = (
    client.table('project_members').select('user_id')
    .eq('user_id', str(user_id)).eq('role', "owner")
    .execute()
)
```

Missing `.eq('project_id', str(project_id))`. A user who owns Project A would be treated as admin of Project B.

**Fix:** Add `.eq('project_id', str(project_id))` to the query.

---

### 10. No atomic transactions  ⬜

**Now:** open. `accept_join_request` (`backend/app/projects/controller.py`) still makes several separate
writes; it recounts `num_members` from the saved rows, so the counter no longer drifts, but a failure
partway still leaves the earlier writes in place.

Operations like `accept_join_request` perform 3 separate DB calls: update request status, insert member, increment counter. If any call fails after the first succeeds, the database is left in an inconsistent state.

**Fix:** Use Supabase RPC functions or database triggers for multi-step operations. At minimum, wrap in try/except with compensating rollback logic.

---

## Medium

### 11. Commented-out code throughout frontend  ✅

---

### 12. `num_members` counter can drift out of sync  ✅

---

### 13. Hardcoded magic strings for roles  ✅

---

### 14. `handleSaveDraft` is a no-op  ✅

---

### 15. Debug `console.log` in production auth code  ✅

---

### 16. Inconsistent error return types in backend  ✅

---

### 17. Frontend sends `user_id` in request body redundantly  🟡

**Now:** the risk is gone: the accept and reject views pass the token's user id to the controller and
never read the body's. The web client (`frontend/src/lib/api/projects.ts`) still sends `user_id`, and
`AcceptJoinRequestRequest` still requires it.

```typescript
// frontend/src/lib/api.ts:231-248
acceptProjectJoinRequest: async (requestId: string) => {
    const { data: { user } } = await supabase.auth.getUser();  // redundant
    // ...
    body: JSON.stringify({ request_id: requestId, user_id: user.id }),
};
```

The backend already extracts the user from the JWT. Sending `user_id` in the body means a malicious client could impersonate another user if the backend trusts the body field over the token.

**Fix:** Remove `user_id` from the request body. The backend already has it from `payload.get('sub')`.

---

### 18. `instructor_remove_member` requires BOTH instructor AND owner role  ✅

---

## Low

### 19. Settings class reads env at class definition time  ⬜

---

### 20. Inconsistent table naming (`TSRs` vs lowercase)  ⬜

**Now:** open, and not a bug: the table is created as the quoted `"TSRs"` (`supabase/schema.sql`), and
the code names it that way. Renaming it would take a migration and every caller at once.

```python
# backend/app/tsr/controller.py:122
result = client.table('TSRs').insert(tsr_data).execute()
```

All other tables use lowercase (`projects`, `classes`, `profiles`). `TSRs` is capitalized. PostgreSQL folds unquoted identifiers to lowercase, so this only works if the table was created with quoted `"TSRs"`.

**Fix:** Standardize to lowercase `tsrs` for consistency.

---

### 21. No React error boundary  ✅

---

### 22. No API response caching  ⬜

---

### 23. Fragile env file resolution in Vite config  ➖

---

## Fixed during the auth refactor but not originally listed

### A1. `/api/create-user` privilege escalation  ✅

### A2. Security headers middleware  ✅

### A3. Automated test coverage  ✅
