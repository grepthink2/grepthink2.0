# Email confirmation for password sign-up

Agreed 2026-12-15.

## Goal

Email confirmation can be switched on in Supabase Auth without breaking password sign-up. A new
account waits on a "check your email" screen, the link works on any device, and opening it lands
the person on the same profile step and with the same profile row as a sign-up does today. Once
this is live, the maintainer turns confirmation on, on DEV and then on PROD, so a password
sign-up proves the person owns the address.

## Context

- Confirmation is off on DEV and PROD today (`mailer_autoconfirm` is true on both; read
  2026-12-15). `DEPLOY.md` says it must stay on, and `AUTH.md` names the risk: a password
  sign-up can claim an address its owner has never seen, which becomes their `profiles.email`,
  their `edu_email` when it is a school address, and their roster match.
- `SignUp.tsx` calls `supabase.auth.signUp` without `emailRedirectTo`, then needs a session: with
  confirmation on it gets none and shows "Failed to retrieve auth token". `SignUpOrchestrator.tsx`
  then moves to the details step (`AccountDetails`), which needs a session too.
- The profile row exists before confirmation: the `handle_new_user` trigger inserts
  `(id, email, role)` from the sign-up metadata. It sets no `edu_email`. Only
  `POST /api/create-user` writes `edu_email` from a school login email, through
  `_backfill_edu_email` when the row already exists, and then answers 409.
- `CompleteProfile.tsx` already collects the name, and a roster school email for students, when a
  confirmed account arrives without a name. `AuthCallback.tsx` sends such accounts there after
  `SIGNED_IN` or `USER_UPDATED`, but never calls create-user.
- `AuthConfirm.tsx` verifies `token_hash` links with `verifyOtp` (any browser) and goes to `next`,
  defaulting to `/reset-password` for every type but `email_change`. Its error buttons offer only
  a new reset link.
- The committed template `supabase/email-templates/confirm-signup.html` is rendered by
  `backend/app/emails/previews.py` with the link
  `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email&next=/app/home`. That
  `next` skips the profile step. The maintainer pastes these files into each dashboard. DEV's
  dashboard still has Supabase's default `{{ .ConfirmationURL }}` (a PKCE link that works only in
  the browser that signed up); PROD's was not read.
- DEV sends auth email through custom SMTP with a limit of 30 an hour across all auth emails;
  PROD's limit was not read. Both require passwords of 6 characters; `SignUp.tsx` asks 8.

## Acceptance criteria

1. WHEN `signUp` returns a user and no session THE SYSTEM SHALL replace the form with the "check
   your email" panel (see Approach), call neither create-user nor the details step, and show no
   error. IF the returned user has no identities (the address already has an account) THEN THE
   SYSTEM SHALL show the same panel. Check: SignUp tests with `signUp` mocked to return
   `{ user, session: null }` and `{ user: { identities: [] }, session: null }`.
2. WHEN `signUp` returns a session (confirmation off) THE SYSTEM SHALL behave as today:
   create-user, then the details step. Check: the existing SignUp tests pass, plus one that
   asserts this path.
3. THE SYSTEM SHALL pass `emailRedirectTo: ${window.location.origin}/auth/callback?source=signup`
   to `signUp` and to the resend call (`supabase.auth.resend({ type: 'signup', email, options })`).
   WHEN Resend is pressed THE SYSTEM SHALL disable it for 60 seconds, showing the seconds left,
   and IF the resend fails THEN show its error in the panel. Check: SignUp tests with fake timers
   assert the arguments, the countdown and the error.
4. WHEN a link opens `/auth/confirm` with `type` `email` or `signup` and `verifyOtp` succeeds THE
   SYSTEM SHALL run the post-confirmation routing: call create-user with the token's email and
   the role from the user's metadata, treat a 409 as done, then go to `/complete-profile` if the
   first or last name is empty, else to the saved return path or `/app/home`. `next` is not
   followed for these types. IF `verifyOtp` fails for these types THEN THE SYSTEM SHALL say the
   link is invalid or expired and offer "Log in" and "Sign up again", not a reset link. Recovery
   and `email_change` links behave as today. Check: AuthConfirm tests for each type and for the
   error.
5. WHEN `AuthCallback` receives a session from a confirmation link (`source=signup`, the default
   `{{ .ConfirmationURL }}` template) THE SYSTEM SHALL run the same routing as in 4, from one
   shared helper. A Google sign-in routes as today. Check: AuthCallback tests, including one that
   asserts create-user is called for a password sign-up's confirmation.
6. WHEN a person with a school login email confirms THE SYSTEM SHALL set their `edu_email`
   through create-user's backfill. Check: a backend test that `create_user` on an existing row
   with a role and a school email backfills `edu_email` and answers 409.
7. THE SYSTEM SHALL render `confirm-signup.html` with the link
   `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email` (no `next`), and the
   committed file matches the renderer. Check: the previews tests, and re-running the render
   command.
8. `AUTH.md` and `DEPLOY.md` say that confirmation is on, which template each dashboard needs,
   the order to switch it on (below), and that the 6-character server minimum differs from
   SignUp's 8. Every other mention of confirmation in both files agrees with them. Check: a
   reviewer reads both against the code.
9. Everything that worked still works, and no coverage threshold goes down. Check: the backend
   and frontend gates in `AGENTS.md`, "Before you commit".
10. Confirmation is on and works on DEV and PROD. Check (manual): the maintainer, in this order.
    Before merge, on DEV: paste the re-rendered `confirm-signup.html` into "Confirm signup", set
    the auth email limit, turn confirmation on, then sign up with a fresh address, open the link
    in a different browser, and finish on `/complete-profile`; repeat with a school address and
    see the school email filled in. After the release is live on PROD: check that no PROD account
    has an unconfirmed email, paste the template, set the limit, turn confirmation on, and do one
    real sign-up.

## Constraints

- No SQL, no new route, and no change to the backend's authorization or to `create_user`'s
  behaviour; the backend change is the template renderer and, if missing, the test in 6.
- The work contacts no Supabase project and changes no dashboard setting. Criterion 10 is the
  maintainer's.
- Google sign-in, password reset and login-email change keep their current behaviour.
- The password policy does not change here.
- The new panel uses the kit's `Button` and `Alert` from `frontend/src/components/`; the rest of
  the sign-up page is not ported to the kit in this change.
- One pull request into `beta`; never merge.

## Approach

The panel takes the place of the sign-up form inside the same card, in the auth pages' existing
style (`SignUp.tsx`'s container and `AuthConfirm.tsx`'s card):

```text
  Check your email

  We sent a link to sam.rivera@ucsc.edu. Open it on any device to finish
  creating your account.

  [ Resend the link ]          (disabled: "Resend in 42 s")
  Wrong address? Start over     Back to login
```

"Start over" returns to an empty form. One helper, used by `AuthConfirm` and `AuthCallback`, does
the post-confirmation routing in 4. The confirm template uses a `token_hash` link, so the link
works on any device; `emailRedirectTo` covers a dashboard still on the default template.

Switching on, for `AUTH.md` and `DEPLOY.md`: DEV first, then PROD after the release that carries
this is live there; paste the template before turning confirmation on; set the auth email limit
before the start of term.

## Decisions

- Turn email confirmation on, because with it off a password sign-up can claim any address as
  its login and school email. (maintainer, 2026-12-15)
- Confirmation links use `token_hash` and `/auth/confirm`, as reset and email change can, because
  a PKCE link fails in any browser but the one that signed up.
- The confirmed account calls create-user, as SignUp does today, because the sign-up trigger sets
  no `edu_email` and create-user already backfills it; no backend change.
- An address that already has an account gets the same panel, because Supabase returns no error
  and sends nothing in that case, and a different message would tell anyone the address is taken.
- The panel's copy and layout are as drawn above.

## Open questions

- (Non-blocking) What auth email limit should each project have? DEV's is 30 an hour for every
  auth email together, and a class signing up at once needs more. Suggested: 300 an hour on PROD,
  within what the SMTP provider allows. The maintainer decides, when switching confirmation on.
