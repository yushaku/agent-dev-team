#!/usr/bin/env bash
# Smoke test: one Task from init to merge through bin/team, a fake orca and a scratch repo. The rules of each
# command are tested in cli/tests (pnpm --dir cli test). Run: bash bin/tests/team.test.sh
set -uo pipefail
team="$(cd "$(dirname "$0")" && pwd)/../team"
tmp=$(cd "$(mktemp -d "${TMPDIR:-/tmp}/team-test.XXXXXX")" && pwd -P) && [ -n "$tmp" ] || { echo "team.test: no scratch dir (mktemp failed); refusing to run in the checkout" >&2; exit 2; }
trap 'rm -rf "$tmp"' EXIT
fails=0; n=0
check() { n=$((n+1)); if eval "$2"; then echo "ok $n - $1"; else fails=$((fails+1)); echo "not ok $n - $1"; echo "  $2"; cat "$tmp/err"; fi; }

cat >"$tmp/orca" <<'X'
#!/usr/bin/env bash
echo "$*" >>"$FAKE_LOG"
case "$1 $2" in
  "worktree create")
    while [ $# -gt 0 ]; do [ "$1" = --name ] && name=$2; shift; done
    git -C "$FAKE_REPO" worktree add -q -b "feat/$name" "$FAKE_WT/$name" main
    echo "{\"ok\":true,\"result\":{\"worktree\":{\"path\":\"$FAKE_WT/$name\"}}}";;
  "orchestration run-create") echo '{"ok":true,"result":{"runId":"run_1"}}';;
  "orchestration task-create") echo '{"ok":true,"result":{"taskId":"task_1"}}';;
  "orchestration worker-start") echo '{"ok":true,"result":{"dispatchId":"ctx_1","terminal":"term_1"}}';;
  "orchestration task-list") echo '{"ok":true,"result":{"tasks":[]}}';;
  *) echo '{"ok":true,"result":{}}';;
esac
X
chmod +x "$tmp/orca"

repo="$tmp/repo"; mkdir -p "$repo/.team" "$tmp/wt"
export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1 GIT_AUTHOR_NAME=T GIT_AUTHOR_EMAIL=t@example.com GIT_COMMITTER_NAME=T GIT_COMMITTER_EMAIL=t@example.com
export TEAM_ORCA_BIN="$tmp/orca" TEAM_FEATURE="" FAKE_LOG="$tmp/orca.log" FAKE_REPO="$repo" FAKE_WT="$tmp/wt" CLAUDE_CONFIG_DIR="$tmp/claude"
git init -q -b main "$repo" && git -C "$repo" commit -q --allow-empty -m init
printf 'commands:\n  verify:\n    - "test -f a.txt"\nmodels:\n  catalog:\n    w: {agent: codex, model: m}\n  tiers:\n    work: [w]\n' >"$repo/.team/config.yaml"
cd "$repo"

"$team" init csv --objective "CSV export" >/dev/null 2>"$tmp/err"
F="$repo/.team/csv"; W="$tmp/wt/csv"
check "init makes the worktree and run.json" '[ -L "$W/.team" ] && [ "$(jq -r .run "$F/run.json")" = run_1 ]'
"$team" start csv builder --catalog w --goal g --scope s --selection x >/dev/null 2>"$tmp/err"
R="$F/reports/01-builder.md"
check "start writes the spec, the Task, the Dispatch and the prefilled report" '[ -f "$F/specs/01-builder.md" ] && grep -qx "Dispatch: ctx_1" "$R"'
cd "$W"
echo a >a.txt; git add a.txt; git commit -qm "add a"
"$team" verify >/dev/null 2>"$tmp/err"
check "verify from the worktree finds the feature" '[ $? = 0 ]'
sed -i.bak 's/^FILL:.*/done/' "$R"; rm "$R.bak"
"$team" submit "$R" --from orca_session_id:x >/dev/null 2>"$tmp/err"
check "submit sends worker_done with the computed verdict" '[ "$(jq -r .tasks.task_1.verdict "$F/run.json")" = implemented ] && grep -q "orchestration send .*--type worker_done .*--outcome succeeded" "$FAKE_LOG"'
cd "$repo"
"$team" close csv --merge --remove-worktree >/dev/null 2>"$tmp/err"
check "close merges, verifies and records itself" '[ -f "$repo/a.txt" ] && [ "$(jq -r .closed.merged "$F/run.json")" = true ] && grep -q "worker-release --dispatch ctx_1" "$FAKE_LOG"'

echo "1..$n"; [ $fails = 0 ] && echo "all passed" || { echo "$fails failed"; exit 1; }
