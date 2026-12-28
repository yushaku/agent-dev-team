#!/usr/bin/env bash
# Tests for bin/team against a fake orca and a scratch git repo. Run: bash bin/tests/team.test.sh
set -uo pipefail
here=$(cd "$(dirname "$0")" && pwd)
team="$here/../team"
tmp=$(cd "$(mktemp -d "${TMPDIR:-/tmp}/team-test.XXXXXX")" && pwd -P) && [ -n "$tmp" ] || { echo "team.test: no scratch dir (mktemp failed); refusing to run in the checkout" >&2; exit 2; }
trap 'rm -rf "$tmp"' EXIT
fails=0; n=0
ok() { n=$((n+1)); echo "ok $n - $1"; }
no() { n=$((n+1)); fails=$((fails+1)); echo "not ok $n - $1"; [ -n "${2:-}" ] && echo "  $2"; }
check() { if eval "$2"; then ok "$1"; else no "$1" "$2"; fi; }
# stored <report> <verdict>: what team submit stores on the report's Task
stored() { local j; j="$(dirname "$(dirname "$1")")/run.json"
  jq --arg o "$1" --arg v "$2" '(.tasks[] | select(.output==$o)).verdict=$v' "$j" >"$tmp/stored" && cp "$tmp/stored" "$j"; }
# processed <run.json> <report> <next>: the Task's record of its processed report
processed() { jq -e --arg r "$2" --arg n "$3" 'any(.tasks[]; .processed.report==$r and (.processed.next|test($n)) and (.processed.revision|length)==40)' "$1" >/dev/null; }

# fake orca: logs argv, answers per subcommand
mkdir -p "$tmp/bin"
cat >"$tmp/bin/orca" <<'EOF'
#!/usr/bin/env bash
echo "$*" >>"$FAKE_LOG"
case "$1 $2" in
  "worktree create")
    name=""; while [ $# -gt 0 ]; do [ "$1" = --name ] && name=$2; shift; done
    wt="$FAKE_WT/$name"; git -C "$FAKE_REPO" worktree add -q -b "feat/$name" "$wt" main
    echo "{\"ok\":true,\"result\":{\"worktree\":{\"path\":\"$wt\"}}}";;
  "orchestration run-create") echo '{"ok":true,"result":{"runId":"run_test1","objective":"x"}}';;
  "orchestration task-create")
    [ -n "${FAKE_FAIL_TASK:-}" ] && { echo '{"ok":false,"error":{"code":"consumer_fenced"}}'; exit 1; }
    c=$(grep -c task-create "$FAKE_LOG"); echo "{\"ok\":true,\"result\":{\"taskId\":\"task_$c\",\"status\":\"ready\"}}";;
  "orchestration worker-start")
    [ -n "${FAKE_FAIL_START:-}" ] && { echo '{"ok":false,"error":{"code":"launch_failed"}}'; exit 1; }
    task=""; agent=""; term=""; while [ $# -gt 0 ]; do case $1 in --task) task=$2;; --agent) agent=$2;; --terminal) term=$2;; esac; shift; done
    c=$(grep -c worker-start "$FAKE_LOG")
    echo "{\"ok\":true,\"result\":{\"dispatchId\":\"ctx_$c\",\"taskId\":\"$task\",\"runId\":\"run_test1\",\"state\":\"ready\",\"agent\":\"${agent:-claude}\",\"terminal\":\"${term:-term_$c}\",\"next\":\"end turn\"}}";;
  "orchestration task-list") echo '{"ok":true,"result":{"tasks":[{"id":"task_1","status":"completed","title":"builder: one"},{"id":"task_2","status":"dispatched","title":"reviewer: two"}],"runId":"run_test1"}}';;
  "worktree set") echo '{"ok":true,"result":{}}';;
  "worktree rm") echo '{"ok":true,"result":{}}';;
  "agent list") echo '{"ok":true,"result":{"agents":[{"orcaSessionId":"sess-1","kind":"terminal","agent":"pi","paneKey":"pane-1","repo":"repo"}]}}';;
  "orchestration worker-release") echo '{"ok":true,"result":{"status":"released"}}';;
  "orchestration worker-read")
    if [[ "$*" == *--cursor* ]]; then echo '{"ok":true,"result":{"transcript":{"messages":[{"role":"assistant","blocks":[{"type":"text","text":"tail message"}]}]}}}'
    else echo '{"ok":true,"result":{"transcript":{"nextCursor":"c2","messages":[{"role":"user","blocks":[{"type":"text","text":"prompt"}]},{"role":"assistant","blocks":[{"type":"tool_use"}]}]}}}'; fi;;
  "orchestration worker-stop") echo '{"ok":true,"result":{"state":"stopped"}}';;
  "orchestration task-update") echo '{"ok":true,"result":{}}';;
  "orchestration dispatch") c=$(grep -c "orchestration dispatch" "$FAKE_LOG"); echo "{\"ok\":true,\"result\":{\"dispatch\":{\"id\":\"ctx_self$c\",\"status\":\"dispatched\"},\"injected\":false}}";;
  "orchestration gate-create")
    [ -n "${FAKE_FAIL_GATE:-}" ] && { echo '{"ok":false,"error":{"code":"runtime_unavailable"}}'; exit 1; }
    c=$(grep -c gate-create "$FAKE_LOG"); echo "{\"ok\":true,\"result\":{\"gate\":{\"id\":\"gate_$c\",\"status\":\"pending\"}}}";;
  "orchestration gate-resolve") echo '{"ok":true,"result":{"gate":{"status":"resolved"}}}';;
  "orchestration send") echo '{"ok":true,"result":{"id":"msg_1","delivered":true}}';;
  "agent installed") echo '{"ok":true,"result":{"agents":[{"id":"claude","name":"Claude","default":true},{"id":"codex","name":"Codex","default":false},{"id":"hermes","name":"Hermes","default":false},{"id":"ghost","name":"Ghost","default":false}]}}';;
  *) echo '{"ok":false}'; exit 1;;
esac
EOF
chmod +x "$tmp/bin/orca"

repo="$tmp/repo"; mkdir -p "$repo/.team" "$tmp/wt"
git -C "$repo" init -q -b main && git -C "$repo" commit -q --allow-empty -m init
echo secret >"$repo/.env"
cat >"$repo/.team/config.yaml" <<'EOF'
branches:
  base: main
  naming: "{type}/{topic}"
commands:
  verify:
    - "npm test"
    - "npm run lint"   # comment
  serial: false
worktree_links: [.env]
gortex: on
human_only: ["on-device testing"]
matt:
  glossary: GLOSSARY.md
  adr: docs/adr/
models:
  catalog:
    claude-work: {agent: claude, model: sonnet, effort: medium}
    codex-work:  {agent: codex, model: gpt-x, effort: medium}
    claude-fast:
      agent: claude      # block form
      model: haiku
      effort: low
    both: {agent: codex, model: null}
    off: {agent: codex, enabled: false}
    claude-top: {agent: claude, model: opus, effort: high}
    codex-top: {agent: codex, model: gpt-top, effort: high}
  tiers:
    fast: [claude-fast, both]
    work: [claude-work, codex-work, both]
    top: [claude-top, codex-top, off]
EOF
mkdir -p "$tmp/claude"; export CLAUDE_CONFIG_DIR="$tmp/claude"
echo '{"sandbox":{"enabled":true,"filesystem":{"allowWrite":["~/.npm"]}}}' >"$tmp/claude/settings.json"
export TEAM_ORCA_BIN="$tmp/bin/orca" FAKE_LOG="$tmp/orca.log" FAKE_REPO="$repo" FAKE_WT="$tmp/wt" AGENT_SKILLS_DIR=/skills
cd "$repo"
F="$repo/.team/csv"

# init
out=$(ORCA_PANE_KEY=pane-1 ORCA_TERMINAL_HANDLE=term_me "$team" init csv --objective "CSV export" 2>"$tmp/err")
check "init exits 0" '[ $? -eq 0 ]'
check "init writes run.json with Run ID" '[ "$(jq -r .run "$F/run.json")" = run_test1 ]'
check "init records worktree path" '[ "$(jq -r .workspace.path "$F/run.json")" = "$tmp/wt/csv" ]'
check "init creates feature dirs" '[ -d "$F/specs" ] && [ -d "$F/reports" ] && [ -d "$F/logs" ] && [ -d "$F/issues" ]'
check "init links .team into worktree" '[ -L "$tmp/wt/csv/.team" ]'
check "init links worktree_links" '[ -L "$tmp/wt/csv/.env" ]'
check "init writes handoff with Run" 'grep -q "Run: run_test1" "$F/handoff.md"'
check "init records the coordinator identity" 'grep -q "Coordinator: pi terminal, terminal term_me, orca_session_id:sess-1" "$F/handoff.md"'
w=$(env -u ORCA_PANE_KEY -u ORCA_TERMINAL_HANDLE "$team" whoami)
check "whoami outside Orca has no identity" '[ "$(jq -r .terminal <<<"$w")" = null ]'
check "init branches from base" 'grep -q -- "--base-branch main" "$FAKE_LOG"'
check "init sets board in-progress" 'grep -q -- "--workspace-status in-progress" "$FAKE_LOG"'
check "init warns when the Claude sandbox cannot write .team" 'grep -q "Claude workers cannot write $repo/.team" "$tmp/err"'
check "init rerun reuses state (one run-create)" '[ "$(grep -c run-create "$FAKE_LOG")" = 1 ]'

check "init marks Run on stderr" 'grep -qx "{\"team\":\"init\",\"run\":\"run_test1\"}" "$tmp/err"'
"$team" init csv --objective "CSV export" 2>"$tmp/err" >/dev/null
check "init rerun repeats the Claude sandbox warning" 'grep -q "Claude workers cannot write" "$tmp/err"'
check "init rerun marks Run again (resume)" 'grep -q "\"team\":\"init\",\"run\":\"run_test1\"" "$tmp/err"'
# rerun links worktree_links added after creation, keeps existing paths, hides them from git status
echo other >"$repo/.other"
cp "$repo/.team/config.yaml" "$tmp/config.bak"
sed -i.bak 's|^worktree_links: \[.env\]|worktree_links: [.env, .other, .missing]|' "$repo/.team/config.yaml"
"$team" init csv --objective "CSV export" 2>"$tmp/err" >/dev/null
check "init rerun links a worktree_links entry added later" '[ -L "$tmp/wt/csv/.other" ] && [ "$(readlink "$tmp/wt/csv/.other")" = "$repo/.other" ]'
check "init rerun hides the new link from git status" '[ -z "$(git -C "$tmp/wt/csv" status --porcelain)" ]'
echo keep >"$tmp/wt/csv/.other2"; echo new >"$repo/.other2"; sed -i.bak 's|\.missing\]|.missing, .other2]|' "$repo/.team/config.yaml"
"$team" init csv --objective "CSV export" 2>"$tmp/err" >/dev/null
check "init rerun leaves existing paths alone" '[ "$(readlink "$tmp/wt/csv/.env")" = "$repo/.env" ] && [ ! -L "$tmp/wt/csv/.other2" ] && [ "$(cat "$tmp/wt/csv/.other2")" = keep ]'
rm -f "$tmp/wt/csv/.other2"
echo sp >"$repo/local settings"; sed -i.bak 's|\.other2\]|.other2, "local settings"]|' "$repo/.team/config.yaml"
"$team" init csv --objective "CSV export" 2>"$tmp/err" >/dev/null
check "init rerun hides a link whose path has a space" '[ -L "$tmp/wt/csv/local settings" ] && [ -z "$(git -C "$tmp/wt/csv" status --porcelain)" ]'
rm -f "$tmp/wt/csv/local settings"
cp "$tmp/config.bak" "$repo/.team/config.yaml"; rm -f "$repo/.team/config.yaml.bak"

# npm cache: a writable default is kept, an unwritable one is replaced, an explicit one is respected
fn=$(sed -n '/^npm_cache_env()/,/^}/p' "$here/../team-legacy")
mkdir -p "$tmp/ok/.npm" "$tmp/ro/.npm"; chmod 555 "$tmp/ro/.npm"
got=$(unset npm_config_cache; HOME="$tmp/ok"; eval "$fn"; npm_cache_env)
check "npm cache: a writable default is kept" '[ -z "$got" ]'
got=$(unset npm_config_cache; HOME="$tmp/ro"; TMPDIR="$tmp"; eval "$fn"; npm_cache_env)
check "npm cache: an unwritable default gets a writable one" '[ "$got" = "$tmp/team-npm-cache" ] && [ -w "$got" ]'
got=$(HOME="$tmp/ro"; npm_config_cache=/x/y; eval "$fn"; npm_cache_env)
check "npm cache: an explicit npm_config_cache is kept" '[ -z "$got" ]'
printf 'cache=%s\n' "$tmp/cfgcache" >"$tmp/ro/.npmrc"; mkdir -p "$tmp/cfgcache"
got=$(unset npm_config_cache; HOME="$tmp/ro"; TMPDIR="$tmp"; eval "$fn"; npm_cache_env "$tmp")
check "npm cache: a writable cache set in npmrc is kept" '[ -z "$got" ]'
chmod 755 "$tmp/ro/.npm"

# spec
s1=$("$team" spec csv builder --catalog claude-work --selection x --goal g --scope s)
check "spec numbers from 01" '[ "$s1" = "$F/specs/01-builder.md" ]'
check "spec fills Run" 'grep -qx "Run: run_test1" "$s1"'
check "spec resolves catalog" 'grep -q "\"agent\":\"claude\",\"model\":\"sonnet\",\"effort\":\"medium\"" "$s1"'
check "spec fills verify" 'grep -q "Evidence: npm test; npm run lint" "$s1"'
check "Spec line says none without spec.md" 'grep -qx "Spec: none (no to-spec for this feature)" "$s1"'
check "spec fills Output" 'grep -q "Output: $F/reports/01-builder.md" "$s1"'
check "a team-written spec has no FILL line" '! grep -q FILL: "$s1"'
"$team" spec csv builder --catalog claude-work >/dev/null 2>"$tmp/err"
check "spec refuses missing judgment fields by flag name" '[ $? -ne 0 ] && grep -q "missing --selection, --goal, --scope" "$tmp/err"'
check "spec takes tier from models.tiers" 'grep -q "Routing: {\"tier\":\"work\",\"catalog\":\"claude-work\"" "$s1"'
"$team" spec csv builder --kind fix >/dev/null 2>&1
check "fix spec without round refused" '[ $? -ne 0 ]'
"$team" spec csv builder --catalog nope >/dev/null 2>"$tmp/err"
check "unknown catalog refused, aliases listed" '[ $? -ne 0 ] && grep -q "aliases: both, claude-fast" "$tmp/err"'
"$team" spec csv builder --catalog claude-work --tier fast >/dev/null 2>"$tmp/err"
check "tier not containing the alias refused" '[ $? -ne 0 ] && grep -q "not in tier fast" "$tmp/err"'
"$team" spec csv builder --catalog both >/dev/null 2>"$tmp/err"
check "alias in two tiers needs --tier" '[ $? -ne 0 ] && grep -q "pass --tier" "$tmp/err"'
"$team" spec csv builder --catalog off >/dev/null 2>"$tmp/err"
check "disabled alias refused" '[ $? -ne 0 ] && grep -q disabled "$tmp/err"'
check "refused specs leave no file" '[ "$(ls "$F/specs" | wc -l | tr -d " ")" = 1 ]'

# task validation
sed -i '' 's/^Selection: .*/Selection: FILL: by hand/' "$s1"
t1=$("$team" task csv "$s1" --title one 2>"$tmp/err")
check "task never reads the spec file" 'grep -qx "Selection: x" "$s1"'
check "task marks Run and Task" 'grep -qx "{\"team\":\"task\",\"run\":\"run_test1\",\"task\":\"task_1\"}" "$tmp/err"'
check "task returns task id" '[ "$t1" = task_1 ]'
check "task title has role prefix" 'grep -q -- "--task-title builder: one" "$FAKE_LOG"'
check "task passes --run" 'grep task-create "$FAKE_LOG" | grep -q -- "--run run_test1"'

# dispatch
d=$("$team" dispatch csv "$t1" 2>"$tmp/err")
check "dispatch marks Run, Task and Dispatch" 'grep -qx "{\"team\":\"dispatch\",\"run\":\"run_test1\",\"task\":\"task_1\",\"dispatch\":\"ctx_1\"}" "$tmp/err"'
check "a claude dispatch repeats the sandbox warning" 'grep -q "Claude workers cannot write" "$tmp/err"'
jq --arg d "$repo/.team" '.sandbox.filesystem.allowWrite += [$d]' "$tmp/claude/settings.json" >"$tmp/s" && mv "$tmp/s" "$tmp/claude/settings.json"
check "dispatch returns dispatch" '[ "$(jq -r .dispatch <<<"$d")" = ctx_1 ]'
check "dispatch keeps open on workspace with routing" 'grep worker-start "$FAKE_LOG" | grep -q -- "--keep-open --worktree path:$tmp/wt/csv --agent claude --model sonnet --effort medium"'
check "routing.jsonl appended" '[ "$(jq -r .dispatch "$F/routing.jsonl")" = ctx_1 ]'
check "dispatch prefills the report with the Task identity" 'grep -q "^Task: task_1$" "$F/reports/01-builder.md" && grep -q "^Dispatch: ctx_1$" "$F/reports/01-builder.md" && grep -q "^Workspace: $tmp/wt/csv (branch feat/csv)$" "$F/reports/01-builder.md" && grep -q "^<!-- team skeleton.*team submit $F/reports/01-builder.md -->$" "$F/reports/01-builder.md"'
check "spec tells the worker to finish with team submit" 'grep -q "^Constraints: Finish: .*team submit <Output path>.*do not send worker_done yourself" "$s1"'
check "status treats a prefilled report as not written" '[ "$("$team" status csv --json | jq -r ".tasks[0].verdict")" = missing ]'
check "run.json records dispatch terminal" '[ "$(jq -r ".tasks.task_1.dispatches[0].terminal" "$F/run.json")" = term_1 ]'

# reviewer: own session, higher tier; the same agent is fine
s2=$("$team" spec csv reviewer --catalog codex-work 2>"$tmp/err")
check "reviewer at the Builder's tier refused at spec" '[ -z "$s2" ] && grep -q "not above the Builder" "$tmp/err"'
s3=$("$team" spec csv reviewer --catalog claude-top --name alt --selection x --goal g --scope s)
"$team" start csv "$s3" --title three --terminal term_1 >/dev/null 2>"$tmp/err"
check "reviewer in the Builder's terminal refused" '[ $? -ne 0 ] && grep -q "Builder.s session" "$tmp/err"'
d=$("$team" start csv "$s3" --title three)
check "reviewer on the Builder's agent at a higher tier dispatches" '[ "$(jq -r .dispatch <<<"$d")" = ctx_2 ] && grep worker-start "$FAKE_LOG" | tail -1 | grep -q -- "--agent claude --model opus"'
check "spec Peers lists builder dispatch" 'grep -q "Peers: task_1 builder dispatch:ctx_1" "$s3"'

# follow-up on kept terminal, failure path
s4=$("$team" spec csv builder --kind fix --round 1 --cause defect --catalog claude-work --selection x --goal g --scope s)
check "fix spec named -r1" '[ "$s4" = "$F/specs/03-builder-r1.md" ]'
t4=$("$team" task csv "$s4" --title "fix round 1")
FAKE_FAIL_START=1 "$team" dispatch csv "$t4" --terminal term_1 >/dev/null 2>"$tmp/err"
check "failed start exits nonzero" '[ $? -ne 0 ] && grep -q launch_failed "$tmp/err"'
check "failed start leaves routing.jsonl alone" '[ "$(wc -l <"$F/routing.jsonl" | tr -d " ")" = 2 ]'
"$team" dispatch csv "$s4" --terminal term_1 >/dev/null
check "terminal reuse omits agent flags" 'grep worker-start "$FAKE_LOG" | tail -1 | grep -q -- "--terminal term_1" && ! grep worker-start "$FAKE_LOG" | tail -1 | grep -q -- --agent'

# feature inference, start with a role, --reuse
cd "$tmp/wt/csv"
out=$("$team" spec reviewer --catalog claude-fast --goal "Review one" --scope "src/" --selection "cheap" 2>"$tmp/err")
check "Reviewer tier refused before the spec is written" '[ -z "$out" ] && grep -q "not above the Builder" "$tmp/err" && [ ! -f "$F/specs/04-reviewer.md" ]'
s5=$("$team" spec support-engineer --catalog claude-fast --goal "Find why X" --scope "src/" --selection "bounded read" --constraint "UI: ui_rules apply." --skill /s/prototype/SKILL.md --ref docs/a.md --ref docs/b.md)
check "--constraint, --skill and --ref are appended" 'grep -q "^Constraints: .*gortex.* UI: ui_rules apply.$" "$s5" && grep -q "^Skills: .*first; /s/prototype/SKILL.md$" "$s5" && grep -qx "Refs: docs/a.md; docs/b.md" "$s5"'
check "feature inferred from the worktree" '[ "$s5" = "$F/specs/04-support-engineer.md" ]'
check "spec --goal/--scope/--selection fill the lines" '! grep -q FILL: "$s5" && grep -qx "Selection: bounded read" "$s5" && grep -qx "Goal: Find why X" "$s5"'
check "Constraints carry matt, human_only and gortex from config" 'grep -q "^Constraints: .*Glossary: GLOSSARY.md. ADRs: docs/adr/. Human only (list for the PO, do not perform): on-device testing. Code search: gortex MCP first" "$s5"'
check "block-form catalog entry with tier fast" 'grep -q "\"tier\":\"fast\",\"catalog\":\"claude-fast\",\"agent\":\"claude\",\"model\":\"haiku\"" "$s5"'
rm "$s5"
"$team" start builder --catalog claude-work --goal "Fix X" >/dev/null 2>"$tmp/err"
check "start refuses missing judgment fields by flag name" '[ $? -ne 0 ] && grep -q "missing --selection, --scope" "$tmp/err"'
check "refused start writes no spec" '[ ! -f "$F/specs/04-builder.md" ]'
check "refused start creates no Task" '[ "$(grep -c task-create "$FAKE_LOG")" = 3 ]'
d=$("$team" start builder --kind delivery --round 2 --cause defect --reuse builder --goal "Fix X" --scope "src/" --selection "same worker" 2>"$tmp/err")
check "start with a role writes spec, Task and Dispatch" '[ -f "$F/specs/04-builder-r2.md" ] && [ "$(jq -r .task <<<"$d")" = task_4 ]'
check "default title from Goal, with the kind for a follow-up" 'grep task-create "$FAKE_LOG" | tail -1 | grep -q -- "--task-title builder: delivery r2: Fix X"'
check "--reuse dispatches to the role terminal" 'grep worker-start "$FAKE_LOG" | tail -1 | grep -q -- "--terminal term_1"'
check "--reuse copies the role Routing" 'grep -q "Routing: {\"tier\":\"work\",\"catalog\":\"claude-work\"" "$F/specs/04-builder-r2.md"'
cd "$repo"
"$team" init other --objective "Other" >/dev/null 2>"$tmp/err.other"
check "no warning once allowWrite covers .team" '[ -s "$tmp/err.other" ] && ! grep -q "Claude workers cannot write" "$tmp/err.other"'
"$team" status --json >/dev/null 2>"$tmp/err"
check "two features from main: asks which" '[ $? -ne 0 ] && grep -q "which feature" "$tmp/err"'
TEAM_FEATURE=csv "$team" status --json >/dev/null
check "TEAM_FEATURE picks the feature" '[ $? -eq 0 ]'
cp .team/config.yaml "$tmp/cfg"; printf 'models:\n  catalog: |\n    x\n' >.team/config.yaml
"$team" status csv >/dev/null 2>"$tmp/err"
check "unsupported YAML reports the file" '[ $? -ne 0 ] && grep -q "cannot read .*config.yaml" "$tmp/err"'
cp "$tmp/cfg" .team/config.yaml

# status
mkdir -p "$F/reports"; printf 'Role: builder\n\n## Result\nimplemented, verify green\n## Evidence\nx\n' >"$F/reports/01-builder.md"
out=$("$team" status csv --json)
check "status joins report verdict" '[ "$(jq -r ".tasks[0].verdict" <<<"$out")" = "implemented, verify green" ]'
check "status shows dispatch" '[ "$(jq -r ".tasks[1].dispatch" <<<"$out")" = ctx_2 ]'
"$team" status csv >"$tmp/st"
check "status table prints" '[ $? -eq 0 ] && grep -q "01-builder.md" "$tmp/st"'
check "status warns about a finished report not processed" 'grep -q "^warn: not processed: reports/01-builder.md" "$tmp/st" && [ "$("$team" status csv --json | jq -r ".warnings[0]")" != null ]'
cp "$F/handoff.md" "$tmp/hand"; seq 45 >>"$F/handoff.md"; "$team" status csv >"$tmp/st"; cp "$tmp/hand" "$F/handoff.md"
check "status warns about a long handoff" 'grep -q "^warn: handoff.md has .* lines" "$tmp/st"'
mv "$F/reports/01-builder.md" "$tmp/r1"
check "status says missing for a finished Task without report" '[ "$("$team" status csv --json | jq -r ".tasks[0].verdict")" = missing ] && [ "$("$team" status csv --json | jq -r ".tasks[1].verdict")" = - ]'
mv "$tmp/r1" "$F/reports/01-builder.md"

FAKE_FAIL_START=1 "$team" start csv support-engineer --catalog claude-fast --goal "Probe" --scope "src/" --selection x >/dev/null 2>"$tmp/err"
check "a refused start says how to settle the ready Task" '[ $? -ne 0 ] && grep -q "is ready with no worker.*team dispatch csv task_.*task-update --id task_" "$tmp/err"'
# fix and rereview rounds (feature other)
O="$repo/.team/other"; printf '# 01 thing\n' >"$O/issues/01-thing.md"
"$team" start other builder --catalog claude-work --ticket "$O/issues/01-thing.md" --selection x >/dev/null 2>&1
"$team" start other reviewer --catalog codex-top --ticket "$O/issues/01-thing.md" --selection y >/dev/null 2>&1
bterm=$(jq -r '[.tasks[] | select(.role=="builder")][0].dispatches[-1].terminal' "$O/run.json")
rterm=$(jq -r '[.tasks[] | select(.role=="reviewer")][0].dispatches[-1].terminal' "$O/run.json")
"$team" fix other >/dev/null 2>"$tmp/err"
check "fix refuses a missing review report" '[ $? -ne 0 ] && grep -q "reviewer report missing: $O/reports/02-reviewer.md" "$tmp/err"'
printf '## Result\npass\n' >"$O/reports/02-reviewer.md"; stored "$O/reports/02-reviewer.md" pass
"$team" fix other >/dev/null 2>"$tmp/err"
check "fix refuses a passing review" '[ $? -ne 0 ] && grep -q "is \"pass\", not changes requested" "$tmp/err"'
"$team" fix other --read-as "changes requested" >/dev/null 2>"$tmp/err"
check "no command takes --read-as" '[ $? -ne 0 ] && grep -q "unknown --read-as" "$tmp/err"'
"$team" rereview other >/dev/null 2>"$tmp/err"
check "rereview refuses when the last Builder Task is no fix" '[ $? -ne 0 ] && grep -q "is build, not a fix" "$tmp/err"'
rv=$(jq -r --arg o "$O/reports/02-reviewer.md" '.tasks | to_entries[] | select(.value.output==$o) | .key' "$O/run.json")
for f in "standards must" "spec should" "spec must"; do "$team" finding other add --task "$rv" --axis ${f% *} --severity ${f#* } --location a.sh:1 x >/dev/null; done
stored "$O/reports/02-reviewer.md" "changes requested"
"$team" fix other >/dev/null 2>&1
s=$O/specs/03-builder-r1.md
check "fix writes round 1 with the ticket and the review as Ref" '[ -f "$s" ] && grep -q "\"kind\":\"fix\",\"round\":1,\"cause\":\"defect\"" "$s" && grep -q "^Ticket: $O/issues/01-thing.md" "$s" && grep -q "^Refs: .*02-reviewer.md" "$s"'
check "fix dispatches to the Builder terminal" 'grep worker-start "$FAKE_LOG" | tail -1 | grep -q -- "--terminal $bterm"'
check "fix records the review as processed" 'processed "$O/run.json" reports/02-reviewer.md "^fix r1$" && ! grep -q Processed "$O/handoff.md"'
"$team" fix other >/dev/null 2>"$tmp/err"
check "a second fix for the same review is refused" '[ $? -ne 0 ] && grep -q "builder Task .* already follows reviewer Task" "$tmp/err"'
"$team" rereview other >/dev/null 2>"$tmp/err"
check "rereview refuses a missing fix report" '[ $? -ne 0 ] && grep -q "builder report missing" "$tmp/err"'
printf '## Result\nimplemented\n' >"$O/reports/03-builder-r1.md"; stored "$O/reports/03-builder-r1.md" implemented
reviewed=$(git -C "$tmp/wt/other" rev-parse HEAD); git -C "$tmp/wt/other" commit -q --allow-empty -m "fix S1"
jq --arg o "$O/reports/02-reviewer.md" --arg r "$reviewed" '(.tasks[] | select(.output==$o)).target=$r' "$O/run.json" >"$tmp/stored" && cp "$tmp/stored" "$O/run.json" # as team review stores it
"$team" rereview other >/dev/null 2>&1
check "rereview lists the prior finding IDs and the fix delta" 'grep -q "Prior findings: S1 Must fix, P1 Should fix, P2 Must fix; mark each" "$O/specs/04-reviewer-r1.md" && grep -q "Fix delta: git diff ${reviewed:0:9}..$(git -C "$tmp/wt/other" rev-parse --short HEAD)\\." "$O/specs/04-reviewer-r1.md"'
s=$O/specs/04-reviewer-r1.md
check "rereview writes round 1 with both reports as Refs" '[ -f "$s" ] && grep -q "\"kind\":\"re-review\",\"round\":1" "$s" && grep -q "^Refs: .*02-reviewer.md.*03-builder-r1.md" "$s"'
check "rereview dispatches to the Reviewer terminal" 'grep worker-start "$FAKE_LOG" | tail -1 | grep -q -- "--terminal $rterm"'
check "rereview records the fix as processed" 'processed "$O/run.json" reports/03-builder-r1.md "^re-review r1$"'
printf '## Result\nx\n' >"$O/reports/04-reviewer-r1.md"; stored "$O/reports/04-reviewer-r1.md" "changes requested"
"$team" fix other >/dev/null 2>&1
check "fix records the re-review as processed" 'processed "$O/run.json" reports/04-reviewer-r1.md "^fix r2$"'
check "fix after a failed re-review is round 2" '[ -f "$O/specs/05-builder-r2.md" ]'
printf '## Result\nimplemented\n' >"$O/reports/05-builder-r2.md"; stored "$O/reports/05-builder-r2.md" implemented; "$team" rereview other >/dev/null 2>&1
printf '## Result\nchanges requested\n' >"$O/reports/06-reviewer-r2.md"; stored "$O/reports/06-reviewer-r2.md" "changes requested"
"$team" fix other >/dev/null 2>"$tmp/err"
check "a third fix round waits for the PO" '[ $? -ne 0 ] && grep -q "two failed fix rounds; ask the PO" "$tmp/err" && [ ! -f "$O/specs/07-builder-r3.md" ]'
"$team" fix other --round 3 >/dev/null 2>&1
check "fix --round 3 after PO approval" '[ -f "$O/specs/07-builder-r3.md" ]'
check "reused fix Dispatch logs agent, model and effort in routing.jsonl" 'jq -s -e "map(select(.dispatch)) | length > 0 and all(.agent and .model and .effort)" "$O/routing.jsonl" >/dev/null'

# review, accept, close --merge (verify commands that run here)
cp .team/config.yaml "$tmp/cfg2"
setverify() { perl -0pi -e "s/  verify:\n(    - .*\n)+/  verify:\n    - \"$1\"\n/" .team/config.yaml; }
"$team" init rv --objective "Review flow" >/dev/null 2>&1
V="$repo/.team/rv"; W="$tmp/wt/rv"; printf '# 01 rv\n' >"$V/issues/01-rv.md"
"$team" start rv builder --catalog claude-work --ticket "$V/issues/01-rv.md" --selection x >/dev/null 2>&1
echo one >"$W/a.txt"; git -C "$W" add a.txt; git -C "$W" commit -qm "add a"
printf '## Result\nimplemented. a.txt added\n' >"$V/reports/01-builder.md"; stored "$V/reports/01-builder.md" implemented
"$team" review rv >/dev/null 2>"$tmp/err"
check "review needs the Orchestrator's catalog choice" '[ $? -ne 0 ] && grep -q "catalog required" "$tmp/err"'
"$team" review rv --catalog codex-top >/dev/null 2>&1
s=$V/specs/02-reviewer.md
check "review writes the spec with base...HEAD, ticket and Builder report" '[ -f "$s" ] && grep -q "^Ticket: $V/issues/01-rv.md" "$s" && grep -q "^Refs: $V/reports/01-builder.md" "$s" && grep -q "Review main...$(git -C "$W" rev-parse --short HEAD)" "$s" && grep -q "^Selection: Reviewer: codex-top" "$s"'
check "review starts a new worker on another agent" 'grep worker-start "$FAKE_LOG" | tail -1 | grep -q -- "--agent codex"'
check "review records the build as processed" 'processed "$V/run.json" reports/01-builder.md "^review$"'
"$team" review rv --catalog codex-top >/dev/null 2>"$tmp/err"
check "a second review of the same build is refused" '[ $? -ne 0 ] && grep -q "already follows" "$tmp/err"'
printf '## Result\nchanges requested\n' >"$V/reports/02-reviewer.md"; stored "$V/reports/02-reviewer.md" "changes requested"
"$team" accept rv >/dev/null 2>"$tmp/err"
check "accept refuses a review that is not pass" '[ $? -ne 0 ] && grep -q "not pass" "$tmp/err"'
printf '## Result\npass. clean\n' >"$V/reports/02-reviewer.md"; stored "$V/reports/02-reviewer.md" pass
setverify false
"$team" accept rv >/dev/null 2>"$tmp/err"
check "accept refuses when verify fails" '[ $? -ne 0 ] && grep -q "verify failed" "$tmp/err" && ! grep -q "Gate 2" "$V/handoff.md"'
setverify "test -f a.txt"
FAKE_FAIL_GATE=1 "$team" accept rv >/dev/null 2>"$tmp/err"
check "accept fails when Gate 2 cannot open, recording nothing, so a retry can complete" '[ $? -ne 0 ] && ! grep -q "Gate 2" "$V/handoff.md" && [ "$(jq "(.gates // []) | length" "$V/run.json")" = 0 ]'
echo deliver >"$V/reports/delivery.md"
out=$("$team" accept rv --material "$V/reports/delivery.md" 2>&1)
check "accept runs verify, records Gate 2 and sets the board" 'grep -q "verify ok (reused): test -f a.txt" <<<"$out" && processed "$V/run.json" reports/02-reviewer.md "^Gate 2 .PO.$" && grep -q "^- Stage: Gate 2 pending" "$V/handoff.md" && grep "worktree set" "$FAKE_LOG" | tail -1 | grep -q in-review'
check "accept opens Gate 2 as an Orca gate on the review Task with the report as material" 'grep -q "orchestration gate-create --task task_[0-9]* --question \[gate2\] .*(material: .*reports/" "$FAKE_LOG" && jq -e ".gates[0] | .name==\"gate2\" and .status==\"open\"" "$V/run.json" >/dev/null'
check "accept takes the delivery document as the Gate 2 material" 'jq -e ".gates[0].material == \"$V/reports/delivery.md\"" "$V/run.json" >/dev/null'
rows=$(jq -c '[.tasks[].processed]' "$V/run.json")
"$team" accept rv --material "$V/reports/delivery-revised.md" >/dev/null 2>"$tmp/err"
check "accept with other material than the open gate2 is refused before recording anything" '[ $? -ne 0 ] && grep -q "gate2 is open with material" "$tmp/err" && [ "$(jq -c "[.tasks[].processed]" "$V/run.json")" = "$rows" ]'
check "team accept --help lists --material" '"$team" accept --help | grep -q -- "accept \[feature\].*--material PATH"'
"$team" gate rv open gate2 --material "$V/handoff.md" >/dev/null 2>"$tmp/err"
check "a second open gate2 is refused, so one resolve closes it" '[ $? -ne 0 ] && grep -q "already open" "$tmp/err" && [ "$(jq "[.gates[] | select(.name==\"gate2\")] | length" "$V/run.json")" = 1 ]'
"$team" gate rv open gate1 --material "$V/handoff.md" --question "Spec ok?" >/dev/null 2>"$tmp/err"
check "gate open records the gate on the named Task" 'grep -q "gate-create --task task_[0-9]* --question \[gate1\] Spec ok?" "$FAKE_LOG"'
"$team" gate rv resolve gate1 --answer "yes, build" >/dev/null
check "gate resolve passes the PO answer and closes it" 'grep -q "gate-resolve --id gate_[0-9]* --resolution yes, build" "$FAKE_LOG" && [ "$("$team" gate rv list | grep -c "^resolved")" = 1 ]'
setverify true
echo main >"$repo/b.txt"; git -C "$repo" add b.txt; git -C "$repo" commit -qm "main moves"
setverify "test -f a.txt && test -f b.txt"
out=$("$team" close rv --merge --remove-worktree --delete-branch 2>&1)
check "close --merge makes a merge commit and verifies on base" '[ "$(git -C "$repo" log -1 --format=%P | wc -w | tr -d " ")" = 2 ] && grep -q "verify ok" <<<"$out" && [ "$(jq -r .closed.merged "$V/run.json")" = true ]'
# conflict and failed verify
"$team" init cf --objective "Conflict" >/dev/null 2>&1
echo feature >"$tmp/wt/cf/b.txt"; git -C "$tmp/wt/cf" commit -qam "feature b"
echo main2 >"$repo/b.txt"; git -C "$repo" commit -qam "main b"
"$team" close cf --merge >/dev/null 2>"$tmp/err"
check "a merge conflict aborts the merge and closes nothing" '[ $? -ne 0 ] && grep -q "conflict" "$tmp/err" && [ -z "$(git -C "$repo" status --porcelain --untracked-files=no)" ] && [ "$(jq -r .closed "$repo/.team/cf/run.json")" = null ]'
"$team" init vf --objective "Verify fails" >/dev/null 2>&1
echo c >"$tmp/wt/vf/c.txt"; git -C "$tmp/wt/vf" add c.txt; git -C "$tmp/wt/vf" commit -qm "add c"
setverify false
"$team" close vf --merge >/dev/null 2>"$tmp/err"
check "a failed verify after the merge keeps the commit and closes nothing" '[ $? -ne 0 ] && grep -q "ORIG_HEAD" "$tmp/err" && [ -f "$repo/c.txt" ] && [ "$(jq -r .closed "$repo/.team/vf/run.json")" = null ]'
cp "$tmp/cfg2" .team/config.yaml

# dispatch --catalog: retry on another entry of the same tier
d=$("$team" dispatch csv task_1 --catalog codex-work 2>"$tmp/err")
check "dispatch --catalog starts the new entry and logs it" 'grep worker-start "$FAKE_LOG" | tail -1 | grep -q -- "--agent codex --model gpt-x --effort medium" && [ "$(tail -1 "$F/routing.jsonl" | jq -r .catalog)" = codex-work ]'
"$team" dispatch csv task_1 --catalog claude-fast >/dev/null 2>"$tmp/err"
check "dispatch --catalog refuses another tier" '[ $? -ne 0 ] && grep -q "claude-fast is not in tier work" "$tmp/err"'
"$team" dispatch csv task_1 --catalog codex-work --terminal term_1 >/dev/null 2>"$tmp/err"
check "dispatch --catalog excludes --terminal" '[ $? -ne 0 ] && grep -q "excludes --terminal" "$tmp/err"'

# submit: worker side
R="$F/reports/01-builder.md"; WS="$tmp/wt/csv"
printf 'Role: builder\nDispatch: ctx_1\n\n## Result\nimplemented\n## Evidence\nx\n' >"$R"
"$team" dispatch csv task_1 --terminal term_1 >/dev/null 2>"$tmp/err"
check "a re-dispatch keeps the earlier report under its Dispatch" 'grep -q "^implemented$" "$F/reports/01-builder-ctx_1.md" && grep -q "^<!-- team skeleton" "$R" && grep -q "kept earlier report" "$tmp/err"'
D=$(sed -n 's/^Dispatch: //p' "$R")
: >"$FAKE_LOG"
"$team" submit "$R" 2>"$tmp/err"
check "submit refuses FILL lines and sends nothing" '[ $? -ne 0 ] && grep -q "unfilled FILL lines" "$tmp/err" && ! grep -q send "$FAKE_LOG"'
fill() { python3 - "$R" "$1" "$2" <<'P'
import sys; p, res, ev = sys.argv[1:]; t = open(p).read().split("\n")
out = []
for i, l in enumerate(t):
    if l.startswith("FILL:"): l = res if t[i-1] == "## Result" else ev
    out.append(l)
open(p, "w").write("\n".join(out))
P
}
cp "$R" "$tmp/skel"
fill "Implemented. --csv works." "criterion 1: npm test ok"
"$team" submit "$R" 2>"$tmp/err"
check "submit refuses a typed verdict" '[ $? -ne 0 ] && grep -q "starts with a verdict word" "$tmp/err"'
cp "$tmp/skel" "$R"; fill "--csv works." "criterion 1: npm test ok"
touch "$WS/stray.txt"
"$team" submit "$R" 2>"$tmp/err"
check "submit refuses implemented on a dirty tree" '[ $? -ne 0 ] && grep -q "uncommitted changes in $WS: stray.txt" "$tmp/err"'
rm "$WS/stray.txt"
"$team" submit "$R" 2>"$tmp/err"
check "submit wants a green team verify at HEAD for implemented" '[ $? -ne 0 ] && grep -q "needs a green verify at HEAD: run team verify (no ok .*/logs/verify-" "$tmp/err"'
VLOG="$F/logs/verify-$(git -C "$WS" rev-parse --short=12 HEAD).log"
setverify false; (cd "$WS" && "$team" verify >"$tmp/out" 2>&1); rc=$?
check "verify from the worktree logs a failed run under the sha" '[ $rc -ne 0 ] && grep -q "verify FAILED: false" "$tmp/out" && [ "$(tail -1 "$VLOG")" = "# result: failed" ]'
setverify true; (cd "$WS" && "$team" verify >"$tmp/out" 2>&1)
check "verify passes and names sha and tree state" 'grep -q "^verify at $(git -C "$WS" rev-parse HEAD) (clean), log $VLOG" "$tmp/out" && grep -q "^verify ok: true$" "$tmp/out"'
out=$(cd "$WS" && "$team" verify --reuse 2>&1)
check "verify --reuse keeps a green log at the same clean HEAD" 'grep -q "reused $VLOG" <<<"$out" && grep -q "^verify ok (reused): true$" <<<"$out"'
touch "$WS/stray.txt"; out=$(cd "$WS" && "$team" verify --reuse 2>&1); rm "$WS/stray.txt"
check "verify on a dirty tree reruns into a -dirty log that does not count" 'grep -q "does not count" <<<"$out" && [ -f "${VLOG%.log}-dirty.log" ]'
perl -pi -e "s/serial: false/serial: true/" .team/config.yaml; mkdir -p .team/.verify.lock; echo 999999 >.team/.verify.lock/pid
out=$(cd "$WS" && "$team" verify 2>&1)
check "serial verify clears a stale lock and releases its own" 'grep -q "verify ok: true" <<<"$out" && [ ! -d .team/.verify.lock ]'
perl -pi -e "s/serial: true/serial: false/" .team/config.yaml # the verify list stays the one the green log ran
"$team" submit "$R" 2>"$tmp/err"
check "submit without an Orca session asks for --from" '[ $? -ne 0 ] && grep -q "pass --from" "$tmp/err"'
out=$(ORCA_PANE_KEY=pane-1 "$team" submit "$R" --summary "Added --csv.")
check "submit sends worker_done with identity, outcome and report" 'grep -q -- "orchestration send --from orca_session_id:sess-1 --type worker_done --subject builder: implemented. --csv works. --body Added --csv. Report: $R --task-id task_1 --dispatch-id $D --outcome succeeded --report-path $R" "$FAKE_LOG" && grep -q "worker_done sent (succeeded)" <<<"$out"'
check "submit records Revision and drops the skeleton and unused sections" '[ "$(sed -n "s/^Revision: //p" "$R")" = "$(git -C "$WS" rev-parse HEAD) (clean)" ] && [ "$(sed -n 6p "$R")" = "Revision: $(git -C "$WS" rev-parse HEAD) (clean)" ] && [ "$(head -1 "$R")" = "Role: builder" ] && ! grep -q -e "^<!--" -e "^OPTIONAL" -e "^## Changed paths" -e "^## Leftovers" "$R" && grep -q "^## Evidence$" "$R"'
cp "$tmp/skel" "$R"; fill "--csv untested." "npm test: command not found"
: >"$FAKE_LOG"; "$team" submit "$R" --from orca_session_id:x --blocked "npm missing" >/dev/null
check "submit sends outcome failed for blocked" 'grep -q -- "--from orca_session_id:x .*--outcome failed" "$FAKE_LOG"'
cp "$tmp/cfg2" .team/config.yaml
cp "$tmp/skel" "$R"; fill "one left" "x"; : >"$FAKE_LOG"
out=$("$team" submit "$R" --partial "one left" --check)
check "submit --check validates without sending" '[ $? -eq 0 ] && grep -q "report ok: builder, partial" <<<"$out" && [ ! -s "$FAKE_LOG" ]'
RV="$F/reports/99-reviewer.md"; rt=$(jq -r '[.tasks | to_entries[] | select(.value.role=="reviewer")][0].key' "$F/run.json")
printf 'Role: reviewer\nRun: r\nTask: %s\nDispatch: d\nWorkspace: %s (branch feat/csv)\nRevision: x\n\n## Result\npass. S1\n## Evidence\nverify rerun\n' "$rt" "$WS" >"$RV"
"$team" submit "$RV" --check 2>"$tmp/err"
check "submit refuses a typed pass" '[ $? -ne 0 ] && grep -q "starts with a verdict word" "$tmp/err"'
perl -pi -e 's/^pass\. S1/main...HEAD/' "$RV"
"$team" finding csv add --task "$rt" --axis standards --severity must --location a.sh:1 "broken" >/dev/null
"$team" submit "$RV" --from orca_session_id:x >/dev/null
check "submit generates the Reviewer findings and stores the verdict" 'grep -qx "changes requested." "$RV" && grep -qx -- "- S1 Must fix. a.sh:1: broken" "$RV" && grep -qx "No findings." "$RV" && [ "$(jq -r --arg t "$rt" ".tasks[\$t].verdict" "$F/run.json")" = "changes requested" ]'
# pr-preflight
git init -q --bare "$tmp/origin.git"; git -C "$repo" remote add origin "$tmp/origin.git"; git -C "$repo" push -q origin main
echo x >"$WS/w.txt"; git -C "$WS" add w.txt; git -C "$WS" -c user.email=other@x -c user.name=Other commit -qm "WIP: try"
echo y >"$WS/d.txt"; git -C "$WS" add d.txt; git -C "$WS" commit -qm "wip: dead"; git -C "$WS" rm -q d.txt; git -C "$WS" commit -qm "drop d"
out=$("$team" pr-preflight csv main 2>&1)
check "pr-preflight flags another author's commit on no remote" 'grep -q "^ask PO: [0-9a-f]* by other@x (WIP: try)" <<<"$out"'
check "pr-preflight measures live wip lines" 'grep -q "(WIP: try): 1 live line(s); squash" <<<"$out" && grep -q "(wip: dead): no live lines; safe to drop" <<<"$out" && grep -q "^preflight: 2 item(s) for the PO" <<<"$out"'
git -C "$WS" push -q origin HEAD:refs/heads/feat/csv
check "a pushed commit is no longer an ask" '! "$team" pr-preflight csv main | grep -q "^ask PO"'

# retry
"$team" retry csv task_2 >/dev/null 2>"$tmp/err"
check "retry needs a reason" '[ $? -ne 0 ] && grep -q "reason required" "$tmp/err"'
"$team" retry csv task_1 --reason x >/dev/null 2>"$tmp/err"
check "retry refuses a completed Task" '[ $? -ne 0 ] && grep -q "task_1 is completed" "$tmp/err"'
old=$(jq -r ".tasks.task_2.dispatches[-1].id" "$F/run.json"); seq 50 | sed "s/^/pad worker-start /" >"$FAKE_LOG" # fresh log, new Dispatch IDs
out=$("$team" retry csv task_2 --reason "Insufficient balance" 2>/dev/null)
check "retry stops, sets ready and dispatches again" 'grep -q "worker-stop --dispatch $old" "$FAKE_LOG" && grep -q "task-update --id task_2 --status ready" "$FAKE_LOG" && grep -q "worker-start --run run_test1 --task task_2 --keep-open --worktree" "$FAKE_LOG" && [ "$(jq -r .dispatch <<<"$(tail -1 <<<"$out")")" != "$old" ]'
"$team" retry csv task_2 --reason again --catalog codex-top >/dev/null 2>&1
"$team" retry csv task_2 --reason third >/dev/null 2>&1
check "retry without --catalog keeps the failed Dispatch's entry" '[ "$(tail -1 "$F/routing.jsonl" | jq -r .catalog)" = codex-top ] && grep -q "| codex-top | third$" "$F/handoff.md"'
check "retry records the reason in the handoff" 'grep -q "^- Retry: task_2 | $old -> ctx_[0-9]* | .* | Insufficient balance$" "$F/handoff.md"'

# agents: discovery and --check, against fake CLIs and a fake HOME
A="$tmp/agents"; mkdir -p "$A/bin" "$A/home/.codex" "$A/home/.claude" "$A/repo/.team"
printf '#!/bin/sh\ncat <<X\n  --effort <level>   Effort level\n                     (low, medium, high)\n  --model <model>    alias (e.g. '"'"'fable'"'"' or '"'"'opus'"'"')\n  --other\nX\n' >"$A/bin/claude"
printf '#!/bin/sh\n' >"$A/bin/codex"; printf '#!/bin/sh\n' >"$A/bin/hermes"; chmod +x "$A/bin/"*
echo '{"models":[{"slug":"gx-1","visibility":"list","supported_reasoning_levels":[{"effort":"low"},{"effort":"high"}]},{"slug":"hidden","visibility":"hide"}]}' >"$A/home/.codex/models_cache.json"
printf 'model = "gx-1"\nmodel_reasoning_effort = "low"\n' >"$A/home/.codex/config.toml"
printf 'model:\n  default: m-9\n  provider: acme\n' >"$A/home/.hermes.yaml"; mkdir -p "$A/home/.hermes"; mv "$A/home/.hermes.yaml" "$A/home/.hermes/config.yaml"
ag() { (cd "$A/repo" && HOME="$A/home" CLAUDE_CONFIG_DIR="$A/home/.claude" PATH="$A/bin:/usr/bin:/bin:$(dirname "$(command -v node)")" "$team" agents "$@"); }
j=$(ag --json)
check "agents lists every Orca agent with its CLI" '[ "$(jq -r "[.agents[].id] | join(\",\")" <<<"$j")" = claude,codex,hermes,ghost ] && [ "$(jq -r ".agents[3].cli" <<<"$j")" = null ]'
check "agents reads codex models, efforts and default" '[ "$(jq -c "[.agents[1].models[] | .id + \":\" + (.efforts | join(\"|\"))]" <<<"$j")" = "[\"gx-1:low|high\"]" ] && [ "$(jq -r ".agents[1].default.model" <<<"$j")" = gx-1 ]'
check "agents reads claude aliases and efforts from --help" '[ "$(jq -c ".agents[0] | [(.models | map(.id)), .launch.effort]" <<<"$j")" = "[[\"haiku\",\"sonnet\",\"opus\",\"fable\"],[\"low\",\"medium\",\"high\"]]" ]'
check "agents marks hermes as launched with its own model" '[ "$(jq -c ".agents[2] | [.launch.model, .default.model]" <<<"$j")" = "[false,\"acme/m-9\"]" ]'
git -C "$A/repo" init -q
cat >"$A/repo/.team/config.yaml" <<'X'
models:
  catalog:
    c-fast: {agent: claude, model: haiku, effort: low}
    c-top: {agent: claude, model: opus, effort: high}
    x-work: {agent: codex, model: gx-1, effort: medium}
    x-gone: {agent: codex, model: gx-2, effort: null}
    h-any: {agent: hermes, model: m-9, effort: null}
    g-off: {agent: zed, model: null, enabled: false}
  tiers:
    fast: [c-fast, h-any]
    work: [x-work, x-gone, nope]
    top: [x-work]
X
out=$(ag --check); rc=$?
check "agents --check fails on config errors" '[ $rc -ne 0 ] && grep -q "error(s)" <<<"$out"'
check "--check: effort unsupported by the model" 'grep -q "error: catalog.x-work: gx-1 supports effort low|high, not medium" <<<"$out"'
check "--check: model missing from a complete list" 'grep -q "error: catalog.x-gone: model gx-2 is not in" <<<"$out"'
check "--check: haiku with effort" 'grep -q "error: catalog.c-fast: Orca refuses an effort for haiku" <<<"$out"'
check "--check: model on an agent Orca launches with its own config" 'grep -q "error: catalog.h-any: Orca ignores --model for hermes" <<<"$out"'
check "--check: tier alias not in catalog" 'grep -q "error: tiers.work: nope is not in catalog" <<<"$out"'
check "--check: a disabled entry of a missing agent is only a warning" 'grep -q "warn:  catalog.g-off: agent zed is not installed" <<<"$out" && ! grep -q "error: catalog.g-off" <<<"$out"'
cat >"$A/repo/.team/config.yaml" <<'X'
models:
  catalog:
    c-fast: {agent: claude, model: haiku, effort: null}
    c-top: {agent: claude, model: opus, effort: high}
    x-work: {agent: codex, model: gx-1, effort: high}
    h-any: {agent: hermes, model: null, effort: null}
  tiers:
    fast: [c-fast, h-any]
    work: [x-work, c-top]
    top: [c-top, x-work]
X
out=$(ag --check); rc=$?
check "agents --check passes a valid catalog" '[ $rc -eq 0 ] && grep -q "^models: ok$" <<<"$out"'

# solo: a PO-invoked qc session works its own Task (separate repo, no config)
solo="$tmp/solo"; mkdir -p "$solo"; git -C "$solo" init -q -b main && git -C "$solo" commit -q --allow-empty -m init && git -C "$solo" switch -q -c feat/api
SF="$solo/.team/api"; : >"$FAKE_LOG"
out=$(cd "$solo" && ORCA_TERMINAL_HANDLE=term_me "$team" solo api --role qc --goal "Add GET /health" 2>"$tmp/err")
check "solo exits 0 on the current branch" '[ $? -eq 0 ] && [ "$(git -C "$solo" symbolic-ref --short HEAD)" = feat/api ]'
check "solo inits on the current checkout (no worktree)" '! grep -q "worktree create" "$FAKE_LOG" && [ "$(jq -r .workspace.path "$SF/run.json")" = "$solo" ]'
check "solo writes the spec and creates the Task" 'grep -q "^Role: qc$" "$SF/specs/01-qc.md" && grep -q -- "task-create --run run_test1 --spec-file $SF/specs/01-qc.md --task-title qc: Add GET /health" "$FAKE_LOG"'
check "solo dispatches the Task to its own terminal" 'grep -q -- "orchestration dispatch --task task_1 --to term_me --run run_test1" "$FAKE_LOG" && [ "$(jq -r ".tasks.task_1.self.dispatch" "$SF/run.json")" = ctx_self1 ] && [ "$(jq -r ".tasks.task_1.dispatches|length" "$SF/run.json")" = 0 ]'
check "solo marks init, task and dispatch for the dashboard" 'grep -q "\"team\":\"init\"" "$tmp/err" && grep -q "\"team\":\"task\"" "$tmp/err" && grep -q "\"team\":\"dispatch\",\"run\":\"run_test1\"" "$tmp/err"'
check "solo prefills the report and handoff names the role" 'grep -q "^Role: qc$" "$SF/reports/01-qc.md" && grep -q "^Dispatch: ctx_self1$" "$SF/reports/01-qc.md" && grep -q "^- Skills: qc.$" "$SF/handoff.md"'
check "solo excludes .team in a repo without init-team" 'git -C "$solo" check-ignore -q .team'
check "solo prints the Task and report" '[ "$(jq -r .task <<<"$out")" = task_1 ] && [ "$(jq -r .report <<<"$out")" = "$SF/reports/01-qc.md" ]'
(cd "$solo" && ORCA_TERMINAL_HANDLE=term_me "$team" solo api --role qc --goal "Add GET /health" >/dev/null 2>"$tmp/err")
check "solo rerun resumes the open Task" '[ "$(grep -c task-create "$FAKE_LOG")" = 1 ] && grep -q "resuming task_1" "$tmp/err" && [ ! -f "$SF/specs/02-qc.md" ]'
(cd "$solo" && "$team" solo api --role builder --goal x >/dev/null 2>"$tmp/err")
check "solo refuses a worker role" '[ $? -ne 0 ] && grep -q "role must be qc" "$tmp/err"'
SR="$SF/reports/01-qc.md"
python3 - "$SR" <<'P'
import sys; p = sys.argv[1]; t = open(p).read().split("\n")
open(p, "w").write("\n".join(("no staging" if t[i-1] == "## Result" else "curl ok") if l.startswith("FILL:") else l for i, l in enumerate(t)))
P
: >"$FAKE_LOG"; out=$(cd "$solo" && "$team" submit "$SR" --verdict blocked)
rc=$?; check "solo submit blocked keeps the Task in progress, records it as processed" '[ $rc -eq 0 ] && ! grep -q -e task-update -e "orchestration send" "$FAKE_LOG" && processed "$SF/run.json" reports/01-qc.md "^PO$" && [ "$(jq -r ".tasks.task_1.done // empty" "$SF/run.json")" = "" ]'
perl -pi -e "s/^no staging/GET \/health/" "$SR"
: >"$FAKE_LOG"; out=$(cd "$solo" && "$team" submit "$SR" --verdict ship)
check "solo submit ship completes the Task" 'grep -q -- "task-update --id task_1 --run run_test1 --status completed --result ship. GET /health" "$FAKE_LOG" && [ "$(jq -r .tasks.task_1.done "$SF/run.json")" = ship ] && grep -q "Task task_1: completed" <<<"$out"'

# solo again once the Task is done: a new session takes over the Run first; a refused Task leaves no spec
: >"$FAKE_LOG"; (cd "$solo" && FAKE_FAIL_TASK=1 "$team" solo api --role qc --goal "QC api" >/dev/null 2>"$tmp/err")
check "solo on an existing Run calls run-use; a refused task-create removes its spec" '[ $? -ne 0 ] && grep -q "orchestration run-use --id run_test1" "$FAKE_LOG" && [ ! -f "$SF/specs/02-qc.md" ] && grep -q "removed $SF/specs/02-qc.md" "$tmp/err"'

# solo --role qc: tests the current branch, its report has QC sections and verdicts
qcr="$tmp/qcr"; mkdir -p "$qcr"; git -C "$qcr" init -q -b main && git -C "$qcr" commit -q --allow-empty -m init && git -C "$qcr" switch -q -c fix/login
QF="$qcr/.team/login"; : >"$FAKE_LOG"
out=$(cd "$qcr" && ORCA_TERMINAL_HANDLE=term_me "$team" solo login --role qc --goal "QC fix/login" 2>"$tmp/err")
check "qc solo stays on the current branch and records it" '[ $? -eq 0 ] && [ "$(git -C "$qcr" symbolic-ref --short HEAD)" = fix/login ] && [ "$(jq -r .workspace.branch "$QF/run.json")" = fix/login ]'
QR=$(jq -r .report <<<"$out")
check "qc spec and report carry the qc kind and sections" 'grep -q "\"kind\":\"qc\"" "$QF/specs/01-qc.md" && grep -q "^## Human review$" "$QR" && grep -q "ship, fix first, needs human, blocked" "$QR"'
python3 - "$QR" <<'P'
import sys; p = sys.argv[1]; t = open(p).read().split("\n")
open(p, "w").write("\n".join(("login accepts an empty password" if t[i-1] == "## Result" else "Q1 blocker") if l.startswith("FILL:") else l for i, l in enumerate(t)))
P
: >"$FAKE_LOG"; out=$(cd "$qcr" && "$team" submit "$QR" --verdict "fix first")
check "qc submit fix first completes the Task without a verify log" '[ $? -eq 0 ] && grep -q -- "--status completed --result fix first. login" "$FAKE_LOG" && [ "$(jq -r ".tasks.task_1.done" "$QF/run.json")" = "fix first" ]'

# read, close
: >"$FAKE_LOG"  # the close checks below count this feature's calls only
out=$("$team" read csv builder --last 2)
check "read follows the cursor to the tail, skips textless messages" 'grep -q "tail message" <<<"$out" && grep -q "^--- user" <<<"$out" && ! grep -q "tool_use" <<<"$out"'
check "init links do not dirty the worktree" '[ -z "$(git -C "$tmp/wt/csv" status --porcelain)" ]'
touch "$tmp/wt/csv/dirty.txt"
"$team" close csv --remove-worktree >/dev/null 2>"$tmp/err"
check "close refuses a dirty worktree before releasing" '[ $? -ne 0 ] && grep -q "uncommitted" "$tmp/err" && ! grep -q worker-release "$FAKE_LOG"'
rm "$tmp/wt/csv/dirty.txt"
(cd "$tmp/wt/csv" && "$team" close csv --remove-worktree >/dev/null 2>"$tmp/err")
check "close refuses from inside the worktree" '[ $? -ne 0 ] && grep -q "outside" "$tmp/err"'
out=$("$team" close csv --remove-worktree --delete-branch)
check "close releases every recorded Dispatch" '[ "$(grep -c worker-release "$FAKE_LOG")" = "$(jq "[.tasks[].dispatches[].id] | unique | length" "$F/run.json")" ]'
check "close sets board completed and removes the worktree with its branch" 'grep -q -- "--workspace-status completed" "$FAKE_LOG" && grep "worktree rm" "$FAKE_LOG" | grep -q -- "--worktree path:$tmp/wt/csv --delete-branch"'
check "close records itself in run.json" '[ "$(jq -r .closed.worktreeRemoved "$F/run.json")" = true ]'

echo "1..$n"; [ $fails = 0 ] && echo "all passed" || { echo "$fails failed"; exit 1; }
