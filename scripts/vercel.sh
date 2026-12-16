#!/usr/bin/env bash
# This project's Vercel CLI profile, the counterpart of scripts/supabase.sh. Run the CLI through
# this script, never as bare `vercel`, and never run `vercel login`:
#
#   scripts/vercel.sh token                      save a Vercel access token (once per machine)
#   scripts/vercel.sh frontend <vercel args>     the grepthink2-0-frontend project
#   scripts/vercel.sh backend  <vercel args>     the grepthink2-0-backend project
#
#   e.g. scripts/vercel.sh backend env ls production      which variables PROD has (names only)
#        scripts/vercel.sh backend logs <deployment-url>  a deployment's runtime logs
#        scripts/vercel.sh backend rollback               instant rollback to the previous deploy
#
# The token sits in .vercel/global/auth.json, the CLI's own credentials file, inside a global
# config directory that belongs to this repo (--global-config). The CLI never reads or writes
# your account-wide Vercel login, and the token never appears on a command line. Each project
# is linked in its own working directory (.vercel/frontend, .vercel/backend), so a command
# always reaches the project you named; file paths you pass are relative to that directory.
# Only these commands run: env ls, domains ls, ls, inspect, logs, rollback and --help; the rest
# (deploy, redeploy, promote, a bare path, env add or rm, domains add...) are refused, since PROD
# deploys by merging to main. rollback is the one command allowed that changes PROD: it puts an
# earlier production deployment back in front of the production domains. .vercel/ is gitignored and lives in
# the main checkout, so every git worktree shares it. The CLI runs through npx at a pinned version.
set -euo pipefail

cli_version=59.26.0 # bump deliberately; `npm view vercel version` prints the latest
team=grepthink

usage() {
  echo "usage: scripts/vercel.sh token | frontend <vercel args> | backend <vercel args>" >&2
  exit 2
}

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
main_checkout="$(dirname "$(git -C "$here" rev-parse --path-format=absolute --git-common-dir)")"
profile_dir="$main_checkout/.vercel"
global_dir="$profile_dir/global"
auth_file="$global_dir/auth.json"

case "${1:-}" in
  token)
    mkdir -p "$global_dir"
    chmod 700 "$profile_dir" "$global_dir"
    echo "Create a token at https://vercel.com/account/settings/tokens (scope: the $team team,"
    echo "with an expiry), then paste it here."
    read -rsp "Access token (input hidden, paste once): " token
    echo
    token="$(printf '%s' "$token" | tr -d '[:space:]')"
    half=$((${#token} / 2))
    # A hidden prompt gives no feedback, so a second paste is easy to make without noticing.
    if [[ ! "$token" =~ ^[A-Za-z0-9_-]{20,}$ ]] ||
      { ((${#token} % 2 == 0)) && [[ "${token:0:half}" == "${token:half}" ]]; }; then
      echo "That is not one access token (got ${#token} characters)." >&2
      echo "Nothing saved. Run it again and paste the token once." >&2
      exit 1
    fi
    (umask 077 && printf '{\n  "// Note": "Vercel credentials for this repo only (scripts/vercel.sh). Do not share.",\n  "token": "%s"\n}\n' "$token" >"$auth_file")
    echo "Saved to $auth_file"
    exit 0
    ;;
  frontend) project=grepthink2-0-frontend ;;
  backend) project=grepthink2-0-backend ;;
  *) usage ;;
esac
target=$1
shift
(($#)) || usage
# An allowlist: any other command (deploy, redeploy, promote, a bare path, which the CLI deploys,
# env add or rm, domains add) is refused before the CLI starts.
allowed=
case "$1" in
  -h | --help | ls | inspect | logs | rollback) allowed=1 ;;
  env | domains) if [[ "${2:-}" == ls ]]; then allowed=1; fi ;;
esac
if [[ -z "$allowed" ]]; then
  echo "Refused: this script runs only env ls, domains ls, ls, inspect, logs, rollback and --help." >&2
  echo "PROD deploys by merging to main; change a variable or a domain in the Vercel dashboard." >&2
  exit 2
fi
if [[ ! -s "$auth_file" ]]; then
  echo "No Vercel token at $auth_file. Run: scripts/vercel.sh token" >&2
  exit 1
fi

export VERCEL_TELEMETRY_DISABLED=1
cli=(npx --yes "vercel@$cli_version" --global-config "$global_dir" --non-interactive)
workdir="$profile_dir/$target"
if [[ "$(cat "$workdir/.linked-project" 2>/dev/null)" != "$project" ]]; then
  mkdir -p "$workdir"
  "${cli[@]}" link --yes --scope "$team" --project "$project" --cwd "$workdir" >&2
  # Linking writes .env.local with a short-lived VERCEL_OIDC_TOKEN; nothing here needs it.
  find "$workdir" -maxdepth 2 -name '.env*' -type f -delete
  printf '%s\n' "$project" >"$workdir/.linked-project"
fi
echo "vercel → $target ($project)" >&2
exec "${cli[@]}" --scope "$team" --cwd "$workdir" "$@"
