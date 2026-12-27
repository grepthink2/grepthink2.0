#!/usr/bin/env bash
# Removes this repo's finished git worktrees and their local branches. Agents and Zeroshot runs each
# work in a worktree of their own (.claude/worktrees/, ~/.local/state/zeroshot-worktrees/) and leave
# it behind, at up to 600 MB with its node_modules.
#
#   scripts/clean-worktrees.sh             show what would go and what stays, with the reason
#   scripts/clean-worktrees.sh --yes       remove it
#   scripts/clean-worktrees.sh --days 7    only worktrees with no commit or checkout for 7 days (default 1)
#
# A worktree goes only when nothing in it can be lost and nobody is using it: its commits are all in
# origin/beta, it has no uncommitted or untracked file, no ignored file beyond what an install or a
# build makes again, no process runs in it, and it has been quiet for --days. Everything else stays
# and is listed. The main checkout and locked worktrees are never touched.
set -euo pipefail

yes=false
days=1
while [ $# -gt 0 ]; do
  case "$1" in
    --yes) yes=true ;;
    --days)
      days="${2:-}"
      [[ "$days" =~ ^[0-9]+$ ]] || { echo "--days takes a whole number" >&2; exit 2; }
      shift
      ;;
    *) echo "usage: scripts/clean-worktrees.sh [--yes] [--days <n>]" >&2; exit 2 ;;
  esac
  shift
done

cd "$(dirname "${BASH_SOURCE[0]}")"
main=$(git worktree list --porcelain | sed -n '1s/^worktree //p')
cd "$main"
git fetch --quiet --prune origin
command -v lsof >/dev/null || { echo "lsof is needed to see which worktrees are in use" >&2; exit 1; }
in_use=$(lsof -a -d cwd -Fn 2>/dev/null | sed -n 's/^n//p' || true)

# What an install, a build or a test run makes again, and .env, which is a link to the main
# checkout's file (a real .env is somebody's settings, so it keeps the worktree).
rebuilt='(^|/)(node_modules|\.venv|dist|coverage|__pycache__|\.pytest_cache|\.ruff_cache|\.vite|\.vitest-cache|\.playwright-cli|\.design-system|supabase/\.temp)/|\.tsbuildinfo$|\.pyc$|(^|/)(\.coverage|\.DS_Store|coverage\.xml)$'

why_keep() { # prints the reason the worktree $1 stays, or nothing
  local tree=$1 git_dir changed ignored file
  if printf '%s\n' "$in_use" | awk -v t="$tree" '$0 == t || index($0, t "/") == 1 { found = 1 } END { exit !found }'; then
    echo "a program is running in it"; return
  fi
  if ! changed=$(GIT_OPTIONAL_LOCKS=0 git -C "$tree" status --porcelain 2>/dev/null); then
    echo "git can't read it"; return
  fi
  if [ -n "$changed" ]; then echo "uncommitted changes"; return; fi
  if ! git merge-base --is-ancestor "$(git -C "$tree" rev-parse HEAD)" origin/beta; then
    echo "commits that aren't in beta"; return
  fi
  ignored=$(git -C "$tree" ls-files --others --ignored --exclude-standard | grep -vE "$rebuilt" || true)
  while IFS= read -r file; do
    if [ -n "$file" ] && [ ! -L "$tree/$file" ]; then echo "a local file git ignores: $file"; return; fi
  done <<<"$ignored"
  git_dir=$(git -C "$tree" rev-parse --absolute-git-dir)
  if [ "$days" -gt 0 ] && [ -z "$(find "$git_dir/logs/HEAD" -mmin +$((days * 1440)) 2>/dev/null)" ]; then
    echo "used in the last $days day(s)"
  fi
}

gone=0
kept=0
while IFS=$'\t' read -r tree branch locked; do
  [ "$tree" = "$main" ] && continue
  if [ ! -d "$tree" ]; then continue; fi # git worktree prune forgets it below
  reason=$([ -n "$locked" ] && echo "locked" || why_keep "$tree")
  if [ -n "$reason" ]; then
    kept=$((kept + 1))
    echo "keep    $tree ($reason)"
    continue
  fi
  gone=$((gone + 1))
  if ! $yes; then echo "remove  $tree"; continue; fi
  git worktree remove --force "$tree"
  # -d would compare with the branch's upstream; its commits are in origin/beta, as checked above.
  if [ -n "$branch" ] && [ "$branch" != beta ] && [ "$branch" != main ]; then git branch --quiet -D "$branch"; fi
  echo "removed $tree"
done < <(git worktree list --porcelain | awk '
  function flush() { if (tree != "") print tree "\t" branch "\t" locked }
  /^worktree / { flush(); tree = substr($0, 10); branch = ""; locked = "" }
  /^branch /   { branch = $2; sub("^refs/heads/", "", branch) }
  /^locked/    { locked = "yes" }
  END { flush() }')

if $yes; then git worktree prune; fi
echo "$gone to remove, $kept kept"
if ! $yes && [ "$gone" -gt 0 ]; then echo "Run it again with --yes to remove them."; fi
