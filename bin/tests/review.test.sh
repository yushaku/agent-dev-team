#!/usr/bin/env bash
# Tests for the review rounds of bin/team: precheck, findings by ID, base per ticket, accept at the reviewed
# revision. Fake orca, scratch git repo. Run: bash bin/tests/review.test.sh
set -uo pipefail
team="$(cd "$(dirname "$0")" && pwd)/../team"
tmp=$(cd "$(mktemp -d "${TMPDIR:-/tmp}/review-test.XXXXXX")" && pwd -P) && [ -n "$tmp" ] || { echo "review.test: no scratch dir" >&2; exit 2; }
trap 'rm -rf "$tmp"' EXIT
fails=0; n=0
check() { n=$((n+1)); if eval "$2"; then echo "ok $n - $1"; else fails=$((fails+1)); echo "not ok $n - $1"; echo "  $2"; fi; }

mkdir -p "$tmp/bin"
cat >"$tmp/bin/orca" <<'X'
#!/usr/bin/env bash
echo "$*" >>"$FAKE_LOG"
c=$(wc -l <"$FAKE_LOG" | tr -d ' ')
case "$1 $2" in
  "orchestration run-create") echo '{"ok":true,"result":{"runId":"run_1"}}';;
  "orchestration task-create")
    # a commit landing while the review's Task is being created
    [ -z "${FAKE_COMMIT_IN:-}" ] || (cd "$FAKE_COMMIT_IN" && echo moved >moved.txt && git add moved.txt && git commit -qm "during task creation")
    echo "{\"ok\":true,\"result\":{\"taskId\":\"task_$c\"}}";;
  "orchestration worker-start") echo "{\"ok\":true,\"result\":{\"dispatchId\":\"ctx_$c\",\"terminal\":\"term_$c\"}}";;
  "orchestration gate-create") echo "{\"ok\":true,\"result\":{\"gate\":{\"id\":\"gate_$c\"}}}";;
  *) echo '{"ok":true,"result":{}}';;
esac
X
# fake gitleaks: a leak when secret.txt exists
cat >"$tmp/bin/gitleaks" <<'X'
#!/usr/bin/env bash
echo x >>"$FAKE_LOG.gitleaks"
[ -f secret.txt ] || exit 0
printf 'Finding: REDACTED\nFile:        secret.txt\nLine:        1\n'; exit 9
X
chmod +x "$tmp/bin/"*
export PATH="$tmp/bin:$PATH" TEAM_ORCA_BIN="$tmp/bin/orca" FAKE_LOG="$tmp/orca.log" CLAUDE_CONFIG_DIR="$tmp/claude" AGENT_SKILLS_DIR=/skills
repo="$tmp/repo"; mkdir -p "$repo/.team" "$repo/tests"; : >"$FAKE_LOG"; cd "$repo"
git init -q -b main; git config user.email t@example.com; git config user.name T
printf 'assert 1\nassert 2\nassert 3\n' >tests/a.test.js; echo x >tests/old.test.js; echo base >shared.txt
echo .team >.git/info/exclude; git add .; git commit -qm init
cat >.team/config.yaml <<'X'
branches:
  base: main
commands:
  verify:
    - "true"
models:
  catalog:
    w: {agent: claude, model: m, effort: low}
    t: {agent: codex, model: m, effort: high}
  tiers:
    work: [w]
    top: [t]
X
git switch -q -c feat/f
"$team" init f --objective "Two tickets" --here >/dev/null 2>"$tmp/err" || cat "$tmp/err"
F="$repo/.team/f"
for i in 01 02; do printf '# %s\n\n- [ ] [Builder] behaviour %s\n' $i $i >"$F/issues/$i-t.md"; done
report() { # file verdict standards spec
  printf 'Role: reviewer\nWorkspace: %s (branch feat/f)\nRevision: %s (clean)\n\n## Result\n%s\n## Evidence\nx\n## Standards\n%s\n## Spec\n%s\n' "$repo" "$(git rev-parse HEAD)" "$2" "$3" "$4" >"$1"; }
built() { printf 'Role: builder\nWorkspace: %s (branch feat/f)\nRevision: x\n\n## Result\nimplemented\n## Evidence\nx\n## Findings\n%s\n' "$repo" "${2:-none}" >"$1"; }

# Both tickets exist as Tasks before the first review, as in a planned Run.
"$team" start f builder --catalog w --ticket "$F/issues/01-t.md" --selection x >/dev/null 2>&1
s2=$("$team" spec f builder --catalog w --ticket "$F/issues/02-t.md" --selection x)
t2=$("$team" task f "$s2" 2>/dev/null)
echo one >one.txt; git add .; git commit -qm "ticket 1"; built "$F/reports/01-builder.md"
"$team" review f --catalog t >/dev/null 2>"$tmp/err"
R1="$F/specs/03-reviewer.md"
check "the first review starts at the base branch and gets the precheck log" 'grep -q "Review main\.\.\." "$R1" && grep -q "^Refs: .*logs/precheck-$(git rev-parse --short=12 HEAD)-[0-9]*.log" "$R1"'
check "precheck lists the ticket criteria" 'grep -q "^criterion: \[Builder\] behaviour 01$" "$F"/logs/precheck-$(git rev-parse --short=12 HEAD)-*.log'

# findings and the verdict
P="$F/reports/03-reviewer.md"
report "$P" "pass" "No findings." "- **SP-01 · Must fix · Broken.** one.txt:1"
"$team" submit "$P" --check 2>"$tmp/err"; rc=$?; check "submit refuses pass with an open Must fix" '[ $rc -ne 0 ] && grep -q "pass with open Must fix findings: SP-01" "$tmp/err"'
report "$P" "changes requested" "- S1 Should fix. x" "No findings."
"$team" submit "$P" --check 2>"$tmp/err"; check "submit refuses changes requested for Should fix alone" 'grep -q "without an open Must fix" "$tmp/err"'
report "$P" "changes requested" "- S1 naming. x" "- P1 Must fix. y"
"$team" submit "$P" --check 2>"$tmp/err"; check "submit refuses a finding without a severity" 'grep -q "without a severity: S1" "$tmp/err"'
report "$P" "changes requested" "- S1 Should fix. x
- **S2 Must fix.** Closed files leak" "- **SP-01 · Must fix · Broken.** one.txt:1
- SP-02 (Must fix) resolved at a:1"
"$team" submit "$P" --check >/dev/null 2>"$tmp/err"; check "submit accepts a consistent report" '[ ! -s "$tmp/err" ]'

"$team" fix f >/dev/null 2>"$tmp/err"
B="$F/reports/04-builder-r1.md"
check "fix picks the reviewed Task and prefills one line per open finding" 'grep -q "^FILL: SP-01 Must fix: fixed" "$B" && grep -q "^FILL: S2 Must fix" "$B" && grep -q "^OPTIONAL: S1 Should fix" "$B" && ! grep -q "SP-02" "$B"'
echo two >one.txt; git commit -qam "fix"; (cd "$repo" && "$team" verify f >/dev/null 2>&1)
built "$B" "SP-01 fixed"
"$team" submit "$B" --check 2>"$tmp/err"; check "submit refuses a fix that leaves a Must fix unanswered" 'grep -q "not answered under ## Findings: S2 " "$tmp/err"'
built "$B" "SP-01 fixed
S2 rejected: no handle is opened"
check "submit accepts a fix that answers each Must fix" '"$team" submit "$B" --check >/dev/null 2>&1'
"$team" rereview f >/dev/null 2>"$tmp/err"
RR="$F/reports/05-reviewer-r1.md"
check "rereview hands over every ID format and prefills them per axis" 'grep -q "Prior findings: S1 Should fix, S2 Must fix, SP-01 Must fix; mark each" "$F/specs/05-reviewer-r1.md" && [ "$(section() { awk -v h="## $1" "\$0==h{f=1;next} f&&/^## /{exit} f" "$RR"; }; section Standards | grep -c "^FILL: - S")" = 2 ] && grep -q "^FILL: - SP-01 Must fix: resolved or not" "$RR"'
report "$RR" "pass" "- S1 and S2 are resolved. a:1" "No findings."
"$team" submit "$RR" --check 2>"$tmp/err"; check "submit refuses a re-review that skips a prior finding" 'grep -q "prior findings not marked: SP-01 " "$tmp/err"'
report "$RR" "blocked" "No findings." "No findings."
check "a blocked re-review need not mark the prior findings" '"$team" submit "$RR" --check >/dev/null 2>&1'
check "a re-review loads only the team-reviewer skill" 'grep -qx "Skills: /skills/team-reviewer/SKILL.md first" "$F/specs/05-reviewer-r1.md"'
extra=$("$team" spec f reviewer --catalog t --kind re-review --round 1 --goal g --scope s --selection x --skill /x/SKILL.md)
check "a re-review adds the --skill extras" 'grep -qx "Skills: /skills/team-reviewer/SKILL.md first; /x/SKILL.md" "$extra"'; rm "$extra"
check "a first review loads code-review too" 'grep -q "^Skills: .*/skills/code-review/SKILL.md" "$R1"'
report "$RR" "pass" "- S1 and S2 are resolved. a:1" "- SP-01 Must fix: resolved. one.txt:1"
check "submit accepts a re-review that marks each" '"$team" submit "$RR" --check >/dev/null 2>&1'
passed=$(git rev-parse --short HEAD)

# second ticket: the Task was created first but is dispatched last
# a run.json written before Dispatches were numbered
jq 'del(.tasks[].dispatches[]?.n)' "$F/run.json" >"$tmp/run.json" && cp "$tmp/run.json" "$F/run.json"
"$team" dispatch f "$t2" --catalog w >/dev/null 2>"$tmp/err"
echo b >two.txt; git add .; git commit -qm "ticket 2"; built "$F/reports/02-builder.md"
"$team" review f --catalog t >/dev/null 2>"$tmp/err"
R2="$F/specs/06-reviewer.md"
check "review takes the last dispatched build, not the last created Task (old run.json)" 'grep -q "^Ticket: $F/issues/02-t.md" "$R2"'
check "review of the next ticket starts at the last passed revision" 'grep -q "Review $passed\.\.\." "$R2" && ! grep -q "Also in this range" "$R2"'

s3=$("$team" spec f builder --catalog w --goal g --scope s --selection x)
check "Peers names only the latest Dispatch of each role" '[ "$(grep "^Peers:" "$s3" | grep -o " builder " | wc -l | tr -d " ")" = 1 ] && [ "$(grep "^Peers:" "$s3" | grep -o " reviewer " | wc -l | tr -d " ")" = 1 ] && grep -q "^Peers: .*$t2 builder dispatch:ctx_" "$s3"'
rm "$s3"

# accept only what was reviewed
report "$F/reports/06-reviewer.md" "pass" "No findings." "No findings."
echo late >late.txt; git add .; git commit -qm late
"$team" accept f >/dev/null 2>"$tmp/err"; rc=$?
check "accept refuses files changed since the review" '[ $rc -ne 0 ] && grep -q "changed since the reviewed .*: late.txt" "$tmp/err" && ! grep -q "Gate 2" "$F/handoff.md"'
echo dirt >dirt.txt; "$team" accept f --unreviewed x >/dev/null 2>"$tmp/err"; rc=$?; rm dirt.txt
check "accept refuses uncommitted changes" '[ $rc -ne 0 ] && grep -q "uncommitted changes" "$tmp/err"'
sed -i.bak "s|^    - \"true\"|    - \"echo run >>$tmp/verify.count\"|" .team/config.yaml; rm .team/config.yaml.bak
"$team" verify f >/dev/null 2>&1
out=$("$team" accept f --unreviewed "release note only" 2>&1)
check "accept reuses the green verify log at the same clean HEAD" '[ "$(wc -l <"$tmp/verify.count" | tr -d " ")" = 1 ] && grep -q "^verify ok (reused): echo run" <<<"$out"'
check "accept --unreviewed records the reason" 'grep -q "Gate 2 (PO); unreviewed since [0-9a-f]*: release note only$" "$F/handoff.md"'

# verify commands: a waits (up to 5s) for b, so they pass only when run at the same time
cp .team/config.yaml "$tmp/config.keep"
cat >"$tmp/a.sh" <<X
echo a-start; i=0; while [ ! -f "$tmp/b.ran" ]; do i=\$((i+1)); [ \$i -lt 50 ] || exit 1; sleep 0.1; done; echo a-end
X
cat >"$tmp/b.sh" <<X
echo b-start; : >"$tmp/b.ran"; echo b-end
X
verify_cfg() { rm -f "$tmp/b.ran"; printf 'commands:\n  parallel: %s\n  verify:\n    - "sh %s"\n    - "sh %s"\n%s' "$1" "$tmp/a.sh" "$tmp/b.sh" "$2" >.team/config.yaml; }
log="$F/logs/verify-$(git rev-parse --short=12 HEAD).log"
verify_cfg true ""; out=$("$team" verify f 2>&1); rc=$?
want=$(printf '$ sh %s\na-start\na-end\n# ok: sh %s\n$ sh %s\nb-start\nb-end\n# ok: sh %s\n# result: ok' "$tmp/a.sh" "$tmp/a.sh" "$tmp/b.sh" "$tmp/b.sh")
check "parallel verify runs the commands at once and keeps each output whole" '[ $rc = 0 ] && [ "$(grep -v "^# commands: " "$log")" = "$want" ] && [ "$(grep -c "^verify ok: sh " <<<"$out")" = 2 ]'
verify_cfg true '    - "false"
'; out=$("$team" verify f 2>&1); rc=$?
check "one failure fails a parallel verify" '[ $rc != 0 ] && grep -q "^verify FAILED: false" <<<"$out" && [ "$(tail -1 "$log")" = "# result: failed" ] && [ "$(grep -c "^# ok: " "$log")" = 2 ]'
verify_cfg false ""; out=$("$team" verify f 2>&1); rc=$?
check "verify runs one command at a time by default" '[ $rc != 0 ] && grep -q "^verify FAILED: sh $tmp/a.sh" <<<"$out"'
cp "$tmp/config.keep" .team/config.yaml

# precheck rules
clean=$("$team" precheck f --base main); rc=$?
check "precheck passes a clean range" '[ $rc = 0 ] && grep -q "^precheck: 0 must, 0 look" <<<"$clean"'
git switch -q main; echo main >shared.txt; git commit -qam "main moves"; git switch -q feat/f; echo mine >shared.txt
echo rule >AGENTS.md; echo key >secret.txt; printf 'assert 1\nit.only("x")\nassert 9\n' >tests/a.test.js; git rm -q tests/old.test.js
printf 'a\n<<<<<<< HEAD\nb\n' >c.txt; echo '{}' >package.json; head -c 1100000 /dev/zero | tr '\0' x >big.txt
echo 'use it.only( to focus' >notes.md
git add .; git commit -qm "wip: all"
out=$("$team" precheck f --base main); rc=$?
check "precheck exits 1 on must lines" '[ $rc = 1 ]'
for l in "must: agent instructions changed: AGENTS.md" "must: possible secret: secret.txt:1" "must: conflict marker: c.txt:2" \
  "look: deleted test file: tests/old.test.js" "look: fewer assertions: tests/a.test.js (-2 +1)" \
  "look: skip or lint-off marker: tests/a.test.js:2:" "look: check config changed: package.json" \
  "look: large file: big.txt" "look: conflicts with main: shared.txt"; do
  check "precheck reports $l" 'grep -qF "$l" <<<"$out"'; done
check "precheck reports wip commits" 'grep -q "^look: commit to squash: [0-9a-f]* wip: all" <<<"$out"'
check "precheck ignores markers in docs" '! grep -q "notes.md" <<<"$out"'
out=$("$team" precheck f --base HEAD)
check "precheck names an empty range" 'grep -q "^must: no changes in the range" <<<"$out"'
check "precheck refuses a bad base" '! "$team" precheck f --base nope 2>/dev/null'

# status wordings, one row each: finding line | status the parser must read
eval "$(sed -n '/^findings() {/,/^}/p' "$team")"
while IFS='|' read -r line want; do
  printf '## Spec\n%s\n' "$line" >"$tmp/words.md"
  got=$(findings "$tmp/words.md" | cut -f1,2 | tr '\t\n' '  ')
  check "status of: $line" '[ "$got" = "P1 $want " ]'
done <<'X'
- P1 Must fix: closed.|settled
- P1 Must fix: resolved. a:1|settled
- P1 Must fix: not closed. Work remains.|open
- P1 Must fix: no longer open.|settled
- P1 Must fix: isn't resolved.|open
- P1 Must fix: not yet resolved|open
- P1 Must fix. The closed gate leaks.|open
- P1 (Must fix) resolved at a:1|settled
- P1 isn't resolved|open
- P1 isn’t closed|open
- P1 has not been closed|open
- P1 is not fully resolved|open
- P1 is no longer open|settled
- P1 is no longer resolved|open
- P1 cannot be closed yet|open
- P1 closed|settled
1. P1 Must fix. Work remains.|open
2) P1 Must fix. Work remains.|open
3. **P1 Must fix.** Work remains.|open
  1. P1 Must fix. Work remains.|open
### P1 Must fix. Work remains.|open
1. P1 resolved. a:1|settled
X

# check-scripts-map wants whole entries
mkdir -p "$tmp/map/bin"; cp "$(dirname "$team")/check-scripts-map" "$tmp/map/bin/"
printf '#!/bin/sh\n' >"$tmp/map/bin/team"; : >"$tmp/map/bin/set"; chmod +x "$tmp/map/bin/"*
echo '`bin/setup` `bin/check-scripts-map` `bin/team`' >"$tmp/map/SCRIPTS.md"
out=$("$tmp/map/bin/check-scripts-map" 2>&1); rc=$?
check "check-scripts-map does not take bin/setup as the entry of bin/set" '[ $rc = 1 ] && grep -qx "not in SCRIPTS.md: bin/set" <<<"$out"'

# a second Run: review bound to its dispatched commit, old run.json, precheck reuse, verify command list
repo="$tmp/repo2"; mkdir -p "$repo/.team"; cd "$repo"
git init -q -b main; git config user.email t@example.com; git config user.name T
echo base >a.txt; echo .team >.git/info/exclude; git add .; git commit -qm init
cp "$tmp/repo/.team/config.yaml" .team/config.yaml
sed -i.bak "s|^    - .*|    - \"true\"|" .team/config.yaml; rm .team/config.yaml.bak
git switch -q -c feat/g
"$team" init g --objective "Fixes" --here >/dev/null 2>"$tmp/err" || cat "$tmp/err"
F="$repo/.team/g"
for i in 01 02; do printf '# %s\n\n- [ ] [Builder] behaviour %s\n' $i $i >"$F/issues/$i-t.md"; done
review_report() { # skeleton-path verdict standards: keep the dispatch header
  local d; d=$(sed -n 's/^Dispatch: //p' "$1")
  report "$1" "$2" "$3" "No findings."; printf 'Run: r\nTask: t\nDispatch: %s\n' "$d" | cat - "$1" >"$tmp/r" && cp "$tmp/r" "$1"; }
"$team" start g builder --catalog w --ticket "$F/issues/01-t.md" --selection x >/dev/null 2>&1
t2=$("$team" task g "$("$team" spec g builder --catalog w --ticket "$F/issues/02-t.md" --selection x)" 2>/dev/null)
echo one >one.txt; git add .; git commit -qm one; built "$F/reports/01-builder.md"
: >"$FAKE_LOG.gitleaks"
"$team" precheck g >/dev/null 2>&1
"$team" review g --catalog t >/dev/null 2>"$tmp/err"
check "review reuses the Builder's precheck of the same range" '[ "$(wc -l <"$FAKE_LOG.gitleaks" | tr -d " ")" = 1 ]'
evidence=$(grep -o "$F/logs/precheck-[^; ]*\.log" "$F/specs/03-reviewer.md" | head -1)
"$team" precheck g --base HEAD >/dev/null 2>&1
check "a precheck of another range keeps the review's evidence" '[ -f "$evidence" ] && grep -q "^range: main\.\.\." "$evidence"'

review_report "$F/reports/03-reviewer.md" "changes requested" "- S1 Must fix. x"
"$team" fix g >/dev/null 2>"$tmp/err"
echo two >one.txt; git commit -qam fix; built "$F/reports/04-builder-r1.md" "S1 fixed"
P="$F/reports/05-reviewer-r1.md"; S5="$F/specs/05-reviewer-r1.md"; reviewed=$(git rev-parse HEAD)
FAKE_COMMIT_IN="$repo" "$team" rereview g >/dev/null 2>"$tmp/err"
check "rereview names one target for the spec, the range and the precheck" '[ "$(git rev-parse HEAD)" != "$reviewed" ] && grep -qx "Review-Target: $reviewed" "$S5" && grep -q "Scoped re-review round 1 at ${reviewed:0:7}.*git diff [0-9a-f]*\.\.${reviewed:0:7}" "$S5" && grep -q "^range: main\.\.\.${reviewed:0:7}" "$(grep -o "$F/logs/precheck-[^; ]*\.log" "$S5" | head -1)"'
"$team" verify g >/dev/null 2>&1
review_report "$P" "pass" "- S1 resolved. one.txt:1"
"$team" submit "$P" --check >/dev/null 2>"$tmp/err"
check "submit records the review target, not a later HEAD" 'grep -q "^Revision: $reviewed " "$P" && grep -q "this review.s target" "$tmp/err"'
"$team" accept g >/dev/null 2>"$tmp/err"; rc=$?
check "accept refuses commits made after the review target was named" '[ $rc -ne 0 ] && grep -q "changed since the reviewed ${reviewed:0:9}: moved.txt" "$tmp/err"'
# a review dispatched before the upgrade: no Review-Target in its spec
cp "$S5" "$tmp/spec.keep"; cp "$P" "$tmp/report.keep"; sed -i.bak '/^Review-Target: /d' "$S5"; rm "$S5.bak"
"$team" submit "$P" --check >/dev/null 2>"$tmp/err"
check "submit does not stamp HEAD on a review with no target" 'grep -q "^Revision: unknown" "$P"'
"$team" accept g >/dev/null 2>"$tmp/err"; rc=$?
check "accept refuses a review with no target" '[ $rc -ne 0 ] && grep -q "cannot tell which commit" "$tmp/err" && ! grep -q "Gate 2" "$F/handoff.md"'
cp "$tmp/spec.keep" "$S5"; cp "$tmp/report.keep" "$P"

# upgrade with ticket 02 already dispatched: order comes from routing.jsonl
git reset -q --hard "$reviewed"
"$team" dispatch g "$t2" --catalog w >/dev/null 2>"$tmp/err"
echo b >two.txt; git add .; git commit -qm two; built "$F/reports/02-builder.md"
jq 'del(.tasks[].dispatches[]?.n)' "$F/run.json" >"$tmp/run.json" && cp "$tmp/run.json" "$F/run.json"
"$team" review g --catalog t >/dev/null 2>"$tmp/err"
check "an old run.json resumes after the last dispatched ticket" 'grep -q "^Ticket: $F/issues/02-t.md" "$F/specs/06-reviewer.md"'

# a green log counts only for the commands it ran
"$team" verify g >/dev/null 2>&1
sed -i.bak 's|^    - "true"|    - "true"\n    - "test -f nope"|' .team/config.yaml; rm .team/config.yaml.bak
out=$("$team" verify g --reuse 2>&1); rc=$?
check "verify --reuse reruns when commands.verify changed" '[ $rc != 0 ] && grep -q "^verify FAILED: test -f nope" <<<"$out"'
sed -i.bak '/test -f nope/d' .team/config.yaml; "$team" verify g >/dev/null 2>&1
sed -i.bak 's|^    - "true"|    - "true"\n    - "test -f nope"|' .team/config.yaml; rm .team/config.yaml.bak
P6="$F/reports/06-reviewer.md"; review_report "$P6" "pass" "No findings."
"$team" submit "$P6" --check >/dev/null 2>"$tmp/err"; rc=$?
check "submit refuses a green log of another command list" '[ $rc -ne 0 ] && grep -q "needs a green verify" "$tmp/err"'
"$team" accept g >/dev/null 2>"$tmp/err"; rc=$?
check "accept reruns verify for another command list" '[ $rc -ne 0 ] && grep -q "verify failed" "$tmp/err"'

# an explicit --target is pinned to a commit when the spec is written
target_spec() { "$team" spec g reviewer --catalog t --goal g --scope s --selection x --target "$1" 2>"$tmp/err"; }
at=$(git rev-parse HEAD); sp=$(target_spec HEAD)
check "spec --target HEAD stores the full commit" 'grep -qx "Review-Target: $at" "$sp"'; rm -f "$sp"
before=$(ls "$F/specs" | wc -l)
target_spec nope >/dev/null; rc=$?
check "spec refuses a --target that is no commit" '[ $rc -ne 0 ] && grep -q "target nope is not a commit" "$tmp/err" && [ "$(ls "$F/specs" | wc -l)" = "$before" ]'

# a finding in a table is refused, not guessed at
T="$F/reports/98-reviewer.md"
for row in '| P1 | Must fix | Work remains. | Open |' '| P1 | Must fix | Closed tickets vanish. | Open |' \
  '| P1 | Must fix | Restore the list. | Resolved |' '| Must fix | **S2** | x |'; do
  report "$T" pass "No findings." "| ID | Severity | Description | Status |
|---|---|---|---|
$row"
  "$team" submit "$T" --check >/dev/null 2>"$tmp/err"; rc=$?
  check "submit refuses a table finding: $row" '[ $rc -ne 0 ] && grep -q "one line per finding" "$tmp/err"'
done
report "$T" pass "| File | Lines |
|---|---|
| a.sh | 3 |" "No findings."
"$team" submit "$T" --check >/dev/null 2>"$tmp/err"
check "submit takes a table with no finding ID" '! grep -q "one line per finding" "$tmp/err"'

echo "1..$n"; [ $fails = 0 ] && echo "all passed" || { echo "$fails failed"; exit 1; }
