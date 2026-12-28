#!/usr/bin/env bash
# Smoke test: build, review, fix, re-review and accept through bin/team, with a fake orca and a scratch repo. The
# rules of each round are tested in cli/tests (pnpm --dir cli test). Run: bash bin/tests/review.test.sh
set -uo pipefail
team="$(cd "$(dirname "$0")" && pwd)/../team"
tmp=$(cd "$(mktemp -d "${TMPDIR:-/tmp}/review-test.XXXXXX")" && pwd -P) && [ -n "$tmp" ] || { echo "review.test: no scratch dir" >&2; exit 2; }
trap 'rm -rf "$tmp"' EXIT
fails=0; n=0
check() { n=$((n+1)); if eval "$2"; then echo "ok $n - $1"; else fails=$((fails+1)); echo "not ok $n - $1"; echo "  $2"; cat "$tmp/err"; fi; }

cat >"$tmp/orca" <<'X'
#!/usr/bin/env bash
echo "$*" >>"$FAKE_LOG"
c=$(wc -l <"$FAKE_LOG" | tr -d ' ')
case "$1 $2" in
  "orchestration run-create") echo '{"ok":true,"result":{"runId":"run_1"}}';;
  "orchestration task-create") echo "{\"ok\":true,\"result\":{\"taskId\":\"task_$c\"}}";;
  "orchestration worker-start") echo "{\"ok\":true,\"result\":{\"dispatchId\":\"ctx_$c\",\"terminal\":\"term_$c\"}}";;
  "orchestration gate-create") echo "{\"ok\":true,\"result\":{\"gate\":{\"id\":\"gate_$c\"}}}";;
  "orchestration task-list") t=$(grep -n '^orchestration task-create' "$FAKE_LOG" | sed 's/^\([0-9]*\):.*/{"id":"task_\1","status":"completed"}/' | paste -sd, -); echo "{\"ok\":true,\"result\":{\"tasks\":[$t]}}";;
  *) echo '{"ok":true,"result":{}}';;
esac
X
chmod +x "$tmp/orca"

repo="$tmp/repo"; mkdir -p "$repo/.team"
export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1 GIT_AUTHOR_NAME=T GIT_AUTHOR_EMAIL=t@example.com GIT_COMMITTER_NAME=T GIT_COMMITTER_EMAIL=t@example.com
export TEAM_ORCA_BIN="$tmp/orca" TEAM_FEATURE="" FAKE_LOG="$tmp/orca.log" CLAUDE_CONFIG_DIR="$tmp/claude"
cd "$repo"; git init -q -b main; git commit -q --allow-empty -m init; echo .team >.git/info/exclude
printf 'commands:\n  verify:\n    - "true"\nmodels:\n  catalog:\n    w: {agent: claude, model: m}\n    t: {agent: codex, model: m}\n  tiers:\n    work: [w]\n    top: [t]\n' >.team/config.yaml
git switch -q -c feat/f
"$team" init f --objective "Rounds" --here >/dev/null 2>"$tmp/err"
F="$repo/.team/f"
# finish <report> [flags]: fill it, then submit as the worker does
finish() { local r=$1; shift; sed -i.bak 's/^FILL:.*/done/' "$r"; rm "$r.bak"; "$team" submit "$r" --from orca_session_id:x "$@" >/dev/null 2>"$tmp/err"; }
verdict() { jq -r --arg o "$1" '.tasks[] | select(.output==$o) | .verdict' "$F/run.json"; }
task_of() { jq -r --arg o "$1" '.tasks | to_entries[] | select(.value.output==$o) | .key' "$F/run.json"; }

"$team" start f builder --catalog w --goal g --scope s --selection x >/dev/null 2>"$tmp/err"
echo one >one.txt; git add .; git commit -qm one; "$team" verify f >/dev/null 2>&1
finish "$F/reports/01-builder.md"
"$team" review f --catalog t >/dev/null 2>"$tmp/err"
R="$F/reports/02-reviewer.md"
"$team" finding f add --task "$(task_of "$R")" --axis spec --severity must --location one.txt:1 broken >/dev/null 2>"$tmp/err"
finish "$R"
check "an open Must fix is changes requested" '[ "$(verdict "$R")" = "changes requested" ] && grep -qx -- "- P1 Must fix. one.txt:1: broken" "$R"'
"$team" fix f >/dev/null 2>"$tmp/err"
B="$F/reports/03-builder-r1.md"
check "fix hands the finding to the Builder" 'grep -q "^OPTIONAL: P1 must fix" "$B"'
echo two >one.txt; git commit -qam fix; "$team" verify f >/dev/null 2>&1
"$team" finding f answer P1 --commit HEAD >/dev/null 2>"$tmp/err"
finish "$B"
"$team" rereview f >/dev/null 2>"$tmp/err"
RR="$F/reports/04-reviewer-r1.md"
"$team" finding f verify P1 resolved --evidence "read one.txt" >/dev/null 2>"$tmp/err"
finish "$RR"
check "the re-review passes once the Must fix is verified" '[ "$(verdict "$RR")" = pass ]'
"$team" accept f >/dev/null 2>"$tmp/err"
check "accept opens Gate 2" '[ "$(jq -r ".gates[0].name" "$F/run.json")" = gate2 ] && grep -q "workspace-status in-review" "$FAKE_LOG"'

echo "1..$n"; [ $fails = 0 ] && echo "all passed" || { echo "$fails failed"; exit 1; }
