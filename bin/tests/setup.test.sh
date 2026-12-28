#!/usr/bin/env bash
# Tests for bin/setup's cleanup of links to removed skills and commands. Scratch HOME and checkout,
# empty skills-lock.json, so nothing is downloaded. Run: bash bin/tests/setup.test.sh
set -uo pipefail
here=$(cd "$(dirname "$0")" && pwd)
tmp=$(cd "$(mktemp -d "${TMPDIR:-/tmp}/setup-test.XXXXXX")" && pwd -P) && [ -n "$tmp" ] || { echo "setup.test: no scratch dir" >&2; exit 2; }
trap 'rm -rf "$tmp"' EXIT
fails=0; n=0
check() { n=$((n+1)); if eval "$2"; then echo "ok $n - $1"; else fails=$((fails+1)); echo "not ok $n - $1"; echo "  $2"; fi; }

repo="$tmp/repo"; home="$tmp/home"; other="$tmp/other"
mkdir -p "$repo/bin" "$repo/skills/kept" "$repo/skills/gone" "$repo/opencode/commands" "$tmp/stub" "$other/skills/live"
cp "$here/../setup" "$repo/bin/setup"; cp "$here/../team" "$repo/bin/team"
echo '{"skills":{}}' >"$repo/skills-lock.json"
echo x >"$repo/skills/kept/SKILL.md"; echo x >"$repo/skills/gone/SKILL.md"
echo x >"$repo/opencode/commands/kept.md"; echo x >"$repo/opencode/commands/gone.md"
printf '#!/bin/sh\necho "npx called" >&2; exit 1\n' >"$tmp/stub/npx"; chmod +x "$tmp/stub/npx"
run() { HOME="$home" PATH="$tmp/stub:$home/.local/bin:$PATH" bash "$repo/bin/setup" "$@" 2>&1; }

out=$(run --opencode); rc=$?
dirs=("$home/.agents/skills" "$home/.claude/skills" "$home/.config/opencode/commands")
made=("${dirs[0]}/gone" "${dirs[1]}/gone" "${dirs[2]}/gone.md")
check "setup links the skills and commands" '[ $rc -eq 0 ] && [ -L "${made[0]}" ] && [ -L "${made[1]}" ] && [ -L "${made[2]}" ]'

# what a pull does when it removes a skill and a command
rm -r "$repo/skills/gone" "$repo/opencode/commands/gone.md"

# everything setup must leave alone, in each of the three directories
keep=()
for d in "${dirs[@]}"; do
  echo mine >"$d/real-file"; mkdir -p "$d/real-dir"; echo mine >"$d/real-dir/SKILL.md"
  ln -s "$other/skills/live" "$d/resolves-outside"
  ln -s "$repo/bin/team" "$d/resolves-inside"
  ln -s "$other/skills/gone" "$d/dangling-outside"
  ln -s "$repo/bin/gone" "$d/dangling-checkout-bin"
  ln -s "$repo/skills-old/gone" "$d/dangling-prefix"
  ln -s "$repo/skills/../gone" "$d/dangling-dotdot"
  keep+=("$d"/{real-file,real-dir,resolves-outside,resolves-inside,dangling-outside,dangling-checkout-bin,dangling-prefix,dangling-dotdot})
done
snapshot() { local p; for p in "${keep[@]}"; do if [ -L "$p" ]; then echo "$p -> $(readlink "$p")"; elif [ -d "$p" ]; then echo "$p/ $(cat "$p/SKILL.md")"; else echo "$p $(cat "$p")"; fi; done; }
before=$(snapshot)

out=$(run --check); rc=$?
check "--check reports each dangling link and fails" '[ $rc -ne 0 ] && grep -qxF "stale: ${made[0]}" <<<"$out" && grep -qxF "stale: ${made[1]}" <<<"$out" && grep -qxF "stale: ${made[2]}" <<<"$out"'
check "--check removes nothing" '[ -L "${made[0]}" ] && [ -L "${made[1]}" ] && [ -L "${made[2]}" ]'
check "--check reports no other entry" '[ "$(grep -c "^stale:" <<<"$out")" = 3 ]'

out=$(run); rc=$?
check "setup removes the dangling links it made, without --opencode too" '[ $rc -eq 0 ] && [ ! -L "${made[0]}" ] && [ ! -L "${made[1]}" ] && [ ! -L "${made[2]}" ]'
check "setup says what it removed" '[ "$(grep -c "^removed:" <<<"$out")" = 3 ] && grep -qxF "removed: ${made[2]}" <<<"$out"'
for k in real-file real-dir resolves-outside resolves-inside dangling-outside dangling-checkout-bin dangling-prefix dangling-dotdot; do
  check "setup leaves $k alone" '[ "$(snapshot | grep "/$k[ /]")" = "$(grep "/$k[ /]" <<<"$before")" ] && [ "$(snapshot | grep -c "/$k[ /]")" = 3 ]'
done
out=$(run --check); rc=$?
check "--check is ok after the cleanup" '[ $rc -eq 0 ] && grep -qx "setup: ok" <<<"$out"'

echo "1..$n"; [ $fails = 0 ] && echo "all passed" || { echo "$fails failed"; exit 1; }
