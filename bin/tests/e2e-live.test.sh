#!/usr/bin/env bash
# bin/e2e-live in a temp dir with orca and the agent CLIs stubbed: the scaffolded files, the reset and the
# refusal. Run: bash bin/tests/e2e-live.test.sh
set -uo pipefail
e2e="$(cd "$(dirname "$0")" && pwd)/../e2e-live"
tmp=$(cd "$(mktemp -d "${TMPDIR:-/tmp}/e2e-live-test.XXXXXX")" && pwd -P) && [ -n "$tmp" ] || { echo "e2e-live.test: no scratch dir (mktemp failed)" >&2; exit 2; }
trap 'rm -rf "$tmp"' EXIT
fails=0; n=0
check() { n=$((n+1)); if eval "$2"; then echo "ok $n - $1"; else fails=$((fails+1)); echo "not ok $n - $1"; echo "  $2"; cat "$tmp/out"; fi; }

mkdir "$tmp/bin"
cat >"$tmp/bin/orca" <<'X'
#!/usr/bin/env bash
echo "$*" >>"$FAKE_LOG"
case "$1 $2" in
  "repo list") [ -f "$FAKE_LOG.repo" ] && echo "{\"ok\":true,\"result\":{\"repos\":[{\"path\":\"$(cat "$FAKE_LOG.repo")\"}]}}" || echo '{"ok":true,"result":{"repos":[]}}';;
  "repo add") echo "$4" >"$FAKE_LOG.repo"; echo '{"ok":true,"result":{}}';;
  "agent installed") echo '{"ok":true,"result":{"agents":[{"id":"opencode"},{"id":"claude"}]}}';;
  *) echo '{"ok":true,"result":{}}';;
esac
X
printf '#!/bin/sh\nexit 0\n' >"$tmp/bin/opencode"; cp "$tmp/bin/opencode" "$tmp/bin/claude"
chmod +x "$tmp/bin/"*
export PATH="$tmp/bin:$PATH" TEAM_ORCA_BIN="$tmp/bin/orca" TEAM_FEATURE="" FAKE_LOG="$tmp/orca.log" CLAUDE_CONFIG_DIR="$tmp/claude"
export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1 GIT_AUTHOR_NAME=T GIT_AUTHOR_EMAIL=t@example.com GIT_COMMITTER_NAME=T GIT_COMMITTER_EMAIL=t@example.com

repo="$tmp/scratch"
"$e2e" "$repo" >"$tmp/out" 2>&1; rc=$?
check "creates a committed repo whose npm test passes" '[ $rc = 0 ] && [ -z "$(git -C "$repo" status --porcelain)" ] && (cd "$repo" && npm test >/dev/null 2>&1)'
c="$repo/.team/config.yaml"
check "writes config, AGENTS.md and two tickets" '[ -f "$repo/AGENTS.md" ] && grep -q "verify: \[\"npm test\"\]" "$c" && grep -q "push: false" "$c" && grep -q "gortex: off" "$c" && grep -q "reviewer: {tier: top}" "$c" && [ "$(ls "$repo/.team/strings/issues" | wc -l)" -eq 2 ]'
check "registers the repo and checks the models" 'grep -qx "repo add --path $repo" "$FAKE_LOG" && grep -qx "agent installed.*" "$FAKE_LOG"'
# Another `team` first on PATH must not be what the steps run.
printf '#!/bin/sh\nexit 1\n' >"$tmp/bin/team"; chmod +x "$tmp/bin/team"
t=$(printf %q "$(cd "$(dirname "$e2e")" && pwd -P)/team")
sed -n '/^cd /,$p' "$tmp/out" >"$tmp/steps"
missing=""; for s in "init strings" "gate strings open gate1" "gate strings resolve gate1" "start strings builder" "review strings --catalog haiku" "fix strings" "rereview strings" "accept strings" "gate strings resolve gate2" "close strings --merge --remove-worktree --delete-branch" "retry strings builder" "solo qc-main --role qc" "submit .team/qc-main/reports/01-qc.md --verdict"; do grep -qF "$t $s" "$tmp/steps" || missing="$missing [$s]"; done
check "prints every Orchestrator step, dispatching none:$missing" '[ -z "$missing" ] && ! grep -q "^orchestration" "$FAKE_LOG"'
check "every step is valid bash and runs this checkout team" 'bash -n "$tmp/steps" && [ -z "$(grep -v "^#\|^cd " "$tmp/steps" | grep -vF "$t ")" ]'
check "says to run the smoke outside the Orchestrator session" 'grep -q "separate Orca terminal or session, not your Orchestrator" "$tmp/out"'
check "gate answers and the merge are PO steps" '[ "$(grep -B1 -E " gate strings resolve | close strings " "$tmp/steps" | grep -c "^# PO step")" = 3 ] && ! grep -qE -- "--answer .?(approved|accepted)" "$tmp/steps"'

echo junk >"$repo/junk.txt"; git -C "$repo" branch feat/old
"$e2e" "$repo" >"$tmp/out" 2>&1; rc=$?
check "resets its own repo and does not register it twice" '[ $rc = 0 ] && [ ! -e "$repo/junk.txt" ] && [ -z "$(git -C "$repo" branch --list feat/old)" ] && [ "$(grep -c "^repo add" "$FAKE_LOG")" = 1 ]'

echo junk >"$repo/leftover.js"; ln -s "$repo" "$tmp/link"
"$e2e" "$tmp/link" >"$tmp/out" 2>&1; rc=$?
check "resets through a symlink without keeping leftovers" '[ $rc = 0 ] && [ ! -e "$repo/leftover.js" ] && ! git -C "$repo" ls-files | grep -q leftover'

git -C "$repo" worktree add -q -b feat/live "$tmp/live"
"$e2e" "$repo" >"$tmp/out" 2>&1; rc=$?
check "refuses to reset a repo with a linked worktree" '[ $rc != 0 ] && grep -qF "$tmp/live" "$tmp/out" && [ -d "$repo/.team" ]'

mkdir "$tmp/other"; git init -q "$tmp/other"; echo keep >"$tmp/other/keep"
"$e2e" "$tmp/other" >"$tmp/out" 2>&1; rc=$?
check "refuses a dir it did not create and leaves it" '[ $rc != 0 ] && grep -q "not created by e2e-live" "$tmp/out" && [ "$(cat "$tmp/other/keep")" = keep ] && [ ! -e "$tmp/other/.team" ]'

echo "1..$n"; [ $fails = 0 ] && echo "all passed" || { echo "$fails failed"; exit 1; }
