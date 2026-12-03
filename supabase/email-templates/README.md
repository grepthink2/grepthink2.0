# Supabase Auth email templates

Generated from `backend/app/emails/templates/supabase_*.html` by
`python -m app.emails.previews --write` (run in `backend/`). Do not edit these files:
change the template and run the command again.

Supabase Auth sends these emails itself, from templates kept in each project's dashboard
(Authentication, then Email Templates). Paste each file's contents into the template named
below and set its subject, on DEV first: trigger each email and check it, then PROD.
Merging changes neither dashboard.

| File | Dashboard template | Subject | The button's link |
| --- | --- | --- | --- |
| `confirm-signup.html` | Confirm signup | Confirm your email | `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email&next=/app/home` |
| `reset-password.html` | Reset Password | Reset your password | `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery` |
| `change-email.html` | Change Email Address | Confirm your email change | `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email_change` |

Before pasting, compare each link with the one in the template you are replacing. These
are the `token_hash` links `/auth/confirm` verifies (`AuthConfirm.tsx`), which work in any
browser. If a dashboard template uses `{{ .ConfirmationURL }}` and you want to keep it,
change the link in `backend/app/emails/previews.py` and regenerate.

One template covers an email change at both addresses: under secure email change Supabase
sends it to the old address and the new one, and nothing tells the template which is
reading.

The mark is served from `https://www.grepthink2.com/email/mark@2x.png` (`frontend/public/email/`).
