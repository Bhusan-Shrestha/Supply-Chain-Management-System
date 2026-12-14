#!/usr/bin/env bash
# Puts a branch live: checks it, merges it into main and pushes main. Vercel and Render
# rebuild from main, and Render applies backend/migrations/001_schema.sql when it starts.
#
#   scripts/deploy.sh                    # deploy the branch you are on
#   scripts/deploy.sh my-branch          # deploy another branch
#   scripts/deploy.sh --seed [branch]    # deploy, then fill the live site with the demo data
#
# Needs: a clean working tree and dependencies installed. --seed also needs Docker and
# backend/.env.render (see scripts/setup-live-demo.sh, which it runs).
set -euo pipefail
cd "$(dirname "$0")/.."

SITE="${SITE:-https://scms.bhusanshrestha.com.np}"
seed=false
if [[ "${1:-}" == --seed ]]; then seed=true; shift; fi
branch="${1:-$(git branch --show-current)}"
command -v node >/dev/null || . "$HOME/.nvm/nvm.sh"

[[ -z "$(git status --porcelain)" ]] || { echo "Commit or stash your changes first." >&2; exit 1; }
git fetch --quiet origin
git switch --quiet "$branch"
if git rev-parse --verify --quiet "origin/$branch" >/dev/null; then git merge --quiet --ff-only "origin/$branch"; fi

echo "== Checking $branch"
(cd backend && node_modules/.bin/tsc --noEmit)
(cd frontend && node_modules/.bin/tsc --noEmit)
env -u DATABASE_URL node_modules/.bin/vitest run
node_modules/.bin/eslint backend/src frontend/src packages scripts

git switch --quiet main
git merge --quiet --ff-only origin/main
[[ "$branch" == main ]] || git merge --no-edit "$branch"

echo
echo "These commits will go live on $SITE:"
git log --oneline origin/main..main
read -r -p "Push main now? [y/N] " answer
if [[ "$answer" != [yY] ]]; then
  echo "Nothing was pushed. To undo the local merge: git reset --keep origin/main"
  exit 0
fi
git push origin main

echo "== Pushed. Waiting for the new API to answer (Render takes a few minutes)"
ready=false
commit=$(git rev-parse main)
for _ in $(seq 60); do
  # The old build keeps serving until the new one is up, so wait for this exact commit.
  [[ "$(curl -s --max-time 90 "$SITE/api/v1/version" || true)" == *"$commit"* ]] && { ready=true; break; }
  sleep 10
done
if ! $ready; then
  echo "The API has not switched yet. Check the deploy log on Render and Vercel."
  $seed && echo "When it has, seed with: sh scripts/setup-live-demo.sh $SITE"
  exit 1
fi
echo "Live: $SITE"
if $seed; then
  echo "== Filling the live site with demo data"
  sh scripts/setup-live-demo.sh "$SITE"
fi
