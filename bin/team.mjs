var __defProp = Object.defineProperty;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __esm = (fn, res, err) => function __init() {
  if (err) throw err[0];
  try {
    return fn && (res = (0, fn[__getOwnPropNames(fn)[0]])(fn = 0)), res;
  } catch (e) {
    throw err = [e], e;
  }
};
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// config/refusal.ts
var Refusal;
var init_refusal = __esm({
  "config/refusal.ts"() {
    "use strict";
    Refusal = class extends Error {
    };
  }
});

// config/json.ts
function parse(text2) {
  return JSON.parse(text2);
}
function object(value2) {
  return value2 !== null && typeof value2 === "object" && !Array.isArray(value2) ? value2 : {};
}
function array(read4) {
  return (value2) => {
    if (!Array.isArray(value2)) {
      return;
    }
    return value2.flatMap((item) => {
      const result = read4(item);
      return result === void 0 ? [] : [result];
    });
  };
}
var text, string, unknown;
var init_json = __esm({
  "config/json.ts"() {
    "use strict";
    text = (value2) => typeof value2 === "string" ? value2 : "";
    string = (value2) => typeof value2 === "string" ? value2 : void 0;
    unknown = (value2) => value2;
  }
});

// config/env.ts
import { homedir } from "node:os";
import { join } from "node:path";
var env, orcaBin, orcaEnvironment, featureFromEnv, userHome, claudeConfigDir, skillsDir, terminalHandle, paneKey, teamBin;
var init_env = __esm({
  "config/env.ts"() {
    "use strict";
    env = process.env;
    orcaBin = () => env.TEAM_ORCA_BIN || "orca";
    orcaEnvironment = () => env.TEAM_ORCA_ENV || "local";
    featureFromEnv = () => env.TEAM_FEATURE || "";
    userHome = () => env.HOME || homedir();
    claudeConfigDir = () => env.CLAUDE_CONFIG_DIR || join(userHome(), ".claude");
    skillsDir = () => env.AGENT_SKILLS_DIR || join(userHome(), ".agents/skills");
    terminalHandle = () => env.ORCA_TERMINAL_HANDLE || "";
    paneKey = () => env.ORCA_PANE_KEY || "";
    teamBin = () => env.TEAM_SELF || "team";
  }
});

// state/lock.ts
import { join as join2 } from "node:path";
import { DatabaseSync } from "node:sqlite";
function lock(file, ms) {
  const db = new DatabaseSync(file);
  try {
    db.exec(`PRAGMA busy_timeout=${String(ms)}`);
    db.exec("BEGIN EXCLUSIVE");
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}
function withLock(dir, fn) {
  let db;
  try {
    db = lock(join2(dir, "run.lock.db"), WAIT_MS);
  } catch (error) {
    throw new Refusal(`cannot lock ${dir}/run.json (waited ${String(WAIT_MS / 1e3)}s for another team command): ${error.message}`, {
      cause: error
    });
  }
  try {
    return fn();
  } finally {
    db.close();
  }
}
function deliveryLock(dir) {
  const file = join2(dir, "delivery.lock.db");
  try {
    return lock(file, WAIT_MS);
  } catch (error) {
    const { errcode = 0, message } = error;
    const why = errcode % 256 === SQLITE_BUSY ? `a team close or gate open of this Run is still running (waited ${String(WAIT_MS / 1e3)}s); run it again when it has ended` : `cannot lock ${file}: ${message}; fix the file or its permissions and run it again`;
    throw new Refusal(why, { cause: error });
  }
}
var WAIT_MS, SQLITE_BUSY;
var init_lock = __esm({
  "state/lock.ts"() {
    "use strict";
    init_refusal();
    WAIT_MS = 6e4;
    SQLITE_BUSY = 5;
  }
});

// state/repo.ts
import { spawnSync } from "node:child_process";
import { dirname } from "node:path";
function git(...args) {
  const r = spawnSync("git", args, { encoding: "utf8" });
  if (r.status !== 0) {
    throw new Refusal("not inside a git repo");
  }
  return r.stdout.trimEnd();
}
function commitOf(cwd, name) {
  const r = spawnSync("git", ["-C", cwd, "rev-parse", "-q", "--verify", `${name}^{commit}`], { encoding: "utf8" });
  return r.status === 0 ? r.stdout.trim() : "";
}
function commitIn(cwd, rev, branch) {
  const sha = commitOf(cwd, rev);
  return sha && isAncestor(cwd, sha, `refs/heads/${branch}`) ? sha : "";
}
var gitIn, mainCheckout, branchOf, headOf, shortOf, dirtyOf, toplevel, isAncestor;
var init_repo = __esm({
  "state/repo.ts"() {
    "use strict";
    init_refusal();
    gitIn = (cwd, ...args) => spawnSync("git", ["-C", cwd, "-c", "core.quotePath=false", ...args], { encoding: "utf8", maxBuffer: 256 << 20 });
    mainCheckout = () => dirname(git("rev-parse", "--path-format=absolute", "--git-common-dir"));
    branchOf = (cwd) => git("-C", cwd, "rev-parse", "--symbolic-full-name", "HEAD").replace(/^refs\/heads\//, "");
    headOf = (cwd) => git("-C", cwd, "rev-parse", "HEAD");
    shortOf = (cwd, rev, length = 12) => git("-C", cwd, "rev-parse", `--short=${String(length)}`, rev);
    dirtyOf = (cwd) => git("-C", cwd, "status", "--porcelain").split("\n").filter(Boolean).map((line2) => line2.slice(3));
    toplevel = () => git("rev-parse", "--show-toplevel");
    isAncestor = (cwd, rev, of) => spawnSync("git", ["-C", cwd, "merge-base", "--is-ancestor", rev, of]).status === 0;
  }
});

// state/store.ts
import { existsSync, readdirSync, readFileSync, realpathSync, renameSync, writeFileSync } from "node:fs";
import { join as join3 } from "node:path";
function readState(dir) {
  return object(parse(readFileSync(stateFile(dir), "utf8")));
}
function write(dir, state) {
  const tmp = `${stateFile(dir)}.tmp.${String(process.pid)}`;
  writeFileSync(tmp, JSON.stringify(state, null, 2) + "\n");
  renameSync(tmp, stateFile(dir));
}
function createState(dir, state) {
  withLock(dir, () => {
    if (existsSync(stateFile(dir))) {
      throw new Refusal(`${stateFile(dir)} appeared while creating the Run (${text(state.run)}); it was not overwritten`);
    }
    write(dir, state);
  });
}
function updateState(dir, change) {
  withLock(dir, () => {
    write(dir, change(readState(dir)));
  });
}
function real(path) {
  try {
    return realpathSync(path);
  } catch {
    return path;
  }
}
function runsUnder(name) {
  return readdirSync(featureDir(name), { withFileTypes: true }).filter((entry) => entry.isDirectory()).flatMap((entry) => {
    const feature = join3(name, entry.name);
    const state = hasState(feature) ? readState(featureDir(feature)) : {};
    return state.feature === feature && state.run && state.workspace ? [{ feature, state }] : runsUnder(feature);
  });
}
function openRuns() {
  return runsUnder("").filter(({ state }) => !state.closed).map(({ feature }) => feature);
}
function inferFeature() {
  const named2 = featureFromEnv();
  if (named2) {
    return named2;
  }
  const dir = teamDir();
  const all = existsSync(dir) ? readdirSync(dir).filter((f) => hasState(f)) : [];
  const top = real(toplevel());
  const here = all.filter((f) => real(text(object(readState(featureDir(f)).workspace).path)) === top);
  const [only, ...more] = here.length === 0 ? all : here;
  if (only && more.length === 0) {
    return only;
  }
  throw new Refusal(`which feature? pass it as the first argument or set TEAM_FEATURE (features: ${all.join(",")})`);
}
var teamDir, featureDir, stateFile, hasState;
var init_store = __esm({
  "state/store.ts"() {
    "use strict";
    init_json();
    init_env();
    init_refusal();
    init_lock();
    init_repo();
    teamDir = () => join3(mainCheckout(), ".team");
    featureDir = (feature) => join3(teamDir(), feature);
    stateFile = (dir) => join3(dir, "run.json");
    hasState = (feature) => existsSync(stateFile(featureDir(feature)));
  }
});

// checks/verify.ts
import { spawn, spawnSync as spawnSync2 } from "node:child_process";
import { appendFileSync, closeSync, existsSync as existsSync2, mkdirSync, mkdtempSync, openSync, readFileSync as readFileSync2, rmSync, writeFileSync as writeFileSync2 } from "node:fs";
import { tmpdir } from "node:os";
import { dirname as dirname2, join as join4 } from "node:path";
import { crc32 } from "node:zlib";
function isGreen(log, project2) {
  const last = existsSync2(log) ? readFileSync2(log, "utf8").trimEnd().split("\n").slice(-2) : [];
  return last[0] === commandsLine(project2) && last[1] === "# result: ok";
}
function writable(dir) {
  const probe = join4(dir, `.team-w.${String(process.pid)}`);
  try {
    mkdirSync(dir, { recursive: true });
    writeFileSync2(probe, "");
    rmSync(probe);
    return true;
  } catch {
    return false;
  }
}
function commandEnv(dir) {
  if (env.npm_config_cache) {
    return env;
  }
  const asked = spawnSync2("npm", ["config", "get", "cache"], { cwd: dir, encoding: "utf8" });
  const named2 = asked.status === 0 ? asked.stdout.trim() : "";
  if (writable(named2 && named2 !== "undefined" ? named2 : join4(userHome(), ".npm"))) {
    return env;
  }
  const cache = join4(tmpdir(), "team-npm-cache");
  mkdirSync(cache, { recursive: true });
  print(`verify: default npm cache not writable, using ${cache}`);
  return { ...env, npm_config_cache: cache };
}
function start(command2, cwd, file, environment) {
  return new Promise((resolve4) => {
    const out = openSync(file, "a");
    const child2 = spawn("sh", ["-c", command2], { cwd, env: environment, stdio: ["ignore", out, out] });
    closeSync(out);
    child2.on("error", (error) => {
      appendFileSync(file, `${error.message}
`);
      resolve4(false);
    });
    child2.on("close", (code) => {
      resolve4(code === 0);
    });
  });
}
async function* results({ verify: verify3, parallel }, cwd, log, temp) {
  const environment = commandEnv(cwd);
  const own = (i) => join4(temp, String(i));
  const started = parallel ? verify3.map((command2, i) => start(command2, cwd, own(i), environment)) : [];
  for (const [i, command2] of verify3.entries()) {
    appendFileSync(log, `$ ${command2}
`);
    const running = started.at(i)?.then((ok) => {
      appendFileSync(log, readFileSync2(own(i)));
      return ok;
    });
    yield (running ?? start(command2, cwd, log, environment)).then((ok) => ({ command: command2, ok }));
  }
}
function turn(project2) {
  if (project2.serial !== "true") {
    return;
  }
  const file = join4(dirname2(project2.file), "verify.lock.db");
  try {
    return lock(file, 0);
  } catch {
    process.stderr.write("team: waiting for another verify (serial: true)\n");
    return lock(file, FOREVER_MS);
  }
}
async function runVerify(project2, cwd, log) {
  const held = turn(project2);
  const temp = mkdtempSync(join4(tmpdir(), "team-verify-"));
  let passed2 = true;
  try {
    mkdirSync(dirname2(log), { recursive: true });
    writeFileSync2(log, "");
    for await (const { command: command2, ok } of results(project2, cwd, log, temp)) {
      print(ok ? `verify ok: ${command2}` : `verify FAILED: ${command2} (log ${log})`);
      appendFileSync(log, `${ok ? OK : "# FAILED: "}${command2}
`);
      passed2 &&= ok;
    }
    if (project2.verify.length === 0) {
      print("verify: commands.verify is empty; nothing run");
    }
    appendFileSync(log, `${commandsLine(project2)}
# result: ${passed2 ? "ok" : "failed"}
`);
  } finally {
    rmSync(temp, { recursive: true, force: true });
    held?.close();
  }
  return passed2;
}
async function verifyAtHead(project2, dir, workspace, reuse2) {
  const head = headOf(workspace);
  const log = verifyLog(dir, workspace);
  const dirty = dirtyOf(workspace).join(",");
  if (dirty) {
    process.stderr.write(`team: uncommitted changes (${dirty}): this run does not count for team submit
`);
    const own = log.replace(/\.log$/, "-dirty.log");
    print(`verify at ${head} (uncommitted: ${dirty}), log ${own}`);
    return runVerify(project2, workspace, own);
  }
  if (reuse2 && isGreen(log, project2)) {
    print(`verify at ${head} (clean), reused ${log}`);
    for (const line2 of readFileSync2(log, "utf8").split("\n")) {
      if (line2.startsWith(OK)) {
        print(`verify ok (reused): ${line2.slice(OK.length)}`);
      }
    }
    return true;
  }
  print(`verify at ${head} (clean), log ${log}`);
  return runVerify(project2, workspace, log);
}
var FOREVER_MS, OK, print, commandsLine, verifyLog;
var init_verify = __esm({
  "checks/verify.ts"() {
    "use strict";
    init_env();
    init_lock();
    init_repo();
    FOREVER_MS = 2 ** 31 - 1;
    OK = "# ok: ";
    print = (line2) => process.stdout.write(line2 + "\n");
    commandsLine = (project2) => `# commands: ${String(crc32(project2.verify.join("\n")))}`;
    verifyLog = (dir, workspace) => join4(dir, "logs", `verify-${shortOf(workspace, "HEAD")}.log`);
  }
});

// state/gates.ts
function gateRecords(state) {
  const gates = state.gates === void 0 ? [] : state.gates;
  if (!Array.isArray(gates) || !gates.every((g) => isGate(g))) {
    throw new Refusal(`run.json: gates is not a list of gate records (${fields.join(", ")}; status open|resolved); fix the file, nothing was changed`);
  }
  return gates;
}
function planningTasks(state) {
  if (state.planning === void 0) {
    return [];
  }
  const ids = array(string)(state.planning);
  if (!ids) {
    throw new Refusal("run.json: planning is not a list of Task ids; fix the file, nothing was changed");
  }
  return ids;
}
var fields, isGate;
var init_gates = __esm({
  "state/gates.ts"() {
    "use strict";
    init_json();
    init_refusal();
    fields = ["name", "id", "task", "material", "status"];
    isGate = (value2) => {
      const gate2 = object(value2);
      return fields.every((k) => typeof gate2[k] === "string") && (gate2.status === "open" || gate2.status === "resolved");
    };
  }
});

// state/run.ts
function runInfo(state) {
  const workspace = object(state.workspace);
  const info = {
    run: text(state.run),
    main: text(state.main),
    routingLog: text(state.routingLog),
    path: text(workspace.path),
    branch: text(workspace.branch),
    selector: text(workspace.selector)
  };
  const missing = Object.entries(info).filter(([, value2]) => !value2);
  return missing.length === 0 ? info : refuse(`no ${missing.map(([key2]) => key2).join(", ")}`);
}
function tasksOf(state) {
  if (!isRecord(state.tasks)) {
    return refuse("tasks is not an object");
  }
  return Object.entries(object(state.tasks)).map(([id, task2]) => isTask(task2) ? [id, task2] : refuse(`tasks.${id} is not a Task record`));
}
function dispatched(tasks) {
  return tasks.filter(([, t]) => t.dispatches.length > 0).toSorted(([, a], [, b]) => (a.dispatches.at(-1)?.n ?? 0) - (b.dispatches.at(-1)?.n ?? 0));
}
function dispatchOf(tasks, command2, ref2) {
  const [id = "", task2] = tasks.find(([key2]) => key2 === ref2) ?? lastOfRole(tasks, ref2) ?? [];
  const dispatch2 = task2?.dispatches.at(-1);
  if (!task2 || !dispatch2) {
    throw new Refusal(`${command2}: no Dispatch recorded for ${ref2}`);
  }
  return { id, task: task2, dispatch: dispatch2 };
}
function priorReviews(tasks, id) {
  const found = /* @__PURE__ */ new Set();
  for (let next = factsAt(tasks, id)?.links?.review; next && !found.has(next); next = factsAt(tasks, next)?.links?.review) {
    found.add(next);
  }
  return found;
}
function linksFor(tasks, kind, work) {
  const key2 = workOf(work);
  const latest = (role, kinds2) => key2 === void 0 ? void 0 : dispatched(tasks).findLast(([id, task2]) => {
    const f = task2.role === role ? factsOf(task2, `tasks.${id}`) : void 0;
    return f !== void 0 && kinds2.includes(f.kind) && workOf(f) === key2;
  })?.[0];
  const review2 = () => latest("reviewer", ["review", "re-review"]);
  if (kind === "review") {
    const build = latest("builder", ["build", "fix"]);
    return build ? { builds: [build] } : void 0;
  }
  if (kind === "fix") {
    const answered3 = review2();
    return answered3 ? { review: answered3 } : void 0;
  }
  if (kind !== "re-review") {
    return void 0;
  }
  const fix2 = latest("builder", ["fix"]);
  const answered2 = factsAt(tasks, fix2)?.links?.review ?? review2();
  return { ...fix2 ? { fix: fix2 } : {}, ...answered2 ? { review: answered2 } : {} };
}
function bindLinks(tasks, facts) {
  const links = linksOf(tasks, facts) ?? {};
  const [needed, what] = (/* @__PURE__ */ new Map([
    ["review", [links.builds?.[0], "a review needs the build it covers"]],
    ["fix", [links.review, "a fix needs the review it answers"]],
    ["re-review", [links.fix && links.review, "a re-review needs the fix it checks and the review that fix answers"]]
  ])).get(facts.kind) ?? [];
  if (what && !needed) {
    throw new Refusal(`task: ${what} (dispatched, same ticket or goal and scope)`);
  }
  const fix2 = facts.kind === "review" && links.builds?.find((id) => factsAt(tasks, id)?.kind === "fix");
  if (fix2) {
    throw new Refusal(`task: Builder Task ${fix2} is a fix; use team rereview (by hand: --kind re-review --round N), which keeps the findings it answers`);
  }
  const checked = /* @__PURE__ */ new Set([...links.builds ?? [], links.fix]);
  const dispatches = tasks.filter(([id]) => checked.has(id)).flatMap(([, task2]) => task2.dispatches.at(-1)?.id ?? []);
  return what ? { ...links, ...dispatches.length > 0 ? { dispatches } : {} } : facts.links;
}
function reuseFrom(tasks, role, links) {
  const checked = factsAt(tasks, links?.review)?.links;
  const id = role === "reviewer" ? links?.review : checked?.fix ?? checked?.builds?.[0];
  return tasks.find(([key2, task2]) => key2 === id && task2.role === role) ?? lastOfRole(tasks, role);
}
function isRouting(value2) {
  const r = object(value2);
  return value2 === null || ["tier", "catalog", "agent"].every((k) => typeof r[k] === "string") && nullable(r.model) && nullable(r.effort);
}
function factsOf(record2, where) {
  const f = object(record2);
  if (f.kind === void 0) {
    return;
  }
  const refs = array(string)(f.refs);
  const valid = typeof f.role === "string" && typeof f.kind === "string" && (f.round === null || typeof f.round === "number") && [f.cause, f.target, f.ticket, f.goal, f.scope ?? null, f.selection ?? null].every((v) => nullable(v)) && isRouting(f.routing) && isLinks(f.links) && refs !== void 0 && typeof f.output === "string";
  const { role, kind, round: round3, cause: cause2, target, routing, output, ticket, goal, scope = null, selection: selection2 = null, links } = f;
  const facts = { role, kind, round: round3, cause: cause2, target, routing, refs: refs ?? [], output, ticket, goal, scope, selection: selection2 };
  return valid ? { ...facts, ...links ? { links } : {} } : refuse(`${where} has malformed Task facts`);
}
function withTask(state, id, fields2) {
  const tasks = object(state.tasks);
  return { ...state, tasks: { ...tasks, [id]: { ...object(tasks[id]), ...fields2 } } };
}
function specsOf(state) {
  return state.specs === void 0 || isRecord(state.specs) ? object(state.specs) : refuse("specs is not an object");
}
var refuse, isRecord, isDispatch, isTask, lastOfRole, isReview, workOf, factsAt, covers, linksOf, isLinks, nullable, closedRecord;
var init_run = __esm({
  "state/run.ts"() {
    "use strict";
    init_json();
    init_refusal();
    refuse = (what) => {
      throw new Refusal(`run.json: ${what}; fix the file, nothing was changed`);
    };
    isRecord = (value2) => value2 !== null && typeof value2 === "object" && !Array.isArray(value2);
    isDispatch = (value2) => {
      const d = object(value2);
      const optional2 = (v, type) => v === void 0 || typeof v === type;
      return typeof d.id === "string" && optional2(d.terminal, "string") && optional2(d.tier, "string") && optional2(d.catalog, "string") && optional2(d.n, "number");
    };
    isTask = (value2) => {
      const task2 = object(value2);
      return typeof task2.spec === "string" && typeof task2.role === "string" && Array.isArray(task2.dispatches) && task2.dispatches.every((d) => isDispatch(d));
    };
    lastOfRole = (tasks, role) => dispatched(tasks).findLast(([, t]) => t.role === role);
    isReview = ([id, task2]) => task2.role === "reviewer" && ["review", "re-review"].includes(factsOf(task2, `tasks.${id}`)?.kind ?? "");
    workOf = ({ ticket, goal, scope }) => ticket ?? goal ? JSON.stringify([ticket, ticket ? null : [goal, scope]]) : void 0;
    factsAt = (tasks, id) => {
      const record2 = tasks.find(([key2]) => key2 === id)?.[1];
      return record2 ? factsOf(record2, `tasks.${id ?? ""}`) : void 0;
    };
    covers = ({ dispatches = [] }, task2) => dispatches.includes(task2.dispatches.at(-1)?.id ?? "");
    linksOf = (tasks, facts) => facts.links ?? linksFor(tasks, facts.kind, facts);
    isLinks = (value2) => {
      const l = object(value2);
      const id = (v) => v === void 0 || typeof v === "string";
      const ids = (v) => v === void 0 || array(string)(v) !== void 0;
      return value2 === void 0 || isRecord(value2) && id(l.review) && id(l.fix) && ids(l.builds) && ids(l.dispatches);
    };
    nullable = (value2) => value2 === null || typeof value2 === "string";
    closedRecord = (merged, worktreeRemoved) => ({
      at: (/* @__PURE__ */ new Date()).toISOString().replace(/\.\d{3}Z$/, "Z"),
      merged,
      worktreeRemoved
    });
  }
});

// orca/client.ts
import { spawnSync as spawnSync3 } from "node:child_process";
function receipt(stdout) {
  try {
    return object(parse(stdout));
  } catch {
    return {};
  }
}
function orcaCall(args) {
  const r = spawnSync3(orcaBin(), [...args, "--environment", orcaEnvironment(), "--json"], { encoding: "utf8", maxBuffer: 32 << 20 });
  const out = receipt(r.stdout);
  if (r.status === 0 && out.ok === true) {
    return out.result;
  }
  const what = `orca ${args.slice(0, 2).join(" ")}`;
  const why = r.status === 0 ? "returned no ok receipt" : "failed (see receipt above; recover per the orchestration guide, do not blindly rerun)";
  throw new Refusal(`${[r.stdout, r.stderr, r.error?.message].filter(Boolean).join("\n")}
team: ${what} ${why}`);
}
var init_client = __esm({
  "orca/client.ts"() {
    "use strict";
    init_json();
    init_env();
    init_refusal();
  }
});

// commands/board.rules.ts
var boardMissing;
var init_board_rules = __esm({
  "commands/board.rules.ts"() {
    "use strict";
    boardMissing = { status: "<status> required" };
  }
});

// config/yaml.ts
function scan(s, visit) {
  let quote = "";
  for (let i = 0; i < s.length; i++) {
    const c = s.charAt(i);
    if (quote === '"' && c === "\\") {
      i++;
    } else if (quote) {
      quote = c === quote ? "" : quote;
    } else if (isQuote(c)) {
      quote = c;
    } else if (visit(c, i)) {
      return i;
    }
  }
  return -1;
}
function splitFlow(s) {
  const parts = [];
  let depth = 0;
  let from = 0;
  scan(s, (c, i) => {
    if ("[{".includes(c)) {
      depth++;
    } else if ("]}".includes(c)) {
      depth--;
    } else if (c === "," && depth === 0) {
      parts.push(s.slice(from, i));
      from = i + 1;
    }
    return false;
  });
  const last = s.slice(from);
  return last.trim() ? [...parts, last] : parts;
}
function key(text2, n) {
  return /^[&*!]/.test(text2) ? fail(n, `unsupported YAML: ${text2}`) : unquote(text2);
}
function flowMap(s, n) {
  return Object.fromEntries(
    splitFlow(s).map((part) => {
      const t = part.trim();
      const k = keyAt(t);
      return k === -1 ? fail(n, `bad flow map entry: ${t}`) : [key(t.slice(0, k), n), scalar(t.slice(k + 1), n)];
    })
  );
}
function scalar(raw, n) {
  const s = raw.trim();
  if (s.startsWith("[") && s.endsWith("]")) {
    return splitFlow(s.slice(1, -1)).map((part) => scalar(part, n));
  }
  if (s.startsWith("{") && s.endsWith("}")) {
    return flowMap(s.slice(1, -1), n);
  }
  if (/^(".*"|'.*')$/.test(s)) {
    return s.slice(1, -1);
  }
  const word = words.get(s);
  if (word !== void 0) {
    return word;
  }
  if (/^-?\d+(\.\d+)?$/.test(s)) {
    return Number(s);
  }
  return /^[|>&*!]/.test(s) ? fail(n, `unsupported YAML: ${s}`) : s;
}
function peek(c, ind, item) {
  const line2 = c.lines.at(c.i);
  return line2?.ind === ind && isItem(line2.t) === item ? line2 : void 0;
}
function list(c, ind) {
  const out = [];
  for (let line2 = peek(c, ind, true); line2; line2 = peek(c, ind, true)) {
    const rest = line2.t.slice(1).trim();
    if (!rest) {
      c.i++;
      const next = c.lines.at(c.i);
      out.push(next && next.ind > ind ? block(c, next.ind) : null);
    } else if (keyAt(rest) > 0 && !/^[[{]/.test(rest)) {
      c.lines[c.i] = { n: line2.n, ind: ind + 2, t: rest };
      out.push(block(c, ind + 2));
    } else {
      out.push(scalar(rest, line2.n));
      c.i++;
    }
  }
  return out;
}
function child(c, ind) {
  const next = c.lines.at(c.i);
  return next && (next.ind > ind || next.ind === ind && isItem(next.t)) ? block(c, next.ind) : null;
}
function map(c, ind) {
  const out = [];
  for (let line2 = peek(c, ind, false); line2; line2 = peek(c, ind, false)) {
    const { t, n } = line2;
    const k = keyAt(t);
    if (k === -1) {
      fail(n, 'expected "key: value"');
    }
    const value2 = t.slice(k + 1).trim();
    c.i++;
    out.push([key(t.slice(0, k), n), value2 ? scalar(value2, n) : child(c, ind)]);
  }
  const next = c.lines.at(c.i);
  if (next && next.ind > ind) {
    fail(next.n, "unexpected indentation");
  }
  return Object.fromEntries(out);
}
function block(c, ind) {
  return isItem(c.lines.at(c.i)?.t ?? "") ? list(c, ind) : map(c, ind);
}
function parseYaml(source) {
  const lines = source.split(/\r?\n/).flatMap((text2, index) => {
    const raw = stripComment(text2).trimEnd();
    const t = raw.trim();
    if (!t || t === "---") {
      return [];
    }
    return /^\s*\t/.test(raw) ? fail(index + 1, "tab indentation") : [{ n: index + 1, ind: raw.length - raw.trimStart().length, t }];
  });
  const cursor = { lines, i: 0 };
  const first = lines.at(0);
  const out = first ? block(cursor, first.ind) : {};
  const rest = lines.at(cursor.i);
  return rest ? fail(rest.n, "unexpected indentation") : out;
}
var fail, isQuote, stripComment, keyAt, unquote, words, isItem;
var init_yaml = __esm({
  "config/yaml.ts"() {
    "use strict";
    fail = (n, what) => {
      throw new Error(`line ${String(n)}: ${what}`);
    };
    isQuote = (c) => c === '"' || c === "'";
    stripComment = (line2) => {
      const at = scan(line2, (c, i) => c === "#" && (i === 0 || /\s/.test(line2.charAt(i - 1))));
      return at === -1 ? line2 : line2.slice(0, at);
    };
    keyAt = (t) => scan(t, (c, i) => c === ":" && (i === t.length - 1 || t[i + 1] === " "));
    unquote = (s) => s.trim().replace(/^(["'])(.*)\1$/, "$2");
    words = /* @__PURE__ */ new Map([
      ["", null],
      ["null", null],
      ["~", null],
      ["true", true],
      ["false", false]
    ]);
    isItem = (t) => t === "-" || t.startsWith("- ");
  }
});

// config/load.ts
import { existsSync as existsSync3, readFileSync as readFileSync3 } from "node:fs";
function loadConfig(file) {
  if (!existsSync3(file)) {
    return {};
  }
  try {
    return parseYaml(readFileSync3(file, "utf8"));
  } catch (error) {
    throw new Refusal(`cannot read ${file}: ${error.message} (team reads a YAML subset: maps, lists, [..], {..}, scalars)`, { cause: error });
  }
}
var init_load = __esm({
  "config/load.ts"() {
    "use strict";
    init_refusal();
    init_yaml();
  }
});

// config/project.ts
import { join as join5 } from "node:path";
function readProject(teamDirectory) {
  const file = join5(teamDirectory, "config.yaml");
  const config = object(loadConfig(file));
  const commands2 = object(config.commands);
  const matt = object(config.matt);
  const models2 = object(config.models);
  return {
    file,
    base: text(object(config.branches).base) || "main",
    worktreeLinks: array(string)(config.worktree_links) ?? [],
    verify: (Array.isArray(commands2.verify) ? list2(commands2.verify) : [scalar2(commands2.verify)]).filter(Boolean),
    parallel: commands2.parallel === true,
    serial: commands2.serial ? scalar2(commands2.serial) : "",
    glossary: scalar2(matt.glossary),
    adr: scalar2(matt.adr),
    humanOnly: list2(config.human_only),
    gortex: config.gortex === "on" || config.gortex === true,
    catalog: object(models2.catalog),
    tiers: object(models2.tiers),
    roles: object(models2.roles)
  };
}
var scalar2, list2;
var init_project = __esm({
  "config/project.ts"() {
    "use strict";
    init_json();
    init_load();
    scalar2 = (value2) => typeof value2 === "string" || typeof value2 === "number" || typeof value2 === "boolean" ? String(value2) : "";
    list2 = (value2) => (array(unknown)(value2) ?? []).map((item) => scalar2(item));
  }
});

// orca/run.ts
function bindRun(run3) {
  if (!run3) {
    throw new Refusal("run.json: no run; fix the file, nothing was changed");
  }
  const current = text(object(orcaCall(["orchestration", "run-current"])).runId);
  if (current === run3) {
    return;
  }
  const bound = current || "none";
  try {
    orcaCall(["orchestration", "run-use", "--id", run3]);
  } catch (error) {
    throw new Refusal(`${error.message}
team: run-use refused: this session's Run is ${bound}, run.json's Run is ${run3}; nothing changed`);
  }
  process.stderr.write(`team: bound this session to Run ${run3} (was ${bound})
`);
}
var init_run2 = __esm({
  "orca/run.ts"() {
    "use strict";
    init_json();
    init_refusal();
    init_client();
  }
});

// commands/feature.ts
function open(named2) {
  const project2 = readProject(teamDir());
  const feature = named2 ?? inferFeature();
  if (!hasState(feature)) {
    throw new Refusal(`no ${featureDir(feature)}/run.json; run: team init ${feature} --objective ...`);
  }
  return { feature, dir: featureDir(feature), project: project2 };
}
function openRun(named2) {
  const found = open(named2);
  bindRun(text(readState(found.dir).run));
  return found;
}
var init_feature = __esm({
  "commands/feature.ts"() {
    "use strict";
    init_project();
    init_refusal();
    init_json();
    init_run2();
    init_store();
  }
});

// commands/output.ts
var say, note, mark;
var init_output = __esm({
  "commands/output.ts"() {
    "use strict";
    say = (line2) => process.stdout.write(line2 + "\n");
    note = (line2) => process.stderr.write(line2 + "\n");
    mark = (team, run3, more = {}) => note(JSON.stringify({ team, run: run3, ...more }));
  }
});

// commands/board.impl.ts
var board_impl_exports = {};
__export(board_impl_exports, {
  runBoard: () => runBoard,
  tryBoard: () => tryBoard
});
function tryBoard(selector, status2) {
  try {
    set(selector, status2);
    return true;
  } catch {
    note("team: could not set board status (non-fatal)");
    return false;
  }
}
function runBoard(_flags, status2) {
  const { dir } = open(this.feature);
  if (!status2) {
    throw new Refusal(`board: ${boardMissing.status}`);
  }
  set(runInfo(readState(dir)).selector, status2);
  say(`board: ${status2}`);
}
var set;
var init_board_impl = __esm({
  "commands/board.impl.ts"() {
    "use strict";
    init_refusal();
    init_client();
    init_run();
    init_store();
    init_board_rules();
    init_feature();
    init_output();
    set = (selector, status2) => orcaCall(["worktree", "set", "--worktree", selector, "--workspace-status", status2]);
  }
});

// commands/gate.rules.ts
var gateName, gateNameRule, gateMissing;
var init_gate_rules = __esm({
  "commands/gate.rules.ts"() {
    "use strict";
    gateName = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
    gateNameRule = `NAME must match ${gateName.source.slice(1, -1)}`;
    gateMissing = {
      open: { NAME: "NAME required (gate1, gate2, ...)", material: "--material PATH required (the document the PO decides on)" },
      resolve: { "NAME|gate-id": "NAME or gate id required", answer: "--answer TEXT required (the PO's answer)" }
    };
  }
});

// commands/gate.impl.ts
var gate_impl_exports = {};
__export(gate_impl_exports, {
  listGates: () => listGates,
  openGate: () => openGate,
  resolveGate: () => resolveGate
});
function gateId(result) {
  const r = object(result);
  const id = text(object(r.gate).id) || text(r.gateId) || text(r.id);
  if (!id) {
    throw new Refusal(`${JSON.stringify(result)}
team: gate: receipt has no gate id`);
  }
  return id;
}
function checkName(action, name) {
  if (!gateName.test(name)) {
    throw new Refusal(`gate ${action}: ${JSON.stringify(name)} refused: ${gateNameRule}`);
  }
}
function checkNotOpen(gates, name) {
  if (gates.some((g) => g.name === name && g.status === "open")) {
    throw new Refusal(`gate open: ${name} is already open; resolve it first (team gate resolve ${name} --answer ...)`);
  }
}
function planningTask(dir, name) {
  let id = "";
  updateState(dir, (state) => {
    const gates = gateRecords(state);
    checkNotOpen(gates, name);
    const planning2 = planningTasks(state);
    id = planning2.find((task2) => !gates.some((g) => g.task === task2)) ?? "";
    if (id) {
      return state;
    }
    const spec2 = `PO decision ${name} before any worker Task. It only carries the gate: never dispatch it.`;
    const args = ["orchestration", "task-create", "--run", runInfo(state).run, "--spec", spec2, "--task-title", `planning: ${name}`];
    const result = object(orcaCall(args));
    id = text(result.taskId) || text(result.id);
    if (!id) {
      throw new Refusal("gate open: task-create receipt has no taskId");
    }
    return { ...state, planning: [...planning2, id] };
  });
  return id;
}
function statusBefore(run3, gates, task2) {
  const held = text(gates.findLast((g) => g.task === task2 && g.restore && !g.completed)?.restore);
  if (held) {
    return held;
  }
  const listed2 = array(unknown)(object(orcaCall(["orchestration", "task-list", "--run", run3])).tasks) ?? [];
  const status2 = text(object(listed2.find((entry) => text(object(entry).id) === task2)).status);
  if (!status2) {
    throw new Refusal(`gate open: orca lists no status for ${task2}, so it could not be restored; nothing was opened`);
  }
  return status2;
}
function gateTask(state, named2) {
  if (typeof state.tasks !== "object" || state.tasks === null || Array.isArray(state.tasks)) {
    throw new Refusal("run.json: tasks is not an object; fix the file, nothing was changed");
  }
  const tasks = object(state.tasks);
  const task2 = named2 || Object.keys(tasks).at(-1);
  if (!task2) {
    return "";
  }
  const record2 = Object.hasOwn(tasks, task2) ? tasks[task2] : void 0;
  if (typeof record2 !== "object" || record2 === null || Array.isArray(record2)) {
    throw new Refusal(`gate open: ${task2} not in run.json as a Task record`);
  }
  return task2;
}
function openGate(flags2, name) {
  const dir = open(this.feature).dir;
  if (!name) {
    throw new Refusal(`gate open: ${gateMissing.open.NAME}`);
  }
  checkName("open", name);
  const material = flags2.material;
  if (!material) {
    throw new Refusal(`gate open: ${gateMissing.open.material}`);
  }
  const held = deliveryLock(dir);
  try {
    createGate(dir, flags2, name, material);
  } finally {
    held.close();
  }
}
function createGate(dir, flags2, name, material) {
  const before = readState(dir);
  gateRecords(before);
  if (name === "gate2" && before.closed) {
    throw new Refusal("gate open: the Run is closed; there is no delivery left to decide");
  }
  const named2 = gateTask(before, flags2.task);
  checkNotOpen(gateRecords(before), name);
  if (!named2) {
    planningTasks(before);
  }
  bindRun(text(before.run));
  const planning2 = named2 ? "" : planningTask(dir, name);
  let done = "";
  updateState(dir, (state) => {
    const task2 = planning2 || gateTask(state, flags2.task);
    const gates = gateRecords(state);
    checkNotOpen(gates, name);
    const restore = planning2 ? "" : statusBefore(text(state.run), gates, task2);
    const question = `[${name}] ${flags2.question || `PO decision for ${name}`} (material: ${material})`;
    const args = ["orchestration", "gate-create", "--task", task2, "--question", question];
    const id = gateId(orcaCall(flags2.options ? [...args, "--options", flags2.options] : args));
    done = `gate ${name} opened: ${id} on ${task2} (material ${material})`;
    return { ...state, gates: [...gates, { name, id, task: task2, material, opened: now(), status: "open", ...restore ? { restore } : {} }] };
  });
  say(done);
}
function restoreOf(gate2, gates, carriers) {
  if (carriers.includes(gate2.task)) {
    return "completed";
  }
  const before = text(gate2.restore);
  const held = gates.some((g) => g.id !== gate2.id && g.task === gate2.task && g.status === "open");
  return before && held ? "blocked" : before;
}
function gateToResolve(state, key2, answer2) {
  const gates = gateRecords(state);
  const carriers = planningTasks(state);
  const matches = gates.filter((g) => g.name === key2 || g.id === key2);
  const pending = matches.findLast((g) => g.status === "open");
  const gate2 = pending ?? matches.findLast((g) => restoreOf(g, gates, carriers) && !g.completed);
  if (!gate2) {
    throw new Refusal(`gate resolve: no open gate ${key2} in run.json (team gate list)`);
  }
  if (!pending && gate2.answer !== answer2) {
    throw new Refusal(
      `gate resolve: ${key2} is already resolved with ${JSON.stringify(gate2.answer)}; that answer stands. Pass it again to finish restoring ${gate2.task}`
    );
  }
  return { gates, gate: gate2, pending, restore: restoreOf(gate2, gates, carriers) };
}
function restoreTask(dir, gate2, status2) {
  try {
    orcaCall(["orchestration", "task-update", "--id", gate2.task, "--status", status2]);
  } catch (error) {
    if (!(error instanceof Refusal)) {
      throw error;
    }
    throw new Refusal(
      `${error.message}
team: gate resolve: ${gate2.name} is resolved, but ${gate2.task} is not back to ${status2}; run team gate resolve ${gate2.name} again with the same --answer to finish`
    );
  }
  updateState(dir, (state) => ({ ...state, gates: gateRecords(state).map((g) => g.id === gate2.id ? { ...g, completed: now() } : g) }));
}
function resolveGate({ answer: answer2 }, key2) {
  const dir = open(this.feature).dir;
  if (!key2) {
    throw new Refusal(`gate resolve: ${gateMissing.resolve["NAME|gate-id"]}`);
  }
  checkName("resolve", key2);
  if (!answer2) {
    throw new Refusal(`gate resolve: ${gateMissing.resolve.answer}`);
  }
  const before = readState(dir);
  gateToResolve(before, key2, answer2);
  bindRun(text(before.run));
  let found;
  updateState(dir, (state) => {
    found = gateToResolve(state, key2, answer2);
    const { gates, gate: gate2, pending } = found;
    if (!pending) {
      return state;
    }
    orcaCall(["orchestration", "gate-resolve", "--id", gate2.id, "--resolution", answer2]);
    return { ...state, gates: gates.map((g) => g.id === gate2.id ? { ...g, status: "resolved", resolved: now(), answer: answer2 } : g) };
  });
  if (found?.restore) {
    restoreTask(dir, found.gate, found.restore);
  }
  say(`gate ${key2} resolved: ${found?.gate.id ?? ""}`);
}
function listGates() {
  for (const g of gateRecords(readState(open(this.feature).dir))) {
    say([g.status, g.name, g.id, g.task, g.material].join("	"));
  }
}
var now;
var init_gate_impl = __esm({
  "commands/gate.impl.ts"() {
    "use strict";
    init_json();
    init_refusal();
    init_client();
    init_run2();
    init_gates();
    init_lock();
    init_run();
    init_store();
    init_feature();
    init_gate_rules();
    init_output();
    now = () => (/* @__PURE__ */ new Date()).toISOString().replace(/\.\d{3}Z$/, "Z");
  }
});

// checks/precheck.ts
import { spawnSync as spawnSync4 } from "node:child_process";
import { existsSync as existsSync4, mkdirSync as mkdirSync2, readFileSync as readFileSync4, renameSync as renameSync2, writeFileSync as writeFileSync3 } from "node:fs";
import { dirname as dirname3, join as join6 } from "node:path";
import { crc32 as crc322 } from "node:zlib";
function changedLines(diff) {
  const found = [];
  let file = "";
  let line2 = 0;
  let header2 = false;
  for (const row of diff.split("\n")) {
    const hunk = /^@@ \S+ \+(\d+)/.exec(row);
    if (row.startsWith("diff --git ")) {
      header2 = true;
    } else if (header2 && row.startsWith("+++ ")) {
      file = row.slice("+++ b/".length).replace(/\t$/, "");
    } else if (hunk) {
      header2 = false;
      line2 = Number(hunk[1]);
    } else if (!header2 && /^[+-]/.test(row)) {
      found.push({ file, line: line2, sign: row.charAt(0), text: row.slice(1) });
      line2 += row.startsWith("+") ? 1 : 0;
    }
  }
  return found;
}
function secrets(cwd, range) {
  const args = ["git", "--no-banner", "--redact", "--no-color", "-v", "--exit-code", "9", `--log-opts=${range}`, "."];
  const r = spawnSync4("gitleaks", args, { cwd, encoding: "utf8", maxBuffer: 256 << 20 });
  if (r.error && "code" in r.error && r.error.code === "ENOENT") {
    return ["skip: gitleaks not installed, no secret scan"];
  }
  if (r.status === 0) {
    return [];
  }
  if (r.status !== 9) {
    return [`look: gitleaks could not run (exit ${String(r.status)})`];
  }
  const found = /* @__PURE__ */ new Set();
  let file = "";
  for (const row of `${r.stdout}
${r.stderr}`.split("\n")) {
    const [, key2, value2 = ""] = /^(File|Line):(.*)$/.exec(row) ?? [];
    if (key2 === "File") {
      file = value2.trim();
    } else if (key2 === "Line") {
      found.add(`${file}:${value2.trim()}`);
    }
  }
  return listed("must", "possible secret", [...found].toSorted());
}
function fewerAssertions(changed, names, deleted) {
  return names.filter((name) => TEST_FILE.test(name) && !deleted.includes(name)).flatMap((name) => {
    const count = (sign) => changed.filter((l) => l.file === name && l.sign === sign && ASSERTION.test(sign + l.text)).length;
    const removed = count("-");
    const added = count("+");
    return removed > added ? [`look: fewer assertions: ${name} (-${String(removed)} +${String(added)})`] : [];
  });
}
function largeFiles(cwd, at, names) {
  const changed = new Set(names);
  return rows(gitIn(cwd, "ls-tree", "-r", "-l", at).stdout).flatMap((row) => {
    const [, size = "0", name = ""] = /^\S+ \S+ \S+ +(\d+)\t(.*)$/.exec(row) ?? [];
    return changed.has(name) && Number(size) > LARGE_BYTES ? [`look: large file: ${name} (${String(Math.floor(Number(size) / 1024))} KB)`] : [];
  });
}
function conflicts(cwd, branch, at) {
  if (!commitOf(cwd, branch)) {
    return [];
  }
  const merged = gitIn(cwd, "merge-tree", "--write-tree", NAMES, "--no-messages", branch, at);
  return merged.status === 1 ? listed("look", `conflicts with ${branch}`, rows(merged.stdout).slice(1)) : [];
}
function inspect(cwd, base, branch, at) {
  const git2 = (...args) => gitIn(cwd, ...args).stdout;
  const diff = (...args) => git2("diff", ...args, from, at);
  const from = git2("merge-base", base, at).trim();
  if (!from) {
    return [`must: no merge base between ${base} and ${at}`];
  }
  const commits = `${from}..${at}`;
  const names = rows(diff(NAMES));
  const range = `range: ${base}...${shortOf(cwd, at, 7)}, ${git2("rev-list", "--count", commits).trim()} commit(s),${diff("--shortstat").trimEnd()}`;
  if (names.length === 0) {
    return [range, "must: no changes in the range"];
  }
  const changed = changedLines(diff("-U0", "--no-color", "--no-ext-diff", "--src-prefix=a/", "--dst-prefix=b/"));
  const added = changed.filter((l) => l.sign === "+").map((l) => ({ ...l, text: l.text.slice(0, 160) }));
  const markers = added.filter((l) => /^(<{7}|>{7}) /.test(l.text)).map((l) => `${l.file}:${String(l.line)}`);
  const instructions = names.filter((name) => /(^|\/)(AGENTS|CLAUDE)\.md$/.test(name));
  const deleted = rows(diff("--diff-filter=D", NAMES));
  const deletedTests = deleted.filter((name) => TEST_FILE.test(name));
  const loosened = added.filter((l) => !/\.(md|html)$/.test(l.file) && LOOSENED.test(l.text)).map((l) => `${l.file}:${String(l.line)}:${l.text}`.slice(0, 140));
  const configs = names.filter((name) => CHECK_CONFIG.test(name));
  const squash = rows(git2("log", "--format=%h %s", commits)).filter((l) => SQUASH.test(l));
  const whitespace = rows(diff("--check")).filter((l) => /^[^+].*:\d+: (trailing|space before|new blank)/.test(l)).length;
  return [
    range,
    ...listed("must", "conflict marker", markers),
    ...listed("must", "agent instructions changed", instructions),
    ...secrets(cwd, commits),
    ...listed("look", "deleted test file", deletedTests),
    ...fewerAssertions(changed, names, deleted),
    ...listed("look", "skip or lint-off marker", loosened),
    ...listed("look", "check config changed", configs),
    ...listed("look", "commit to squash", squash),
    ...largeFiles(cwd, at, names),
    ...whitespace > 0 ? [`look: whitespace: ${String(whitespace)} line(s), git diff --check ${base}...${at}`] : [],
    ...conflicts(cwd, branch, at)
  ];
}
function precheck({ workspace, dir, base, branch, at, ticket }) {
  const from = commitOf(workspace, base);
  if (!from) {
    throw new Refusal(`precheck: base ${base} is not a commit in ${workspace}`);
  }
  const dirty = dirtyOf(workspace).join(",");
  const wanted = criteria(ticket);
  const key2 = String(crc322([from, commitOf(workspace, branch), dirty, ...wanted].join("\n")));
  const log = join6(dir, "logs", `precheck-${shortOf(workspace, at)}-${key2}.log`);
  let text2 = existsSync4(log) ? readFileSync4(log, "utf8") : "";
  if (!text2 || /^skip: |gitleaks could not run/m.test(text2)) {
    const lines = [...dirty ? [`look: uncommitted, not in this check: ${dirty}`] : [], ...inspect(workspace, base, branch, at), ...wanted];
    text2 = lines.join("\n") + "\n";
    mkdirSync2(dirname3(log), { recursive: true });
    const tmp = `${log}.${String(process.pid)}`;
    writeFileSync3(tmp, text2);
    renameSync2(tmp, log);
  }
  const count = (kind) => rows(text2).filter((line2) => line2.startsWith(`${kind}:`)).length;
  const must = count("must");
  return { log, must, text: `${text2}precheck: ${String(must)} must, ${String(count("look"))} look, log ${log}` };
}
var TEST_FILE, CHECK_CONFIG, LOOSENED, ASSERTION, SQUASH, LARGE_BYTES, SHOWN, NAMES, rows, listed, criteria;
var init_precheck = __esm({
  "checks/precheck.ts"() {
    "use strict";
    init_refusal();
    init_repo();
    TEST_FILE = /(^|\/)(tests?|__tests__|spec|e2e)\/|[._-](test|spec)\.[A-Za-z]+$|(^|\/)test_[^/]*\.py$|_test\.(go|py|rb)$/;
    CHECK_CONFIG = new RegExp(
      [
        String.raw`(^|/)(package\.json|Makefile|tsconfig[^/]*\.json|biome\.jsonc?|\.?eslint[^/]*|\.prettier[^/]*|(vitest|vite|jest|playwright|knip)\.config\.[a-z]+|pyproject\.toml|\.gitleaks[^/]*|\.pre-commit-config\.yaml|lefthook\.ya?ml)$`,
        String.raw`(^|/)(\.github/workflows|\.husky)/`
      ].join("|")
    );
    LOOSENED = new RegExp(
      [
        String.raw`(^|[^A-Za-z_])(it|test|describe|suite|t)\.(only|skip|todo|Skip)[(.]`,
        String.raw`(^|[^A-Za-z_])(xit|xdescribe|fdescribe|fit)\(`,
        "(skip|only|todo): *true",
        "eslint-disable|@ts-(ignore|nocheck|expect-error)|NOSONAR|biome-ignore|--no-verify",
        String.raw`# *type: *ignore|# *noqa|pytest\.mark\.(skip|xfail)|@(Disabled|Ignore)|#\[ignore`
      ].join("|")
    );
    ASSERTION = /assert|expect *\(|[^a-z]check "|should[.(]/;
    SQUASH = /^[0-9a-f]+ (wip|fixup!|squash!|tmp|temp)([^a-z]|$)/i;
    LARGE_BYTES = 1 << 20;
    SHOWN = 20;
    NAMES = "--name-only";
    rows = (text2) => text2.split("\n").filter((line2) => line2 !== "");
    listed = (kind, label, items3) => items3.slice(0, SHOWN).map((item) => `${kind}: ${label}: ${item}`);
    criteria = (ticket) => ticket && existsSync4(ticket) ? rows(readFileSync4(ticket, "utf8")).flatMap((line2) => {
      const text2 = /^\s*[-*] \[[ xX]\] (.*)$/.exec(line2)?.[1];
      return text2 === void 0 ? [] : [`criterion: ${text2}`];
    }) : [];
  }
});

// state/finding.ts
var statuses;
var init_finding = __esm({
  "state/finding.ts"() {
    "use strict";
    statuses = ["open", "answered", "resolved"];
  }
});

// records/finding.ts
import { existsSync as existsSync5, mkdirSync as mkdirSync3, readdirSync as readdirSync2, readFileSync as readFileSync5, renameSync as renameSync3, writeFileSync as writeFileSync4 } from "node:fs";
import { join as join7 } from "node:path";
function read(dir, id) {
  const record2 = object(parse(readFileSync5(fileOf(dir, id), "utf8")));
  const strings = ["task", "severity", "location", "text"].every((k) => typeof record2[k] === "string");
  if (record2.id !== id || !strings || !statuses.some((s) => s === record2.status) || !Object.hasOwn(axes, String(record2.axis))) {
    throw new Refusal(`${fileOf(dir, id)} is not a finding record; fix the file, nothing was changed`);
  }
  return record2;
}
function readFindings(dir) {
  const files = existsSync5(folder(dir)) ? readdirSync2(folder(dir)) : [];
  const ids = files.flatMap((f) => f.endsWith(".json") && idShape.test(f.slice(0, -5)) ? [f.slice(0, -5)] : []);
  return ids.toSorted((a, b) => a.localeCompare(b, "en", { numeric: true })).map((id) => read(dir, id));
}
function findingOf(dir, id) {
  if (!idShape.test(id) || !existsSync5(fileOf(dir, id))) {
    throw new Refusal(`no finding ${id} (team finding list)`);
  }
  return read(dir, id);
}
function nextId(dir, axis) {
  const prefix = axes[axis];
  const used = readFindings(dir).flatMap((f) => f.id.startsWith(prefix) ? [Number(f.id.slice(1))] : []);
  return `${prefix}${String(Math.max(0, ...used) + 1)}`;
}
function writeFinding(dir, finding2) {
  mkdirSync3(folder(dir), { recursive: true });
  const file = fileOf(dir, finding2.id);
  const tmp = `${file}.tmp.${String(process.pid)}`;
  writeFileSync4(tmp, JSON.stringify(finding2, null, 2) + "\n");
  renameSync3(tmp, file);
}
var axes, severities, idShape, folder, fileOf;
var init_finding2 = __esm({
  "records/finding.ts"() {
    "use strict";
    init_json();
    init_refusal();
    init_finding();
    axes = { standards: "S", spec: "P" };
    severities = ["must", "should"];
    idShape = /^[SP][1-9]\d*$/;
    folder = (dir) => join7(dir, "findings");
    fileOf = (dir, id) => join7(folder(dir), `${id}.json`);
  }
});

// report/markdown.ts
function answered(f) {
  if (f.status !== "answered" || !f.answer) {
    return "";
  }
  const how = "commit" in f.answer ? `commit ${f.answer.commit.slice(0, 9)}` : `rejected: ${flat(f.answer.rejected)}`;
  return ` (${how}; not verified)`;
}
function line(f) {
  const severity = f.severity === "must" ? "Must fix" : "Should fix";
  const where = `${f.location}: ${flat(f.text)}`;
  return f.status === "resolved" ? `- ${f.id} ${severity}: resolved. ${where} (${flat(f.evidence ?? "")})` : `- ${f.id} ${severity}. ${where}${answered(f)}`;
}
function sections(text2) {
  const head = [];
  const parts = [];
  for (const row of text2.replace(/\n$/, "").split("\n")) {
    if (row.startsWith("## ")) {
      parts.push({ title: row.slice(3), body: [] });
    } else {
      (parts.at(-1)?.body ?? head).push(row);
    }
  }
  return { head, parts };
}
function rewrite(text2, { verdictLine: verdictLine2, previous, revision, findings = {} }) {
  const { head, parts } = sections(text2);
  for (const [title, body2] of Object.entries(findings)) {
    const at = parts.find((s) => s.title === title);
    if (at) {
      at.body = body2;
    } else {
      parts.push({ title, body: body2 });
    }
  }
  const result = parts.find((s) => s.title === "Result") ?? { title: "Result", body: [] };
  if (!parts.includes(result)) {
    parts.unshift(result);
  }
  const prose = written(result.body);
  result.body = [verdictLine2, ...prose[0] === previous ? prose.slice(1) : prose];
  const out = head.filter((l) => !l.startsWith(skeletonMark) && !l.startsWith("OPTIONAL:")).map((l) => l.startsWith("Revision:") ? `Revision: ${revision}` : l);
  for (const { title, body: body2 } of parts) {
    const kept = body2.filter((l) => !l.startsWith("OPTIONAL:"));
    if (kept.some((l) => l.trim() !== "")) {
      out.push(`## ${title}`, ...kept);
    }
  }
  return out.join("\n") + "\n";
}
var skeletonMark, flat, axisLines, bodyOf, written;
var init_markdown = __esm({
  "report/markdown.ts"() {
    "use strict";
    skeletonMark = "<!-- team skeleton";
    flat = (text2) => text2.replaceAll(/\s+/g, " ").trim();
    axisLines = (findings, prefix) => {
      const lines = findings.filter((f) => f.id.startsWith(prefix)).map((f) => line(f));
      return lines.length > 0 ? lines : ["No findings."];
    };
    bodyOf = (parts, title) => parts.find((s) => s.title === title)?.body ?? [];
    written = (body2) => body2.filter((l) => l.trim() !== "" && !l.startsWith("OPTIONAL:"));
  }
});

// report/verdict.ts
function givenVerdict(role, flags2) {
  const { flags: own, words: words2 } = roles[role];
  const given = ["verdict", "partial", "blocked", "failed", "inconclusive"].filter((f) => flags2[f] !== void 0);
  const foreign = given.find((f) => !own.includes(f));
  if (foreign) {
    throw new Refusal(`submit: --${foreign} is not a ${role} flag`);
  }
  const flag = given.at(0);
  if (given.length > 1) {
    throw new Refusal(`submit: pass one of ${given.map((f) => `--${f}`).join(", ")}`);
  }
  const value2 = flag ? flags2[flag] ?? "" : "";
  const word = value2.trim().replaceAll(/\s+/g, " ");
  if (own[0] === "verdict") {
    if (!flag) {
      throw new Refusal(`submit: --verdict required (${words2.join(", ")})`);
    }
    if (!words2.includes(word)) {
      throw new Refusal(`submit: --verdict ${word} is not one of ${words2.join(", ")}`);
    }
    return { word, reason: "" };
  }
  if (flag && !word) {
    throw new Refusal(`submit: --${flag} needs a reason`);
  }
  return flag ? { word: flag, reason: value2 } : void 0;
}
var roles, isRole, rolesNamed, typedVerdict, scoped, unsettled, unanswered, reviewerVerdict;
var init_verdict = __esm({
  "report/verdict.ts"() {
    "use strict";
    init_refusal();
    roles = {
      builder: { words: ["implemented", "partial", "blocked", "failed"], flags: ["partial", "blocked", "failed"] },
      reviewer: { words: ["pass", "changes requested", "blocked", "inconclusive"], flags: ["blocked", "inconclusive"] },
      qc: { words: ["ship", "fix first", "needs human", "blocked"], flags: ["verdict"] },
      "support-engineer": { words: ["confirmed", "not reproduced", "needs clarification", "blocked"], flags: ["verdict"] }
    };
    isRole = (role) => Object.hasOwn(roles, role);
    rolesNamed = Object.keys(roles).join(", ");
    typedVerdict = (role, line2) => roles[role].words.some((w) => new RegExp(String.raw`^${w}($|[.:,;\s])`, "i").test(line2));
    scoped = (findings, task2, prior) => findings.filter((f) => f.task === task2 || prior.has(f.task) && f.status !== "resolved");
    unsettled = (findings) => findings.filter((f) => f.severity === "must" && f.status !== "resolved");
    unanswered = (findings) => findings.filter((f) => f.severity === "must" && f.status === "open");
    reviewerVerdict = (findings) => unsettled(findings).length > 0 ? "changes requested" : "pass";
  }
});

// config/catalog.ts
function entryOf(project2, alias) {
  if (!Object.hasOwn(project2.catalog, alias)) {
    const aliases = Object.keys(project2.catalog).toSorted().join(", ");
    throw new Refusal(`spec: catalog alias ${alias} not in models.catalog of ${project2.file} (aliases: ${aliases})`);
  }
  const entry = object(project2.catalog[alias]);
  if (!text(entry.agent)) {
    throw new Refusal(`spec: models.catalog.${alias} has no agent`);
  }
  if (entry.enabled === false) {
    throw new Refusal(`spec: models.catalog.${alias} is disabled (enabled: false)`);
  }
  return entry;
}
function tierOf(project2, role, alias, asked) {
  if (Object.keys(project2.tiers).length === 0) {
    return asked || text(object(project2.roles[role]).tier) || "work";
  }
  const holding = Object.entries(project2.tiers).flatMap(([tier2, aliases]) => Array.isArray(aliases) && aliases.includes(alias) ? [tier2] : []);
  if (asked) {
    if (!holding.includes(asked)) {
      throw new Refusal(`spec: ${alias} is not in tier ${asked} (models.tiers puts it in: ${holding.join(" ") || "none"})`);
    }
    return asked;
  }
  const own = text(object(project2.roles[role]).tier);
  if (holding.includes(own)) {
    return own;
  }
  const [only, ...more] = holding;
  if (!only) {
    throw new Refusal(`spec: ${alias} is in no models.tiers entry; add it there or pass --tier`);
  }
  if (more.length > 0 || own) {
    const configured = own ? ` (models.roles.${role}.tier is ${own})` : "";
    throw new Refusal(`spec: ${alias} is in tiers ${holding.join(",")}; pass --tier${configured}`);
  }
  return only;
}
function routingFor(project2, role, alias, asked) {
  const entry = entryOf(project2, alias);
  const tier2 = tierOf(project2, role, alias, asked);
  if (!tierRank(tier2)) {
    throw new Refusal(`spec: bad tier ${tier2} (fast|work|top)`);
  }
  return { tier: tier2, catalog: alias, agent: text(entry.agent), model: text(entry.model) || null, effort: text(entry.effort) || null };
}
var ranks, tierRank;
var init_catalog = __esm({
  "config/catalog.ts"() {
    "use strict";
    init_json();
    init_refusal();
    ranks = /* @__PURE__ */ new Map([
      ["fast", 1],
      ["work", 2],
      ["top", 3]
    ]);
    tierRank = (tier2) => ranks.get(tier2) ?? 0;
  }
});

// state/rules.ts
function checkReviewTier(tasks, role, tier2) {
  if (role !== "reviewer" || !tier2) {
    return;
  }
  const builders = tasks.filter(([, t]) => t.role === "builder").flatMap(([id, t]) => [factsOf(t, `tasks.${id}`)?.routing?.tier, ...t.dispatches.map((d) => d.terminal ? terminalTier(tasks, d.terminal) : d.tier)]).map((ran) => tierRank(ran ?? ""));
  const rank = tierRank(tier2);
  if (rank <= Math.max(0, ...builders) && rank !== tierRank("top")) {
    throw new Refusal(`Reviewer tier ${tier2} is not above the Builder's; pick a catalog entry of a higher tier (top when the Builder runs top)`);
  }
}
function checkReviewTerminal(tasks, role, terminal) {
  if (role !== "reviewer" || !terminal) {
    return;
  }
  if (tasks.some(([, t]) => t.role === "builder" && t.dispatches.some((d) => d.terminal === terminal))) {
    throw new Refusal(`Reviewer terminal ${terminal} is a Builder's session; the Reviewer needs its own session`);
  }
  const tier2 = terminalTier(tasks, terminal);
  if (!tier2) {
    throw new Refusal(`Reviewer terminal ${terminal}: its tier is not in run.json; start a new worker instead`);
  }
  checkReviewTier(tasks, role, tier2);
}
var terminalTier;
var init_rules = __esm({
  "state/rules.ts"() {
    "use strict";
    init_catalog();
    init_refusal();
    init_run();
    terminalTier = (tasks, terminal) => tasks.flatMap(([, task2]) => task2.dispatches).find((d) => d.terminal === terminal && d.tier !== void 0)?.tier;
  }
});

// commands/spec.render.ts
import { join as join8 } from "node:path";
function constraints(project2, extra) {
  const config = [
    project2.glossary && `Glossary: ${project2.glossary}.`,
    project2.adr && `ADRs: ${project2.adr}.`,
    project2.humanOnly.length > 0 && `Human only (list for the PO, do not perform): ${project2.humanOnly.join(", ")}.`,
    project2.gortex && "Code search: gortex MCP first (`explore`, `search`, `relations`) for symbols, callers and impact; `rg` only for literal text. Do not `cat` whole files to find a symbol."
  ].filter((line2) => typeof line2 === "string" && line2 !== "");
  const base = `Finish: the report at Output is prefilled; replace its FILL lines, then run \`${teamBin()} submit <Output path>\`. It checks the report and sends worker_done for you: do not send worker_done yourself. Worker communication: the Orchestrator via ask/reply. Browser: Orca via orca-cli only.`;
  return [base, ...config, ...extra].join(" ");
}
function peers(tasks) {
  const byRole = new Map(dispatched(tasks).map(([id, t]) => [t.role, `${id} ${t.role} dispatch:${t.dispatches.at(-1)?.id ?? ""}`]));
  return [...byRole.values()].join("; ") || "none yet";
}
function render(facts, flags2, project2, run3, number) {
  const work = facts.ticket ? [`Ticket: ${facts.ticket}`] : [`Goal: ${facts.goal ?? ""}`, `Scope: ${facts.scope ?? ""}`];
  const evidence = `${project2.verify.join("; ") || "the acceptance checks of this Task"}${project2.serial ? ` (serial: ${project2.serial})` : ""}`;
  return [
    `Role: ${facts.role}`,
    `Run: ${run3.run}`,
    `Measurement: ${JSON.stringify({ kind: facts.kind, round: facts.round, cause: facts.cause })}`,
    `Routing: ${JSON.stringify(facts.routing)}`,
    `Routing-log: ${run3.routingLog}`,
    `Selection: ${facts.selection ?? ""}`,
    ...work,
    run3.hasSpec ? `Spec: ${join8(run3.dir, "spec.md")}` : "Spec: none (no to-spec for this feature)",
    `Workspace: path:${run3.path}, branch ${run3.branch}. Do not change checkout/branch without coordinator approval.`,
    ...facts.target ? [`Review-Target: ${facts.target}`] : [],
    `Peers: ${peers(run3.tasks)}`,
    `Constraints: ${constraints(project2, flags2.constraint ?? [])}`,
    `Skills: ${skills(facts, flags2.skill ?? [])}`,
    `Refs: ${facts.refs.join("; ") || "none"}`,
    `Evidence: ${evidence}`,
    `Output: ${facts.output} (prefilled at dispatch); raw logs ${join8(run3.dir, "logs", `${number}-<command>.log`)}`,
    ""
  ].join("\n");
}
var skills;
var init_spec_render = __esm({
  "commands/spec.render.ts"() {
    "use strict";
    init_env();
    init_run();
    skills = (facts, extra) => {
      const dir = skillsDir();
      const review2 = facts.role === "reviewer" && facts.kind !== "re-review" ? [`${dir}/code-review/SKILL.md`, `${dir}/anti-ai/SKILL.md`] : [];
      return [`${dir}/team-${facts.role}/SKILL.md first`, ...review2, ...extra].join("; ");
    };
  }
});

// commands/spec.impl.ts
var spec_impl_exports = {};
__export(spec_impl_exports, {
  isFile: () => isFile,
  nextNumber: () => nextNumber,
  refuseFill: () => refuseFill,
  runSpec: () => runSpec,
  specPath: () => specPath,
  writeSpec: () => writeSpec
});
import { existsSync as existsSync6, mkdirSync as mkdirSync4, readdirSync as readdirSync3, realpathSync as realpathSync2, statSync, writeFileSync as writeFileSync5 } from "node:fs";
import { basename, join as join9, resolve } from "node:path";
function specPath(dir, ref2) {
  const found = [...ref2 && basename(ref2) === ref2 ? [join9(dir, "specs", ref2)] : [], ref2].find((path) => isFile(path));
  return found ? realpathSync2(resolve(found)) : "";
}
function features() {
  const dir = teamDir();
  return existsSync6(dir) ? readdirSync3(dir).filter((f) => existsSync6(join9(dir, f, "run.json"))) : [];
}
function kindOf(role, flags2) {
  const byRole = /* @__PURE__ */ new Map([
    ["reviewer", "review"],
    ["builder", "build"]
  ]);
  return flags2.kind || (byRole.get(role) ?? "other");
}
function checkJudgment(flags2) {
  const needed = ["selection", ...flags2.ticket ? [] : ["goal", "scope"]];
  const missing = [
    ...flags2.catalog || flags2.reuse ? [] : ["--catalog (or --reuse)"],
    ...needed.filter((name) => !flags2[name]?.trim()).map((name) => `--${name}`)
  ];
  if (missing.length > 0) {
    throw new Refusal(`spec: missing ${missing.join(", ")}`);
  }
}
function refuseFill(command2, given) {
  for (const [name, value2] of Object.entries(given)) {
    if ([value2].flat().some((v) => typeof v === "string" && v.trimStart().startsWith("FILL:"))) {
      throw new Refusal(`${command2}: --${name} starts with FILL:`);
    }
  }
}
function checkFlags(role, flags2) {
  if (!roles2.includes(role)) {
    throw new Refusal(`spec: unknown feature or role '${role}' (roles: ${roles2.join("|")}; features: ${features().join(",")})`);
  }
  const kind = kindOf(role, flags2);
  if (!kinds.includes(kind)) {
    throw new Refusal(`spec: bad --kind ${kind}`);
  }
  const positive = /^[1-9]\d*$/.test(flags2.round ?? "");
  if (!positive && (flags2.round || kind === "fix" || kind === "re-review")) {
    throw new Refusal(`spec: --round N (positive) required for ${kind}`);
  }
  if (flags2.cause && !causes.includes(flags2.cause)) {
    throw new Refusal(`spec: bad --cause ${flags2.cause}`);
  }
  if (flags2.name && !/^[\w.-]+$/.test(flags2.name)) {
    throw new Refusal(`spec: bad --name ${flags2.name} (letters, digits, ".", "_", "-")`);
  }
  if (flags2.ticket && (flags2.goal || flags2.scope)) {
    throw new Refusal("spec: --ticket replaces --goal/--scope; pass one or the other");
  }
  if (flags2.ticket && !isFile(flags2.ticket)) {
    throw new Refusal(`spec: ticket ${flags2.ticket} not found`);
  }
  return kind;
}
function routingOf(role, flags2, project2, tasks, links) {
  if (flags2.catalog) {
    return routingFor(project2, role, flags2.catalog, flags2.tier ?? "");
  }
  if (!flags2.reuse) {
    return null;
  }
  const last = reuseFrom(tasks, flags2.reuse, links);
  if (!last) {
    throw new Refusal(`spec: --reuse ${flags2.reuse}: no dispatched ${flags2.reuse} Task in run.json`);
  }
  const routing = factsOf(last[1], `tasks.${last[0]}`)?.routing;
  if (!routing) {
    throw new Refusal(`spec: --reuse ${flags2.reuse}: ${last[0]} has no Routing in run.json`);
  }
  if (flags2.tier && routing.tier !== flags2.tier) {
    throw new Refusal(`spec: --reuse ${flags2.reuse} runs at tier ${routing.tier}, not ${flags2.tier}`);
  }
  return routing;
}
function nextNumber(dir) {
  const used = readdirSync3(dir).flatMap((f) => /^(\d{2,})-.*\.md$/.exec(f)?.[1] ?? []);
  return String(Math.max(0, ...used.map(Number)) + 1).padStart(2, "0");
}
function writeSpec(named2, role, flags2, given) {
  const kind = checkFlags(role, flags2);
  const { dir, project: project2 } = open(named2);
  let file = "";
  updateState(dir, (state) => {
    const info = runInfo(state);
    const tasks = tasksOf(state);
    const specs = specsOf(state);
    const target = flags2.target ? commitOf(info.path, flags2.target) : "";
    if (flags2.target && !target) {
      throw new Refusal(`spec: --target ${flags2.target} is not a commit`);
    }
    const work = { ticket: flags2.ticket ? resolve(flags2.ticket) : null, goal: flags2.goal || null, scope: flags2.scope || null };
    const routing = routingOf(role, flags2, project2, tasks, given ?? linksFor(tasks, kind, work));
    checkReviewTier(tasks, role, routing?.tier ?? "");
    checkJudgment(flags2);
    const specDir = join9(dir, "specs");
    mkdirSync4(specDir, { recursive: true });
    const number = nextNumber(specDir);
    const byRound = flags2.round ? `-r${flags2.round}` : "";
    const name = `${number}-${role}${flags2.name ? `-${flags2.name}` : byRound}`;
    const facts = {
      role,
      kind,
      round: flags2.round ? Number(flags2.round) : null,
      cause: flags2.cause || null,
      target: target || null,
      routing,
      refs: [...flags2.ref ?? []],
      output: join9(dir, "reports", `${name}.md`),
      ...work,
      selection: flags2.selection || null,
      ...given ? { links: given } : {}
    };
    const path = join9(realpathSync2(specDir), `${name}.md`);
    const run3 = { dir, ...info, hasSpec: existsSync6(join9(dir, "spec.md")), tasks };
    const content = render(facts, flags2, project2, run3, number);
    writeFileSync5(path, content, { flag: "wx" });
    file = path;
    return { ...state, specs: { ...specs, [path]: { ...facts, text: content } } };
  });
  return file;
}
function runSpec(flags2, role) {
  refuseFill("spec", flags2);
  say(writeSpec(this.feature, role, flags2));
}
var roles2, kinds, causes, isFile;
var init_spec_impl = __esm({
  "commands/spec.impl.ts"() {
    "use strict";
    init_catalog();
    init_refusal();
    init_repo();
    init_rules();
    init_run();
    init_store();
    init_feature();
    init_output();
    init_spec_render();
    roles2 = ["builder", "reviewer", "support-engineer"];
    kinds = ["build", "review", "fix", "re-review", "delivery", "close", "merge", "other"];
    causes = ["defect", "requirements", "scope", "standards"];
    isFile = (path) => existsSync6(path) && statSync(path).isFile();
  }
});

// report/skeleton.ts
import { existsSync as existsSync7, mkdirSync as mkdirSync5, readFileSync as readFileSync6, renameSync as renameSync4, writeFileSync as writeFileSync6 } from "node:fs";
import { dirname as dirname4 } from "node:path";
function hints(kind, findings) {
  const [status2, command2] = kind === "fix" ? ["open", 'answer {id} --commit <sha> | --reject "<evidence>"'] : ["answered", 'verify {id} resolved|open --evidence "<what you checked>"'];
  if (kind !== "fix" && kind !== "re-review") {
    return [];
  }
  return findings.filter((f) => f.status === status2).map((f) => `OPTIONAL: ${f.id} ${f.severity} fix at ${f.location}: team finding ${command2.replace("{id}", f.id)}`);
}
function body({ role, kind, findings = [] }) {
  const todo = hints(kind, findings);
  const leftovers = ["## Leftovers", "OPTIONAL: open risks and human steps."];
  switch (role) {
    case "builder":
      return [
        RESULT,
        'FILL: the behavior delivered and criteria left unmet; team submit adds the verdict (else --partial|--blocked|--failed "<reason>").',
        EVIDENCE,
        "FILL: each acceptance criterion with its check and result; failing-before and passing-after output; the team verify lines (run it after the final commit); other raw logs under logs/.",
        FINDINGS,
        ...todo.length > 0 ? todo : ["OPTIONAL: fix rounds: notes on the findings you answered with team finding answer."],
        "## Changed paths",
        "OPTIONAL: paths changed.",
        "## Commit body",
        "OPTIONAL: when committing or delivering.",
        ...leftovers
      ];
    case "reviewer":
      return [
        RESULT,
        'FILL: the reviewed base...HEAD; team submit adds the verdict (else --blocked|--inconclusive "<reason>").',
        EVIDENCE,
        "FILL: team verify --reuse lines; acceptance evidence inspected; targeted checks run.",
        ...todo,
        "## Standards",
        generated,
        "## Spec",
        generated,
        ...leftovers
      ];
    case "qc":
      return [
        RESULT,
        "FILL: the tested base...HEAD and the build it ran on; pass --verdict (ship, fix first, needs human, blocked).",
        EVIDENCE,
        "FILL: coverage: each area applies or skip (with files or reason); each check pass, fail or not checked, with its evidence.",
        FINDINGS,
        'FILL: Q1.. blockers first: area, severity, steps, expected/actual, evidence, cause file:line, proposed fix and test; suspects marked; or "No findings."',
        "## Human review",
        "FILL: at most five diff spots where human judgment adds the most, each with the reason.",
        ...leftovers
      ];
    default:
      return [
        RESULT,
        "FILL: the answer to the investigation question; pass --verdict (confirmed, not reproduced, needs clarification, blocked).",
        EVIDENCE,
        "FILL: requirements summary (at most 10 lines); reproduction and impact; confirmed cause or labelled hypotheses; affected path:line.",
        FINDINGS,
        "OPTIONAL: proposed next step and effort drivers; ticket replies add a client-language draft and a PO translation.",
        ...leftovers
      ];
  }
}
function rebind(path, dispatch2) {
  const [head = "", ...parts] = readFileSync6(path, "utf8").split("\n## ");
  writeFileSync6(path, [head.replace(/^Dispatch:.*$/m, `Dispatch: ${dispatch2}`), ...parts].join("\n## "));
}
function writeSkeleton(skeleton) {
  const { path, role, run: run3, task: task2, dispatch: dispatch2, workspace, branch } = skeleton;
  mkdirSync5(dirname4(path), { recursive: true });
  const old = existsSync7(path) ? readFileSync6(path, "utf8") : "";
  if (existsSync7(path) && !old.split("\n").some((l) => l.startsWith(skeletonMark))) {
    const kept = `${path.replace(/\.md$/, "")}-${/^Dispatch:\s*(\S+)/m.exec(old)?.[1] ?? "previous"}.md`;
    renameSync4(path, kept);
    process.stderr.write(`kept earlier report: ${kept}
`);
  }
  const head = [
    `${skeletonMark}: replace every FILL line; delete OPTIONAL lines you do not use; then run: ${teamBin()} submit ${path}${role === "qc" || role === "support-engineer" ? ' --verdict "<word>"' : ""} -->`,
    `Role: ${role}`,
    `Run: ${run3}`,
    `Task: ${task2}`,
    `Dispatch: ${dispatch2}`,
    `Workspace: ${workspace} (branch ${branch})`,
    "Revision: set by team submit",
    ""
  ];
  writeFileSync6(path, [...head, ...body(skeleton)].join("\n") + "\n");
}
var RESULT, EVIDENCE, FINDINGS, generated;
var init_skeleton = __esm({
  "report/skeleton.ts"() {
    "use strict";
    init_env();
    init_markdown();
    RESULT = "## Result";
    EVIDENCE = "## Evidence";
    FINDINGS = "## Findings";
    generated = "set by team submit from the team finding records";
  }
});

// workspace/sandbox.ts
import { existsSync as existsSync8, readFileSync as readFileSync7, realpathSync as realpathSync3 } from "node:fs";
import { join as join10 } from "node:path";
function allowed(settings) {
  const sandbox = object(object(settings).sandbox);
  const paths = array(string)(object(sandbox.filesystem).allowWrite) ?? [];
  return sandbox.enabled === true ? paths.map((p) => p.replace(/^~/, userHome()).replace(/(?<!\/)\/+$/, "")) : void 0;
}
function claudeWriteCheck(main2) {
  const file = join10(claudeConfigDir(), "settings.json");
  if (!existsSync8(file)) {
    return;
  }
  let paths;
  try {
    paths = allowed(parse(readFileSync7(file, "utf8")));
  } catch {
    return;
  }
  const dir = join10(realpathSync3(main2), ".team");
  if (paths && !paths.some((p) => dir === p || dir.startsWith(`${p}/`))) {
    process.stderr.write(
      `team: Claude workers cannot write ${dir} (Claude sandbox). With PO approval add it to sandbox.filesystem.allowWrite and permissions.additionalDirectories in ${file}.
`
    );
  }
}
var init_sandbox = __esm({
  "workspace/sandbox.ts"() {
    "use strict";
    init_json();
    init_env();
  }
});

// commands/dispatch.impl.ts
var dispatch_impl_exports = {};
__export(dispatch_impl_exports, {
  Launched: () => Launched,
  checkFlags: () => checkFlags2,
  dispatchTask: () => dispatchTask,
  reuseTerminal: () => reuseTerminal,
  runDispatch: () => runDispatch
});
import { appendFileSync as appendFileSync2, existsSync as existsSync9, readFileSync as readFileSync8 } from "node:fs";
import { relative } from "node:path";
function recorded(dispatch2, task2, what, write2) {
  try {
    write2();
  } catch (error) {
    throw new Launched(
      `dispatch: Dispatch ${dispatch2} of ${task2} is running, but writing ${what} failed: ${error.message}. Do not dispatch again: fix the cause and record it by hand, or stop it first (orca orchestration worker-stop --dispatch ${dispatch2}).`,
      { cause: error }
    );
  }
}
function reuseTerminal(tasks, role, links) {
  const terminal = reuseFrom(tasks, role, links)?.[1].dispatches.at(-1)?.terminal;
  if (!terminal) {
    throw new Refusal(`dispatch: --reuse ${role}: no ${role} worker terminal in run.json`);
  }
  return terminal;
}
function checkFlags2({ terminal, reuse: reuse2, catalog }) {
  if (catalog && (terminal || reuse2)) {
    throw new Refusal("dispatch: --catalog starts a new worker; it excludes --terminal and --reuse");
  }
  if (terminal && reuse2) {
    throw new Refusal("dispatch: --terminal and --reuse are exclusive");
  }
}
function findTask(tasks, dir, ref2) {
  const spec2 = specPath(dir, ref2);
  if (spec2) {
    const found2 = tasks.findLast(([, t]) => t.spec === spec2);
    if (!found2) {
      throw new Refusal(`dispatch: no Task for ${spec2}; run team task first`);
    }
    return found2;
  }
  const found = tasks.find(([id]) => id === ref2);
  if (!found) {
    throw new Refusal(`dispatch: ${ref2} not in run.json`);
  }
  return found;
}
function workerArgs(run3, id, routing, selector, terminal) {
  const args = ["orchestration", "worker-start", "--run", run3, "--task", id, "--keep-open"];
  if (terminal) {
    return [...args, "--terminal", terminal];
  }
  const effort = routing.effort ? ["--effort", routing.effort] : [];
  const model = routing.model ? ["--model", routing.model, ...effort] : [];
  return [...args, "--worktree", selector, "--agent", routing.agent, ...model];
}
function processed(state, { role, kind, round: round3, links }, dir, workspace) {
  const [sources, next] = (/* @__PURE__ */ new Map([
    ["review", [links?.builds ?? [], "review"]],
    ["fix", [[links?.review], `fix r${String(round3)}`]],
    ["re-review", [[links?.fix], `re-review r${String(round3)}`]]
  ])).get(kind) ?? [];
  const build = kind === "build" && role === "builder";
  if (!sources && !build) {
    return state;
  }
  const revision = headOf(workspace);
  const passed2 = (id, task2) => isReview([id, task2]) && task2.verdict === "pass" && !task2.processed;
  const settled = (id, task2) => {
    const report = text(task2.output);
    const checked = sources ? sources.includes(id) && (task2.role !== "builder" || covers(links ?? {}, task2)) : passed2(id, task2);
    return checked && task2.verdict && report ? { ...task2, processed: { report: relative(dir, report), revision, next: next ?? "next build" } } : task2;
  };
  return { ...state, tasks: Object.fromEntries(tasksOf(state).map(([id, task2]) => [id, settled(id, task2)])) };
}
function dispatchTask(named2, ref2, flags2) {
  checkFlags2(flags2);
  const { dir, project: project2 } = open(named2);
  const state = readState(dir);
  const info = runInfo(state);
  const tasks = tasksOf(state);
  const [id, record2] = findTask(tasks, dir, ref2);
  const facts = factsOf(record2, `tasks.${id}`);
  const terminal = flags2.reuse ? reuseTerminal(tasks, flags2.reuse, facts?.links) : flags2.terminal ?? "";
  if (!facts?.routing) {
    throw new Refusal(`dispatch: ${id} has no Routing in run.json (not created by team task)`);
  }
  const routing = flags2.catalog ? routingFor(project2, record2.role, flags2.catalog, facts.routing.tier) : facts.routing;
  checkReviewTier(tasks, record2.role, routing.tier);
  checkReviewTerminal(tasks, record2.role, terminal);
  if (!terminal && routing.agent === "claude") {
    claudeWriteCheck(info.main);
  }
  const result = object(orcaCall(workerArgs(info.run, id, routing, info.selector, terminal)));
  const dispatch2 = text(result.dispatchId);
  if (!dispatch2) {
    throw new Refusal(`${JSON.stringify(result)}
team: dispatch: receipt has no dispatchId`);
  }
  const agent = text(result.agent) || routing.agent;
  recorded(dispatch2, id, info.routingLog, () => {
    if (logged(info.routingLog, dispatch2)) {
      return;
    }
    const entry = {
      task: id,
      dispatch: dispatch2,
      tier: routing.tier,
      catalog: routing.catalog,
      agent,
      model: text(result.model) || routing.model,
      effort: text(result.effort) || routing.effort
    };
    appendFileSync2(info.routingLog, JSON.stringify(entry) + "\n");
  });
  recorded(dispatch2, id, "run.json", () => {
    updateState(dir, (latest) => {
      const all = tasksOf(latest);
      const n = Math.max(0, ...all.flatMap(([, t]) => t.dispatches.map((d) => d.n ?? 0))) + 1;
      const task2 = all.find(([key2]) => key2 === id)?.[1] ?? record2;
      const started = terminal ? {} : { tier: routing.tier };
      const sent = { id: dispatch2, terminal: text(result.terminal) || terminal, agent, catalog: routing.catalog, n, ...started };
      const dispatches = [...task2.dispatches.filter((d) => d.id !== dispatch2), sent];
      const { submitted: _submitted, verdict: _verdict, reason: _reason, processed: _processed, ...rest } = task2;
      const next_ = { ...latest, tasks: { ...object(latest.tasks), [id]: { ...rest, dispatches } } };
      return processed(next_, facts, dir, info.path);
    });
  });
  recorded(dispatch2, id, facts.output, () => {
    const about = { run: info.run, task: id, dispatch: dispatch2, workspace: info.path, branch: info.branch };
    writeSkeleton({
      path: facts.output,
      role: record2.role,
      kind: facts.kind,
      findings: scoped(readFindings(dir), id, priorReviews(tasksOf(readState(dir)), id)),
      ...about
    });
  });
  mark("dispatch", info.run, { task: id, dispatch: dispatch2 });
  say(JSON.stringify({ task: id, dispatch: dispatch2, terminal: result.terminal ?? null, next: result.next ?? null }));
  return dispatch2;
}
function runDispatch(flags2, ref2) {
  openRun(this.feature);
  dispatchTask(this.feature, ref2, flags2);
}
var Launched, logged;
var init_dispatch_impl = __esm({
  "commands/dispatch.impl.ts"() {
    "use strict";
    init_json();
    init_catalog();
    init_refusal();
    init_client();
    init_finding2();
    init_skeleton();
    init_verdict();
    init_repo();
    init_rules();
    init_run();
    init_store();
    init_sandbox();
    init_feature();
    init_output();
    init_spec_impl();
    Launched = class extends Refusal {
    };
    logged = (file, dispatch2) => existsSync9(file) && readFileSync8(file, "utf8").split("\n").some((line2) => {
      try {
        return object(parse(line2)).dispatch === dispatch2;
      } catch {
        return false;
      }
    });
  }
});

// commands/task.rules.ts
function shortTitle(goal) {
  const [line2 = ""] = goal.trim().split(/\r?\n/);
  const [clause = ""] = line2.split(/[!.:;?](?:\s|$)|\s[–—-]\s/);
  if (clause.length <= WIDTH) {
    return clause;
  }
  const space = clause.lastIndexOf(" ", WIDTH);
  return `${clause.slice(0, space > 0 ? space : WIDTH).trimEnd()}\u2026`;
}
var taskMissing, WIDTH;
var init_task_rules = __esm({
  "commands/task.rules.ts"() {
    "use strict";
    taskMissing = { spec: "<spec> required" };
    WIDTH = 70;
  }
});

// commands/task.impl.ts
var task_impl_exports = {};
__export(task_impl_exports, {
  createTask: () => createTask,
  runTask: () => runTask
});
import { writeFileSync as writeFileSync7 } from "node:fs";
import { basename as basename2 } from "node:path";
function defaultTitle(facts) {
  const [goal = ""] = (facts.goal ?? "").trim().split(/\r?\n/);
  const what = facts.ticket ? basename2(facts.ticket, ".md").replace(/^\d+-/, "").replaceAll("-", " ") : shortTitle(goal);
  const plain = ["build", "review", "other"].includes(facts.kind);
  const round3 = facts.round ? ` r${String(facts.round)}` : "";
  return what && !plain ? `${facts.kind}${round3}: ${what}` : what;
}
function createTask(named2, given, { title, deps }) {
  const { dir } = open(named2);
  const spec2 = specPath(dir, given);
  if (!spec2) {
    throw new Refusal(`task: spec ${given} not found`);
  }
  const state = readState(dir);
  const { run: run3 } = runInfo(state);
  const specs = specsOf(state);
  const written3 = object(Object.hasOwn(specs, spec2) ? specs[spec2] : void 0);
  const facts = factsOf(written3, `specs.${spec2}`);
  if (!facts || !text(written3.text)) {
    throw new Refusal(`task: spec ${spec2} was not written by team spec in this Run`);
  }
  checkReviewTier(tasksOf(state), facts.role, facts.routing?.tier ?? "");
  const links = bindLinks(tasksOf(state), facts);
  const label = title || defaultTitle(facts);
  if (!label) {
    throw new Refusal("task: --title required (spec has no Ticket or Goal)");
  }
  const full = label.startsWith(`${facts.role}: `) ? label : `${facts.role}: ${label}`;
  writeFileSync7(spec2, text(written3.text));
  const args = ["orchestration", "task-create", "--run", run3, "--spec-file", spec2, "--task-title", full];
  const result = object(orcaCall(deps ? [...args, "--deps", JSON.stringify(deps.split(",").filter(Boolean))] : args));
  const id = text(result.taskId) || text(result.id);
  if (!id) {
    throw new Refusal("task: receipt has no taskId");
  }
  updateState(dir, (latest) => ({
    ...latest,
    tasks: { ...object(latest.tasks), [id]: { spec: spec2, title: full, dispatches: [], ...facts, ...links ? { links } : {} } }
  }));
  mark("task", run3, { task: id });
  return id;
}
function runTask(flags2, spec2) {
  openRun(this.feature);
  say(createTask(this.feature, spec2, flags2));
}
var init_task_impl = __esm({
  "commands/task.impl.ts"() {
    "use strict";
    init_json();
    init_refusal();
    init_client();
    init_rules();
    init_run();
    init_store();
    init_feature();
    init_output();
    init_spec_impl();
    init_task_rules();
  }
});

// commands/start.impl.ts
var start_impl_exports = {};
__export(start_impl_exports, {
  runStart: () => runStart
});
import { rmSync as rmSync2 } from "node:fs";
function remove(dir, spec2) {
  rmSync2(spec2, { force: true });
  updateState(dir, (state) => ({ ...state, specs: Object.fromEntries(Object.entries(object(state.specs)).filter(([path]) => path !== spec2)) }));
  note(`team: removed ${spec2}`);
}
function checkSession(dir, target, { terminal, reuse: reuse2 }, given) {
  checkFlags2({ terminal, reuse: reuse2 });
  const state = readState(dir);
  const tasks = tasksOf(state);
  const specs = specsOf(state);
  const path = specPath(dir, target);
  const facts = path && Object.hasOwn(specs, path) ? factsOf(specs[path], `specs.${path}`) : void 0;
  const role = path ? facts?.role ?? "" : target;
  checkReviewTerminal(tasks, role, reuse2 ? reuseTerminal(tasks, reuse2, given ?? (facts && linksOf(tasks, facts))) : terminal ?? "");
}
function runStart(flags2, target, links) {
  refuseFill("start", flags2);
  const { dir, feature } = openRun(this.feature);
  checkSession(dir, target, flags2, links);
  const { title, deps, terminal, ...spec2 } = flags2;
  const found = specPath(dir, target);
  const made = !isFile(target) && ["builder", "reviewer", "support-engineer"].includes(target);
  const [extra] = Object.keys(spec2).filter((k) => k !== "reuse" && spec2[k] !== void 0);
  if (!made && extra) {
    throw new Refusal(`start: spec flags (--${extra}) need a role, not an existing spec`);
  }
  const file = made ? writeSpec(this.feature, target, spec2, links) : found || target;
  let id;
  try {
    id = createTask(this.feature, file, { title, deps });
  } catch (error) {
    if (made) {
      remove(dir, file);
    }
    throw error;
  }
  if (made) {
    note(`team: spec ${file}`);
  }
  try {
    dispatchTask(this.feature, id, { terminal, reuse: flags2.reuse });
  } catch (error) {
    if (!(error instanceof Launched)) {
      const kept = flags2.reuse ? ` --reuse ${flags2.reuse}` : "";
      note(
        `team: Task ${id} is ready with no worker. Same spec, cause fixed: team dispatch ${feature} ${id}${kept}. Spec wrong (Routing is create-only): orca orchestration task-update --id ${id} --status failed --result "<why>", then a new team start.`
      );
    }
    throw error;
  }
}
var init_start_impl = __esm({
  "commands/start.impl.ts"() {
    "use strict";
    init_json();
    init_refusal();
    init_rules();
    init_run();
    init_store();
    init_dispatch_impl();
    init_feature();
    init_output();
    init_spec_impl();
    init_task_impl();
  }
});

// commands/rounds.impl.ts
var rounds_impl_exports = {};
__export(rounds_impl_exports, {
  checkVerdict: () => checkVerdict,
  factsIn: () => factsIn,
  passed: () => passed,
  round: () => round,
  runFix: () => runFix,
  runRereview: () => runRereview,
  runReview: () => runReview
});
import { existsSync as existsSync10, readFileSync as readFileSync9 } from "node:fs";
import { basename as basename3 } from "node:path";
function round(named2, opener = openRun) {
  const { dir, project: project2 } = opener(named2);
  const state = readState(dir);
  const info = runInfo(state);
  const tasks = tasksOf(state);
  const order = dispatched(tasks);
  return {
    dir,
    project: project2,
    info,
    tasks,
    order,
    base: text(object(state.workspace).base) || project2.base,
    // A retro or other Builder Task is no build and no fix.
    builder: order.findLast(([id, t]) => t.role === "builder" && ["build", "fix"].includes(factsOf(t, `tasks.${id}`)?.kind ?? "")),
    review: order.findLast((entry) => isReview(entry))
  };
}
function factsIn([id, task2]) {
  const facts = factsOf(task2, `tasks.${id}`);
  if (!facts) {
    throw new Refusal(`run.json: ${id} has no Task facts`);
  }
  return facts;
}
function checkVerdict(what, entry, want) {
  const [id, task2] = entry;
  const got = text(task2.verdict);
  if (got === want) {
    return;
  }
  if (got) {
    throw new Refusal(`${what} ${id} is "${got}", not ${want}`);
  }
  const { output } = factsIn(entry);
  const state = written2(output) ? "not submitted" : "missing";
  throw new Refusal(`${what} ${id} has no stored verdict; ${task2.role} report ${state}: ${output} (the worker ends with team submit)`);
}
function checkNotFollowed(command2, order, source, links) {
  const later = order.find(([id, t]) => links(factsOf(t, `tasks.${id}`)?.links ?? {}));
  if (later) {
    throw new Refusal(`${command2}: ${later[1].role} Task ${later[0]} already follows ${source[1].role} Task ${source[0]}`);
  }
}
function openFindings(dir, tasks, id) {
  const order = (f) => f.axis === "standards" ? 0 : 1;
  return scoped(readFindings(dir), id, priorReviews(tasks, id)).filter((f) => f.status !== "resolved").toSorted((a, b) => order(a) - order(b)).map((f) => `${f.id} ${f.severity === "must" ? "Must fix" : "Should fix"}`).join(", ");
}
function start2(context, command2, role, links, flags2, extra) {
  refuseFill(command2, extra);
  runStart.call(
    context,
    {
      ...flags2,
      selection: extra.selection ?? flags2.selection ?? "",
      constraint: [...flags2.constraint ?? [], ...extra.constraint ?? []],
      ref: [...flags2.ref ?? [], ...extra.ref ?? []],
      skill: [...extra.skill ?? []]
    },
    role,
    links
  );
}
function passed(order, path) {
  const entry = order.findLast((e) => isReview(e) && e[1].verdict === "pass" && factsIn(e).target);
  if (!entry) {
    return { at: -1, base: "" };
  }
  const sha = commitOf(path, factsIn(entry).target ?? "");
  return { at: order.indexOf(entry), base: sha && isAncestor(path, sha, "HEAD") ? shortOf(path, sha, 7) : "" };
}
function prechecked(at, base, head, ticket) {
  const { log, text: lines } = precheck({ workspace: at.info.path, dir: at.dir, base, branch: at.base, at: head, ticket });
  process.stderr.write(`${lines}
`);
  return log;
}
function runReview(flags2) {
  refuseFill("review", flags2);
  const at = round(this.feature);
  const { info, order, builder } = at;
  if (!builder) {
    throw new Refusal("review: no dispatched builder Task in run.json");
  }
  const facts = factsIn(builder);
  if (facts.kind === "fix") {
    throw new Refusal(`review: Builder Task ${builder[0]} is a fix; use team rereview`);
  }
  checkNotFollowed("review", order, builder, (l) => covers(l, builder[1]));
  checkVerdict("review: build", builder, "implemented");
  const last = passed(order, info.path);
  const base = flags2.base || last.base || at.base;
  if (!commitOf(info.path, base)) {
    throw new Refusal(`review: base ${base} is not a commit in ${info.path}`);
  }
  const earlier = order.slice(last.at + 1).filter((entry) => entry[0] !== builder[0] && entry[1].role === "builder" && factsIn(entry).kind === "build").filter((entry) => written2(factsIn(entry).output));
  const others = earlier.map((entry) => factsIn(entry));
  const tickets = others.flatMap((f) => f.ticket ?? []);
  const more = tickets.map((t) => basename3(t)).join(", ");
  const head = headOf(info.path);
  const log = prechecked(at, base, head, facts.ticket);
  const range = `${base}...${shortOf(info.path, head, 7)}`;
  const report = facts.output;
  start2(
    this,
    "review",
    "reviewer",
    { builds: [builder[0], ...earlier.map(([id]) => id)] },
    {
      ...workOf2(facts),
      catalog: flags2.catalog,
      ...flags2.tier ? { tier: flags2.tier } : {},
      target: head,
      selection: `Reviewer: ${flags2.catalog}`,
      ref: [report, log, ...others.flatMap((f) => [f.output, ...f.ticket ? [f.ticket] : []])],
      constraint: [
        `Review ${range} (git diff ${range}). Builder report: ${report}.${more ? ` Also in this range, review them too: ${more} (Refs).` : ""} Precheck log in Refs: judge its must/look lines, do not redo those checks. Read-only: no edits, no commits.`
      ]
    },
    flags2
  );
}
function runFix(flags2) {
  refuseFill("fix", flags2);
  const at = round(this.feature);
  const { order, review: review2 } = at;
  if (!review2) {
    throw new Refusal("fix: no dispatched review Task in run.json");
  }
  const fixes = order.filter(([, t]) => t.role === "builder");
  checkNotFollowed("fix", fixes, review2, (l) => l.review === review2[0]);
  checkVerdict("fix: review", review2, "changes requested");
  const facts = factsIn(review2);
  const next = (facts.round ?? 0) + 1;
  if (flags2.round && flags2.round !== String(next)) {
    throw new Refusal(`fix: --round ${flags2.round} is not the next round ${String(next)}`);
  }
  if (!flags2.round && next > 2) {
    throw new Refusal(`fix: round ${String(next)} would follow two failed fix rounds; ask the PO. After approval: team fix --round ${String(next)}`);
  }
  const n = String(next);
  const listed2 = openFindings(at.dir, at.tasks, review2[0]) || "none listed";
  start2(
    this,
    "fix",
    "builder",
    { review: review2[0] },
    {
      ...workOf2(facts),
      kind: "fix",
      round: n,
      cause: flags2.cause ?? "defect",
      reuse: "builder",
      selection: `same Builder, fix round ${n}`,
      ref: [facts.output],
      constraint: [
        `Fix round ${n}: answer every Must fix in ${facts.output} (reproduce and fix, or reject with evidence); amend into the commits they correct. Open findings: ${listed2}.`
      ]
    },
    flags2
  );
}
function delta(path, reviewed2, base, head) {
  const short = shortOf(path, head, 7);
  if (!reviewed2 || !commitOf(path, reviewed2)) {
    return `reviewed revision unknown; review ${base}...${short}`;
  }
  const from = reviewed2.slice(0, 9);
  return isAncestor(path, reviewed2, head) ? `git diff ${from}..${short}` : `history rewritten, git range-diff ${base}..${from} ${base}..${short}`;
}
function runRereview(flags2) {
  refuseFill("rereview", flags2);
  const at = round(this.feature);
  const { info, order, builder } = at;
  if (!builder) {
    throw new Refusal("rereview: no dispatched builder Task in run.json");
  }
  const facts = factsIn(builder);
  if (facts.kind !== "fix") {
    throw new Refusal(`rereview: Builder Task ${builder[0]} is ${facts.kind}, not a fix; a first review is team review`);
  }
  checkNotFollowed("rereview", order, builder, (l) => covers(l, builder[1]));
  checkVerdict("rereview: fix", builder, "implemented");
  const review2 = at.tasks.find(([id]) => id === facts.links?.review);
  if (!review2) {
    throw new Refusal(`rereview: fix Task ${builder[0]} answers no review; start a fix with team fix`);
  }
  const prior = factsIn(review2);
  const n = String(facts.round ?? 1);
  const head = headOf(info.path);
  const log = prechecked(at, passed(order, info.path).base || at.base, head, facts.ticket);
  start2(
    this,
    "rereview",
    "reviewer",
    { fix: builder[0], review: review2[0] },
    {
      ...workOf2(facts),
      kind: "re-review",
      round: n,
      reuse: "reviewer",
      target: head,
      selection: `same Reviewer, scoped re-review round ${n}`,
      ref: [prior.output, facts.output, log],
      constraint: [
        `Scoped re-review round ${n} at ${shortOf(info.path, head, 7)}. Prior findings: ${openFindings(at.dir, at.tasks, review2[0]) || "none listed"}; mark each resolved or not with file:line. Fix delta: ${delta(info.path, prior.target, at.base, head)}. New findings only for problems the fix introduced; judge the precheck log's must/look lines (Refs); run team verify --reuse first.`
      ]
    },
    flags2
  );
}
var written2, workOf2;
var init_rounds_impl = __esm({
  "commands/rounds.impl.ts"() {
    "use strict";
    init_precheck();
    init_json();
    init_refusal();
    init_finding2();
    init_markdown();
    init_verdict();
    init_repo();
    init_run();
    init_store();
    init_feature();
    init_spec_impl();
    init_start_impl();
    written2 = (path) => existsSync10(path) && !readFileSync9(path, "utf8").split("\n").some((l) => l.startsWith(skeletonMark));
    workOf2 = ({ ticket, goal, scope }) => ticket ? { ticket } : { goal: goal ?? "", scope: scope ?? "" };
  }
});

// commands/accept.impl.ts
var accept_impl_exports = {};
__export(accept_impl_exports, {
  runAccept: () => runAccept
});
import { relative as relative2 } from "node:path";
function unreviewedNote(path, target, why) {
  const dirty = dirtyOf(path).join(",");
  if (dirty) {
    throw new Refusal(`accept: uncommitted changes in ${path} (${dirty}); commit and review them, or remove them`);
  }
  const reviewed2 = target ? commitOf(path, target) : "";
  if (!reviewed2) {
    if (!why) {
      throw new Refusal(
        'accept: cannot tell which commit the review read (no usable target on its Task), so HEAD cannot be compared. Have it reviewed again, or pass --unreviewed "<why that is fine>"'
      );
    }
    return `; reviewed commit unknown: ${why}`;
  }
  const diff = gitIn(path, "diff", "--name-only", reviewed2, "HEAD");
  if (diff.status !== 0) {
    throw new Refusal(`${diff.stderr}team: accept: cannot compare HEAD with the reviewed ${reviewed2.slice(0, 9)}`);
  }
  const changed = diff.stdout.trim().replaceAll("\n", ",");
  if (!changed) {
    return "";
  }
  if (!why) {
    throw new Refusal(
      `accept: changed since the reviewed ${reviewed2.slice(0, 9)}: ${changed.slice(0, 300)}. Send it to the Reviewer, or pass --unreviewed "<why it needs no review>"`
    );
  }
  return `; unreviewed since ${reviewed2.slice(0, 9)}: ${why}`;
}
function gateIsOpen(dir, task2, material) {
  const gate2 = gateRecords(readState(dir)).findLast((g) => g.name === GATE && g.status === "open");
  if (gate2 && (gate2.task !== task2 || material && material !== gate2.material)) {
    throw new Refusal(
      `accept: gate2 is open with material ${gate2.material} on ${gate2.task}; resolve it (team gate resolve gate2 --answer ...) before accepting with other material`
    );
  }
  return gate2 !== void 0;
}
function reviewed(named2, flags2) {
  const { dir, info, order, project: project2, review: review2 } = round(named2);
  if (!review2) {
    throw new Refusal("accept: no dispatched review Task in run.json");
  }
  const [id] = review2;
  const later = order.slice(order.indexOf(review2) + 1).find(([, t]) => t.role === "builder");
  if (later) {
    throw new Refusal(`accept: builder Task ${later[0]} already follows reviewer Task ${id}`);
  }
  checkVerdict("accept: review", review2, "pass");
  const { output, target } = factsIn(review2);
  const note2 = unreviewedNote(info.path, target, flags2.unreviewed);
  return { dir, path: info.path, project: project2, id, output, note: note2, opened: gateIsOpen(dir, id, flags2.material), head: headOf(info.path) };
}
async function runAccept(flags2) {
  refuseFill("accept", flags2);
  const before = reviewed(this.feature, flags2);
  const { path } = before;
  if (!await verifyAtHead(before.project, before.dir, path, true)) {
    throw new Refusal(`accept: verify failed at ${shortOf(path, before.head, 7)}; not at Gate 2`);
  }
  const { dir, id, output, note: note2, opened, head } = reviewed(this.feature, flags2);
  if (head !== before.head) {
    throw new Refusal(`accept: HEAD moved from ${shortOf(path, before.head, 7)} to ${shortOf(path, head, 7)} during verify; run team accept again`);
  }
  if (!opened) {
    const question = "Gate 2: accept this delivery? Evidence, merge risks and leftovers are in the material";
    openGate.call(this, { material: flags2.material || output, task: id, question }, GATE);
  }
  const processed2 = { report: relative2(dir, output), revision: head, next: `Gate 2 (PO)${note2}` };
  updateState(dir, (state) => withTask(state, id, { processed: processed2 }));
  runBoard.call(this, {}, "in-review");
}
var GATE;
var init_accept_impl = __esm({
  "commands/accept.impl.ts"() {
    "use strict";
    init_verify();
    init_refusal();
    init_gates();
    init_repo();
    init_run();
    init_store();
    init_board_impl();
    init_gate_impl();
    init_rounds_impl();
    init_spec_impl();
    GATE = "gate2";
  }
});

// agents/check.ts
function checkModel(entry, agent, known, at, out) {
  if (entry.model === null || entry.model === void 0 || !agent.launch.model || known) {
    return;
  }
  const model = text(entry.model);
  if (agent.modelsComplete) {
    out.errors.push(`${at}: model ${model} is not in ${agent.source?.split(",")[0] ?? agent.id}`);
  } else {
    out.warnings.push(`${at}: model ${model} not listed by ${agent.id}; check it launches`);
  }
}
function checkEffort(entry, agent, known, at, out) {
  const effort = text(entry.effort);
  if (!effort) {
    return;
  }
  const model = text(entry.model);
  if (agent.launch.effort === null) {
    out.errors.push(`${at}: ${agent.id} takes no effort; use effort: null`);
  }
  if (!model) {
    out.errors.push(`${at}: Orca needs --model with --effort; set model or effort: null`);
  }
  if (known && known.efforts.length > 0 && !known.efforts.includes(effort)) {
    out.errors.push(`${at}: ${model} supports effort ${known.efforts.join("|")}, not ${effort}`);
  }
  if (known && known.efforts.length === 0 && agent.launch.effort) {
    out.errors.push(`${at}: ${model} lists no effort levels; use effort: null`);
  }
  if (agent.id === "claude" && model.includes("haiku")) {
    out.errors.push(`${at}: Orca refuses an effort for haiku; use effort: null`);
  }
}
function checkEntry(alias, value2, agents3, out) {
  if (value2 === null || typeof value2 !== "object") {
    out.errors.push(`${alias}: not a map`);
    return;
  }
  const entry = object(value2);
  const at = `catalog.${alias}`;
  const name = text(entry.agent);
  const agent = agents3.find((a) => a.id === name);
  if (!name) {
    out.errors.push(`${at}: agent missing`);
  } else if (!agent) {
    const installed = agents3.map((a) => a.id).join(", ");
    (entry.enabled === false ? out.warnings : out.errors).push(`${at}: agent ${name} is not installed for Orca (installed: ${installed})`);
  } else if (entry.enabled !== false) {
    if (text(entry.model) && !agent.launch.model) {
      out.errors.push(`${at}: Orca ignores --model for ${agent.id}; use model: null`);
    }
    const known = agent.models.find((m) => m.id === entry.model);
    checkEffort(entry, agent, known, at, out);
    checkModel(entry, agent, known, at, out);
  }
}
function checkTiers({ catalog, tiers }, agents3, out) {
  const agentOf = (alias) => {
    const entry = object(Object.hasOwn(catalog, alias) ? catalog[alias] : void 0);
    return entry.enabled !== false && agents3.some((a) => a.id === entry.agent) ? text(entry.agent) : "";
  };
  out.warnings.push(...tierNames.filter((t) => !Object.hasOwn(tiers, t)).map((t) => `tiers.${t} is missing`));
  for (const [tier2, aliases] of Object.entries(tiers)) {
    if (!tierNames.includes(tier2)) {
      out.errors.push(`tiers.${tier2}: tier names are fast, work, top`);
    }
    out.errors.push(
      ...list3(aliases).filter((a) => !Object.hasOwn(catalog, a)).map((a) => `tiers.${tier2}: ${a} is not in catalog`)
    );
    const [only, ...more] = new Set(
      list3(aliases).map((a) => agentOf(a)).filter(Boolean)
    );
    if (!only) {
      out.errors.push(`tiers.${tier2}: no enabled, installed entry`);
    } else if (more.length === 0) {
      out.warnings.push(`tiers.${tier2}: one agent (${only}); a rate limit blocks the tier`);
    }
  }
}
function checkRoles({ catalog, tiers, roles: roles3 }, out) {
  for (const [role, value2] of Object.entries(roles3)) {
    if (!roleNames.includes(role)) {
      out.errors.push(`roles.${role}: roles are ${roleNames.join(", ")}`);
    }
    const tier2 = text(object(value2).tier);
    for (const alias of list3(object(value2).prefer)) {
      if (!Object.hasOwn(catalog, alias)) {
        out.errors.push(`roles.${role}: ${alias} is not in catalog`);
      } else if (tier2 && !list3(tiers[tier2]).includes(alias)) {
        out.errors.push(`roles.${role}: ${alias} is not in tier ${tier2}`);
      }
    }
  }
}
function checkModels(agents3, project2) {
  const out = { errors: [], warnings: [] };
  if (Object.keys(project2.catalog).length === 0) {
    out.errors.push("models.catalog is empty");
  }
  for (const [alias, entry] of Object.entries(project2.catalog)) {
    checkEntry(alias, entry, agents3, out);
  }
  checkTiers(project2, agents3, out);
  checkRoles(project2, out);
  return out;
}
var tierNames, roleNames, list3;
var init_check = __esm({
  "agents/check.ts"() {
    "use strict";
    init_json();
    tierNames = ["fast", "work", "top"];
    roleNames = ["builder", "reviewer", "support-engineer"];
    list3 = (value2) => (array(unknown)(value2) ?? []).map((item) => text(item));
  }
});

// agents/probes.ts
import { spawnSync as spawnSync5 } from "node:child_process";
import { existsSync as existsSync11, readFileSync as readFileSync10 } from "node:fs";
import { join as join11 } from "node:path";
function run2(command2, args, timeout = 3e4) {
  const r = spawnSync5(command2, args, { encoding: "utf8", timeout, maxBuffer: 32 << 20, env });
  return r.status === 0 ? r.stdout : "";
}
function json(path) {
  try {
    return object(parse(read2(path)));
  } catch {
    return {};
  }
}
function claudeAliases(help3) {
  const start4 = help3.indexOf("--model <model>");
  const block2 = start4 === -1 ? "" : help3.slice(start4).split(/\n\s{2}-/)[0];
  return [.../* @__PURE__ */ new Set(["haiku", "sonnet", "opus", ...[...block2.matchAll(/'([a-z0-9.-]+)'/g)].map((m) => m[1])])];
}
function claude(cli) {
  const help3 = run2(cli, ["--help"]);
  const from = help3.indexOf("--effort");
  const efforts2 = (from === -1 ? "" : /\(([^)]*)\)/.exec(help3.slice(from))?.[1] ?? "").split(/,\s*/).filter(Boolean);
  const settings = json(join11(claudeConfigDir(), "settings.json"));
  return {
    launch: { model: true, effort: efforts2 },
    models: claudeAliases(help3).map((id) => ({ id, efforts: efforts2 })),
    modelsComplete: false,
    default: { model: text(settings.model) || null, effort: text(settings.effortLevel) || null },
    source: "claude --help (aliases), ~/.claude/settings.json",
    notes: "Full model names work too. Orca refuses an effort the model lacks: haiku takes none."
  };
}
function codex() {
  const cache = json(join11(userHome(), ".codex/models_cache.json"));
  const models2 = items(cache.models).map((m) => object(m)).filter((m) => m.visibility === "list").map((m) => ({
    id: text(m.slug),
    efforts: items(m.supported_reasoning_levels).map((level) => text(level) || text(object(level).effort)).filter(Boolean)
  }));
  const toml = read2(join11(userHome(), ".codex/config.toml"));
  const get = (key2) => new RegExp(String.raw`^${key2}\s*=\s*"([^"]*)"`, "m").exec(toml)?.[1] ?? null;
  return {
    launch: { model: true, effort: [...new Set(models2.flatMap((m) => m.efforts))] },
    models: models2,
    modelsComplete: models2.length > 0,
    default: { model: get("model"), effort: get("model_reasoning_effort") },
    source: "~/.codex/models_cache.json, ~/.codex/config.toml"
  };
}
function pi(cli) {
  const models2 = run2(cli, ["--list-models"]).split("\n").slice(1).map((line2) => line2.trim().split(/\s+/)).filter((columns) => columns.length >= 5).map((c) => ({ id: `${c[0] ?? ""}/${c[1] ?? ""}`, efforts: c[4] === "yes" ? PI_LEVELS : [] }));
  const settings = json(join11(userHome(), ".pi/agent/settings.json"));
  const provider = text(settings.defaultProvider);
  const model = text(settings.defaultModel);
  return {
    launch: { model: true, effort: PI_LEVELS },
    models: models2,
    modelsComplete: models2.length > 0,
    default: { model: provider && model ? `${provider}/${model}` : null, effort: text(settings.defaultThinkingLevel) || null },
    source: "pi --list-models, ~/.pi/agent/settings.json",
    notes: "Model is provider/id; Orca maps effort to the thinking level."
  };
}
function opencode(cli) {
  const models2 = run2(cli, ["models"], 6e4).split("\n").map((line2) => line2.trim()).filter((line2) => /^[\w.-]+\/\S+$/.test(line2)).map((id) => ({ id, efforts: [] }));
  return {
    launch: { model: true, effort: null },
    models: models2,
    modelsComplete: models2.length > 0,
    default: { model: null, effort: null },
    source: "opencode models",
    notes: "Orca: model selection needs an existing worktree; effort unsupported."
  };
}
function hermes() {
  const block2 = /^model:\n((?:[ \t]+.*\n)+)/m.exec(read2(join11(userHome(), ".hermes/config.yaml")))?.[1] ?? "";
  const get = (key2) => new RegExp(String.raw`^\s+${key2}:\s*(\S+)`, "m").exec(block2)?.[1] ?? null;
  const provider = get("provider");
  const model = get("default");
  return {
    launch: { model: false, effort: null },
    models: [],
    modelsComplete: false,
    default: { model: provider && model ? `${provider}/${model}` : model, effort: null },
    source: "~/.hermes/config.yaml",
    notes: "Orca launches it with the model from its own config: catalog model and effort must be null."
  };
}
var PI_LEVELS, items, read2, other, probes;
var init_probes = __esm({
  "agents/probes.ts"() {
    "use strict";
    init_json();
    init_env();
    PI_LEVELS = ["off", "minimal", "low", "medium", "high", "xhigh", "max"];
    items = (value2) => array(unknown)(value2) ?? [];
    read2 = (path) => existsSync11(path) ? readFileSync10(path, "utf8") : "";
    other = () => ({
      launch: { model: false, effort: null },
      models: [],
      modelsComplete: false,
      default: { model: null, effort: null },
      source: null,
      notes: "No probe: Orca launches it with its own config; use model and effort null."
    });
    probes = new Map(Object.entries({ claude, codex, pi, opencode, hermes }));
  }
});

// agents/inventory.ts
function inventory() {
  const agents3 = array(unknown)(object(orcaCall(["agent", "installed"])).agents);
  if (!agents3) {
    throw new Refusal("agents: orca agent installed returned no agent list");
  }
  return agents3.map((entry) => {
    const a = object(entry);
    const id = text(a.id);
    const cli = run2("/bin/sh", ["-c", 'command -v "$1"', "sh", id]).trim() || null;
    const probe = probes.get(id);
    return { id, name: text(a.name), orcaDefault: a.default === true, cli, ...probe && cli ? probe(cli) : other() };
  });
}
var init_inventory = __esm({
  "agents/inventory.ts"() {
    "use strict";
    init_json();
    init_refusal();
    init_client();
    init_probes();
  }
});

// agents/table.ts
function models({ models: all }) {
  const groups = Object.groupBy(all, (m) => m.id.includes("/") ? m.id.split("/")[0] ?? "" : "");
  return Object.entries(groups).map(([provider, members = []]) => {
    const ids = members.map((m) => m.id.slice(provider ? provider.length + 1 : 0));
    return `  models${provider ? ` ${provider}/` : ""} (${String(ids.length)}): ${ids.slice(0, 12).join(", ")}${ids.length > 12 ? ", ..." : ""}`;
  });
}
function table(agents3) {
  const lines = agents3.flatMap((a) => [
    `${a.id}${a.orcaDefault ? " (Orca default)" : ""}: ${a.cli ?? "no CLI on PATH"}`,
    `  launch: --model ${a.launch.model ? "yes" : "no"}, --effort ${a.launch.model ? efforts(a.launch.effort) : "no"}`,
    `  own default: ${a.default.model ?? "-"}${a.default.effort ? ` / ${a.default.effort}` : ""}`,
    ...models(a),
    ...a.notes ? [`  note: ${a.notes}`] : [],
    ...a.source ? [`  source: ${a.source}`] : []
  ]);
  return [...lines, "Full lists and per-model effort levels: team agents --json"].join("\n");
}
var efforts;
var init_table = __esm({
  "agents/table.ts"() {
    "use strict";
    efforts = (levels) => levels?.length ? levels.join("|") : "none";
  }
});

// commands/agents.impl.ts
var agents_impl_exports = {};
__export(agents_impl_exports, {
  runAgents: () => runAgents
});
import { existsSync as existsSync12 } from "node:fs";
import { join as join12 } from "node:path";
function project() {
  let dir;
  try {
    dir = teamDir();
  } catch (error) {
    throw new Refusal("agents --check: run inside the repo", { cause: error });
  }
  if (!existsSync12(join12(dir, "config.yaml"))) {
    throw new Refusal(`agents --check: no ${join12(dir, "config.yaml")}`);
  }
  return readProject(dir);
}
function runAgents({ json: json2, check }) {
  if (json2 && check) {
    throw new Refusal("agents: --json and --check are exclusive");
  }
  if (!check) {
    const agents3 = inventory();
    say(json2 ? JSON.stringify({ agents: agents3 }, null, 2) : table(agents3));
    return;
  }
  const config = project();
  const { errors, warnings } = checkModels(inventory(), config);
  for (const line2 of [...warnings.map((w) => `warn:  ${w}`), ...errors.map((e) => `error: ${e}`)]) {
    say(line2);
  }
  if (errors.length > 0) {
    say(`models: ${String(errors.length)} error(s)`);
    process.exitCode = 1;
  } else {
    say(`models: ok${warnings.length > 0 ? ` (${String(warnings.length)} warning(s))` : ""}`);
  }
}
var init_agents_impl = __esm({
  "commands/agents.impl.ts"() {
    "use strict";
    init_check();
    init_inventory();
    init_table();
    init_project();
    init_refusal();
    init_store();
    init_output();
  }
});

// workspace/links.ts
import { appendFileSync as appendFileSync3, existsSync as existsSync13, lstatSync, mkdirSync as mkdirSync6, symlinkSync } from "node:fs";
import { dirname as dirname5, join as join13 } from "node:path";
function linkInto(source, target) {
  if (linked(target)) {
    return;
  }
  if (!existsSync13(source)) {
    process.stderr.write(`team: skip link, missing ${source}
`);
    return;
  }
  mkdirSync6(dirname5(target), { recursive: true });
  symlinkSync(source, target);
}
function exclude(worktree, names) {
  for (const name of names) {
    if (linked(join13(worktree, name))?.isSymbolicLink()) {
      ignore(worktree, name);
    }
  }
}
function ignore(checkout, name) {
  if (gitIn(checkout, "check-ignore", "-q", name).status === 0) {
    return;
  }
  const file = join13(gitIn(checkout, "rev-parse", "--path-format=absolute", "--git-common-dir").stdout.trim(), "info/exclude");
  mkdirSync6(dirname5(file), { recursive: true });
  appendFileSync3(file, `/${name}
`);
}
function linkWorktree(main2, worktree, links) {
  for (const name of namesOf(links)) {
    linkInto(join13(main2, name), join13(worktree, name));
  }
  hideLinks(worktree, links);
}
var linked, namesOf, hideLinks;
var init_links = __esm({
  "workspace/links.ts"() {
    "use strict";
    init_repo();
    linked = (path) => lstatSync(path, { throwIfNoEntry: false });
    namesOf = (links) => [".team", ...links.filter(Boolean)];
    hideLinks = (worktree, links) => {
      exclude(worktree, namesOf(links));
    };
  }
});

// commands/close.impl.ts
var close_impl_exports = {};
__export(close_impl_exports, {
  runClose: () => runClose
});
import { spawnSync as spawnSync6 } from "node:child_process";
import { existsSync as existsSync14 } from "node:fs";
import { join as join14 } from "node:path";
function checkRemovable({ main: main2, path }, links) {
  if (real(path) === real(main2)) {
    throw new Refusal("close: the workspace is the main checkout (init --here); nothing to remove");
  }
  if (`${real(process.cwd())}/`.startsWith(`${real(path)}/`)) {
    throw new Refusal(`close: run from outside ${path} to remove it`);
  }
  hideLinks(path, links);
  const dirty = dirtyOf(path);
  if (dirty.length > 0) {
    throw new Refusal(`close: ${path} has uncommitted changes (${dirty.slice(0, 5).join(",")}); commit or ask the PO first`);
  }
}
function removeWorktree({ main: main2, path, branch, base }, deleteBranch) {
  const head = branchOf(path);
  const own = head === "HEAD" ? branch : head;
  const receipt2 = object(orcaCall(["worktree", "rm", "--worktree", `path:${path}`, ...deleteBranch ? ["--delete-branch"] : []]));
  if (!deleteBranch) {
    say(`removed ${path}`);
    return;
  }
  const ref2 = gitIn(main2, "show-ref", "--exists", `refs/heads/${own}`);
  if (ref2.status === 2) {
    say(`removed ${path} and its branch`);
    return;
  }
  const outcome = text(receipt2.branchDeleteOutcome) && `Orca: ${text(receipt2.branchDeleteOutcome)}`;
  if (ref2.status !== 0) {
    const error = ref2.stderr.trim() || ref2.error?.message;
    say(`removed ${path}; unknown whether branch ${own} was deleted${outcome ? ` (${outcome})` : ""}: git failed in ${main2}: ${error ?? "no output"}`);
    return;
  }
  const unmerged = gitIn(main2, "merge-base", "--is-ancestor", own, base).status === 1 && `not merged into ${base}`;
  const reason = [outcome, unmerged].filter(Boolean).join("; ");
  say(`removed ${path}; branch ${own} was kept${reason ? ` (${reason})` : ""}`);
}
function setupAfterMerge({ main: main2, branch, base }) {
  const [merge] = gitIn(main2, "log", "--first-parent", "--merges", "--ancestry-path", "--reverse", "--format=%H", `${branch}..${base}`).stdout.split("\n");
  if (!merge || gitIn(main2, "diff", "--quiet", `${merge}^1`, merge, "--", "cli", "bin", "skills").status === 0) {
    return;
  }
  const setup = join14(main2, "bin", "setup");
  const had = (file) => gitIn(main2, "cat-file", "-e", `${merge}^1:${file}`).status === 0;
  if (!existsSync14(setup) && had("bin/team") && had("bin/setup")) {
    throw new Refusal(`close --merge: the merge removed bin/setup from ${main2}; the merge is kept, nothing closed`);
  }
  if (!existsSync14(join14(main2, "bin", "team")) || !existsSync14(setup)) {
    return;
  }
  const r = spawnSync6(setup, { cwd: main2, encoding: "utf8" });
  if (r.status !== 0) {
    throw new Refusal(
      `${r.stdout}${r.stderr}team: close --merge: bin/setup failed in ${main2} (${r.error?.message ?? `exit ${String(r.status)}`}); the merge is kept, nothing closed`
    );
  }
  say(`${r.stdout.trim()}
setup: bin/setup ran in ${main2}`);
}
async function mergeInto({ main: main2, path, branch, base }, project2, log) {
  if (real(path) === real(main2)) {
    throw new Refusal("close --merge: the workspace is the main checkout (init --here); merge it yourself");
  }
  const current = branchOf(main2);
  if (current !== base) {
    throw new Refusal(`close --merge: ${main2} is on ${current}, not ${base}`);
  }
  if (gitIn(main2, "status", "--porcelain", "--untracked-files=no").stdout.trim()) {
    throw new Refusal(`close --merge: ${main2} has uncommitted changes`);
  }
  if (dirtyOf(path).length > 0) {
    throw new Refusal(`close --merge: ${path} has uncommitted changes`);
  }
  if (isAncestor(main2, branch, base)) {
    say(`merge: ${branch} already in ${base}`);
  } else {
    const merged = gitIn(main2, "merge", "--no-ff", "--no-edit", "-q", branch);
    if (merged.status !== 0) {
      gitIn(main2, "merge", "--abort");
      throw new Refusal(`${merged.stdout}${merged.stderr}team: close --merge: conflict merging ${branch} into ${base}; merge aborted, nothing closed`);
    }
    say(`merge: ${gitIn(main2, "log", "-1", "--format=%h %s").stdout.trim()}`);
  }
  setupAfterMerge({ main: main2, path, branch, base });
  if (!await runVerify(project2, main2, log)) {
    throw new Refusal(
      `close --merge: verify failed on ${base} after the merge commit; nothing closed. Fix forward, or undo with git -C ${main2} reset --hard ORIG_HEAD (PO call).`
    );
  }
}
function inFlight(run3, tasks) {
  const listed2 = array(unknown)(object(orcaCall(["orchestration", "task-list", "--run", run3])).tasks);
  if (!listed2) {
    throw new Refusal("close: orca orchestration task-list returned no tasks; cannot tell which workers are running");
  }
  const live = new Map(listed2.map((t) => object(t)).flatMap((t) => t.status === "dispatched" ? [[text(t.id), text(t.dispatchId)]] : []));
  return tasks.flatMap(([id, { role }]) => live.has(id) ? [{ id, role, dispatch: live.get(id) ?? "" }] : []);
}
function refuseInFlight(running, stop) {
  if (!stop && running.length > 0) {
    throw new Refusal(`close: workers still running: ${named(running)}; wait for their worker_done, or team close --stop-workers`);
  }
  const unnamed = running.filter(({ dispatch: dispatch2 }) => !dispatch2);
  if (unnamed.length > 0) {
    throw new Refusal(`close: orca lists no dispatchId for ${named(unnamed)}; stop it by hand (orca orchestration worker-stop) first`);
  }
}
function record(dir, id, dispatch2) {
  updateState(dir, (latest) => {
    const all = tasksOf(latest);
    const dispatches = all.find(([key2]) => key2 === id)?.[1].dispatches ?? [];
    if (dispatches.some((d) => d.id === dispatch2)) {
      return withTask(latest, id, { cancelled: dispatch2 });
    }
    const n = Math.max(0, ...all.flatMap(([, t]) => t.dispatches.map((d) => d.n ?? 0))) + 1;
    return withTask(latest, id, { cancelled: dispatch2, dispatches: [...dispatches, { id: dispatch2, n }] });
  });
}
function stopWorkers(dir, running) {
  for (const { id, role, dispatch: dispatch2 } of running) {
    const stopped = object(orcaCall(["orchestration", "worker-stop", "--dispatch", dispatch2]));
    record(dir, id, dispatch2);
    say(`stopped ${dispatch2} (${id} ${role}): ${text(stopped.state) || "ok"}`);
    orcaCall(["orchestration", "task-update", "--id", id, "--status", "failed", "--result", "cancelled"]);
  }
}
async function closeRun(feature, dir, project2, flags2) {
  const { merge = false, "remove-worktree": remove2 = false, "delete-branch": deleteBranch = false, "stop-workers": stop = false } = flags2;
  const state = readState(dir);
  const gate2 = gateRecords(state).find((g) => g.name === "gate2" && g.status === "open");
  if (gate2) {
    throw new Refusal(`close: gate2 is open (${gate2.id}); the PO decides first: team gate resolve gate2 --answer "<answer>"`);
  }
  if (deleteBranch && !remove2) {
    throw new Refusal("close: --delete-branch needs --remove-worktree");
  }
  const info = runInfo(state);
  const checkouts = { ...info, base: text(object(state.workspace).base) || project2.base };
  const running = inFlight(info.run, tasksOf(state));
  refuseInFlight(running, stop);
  const recorded2 = tasksOf(state).flatMap(([, task2]) => task2.dispatches.map((d) => d.id));
  const dispatches = /* @__PURE__ */ new Set([...recorded2, ...running.map(({ dispatch: dispatch2 }) => dispatch2)]);
  if (remove2) {
    checkRemovable(checkouts, project2.worktreeLinks);
  }
  if (merge) {
    const others = openRuns().filter((other2) => other2 !== feature);
    if (others.length > 0) {
      throw new Refusal(`close --merge: Run not closed: ${others.join(", ")}; finish it with team close <feature> first`);
    }
  }
  stopWorkers(dir, running);
  if (remove2 && running.length > 0) {
    checkRemovable(checkouts, project2.worktreeLinks);
  }
  if (merge) {
    await mergeInto(checkouts, project2, join14(dir, "logs", "close-verify.log"));
  }
  for (const dispatch2 of dispatches) {
    const receipt2 = object(orcaCall(["orchestration", "worker-release", "--dispatch", dispatch2]));
    say(`release ${dispatch2}: ${text(receipt2.status) || text(receipt2.state) || "ok"}`);
  }
  if (tryBoard(info.selector, "completed")) {
    say("board: completed");
  }
  if (remove2) {
    removeWorktree(checkouts, deleteBranch);
  }
  const closed = closedRecord(merge, remove2);
  updateState(dir, (latest) => ({ ...latest, closed }));
}
async function runClose(flags2) {
  const { feature, dir, project: project2 } = openRun(this.feature);
  const held = deliveryLock(dir);
  try {
    await closeRun(feature, dir, project2, flags2);
  } finally {
    held.close();
  }
}
var named;
var init_close_impl = __esm({
  "commands/close.impl.ts"() {
    "use strict";
    init_verify();
    init_json();
    init_refusal();
    init_client();
    init_gates();
    init_lock();
    init_repo();
    init_run();
    init_store();
    init_links();
    init_board_impl();
    init_feature();
    init_output();
    named = (tasks) => tasks.map(({ id, role }) => `${id} (${role})`).join(", ");
  }
});

// commands/finding.rules.ts
var findingMissing;
var init_finding_rules = __esm({
  "commands/finding.rules.ts"() {
    "use strict";
    findingMissing = {
      add: {
        task: "--task ID required",
        axis: "--axis standards|spec required",
        severity: "--severity must|should required",
        location: "--location <file:line> required",
        text: "text required"
      },
      answer: { ID: "ID required" },
      verify: { ID: "ID required", "resolved|open": "resolved|open required", evidence: "--evidence TEXT required" },
      list: {}
    };
  }
});

// commands/finding.impl.ts
var finding_impl_exports = {};
__export(finding_impl_exports, {
  addFinding: () => addFinding,
  answerFinding: () => answerFinding,
  listFindings: () => listFindings,
  verifyFinding: () => verifyFinding
});
function checkReviewTask(action, state, task2) {
  const record2 = tasksOf(state).find(([id]) => id === task2)?.[1];
  if (record2?.role !== "reviewer" || !reviewKinds.has(factsOf(record2, `tasks.${task2}`)?.kind ?? "")) {
    throw new Refusal(`finding ${action}: ${task2} is not a review Task in run.json`);
  }
  return record2;
}
function addFinding({ task: task2, axis, severity, location }, text2) {
  const { dir } = open(this.feature);
  const missing = findingMissing.add;
  if (!task2) {
    throw new Refusal(`finding add: ${missing.task}`);
  }
  if (!isAxis(axis)) {
    throw new Refusal(`finding add: ${missing.axis}`);
  }
  if (!severities.includes(severity)) {
    throw new Refusal(`finding add: ${missing.severity}`);
  }
  if (!/^\S.*:[1-9]\d*$/.test(location)) {
    throw new Refusal(`finding add: ${missing.location}`);
  }
  if (!text2.trim()) {
    throw new Refusal(`finding add: ${missing.text}`);
  }
  withLock(dir, () => {
    if (checkReviewTask("add", readState(dir), task2).submitted !== void 0) {
      throw new Refusal(`finding add: ${task2} is already submitted`);
    }
    const id = nextId(dir, axis);
    writeFinding(dir, { id, task: task2, axis, severity, location, text: text2, status: "open", answer: null, evidence: null });
    say(id);
  });
}
function answerFinding({ commit, reject }, id) {
  const { dir } = open(this.feature);
  if (commit === void 0 === (reject === void 0)) {
    throw new Refusal('finding answer: pass --commit <sha> or --reject "<evidence>"');
  }
  if (reject !== void 0 && !reject.trim()) {
    throw new Refusal("finding answer: empty --reject evidence");
  }
  withLock(dir, () => {
    const found = findingOf(dir, id);
    if (found.status !== "open") {
      throw new Refusal(`finding answer: ${id} is ${found.status}, not open`);
    }
    let answer2 = { rejected: reject ?? "" };
    if (commit !== void 0) {
      const { path, branch } = runInfo(readState(dir));
      const sha = commitIn(path, commit, branch);
      if (!sha) {
        throw new Refusal(`finding answer: --commit ${commit} is not a commit in ${branch}`);
      }
      answer2 = { commit: sha };
    }
    writeFinding(dir, { ...found, status: "answered", answer: answer2 });
  });
}
function verifyFinding({ evidence }, id, status2) {
  const { dir } = open(this.feature);
  if (status2 !== "resolved" && status2 !== "open") {
    throw new Refusal(`finding verify: ${findingMissing.verify["resolved|open"]}`);
  }
  if (!evidence.trim()) {
    throw new Refusal(`finding verify: ${findingMissing.verify.evidence}`);
  }
  withLock(dir, () => {
    const found = findingOf(dir, id);
    if (found.status !== "answered") {
      throw new Refusal(`finding verify: ${id} is ${found.status}, not answered`);
    }
    writeFinding(dir, { ...found, status: status2, evidence });
  });
}
function listFindings({ task: task2, status: status2 }) {
  const { dir } = open(this.feature);
  if (status2 !== void 0 && !statuses.some((s) => s === status2)) {
    throw new Refusal(`finding list: unknown --status ${status2} (${statuses.join("|")})`);
  }
  if (task2 !== void 0) {
    checkReviewTask("list", readState(dir), task2);
  }
  for (const f of readFindings(dir)) {
    if ((task2 === void 0 || f.task === task2) && (status2 === void 0 || f.status === status2)) {
      say([f.id, f.status, f.severity, f.task, f.location, f.text.replaceAll(/\s+/g, " ")].join("	"));
    }
  }
}
var isAxis, reviewKinds;
var init_finding_impl = __esm({
  "commands/finding.impl.ts"() {
    "use strict";
    init_refusal();
    init_finding2();
    init_lock();
    init_repo();
    init_run();
    init_store();
    init_feature();
    init_finding_rules();
    init_output();
    isAxis = (axis) => Object.hasOwn(axes, axis);
    reviewKinds = /* @__PURE__ */ new Set(["review", "re-review"]);
  }
});

// commands/init.rules.ts
var initMissing;
var init_init_rules = __esm({
  "commands/init.rules.ts"() {
    "use strict";
    initMissing = { feature: "feature name required", objective: "--objective required" };
  }
});

// orca/identity.ts
function agents2() {
  try {
    return array(unknown)(object(orcaCall(["agent", "list"])).agents) ?? [];
  } catch {
    return [];
  }
}
function identity() {
  const pane = paneKey();
  const me = object(pane ? agents2().find((agent) => object(agent).paneKey === pane) : void 0);
  const known = (key2) => text(me[key2]) || null;
  return { terminal: terminalHandle() || null, session: known("orcaSessionId"), agent: known("agent"), kind: known("kind"), repo: known("repo") };
}
var init_identity = __esm({
  "orca/identity.ts"() {
    "use strict";
    init_json();
    init_env();
    init_client();
  }
});

// commands/init.impl.ts
var init_impl_exports = {};
__export(init_impl_exports, {
  ensureRun: () => ensureRun,
  runInit: () => runInit
});
import { existsSync as existsSync15, mkdirSync as mkdirSync7, realpathSync as realpathSync4, writeFileSync as writeFileSync8 } from "node:fs";
import { join as join15 } from "node:path";
function reuse(main2, dir, project2) {
  const state = readState(dir);
  note(`team: reusing ${join15(dir, "run.json")}`);
  bindRun(text(state.run));
  mark("init", text(state.run));
  const workspace = text(object(state.workspace).path);
  if (workspace && workspace !== main2 && existsSync15(workspace)) {
    linkWorktree(main2, workspace, project2.worktreeLinks);
  }
  if (usesClaude(project2)) {
    claudeWriteCheck(main2);
  }
  return state;
}
function createWorktree(main2, feature, branch, base) {
  const result = object(orcaCall(["worktree", "create", "--repo", `path:${main2}`, "--name", feature, "--branch", branch, "--base-branch", base]));
  const path = text(object(result.worktree).path) || text(result.path);
  if (!path) {
    throw new Refusal(`${JSON.stringify(result)}
team: init: worktree receipt has no path`);
  }
  return path;
}
function coordinator() {
  const { terminal, session: session2, agent, kind } = identity();
  if (!terminal && !session2) {
    return "FILL: receiver identity and surface; team found no Orca identity in this environment";
  }
  return `${agent ?? "?"} ${kind ?? "?"}, terminal ${terminal ?? "none"}, orca_session_id:${session2 ?? "unknown"} (team whoami)`;
}
function ensureRun(flags2, feature, skills2 = planned) {
  if (!feature || feature.startsWith("-")) {
    throw new Refusal(`init: ${initMissing.feature}`);
  }
  const { objective, here = false } = flags2;
  if (!objective) {
    throw new Refusal(`init: ${initMissing.objective}`);
  }
  const main2 = mainCheckout();
  const dir = featureDir(feature);
  const project2 = readProject(teamDir());
  if (hasState(feature)) {
    return reuse(main2, dir, project2);
  }
  const base = flags2.base || project2.base;
  const path = here ? toplevel() : createWorktree(main2, feature, flags2.branch || `feat/${feature}`, base);
  const branch = branchOf(path);
  for (const name of ["specs", "reports", "logs", "issues", "inputs"]) {
    mkdirSync7(join15(dir, name), { recursive: true });
  }
  if (path !== main2) {
    linkWorktree(main2, path, project2.worktreeLinks);
  }
  const receipt2 = object(orcaCall(["orchestration", "run-create", "--objective", objective]));
  const run3 = text(receipt2.runId) || text(receipt2.id);
  if (!run3) {
    throw new Refusal("init: run-create receipt has no runId");
  }
  const selector = `path:${path}`;
  const state = {
    feature,
    objective,
    run: run3,
    main: main2,
    routingLog: join15(dir, "routing.jsonl"),
    workspace: { path, branch, base, selector },
    tasks: {}
  };
  createState(dir, state);
  mark("init", run3);
  if (usesClaude(project2)) {
    claudeWriteCheck(main2);
  }
  const handoff = join15(dir, "handoff.md");
  if (!existsSync15(handoff)) {
    const lines = [
      `# Handoff: ${objective}`,
      "",
      `- Repo: ${main2}. Workspace: ${path}, branch ${branch} (base ${base}).`,
      `- Coordinator: ${coordinator()}.`,
      `- Run: ${run3}. Routing log: routing.jsonl. State: run.json (bin/team).`,
      `- Tasks, stage and next command: run \`team status ${feature}\`.`,
      `- Skills: ${skills2}.`,
      ""
    ];
    writeFileSync8(handoff, lines.join("\n"));
  }
  tryBoard(selector, "in-progress");
  if (!here && realpathSync4(path) !== realpathSync4(process.cwd())) {
    note(`team: workers start in ${path}. This session can stay where it is and keep running team commands;`);
    note("team: to move coordination there, write handoff.md and start a new coordinator session there.");
  }
  return state;
}
function runInit(flags2, feature) {
  say(JSON.stringify(ensureRun(flags2, feature), null, 2));
}
var usesClaude, planned;
var init_init_impl = __esm({
  "commands/init.impl.ts"() {
    "use strict";
    init_json();
    init_project();
    init_refusal();
    init_client();
    init_identity();
    init_run2();
    init_repo();
    init_store();
    init_links();
    init_sandbox();
    init_board_impl();
    init_init_rules();
    init_output();
    usesClaude = (project2) => Object.values(project2.catalog).some((entry) => object(entry).agent === "claude" && object(entry).enabled !== false);
    planned = "orchestrator, orchestration; orca-cli only when a step needs it";
  }
});

// checks/preflight.ts
function liveLines(cwd, sha) {
  return rows2(gitIn(cwd, "show", "--format=", "--name-only", sha).stdout).filter((file) => gitIn(cwd, "cat-file", "-e", `HEAD:${file}`).status === 0).flatMap((file) => rows2(gitIn(cwd, "blame", "--line-porcelain", "HEAD", "--", file).stdout)).filter((line2) => line2.startsWith(`${sha} `)).length;
}
function preflight(cwd, target, remote) {
  const git2 = (...args) => gitIn(cwd, ...args).stdout;
  const fetched = gitIn(cwd, "fetch", "-q", "--", remote);
  if (fetched.status !== 0) {
    throw new Refusal(`${fetched.stderr}team: pr-preflight: git fetch ${remote} failed`);
  }
  const up = `${remote}/${target}`;
  if (!commitOf(cwd, up)) {
    throw new Refusal(`pr-preflight: ${up} not found after fetch`);
  }
  const range = `${up}..HEAD`;
  const authors = /* @__PURE__ */ new Map();
  for (const author of rows2(git2("log", "--format=%an <%ae>", range))) {
    authors.set(author, (authors.get(author) ?? 0) + 1);
  }
  const me = git2("config", "user.email").trim();
  const foreign = rows2(git2("log", "--format=%H%x09%ae%x09%s", range)).flatMap((row) => {
    const [sha = "", email = "", ...subject] = row.split("	");
    const known = email === me || git2("branch", "-r", "--contains", sha).trim() !== "" || rows2(git2("cherry", up, sha)).some((line2) => line2.startsWith(`- ${sha}`));
    return known ? [] : [`ask PO: ${sha.slice(0, 9)} by ${email} (${subject.join(" ")}) is on no remote branch and not in ${target}`];
  });
  const wip = rows2(git2("log", "-i", "--grep=^wip", "--format=%H%x09%s", range)).map((row) => {
    const [sha = "", ...subject] = row.split("	");
    return { name: `wip ${sha.slice(0, 9)} (${subject.join(" ")})`, live: liveLines(cwd, sha) };
  });
  const ask = foreign.length + wip.filter((w) => w.live > 0).length;
  return [
    `outgoing ${range}: ${git2("rev-list", "--count", range).trim()} commit(s)`,
    ...[...authors].toSorted(([a], [b]) => a.localeCompare(b)).map(([author, count]) => `  ${String(count)} ${author}`),
    ...foreign,
    ...wip.map(({ name, live }) => live > 0 ? `${name}: ${String(live)} live line(s); squash on merge, do not drop` : `${name}: no live lines; safe to drop`),
    `preflight: ${ask > 0 ? `${String(ask)} item(s) for the PO` : "nothing for the PO"}`
  ];
}
var rows2;
var init_preflight = __esm({
  "checks/preflight.ts"() {
    "use strict";
    init_refusal();
    init_repo();
    rows2 = (text2) => text2.split("\n").filter((line2) => line2 !== "");
  }
});

// commands/checks.impl.ts
var checks_impl_exports = {};
__export(checks_impl_exports, {
  runPrecheck: () => runPrecheck,
  runPreflight: () => runPreflight,
  runVerify: () => runVerify2
});
async function runVerify2({ reuse: reuse2 = false }) {
  const { dir, project: project2 } = open(this.feature);
  if (!await verifyAtHead(project2, dir, runInfo(readState(dir)).path, reuse2)) {
    process.exitCode = 1;
  }
}
function runPrecheck(flags2) {
  const { base, dir, info, order, tasks } = round(this.feature, open);
  const [id = "", builder] = lastOfRole(tasks, "builder") ?? [];
  const { must, text: text2 } = precheck({
    workspace: info.path,
    dir,
    base: flags2.base || passed(order, info.path).base || base,
    branch: base,
    at: headOf(info.path),
    ticket: (builder && factsOf(builder, `tasks.${id}`)?.ticket) ?? null
  });
  say(text2);
  if (must > 0) {
    process.exitCode = 1;
  }
}
function runPreflight({ remote }, target) {
  const { dir } = open(this.feature);
  for (const line2 of preflight(runInfo(readState(dir)).path, target, remote || "origin")) {
    say(line2);
  }
}
var init_checks_impl = __esm({
  "commands/checks.impl.ts"() {
    "use strict";
    init_preflight();
    init_precheck();
    init_verify();
    init_repo();
    init_run();
    init_store();
    init_feature();
    init_output();
    init_rounds_impl();
  }
});

// commands/read.impl.ts
var read_impl_exports = {};
__export(read_impl_exports, {
  runRead: () => runRead
});
function transcript(dispatch2) {
  const messages = [];
  let cursor = "";
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const args = ["orchestration", "worker-read", "--dispatch", dispatch2];
    const read4 = object(object(orcaCall(cursor ? [...args, "--cursor", cursor] : args)).transcript);
    messages.push(...items2(read4.messages));
    cursor = text(read4.nextCursor);
    if (!cursor) {
      break;
    }
  }
  return messages;
}
function runRead({ last = "5" }, ref2) {
  const { dir } = open(this.feature);
  if (!/^[1-9]\d*$/.test(last)) {
    throw new Refusal(`read: --last ${last} is not a positive number`);
  }
  const { id, dispatch: dispatch2 } = dispatchOf(tasksOf(readState(dir)), "read", ref2);
  const messages = transcript(dispatch2.id).map((message) => object(message)).map((message) => ({ role: text(message.role), body: textOf(message) })).filter(({ body: body2 }) => body2 !== "");
  say(`${id}  ${dispatch2.id}`);
  for (const { role, body: body2 } of messages.slice(-Number(last))) {
    say(`--- ${role}
${body2.slice(0, SHOWN2)}`);
  }
}
var MAX_PAGES, SHOWN2, items2, textOf;
var init_read_impl = __esm({
  "commands/read.impl.ts"() {
    "use strict";
    init_json();
    init_refusal();
    init_client();
    init_run();
    init_store();
    init_feature();
    init_output();
    MAX_PAGES = 50;
    SHOWN2 = 1200;
    items2 = (value2) => array(unknown)(value2) ?? [];
    textOf = (message) => items2(message.blocks).map((block2) => object(block2)).flatMap((block2) => block2.type === "text" ? [text(block2.text)] : []).join("\n");
  }
});

// commands/retry.impl.ts
var retry_impl_exports = {};
__export(retry_impl_exports, {
  runRetry: () => runRetry
});
import { appendFileSync as appendFileSync4 } from "node:fs";
import { join as join16 } from "node:path";
function runRetry(flags2, ref2) {
  refuseFill("retry", flags2);
  const reason = (flags2.reason ?? "").trim().replaceAll(/\s+/g, " ") || (flags2.fresh ? "fresh session" : "");
  if (!reason) {
    throw new Refusal("retry: --reason required (the error the worker hit), or --fresh to start over in a new session");
  }
  const { dir, feature, project: project2 } = openRun(this.feature);
  const state = readState(dir);
  const tasks = tasksOf(state);
  const { id, task: task2, dispatch: dispatch2 } = dispatchOf(tasks, "retry", ref2);
  const routing = factsOf(task2, `tasks.${id}`)?.routing;
  if (!routing) {
    throw new Refusal(`retry: ${id} has no Routing in run.json (not created by team task)`);
  }
  const catalog = flags2.catalog || dispatch2.catalog || routing.catalog;
  checkReviewTier(tasks, task2.role, routingFor(project2, task2.role, catalog, routing.tier).tier);
  const listed2 = array(unknown)(object(orcaCall(["orchestration", "task-list", "--run", runInfo(state).run])).tasks) ?? [];
  if (listed2.map((t) => object(t)).some((t) => t.id === id && t.status === "completed")) {
    throw new Refusal(`retry: ${id} is completed; a new round is team fix, rereview or start`);
  }
  const stopped = object(orcaCall(["orchestration", "worker-stop", "--dispatch", dispatch2.id]));
  say(`stopped ${dispatch2.id}: ${text(stopped.state) || "ok"}`);
  orcaCall(["orchestration", "task-update", "--id", id, "--status", "ready"]);
  let next;
  try {
    next = dispatchTask(this.feature, id, { catalog });
  } catch (error) {
    if (!(error instanceof Launched)) {
      note(`team: Task ${id} is ready with no worker (${dispatch2.id} was stopped). Cause fixed: team dispatch ${feature} ${id} --catalog ${catalog}`);
    }
    throw error;
  }
  appendFileSync4(join16(dir, "handoff.md"), `- Retry: ${id} | ${dispatch2.id} -> ${next} | ${catalog} | ${reason}
`);
}
var init_retry_impl = __esm({
  "commands/retry.impl.ts"() {
    "use strict";
    init_catalog();
    init_json();
    init_refusal();
    init_client();
    init_rules();
    init_run();
    init_store();
    init_dispatch_impl();
    init_feature();
    init_output();
    init_spec_impl();
  }
});

// commands/solo.impl.ts
var solo_impl_exports = {};
__export(solo_impl_exports, {
  runSolo: () => runSolo
});
import { existsSync as existsSync16, mkdirSync as mkdirSync8, rmSync as rmSync3, writeFileSync as writeFileSync9 } from "node:fs";
import { join as join17 } from "node:path";
function createTask2(dir, info, goal, scope) {
  const specs = join17(dir, "specs");
  mkdirSync8(specs, { recursive: true });
  const name = `${nextNumber(specs)}-${ROLE}`;
  const spec2 = join17(specs, `${name}.md`);
  const skill2 = `${skillsDir()}/${ROLE}/SKILL.md`;
  const facts = {
    role: ROLE,
    kind: ROLE,
    round: null,
    cause: null,
    target: null,
    routing: null,
    refs: [],
    output: join17(dir, "reports", `${name}.md`),
    ticket: null,
    goal,
    scope
  };
  const lines = [
    `Role: ${ROLE}`,
    `Run: ${info.run}`,
    `Measurement: ${JSON.stringify({ kind: ROLE, round: null, cause: null })}`,
    `Goal: ${goal}`,
    `Scope: ${scope}`,
    `Spec: none (PO-invoked ${ROLE} session)`,
    `Workspace: path:${info.path}, branch ${info.branch}.`,
    `Skills: ${skill2}`,
    "Evidence: reproduced findings and the area coverage",
    `Output: ${facts.output} (prefilled; format: ${skill2}, Report)`,
    ""
  ];
  writeFileSync9(spec2, lines.join("\n"), { flag: "wx" });
  const title = `${ROLE}: ${shortTitle(goal.replaceAll(/\s+/g, " "))}`;
  let receipt2;
  try {
    receipt2 = object(orcaCall(["orchestration", "task-create", "--run", info.run, "--spec-file", spec2, "--task-title", title]));
  } catch (error) {
    rmSync3(spec2);
    note(`team: solo: task-create refused; removed ${spec2}`);
    throw error;
  }
  const id = text(receipt2.taskId) || text(receipt2.id);
  if (!id) {
    throw new Refusal("solo: receipt has no taskId");
  }
  updateState(dir, (state) => withTask(state, id, { spec: spec2, title, dispatches: [], ...facts }));
  mark("task", info.run, { task: id });
  return { id, spec: spec2, output: facts.output };
}
function dispatchToSelf(dir, run3, id) {
  const { terminal } = identity();
  if (!terminal) {
    note("team: no Orca terminal in this session; the Task stays ready on the dashboard until team submit");
    updateState(dir, (state) => withTask(state, id, { self: void 0 }));
    return "";
  }
  const receipt2 = object(orcaCall(["orchestration", "dispatch", "--task", id, "--to", terminal, "--run", run3]));
  const dispatch2 = text(object(receipt2.dispatch).id) || text(receipt2.dispatchId);
  if (!dispatch2) {
    throw new Refusal(`${JSON.stringify(receipt2)}
team: solo: dispatch receipt has no id`);
  }
  updateState(dir, (state) => withTask(state, id, { self: { dispatch: dispatch2, terminal } }));
  mark("dispatch", run3, { task: id, dispatch: dispatch2 });
  return dispatch2;
}
function currentDispatch(run3, id, self) {
  const listed2 = array(unknown)(object(orcaCall(["orchestration", "task-list", "--run", run3])).tasks) ?? [];
  const dispatched2 = listed2.map((t) => object(t)).some((t) => t.id === id && t.status === "dispatched");
  return dispatched2 ? text(object(self).dispatch) : "";
}
function runSolo(flags2, feature) {
  refuseFill("solo", flags2);
  const { goal, scope } = flags2;
  if (!feature || feature.startsWith("-")) {
    throw new Refusal("solo: feature name required");
  }
  if (flags2.role !== ROLE) {
    throw new Refusal(`solo: --role must be ${ROLE}`);
  }
  if (!goal) {
    throw new Refusal("solo: --goal required");
  }
  const created = !hasState(feature);
  if (created) {
    ignore(mainCheckout(), ".team");
  }
  ensureRun({ objective: goal, base: flags2.base, here: true }, feature, ROLE);
  const dir = featureDir(feature);
  if (created) {
    updateState(dir, (latest) => ({ ...latest, solo: true }));
  } else {
    ignore(mainCheckout(), ".team");
  }
  const state = readState(dir);
  const info = runInfo(state);
  const unfinished2 = tasksOf(state).findLast(([, task3]) => task3.role === ROLE && !task3.done);
  let task2;
  let dispatch2 = "";
  if (unfinished2) {
    const [id, { spec: spec2, self }] = unfinished2;
    task2 = { id, spec: spec2, output: factsIn(unfinished2).output };
    note(`team: resuming ${id} (${spec2})`);
    mark("task", info.run, { task: id });
    dispatch2 = currentDispatch(info.run, id, self);
  } else {
    task2 = createTask2(dir, info, goal, scope || `set by the ${ROLE} session within the Goal`);
  }
  if (state.solo && state.closed) {
    updateState(dir, (latest) => ({ ...latest, closed: void 0 }));
    tryBoard(info.selector, "in-progress");
  }
  dispatch2 ||= dispatchToSelf(dir, info.run, task2.id);
  dispatch2 ||= "none";
  const about = { run: info.run, task: task2.id, dispatch: dispatch2, workspace: info.path, branch: info.branch };
  if (!unfinished2 || !existsSync16(task2.output)) {
    writeSkeleton({ path: task2.output, role: ROLE, ...about });
  } else {
    rebind(task2.output, dispatch2);
  }
  say(JSON.stringify({ feature, ...about, spec: task2.spec, report: task2.output }, null, 2));
}
var ROLE;
var init_solo_impl = __esm({
  "commands/solo.impl.ts"() {
    "use strict";
    init_env();
    init_json();
    init_refusal();
    init_client();
    init_identity();
    init_skeleton();
    init_repo();
    init_run();
    init_store();
    init_links();
    init_board_impl();
    init_init_impl();
    init_output();
    init_rounds_impl();
    init_spec_impl();
    init_task_rules();
    ROLE = "qc";
  }
});

// commands/status.stage.ts
function planning(feature, state, tasks) {
  const gates = gateRecords(state);
  const open3 = gates.find((g) => g.status === "open");
  if (open3) {
    return `team gate ${feature} resolve ${open3.name} --answer "<answer>"`;
  }
  const ready = tasks.find(([, t]) => t.role === "builder" && t.dispatches.length === 0);
  if (ready) {
    return `team dispatch ${feature} ${ready[0]}`;
  }
  return gates.some((g) => g.name === "gate1") ? `team start ${feature} builder ${NEW_WORKER} --ticket <ticket>` : `team gate ${feature} open gate1 --material spec.md`;
}
function startAgain(feature, role, facts) {
  const work = facts?.ticket ? `--ticket ${quoted(facts.ticket)}` : '--goal "<the same goal>" --scope "<the same scope>"';
  const round3 = facts?.round ? ` --kind ${facts.kind} --round ${String(facts.round)}` : "";
  return `team start ${feature} ${role} ${NEW_WORKER} ${work}${round3}`;
}
function unfinished(feature, [id, task2]) {
  const verdict = text(task2.verdict);
  if (!verdict) {
    return `team read ${feature} ${id} (the worker ends with team submit)`;
  }
  if (verdict === "blocked" || verdict === "failed") {
    return `team retry ${feature} ${id} --reason "<why>"`;
  }
  return task2.role === "reviewer" ? "-" : `${startAgain(feature, task2.role, factsOf(task2, `tasks.${id}`))} (${id} is "${verdict}")`;
}
function waiting(feature, tasks, [lastId, last]) {
  const follows = ({ builds = [], review: review2, fix: fix2, ...links }) => last.role === "reviewer" ? review2 === lastId && !fix2 : (builds.includes(lastId) || fix2 === lastId) && covers(links, last);
  const found = tasks.findLast(([id, t]) => {
    const links = t.dispatches.length === 0 ? factsOf(t, `tasks.${id}`)?.links : void 0;
    return links !== void 0 && follows(links);
  });
  if (!found) {
    return;
  }
  const reuse2 = /* @__PURE__ */ new Map([
    ["fix", " --reuse builder"],
    ["re-review", " --reuse reviewer"]
  ]);
  return `team dispatch ${feature} ${found[0]}${reuse2.get(kindOf2(found)) ?? ""}`;
}
function afterBuild(feature, last) {
  const facts = factsOf(last[1], `tasks.${last[0]}`);
  const fix2 = facts?.kind === "fix";
  const stage = fix2 ? `fix round ${String(facts.round ?? 1)}` : "building";
  if (last[1].verdict !== "implemented") {
    return { stage, next: unfinished(feature, last) };
  }
  return { stage, next: fix2 ? `team rereview ${feature}` : `team review ${feature} --catalog <alias>` };
}
function afterReview(feature, state, tasks, last) {
  const [id, task2] = last;
  const stage = "in review";
  if (task2.verdict === "changes requested") {
    const round3 = (factsOf(task2, `tasks.${id}`)?.round ?? 0) + 1;
    return { stage, next: round3 > 2 ? `team fix ${feature} --round ${String(round3)} (ask the PO first)` : `team fix ${feature}` };
  }
  if (task2.verdict !== "pass") {
    return { stage, next: unfinished(feature, last) };
  }
  const gate2 = gateRecords(state).findLast((g) => g.name === "gate2" && g.task === id);
  if (gate2) {
    return { stage: "Gate 2 resolved", next: `team close ${feature} (if accepted; the answer: ${JSON.stringify(gate2.answer)})` };
  }
  const ready = tasks.find(([, t]) => t.role === "builder" && t.dispatches.length === 0);
  return {
    stage,
    next: ready ? `team dispatch ${feature} ${ready[0]}` : `team accept ${feature} (tickets left: team start ${feature} builder ${NEW_WORKER} --ticket <next>)`
  };
}
function stageOf(name, state) {
  const feature = quoted(name);
  if (state.closed) {
    return { stage: "closed", next: "-" };
  }
  if (gateRecords(state).some((g) => g.name === "gate2" && g.status === "open")) {
    return { stage: "Gate 2 pending", next: `team gate ${feature} resolve gate2 --answer "<answer>"` };
  }
  const tasks = tasksOf(state);
  const solo2 = tasks.findLast(([, t]) => t.role === "qc");
  const qc = solo2?.[1];
  if (solo2 && !solo2[1].done && !tasks.slice(tasks.indexOf(solo2)).some((entry) => roundKinds.has(kindOf2(entry)))) {
    const output = factsOf(solo2[1], `tasks.${solo2[0]}`)?.output ?? "<report path>";
    return { stage: "qc", next: `team submit ${quoted(output)} --verdict "<ship|fix first|needs human|blocked>"` };
  }
  const last = dispatched(tasks).findLast((entry) => roundKinds.has(kindOf2(entry)));
  if (!last) {
    return qc?.done ? { stage: "qc done", next: "-" } : { stage: "planning", next: planning(feature, state, tasks) };
  }
  const got = last[1].role === "reviewer" ? afterReview(feature, state, tasks, last) : afterBuild(feature, last);
  return { stage: got.stage, next: waiting(feature, tasks, last) ?? got.next };
}
var quoted, NEW_WORKER, roundKinds, kindOf2;
var init_status_stage = __esm({
  "commands/status.stage.ts"() {
    "use strict";
    init_json();
    init_gates();
    init_run();
    quoted = (value2) => /^[\w./-]+$/.test(value2) ? value2 : `'${value2.replaceAll("'", String.raw`'\''`)}'`;
    NEW_WORKER = '--catalog <alias> --selection "<why>"';
    roundKinds = /* @__PURE__ */ new Set(["build", "fix", "review", "re-review"]);
    kindOf2 = ([id, task2]) => factsOf(task2, `tasks.${id}`)?.kind ?? "";
  }
});

// commands/status.impl.ts
var status_impl_exports = {};
__export(status_impl_exports, {
  runStatus: () => runStatus
});
import { basename as basename4, relative as relative3 } from "node:path";
function rowOf(entry, tasks) {
  const listed2 = object(entry);
  const id = text(listed2.id);
  const status2 = text(listed2.status);
  const task2 = tasks.get(id);
  const facts = task2 && factsOf(task2, `tasks.${id}`);
  const stored = text(task2?.verdict);
  const finished = status2 === "completed" || status2 === "failed";
  const row = {
    task: id,
    status: status2,
    title: text(listed2.title),
    dispatch: task2?.dispatches.at(-1)?.id ?? "-",
    report: facts?.output ?? "",
    verdict: stored || (finished ? "missing" : "-")
  };
  const ran = finished && task2 !== void 0 && task2.dispatches.length > 0;
  const stopped = !stored && task2 !== void 0 && task2.cancelled === task2.dispatches.at(-1)?.id;
  return { row, unprocessed: ran && facts !== void 0 && roundKinds2.includes(facts.kind) && !task2.processed && !stopped };
}
function table2(rows3) {
  const widths = (rows3[0] ?? []).map((_, i) => Math.max(...rows3.map((r) => (r[i] ?? "").length)));
  return rows3.map(
    (r) => r.map((cell, i) => cell.padEnd(widths[i] ?? 0)).join("  ").trimEnd()
  );
}
function runStatus({ json: json2 }) {
  const { dir, feature } = openRun(this.feature);
  const state = readState(dir);
  const { run: run3, path, branch } = runInfo(state);
  const tasks = new Map(tasksOf(state));
  const listed2 = array(unknown)(object(orcaCall(["orchestration", "task-list", "--run", run3])).tasks) ?? [];
  const planning2 = new Set(planningTasks(state));
  const all = listed2.filter((entry) => !planning2.has(text(object(entry).id))).map((entry) => rowOf(entry, tasks));
  const rows3 = all.map(({ row }) => row);
  const warnings = all.filter(({ unprocessed }) => unprocessed).map(({ row }) => `not processed: ${relative3(dir, row.report)} (${settle(row.verdict)})`);
  const { stage, next } = stageOf(feature, state);
  if (json2) {
    say(JSON.stringify({ feature, run: run3, stage, next, tasks: rows3, warnings }, null, 2));
    return;
  }
  say(`${feature}  Run ${run3}  ${path} (${branch})`);
  say(`stage: ${stage}`);
  say(`next: ${next}`);
  for (const line2 of table2(rows3.map((r) => [r.task, r.status, r.dispatch, r.title, basename4(r.report) || "-", r.verdict]))) {
    say(line2);
  }
  for (const warning of warnings) {
    say(`warn: ${warning}`);
  }
}
var roundKinds2, settle;
var init_status_impl = __esm({
  "commands/status.impl.ts"() {
    "use strict";
    init_json();
    init_client();
    init_gates();
    init_run();
    init_store();
    init_feature();
    init_output();
    init_status_stage();
    roundKinds2 = ["build", "fix", "review", "re-review"];
    settle = (verdict) => verdict === "missing" ? "no stored verdict: team submit by its worker, or team retry" : "team review, fix, rereview or accept records it";
  }
});

// commands/submit.impl.ts
var submit_impl_exports = {};
__export(submit_impl_exports, {
  submitReport: () => submitReport
});
import { readFileSync as readFileSync11, writeFileSync as writeFileSync10 } from "node:fs";
import { basename as basename5, dirname as dirname6, relative as relative4, resolve as resolve3 } from "node:path";
function readReport(named2) {
  if (!isFile(named2)) {
    throw new Refusal(`submit: ${named2} not found`);
  }
  const path = resolve3(named2);
  const dir = dirname6(dirname6(path));
  if (!hasState(basename5(dir))) {
    throw new Refusal(`submit: ${path} is not in a feature's reports/ (no run.json in ${dir})`);
  }
  const content = readFileSync11(path, "utf8");
  const role = header(content, "Role");
  if (!isRole(role)) {
    throw new Refusal(`submit: Role: must be one of ${rolesNamed}`);
  }
  return { path, dir, content, role, task: header(content, "Task"), dispatch: header(content, "Dispatch") };
}
function recordOf(state, { path, task: task2, role, dispatch: dispatch2 }) {
  const record2 = tasksOf(state).find(([id]) => id === task2)?.[1];
  if (record2?.role !== role) {
    throw new Refusal(`submit: ${task2 || "the report (no Task: line)"} is not a ${role} Task in run.json`);
  }
  const output = factsOf(record2, `tasks.${task2}`)?.output ?? "";
  if (real(path) !== real(output)) {
    throw new Refusal(`submit: ${path} is not the report of ${task2}; that is ${output}`);
  }
  const active = record2.dispatches.at(-1)?.id ?? (text(object(record2.self).dispatch) || "none");
  if (dispatch2 !== active) {
    throw new Refusal(`submit: Dispatch ${dispatch2 || "(no Dispatch: line)"} of ${task2} was replaced by ${active}; only the report of ${active} counts`);
  }
  return record2;
}
function textErrors({ content, role }, previous) {
  const rows3 = content.split("\n");
  const fills = rows3.flatMap((l, i) => l.startsWith("FILL:") ? [i + 1] : []);
  const { parts } = sections(content);
  const needed = ["Evidence", ...role === "qc" ? ["Findings"] : []];
  const [first = ""] = written(bodyOf(parts, "Result")).filter((l) => l !== previous);
  return [
    ...fills.length > 0 ? [`unfilled FILL lines: ${fills.join(",")}`] : [],
    ...needed.filter((title) => written(bodyOf(parts, title)).length === 0).map((title) => `## ${title} is empty`),
    ...typedVerdict(role, first) ? [`## Result starts with a verdict word, "${first.slice(0, 40)}": team submit writes the verdict, say it with a flag`] : []
  ];
}
function proofErrors(word, git2, dir, project2, findings) {
  const errors = [];
  if (word === "implemented") {
    const open3 = unanswered(findings).map((f) => f.id);
    if (git2.dirty) {
      errors.push(`implemented with uncommitted changes in ${git2.path}: ${git2.dirty} (commit them, or pass --partial)`);
    }
    if (open3.length > 0) {
      errors.push(`Must fix findings not answered: ${open3.join(",")} (team finding answer)`);
    }
  }
  if (word === "implemented" || word === "pass") {
    const log = verifyLog(dir, git2.path);
    if (!isGreen(log, project2)) {
      errors.push(`${word} needs a green verify at HEAD: run team verify${word === "pass" ? " --reuse" : ""} (no ok ${log})`);
    }
  }
  return errors;
}
function revisionOf({ head, dirty }, role, target) {
  if (role !== "reviewer") {
    return `${head} (${dirty ? `uncommitted: ${dirty}` : "clean"})`;
  }
  if (!target) {
    return "unknown (no Review-Target in the spec)";
  }
  if (target === head) {
    return `${head} (${dirty ? `uncommitted: ${dirty}` : "clean"})`;
  }
  note(`team: submit: HEAD is ${head.slice(0, 9)}, this review's target is ${target.slice(0, 9)}; the report covers the target only`);
  return `${target} (reviewed; HEAD is now ${head.slice(0, 9)})`;
}
function evaluate(state, report, flags2) {
  const { dir, content, role, task: task2 } = report;
  const record2 = recordOf(state, report);
  const info = runInfo(state);
  const findings = scoped(readFindings(dir), task2, priorReviews(tasksOf(state), task2));
  const given = givenVerdict(role, flags2);
  const word = given?.word ?? (role === "reviewer" ? reviewerVerdict(findings) : "implemented");
  const reason = given?.reason ?? "";
  const previous = verdictLine(text(record2.verdict), text(record2.reason));
  const git2 = { path: info.path, head: headOf(info.path), dirty: dirtyOf(info.path).join(",") };
  const errors = [...textErrors(report, previous), ...proofErrors(word, git2, dir, readProject(dirname6(dir)), findings)];
  if (role === "qc" && word === "blocked" && record2.done) {
    errors.push("blocked after the Task was completed; start a new one with team solo");
  }
  if (errors.length > 0) {
    throw new Refusal(`${errors.map((e) => `submit: ${e}`).join("\nteam: ")}
team: submit: fix ${report.path} and run it again`);
  }
  const revision = revisionOf(git2, role, factsOf(record2, `tasks.${task2}`)?.target ?? "");
  const generated2 = role === "reviewer" ? { Standards: axisLines(findings, "S"), Spec: axisLines(findings, "P") } : void 0;
  const next = rewrite(content, { verdictLine: verdictLine(word, reason), previous, revision, findings: generated2 });
  return { word, reason, revision, next, record: record2, info };
}
function session(from) {
  const id = from ?? identity().session;
  if (!id) {
    throw new Refusal("submit: no Orca session found here; pass --from <the orca_session_id from your preamble>");
  }
  return from ?? `orca_session_id:${id}`;
}
function finishSolo(report, { run: run3, path: workspace, selector }, word, body2) {
  const { dir, path, task: task2 } = report;
  const status2 = word === "blocked" ? "in progress" : "completed";
  if (status2 === "completed") {
    orcaCall(["orchestration", "task-update", "--id", task2, "--run", run3, "--status", status2, "--result", `${body2} Report: ${path}`]);
  }
  const processed2 = { report: relative4(dir, path), revision: headOf(workspace), next: "PO" };
  let closed;
  updateState(dir, (state) => {
    const all = object(state.tasks);
    const next = { ...state, tasks: { ...all, [task2]: { ...object(all[task2]), processed: processed2, ...status2 === "completed" ? { done: word } : {} } } };
    const over = status2 === "completed" && Boolean(state.solo) && tasksOf(next).every(([, t]) => t.role === "qc" && t.done);
    closed = over ? closedRecord(false, false) : void 0;
    return closed ? { ...next, closed } : next;
  });
  say(`Task ${task2}: ${status2} (qc). Report: ${path}`);
  if (closed && tryBoard(selector, "completed")) {
    say("Run closed; board: completed");
  }
}
function submitReport(flags2, named2) {
  refuseFill("submit", flags2);
  const report = readReport(named2);
  const { dir, path, role, task: task2, dispatch: dispatch2 } = report;
  if (flags2.check) {
    const { word: word2, revision: revision2 } = evaluate(readState(dir), report, flags2);
    say(`report ok: ${role}, ${word2}, ${revision2}`);
    return;
  }
  const run3 = header(report.content, "Run");
  if (!run3 || !dispatch2) {
    throw new Refusal("submit: Run, Task and Dispatch lines are required to send worker_done (--check validates only)");
  }
  let from = "";
  let done;
  updateState(dir, (state) => {
    done = evaluate(state, report, flags2);
    from = role === "qc" ? "" : session(flags2.from);
    writeFileSync10(path, done.next);
    const { word: word2, reason, record: record2 } = done;
    const { reason: _old, ...rest } = record2;
    const stored = { ...rest, submitted: true, verdict: word2, ...reason ? { reason } : {} };
    return { ...state, tasks: { ...object(state.tasks), [task2]: stored } };
  });
  if (!done) {
    return;
  }
  const { word, revision, next, info } = done;
  say(`report ok: ${role}, ${word}, ${revision}`);
  const result = resultOf(next);
  const body2 = flags2.summary || result.slice(0, 600);
  if (role === "qc") {
    finishSolo(report, info, word, body2);
    return;
  }
  const outcome = word === "blocked" || word === "failed" ? "failed" : "succeeded";
  const receipt2 = orcaCall(
    ["orchestration", "send", "--from", from, "--type", "worker_done", "--subject", `${role}: ${result.slice(0, 80)}`].concat(["--body", `${body2} Report: ${path}`, "--task-id", task2, "--dispatch-id", dispatch2]).concat(["--outcome", outcome, "--report-path", path])
  );
  say(`worker_done sent (${outcome}): ${JSON.stringify(receipt2).slice(0, 200)}`);
  say("Done: return to an idle prompt.");
}
var header, verdictLine, resultOf;
var init_submit_impl = __esm({
  "commands/submit.impl.ts"() {
    "use strict";
    init_verify();
    init_json();
    init_project();
    init_refusal();
    init_client();
    init_identity();
    init_finding2();
    init_markdown();
    init_verdict();
    init_repo();
    init_run();
    init_store();
    init_board_impl();
    init_output();
    init_spec_impl();
    header = (content, name) => new RegExp(`^${name}:[ \\t]*(.*)$`, "m").exec(content.split("\n## ")[0] ?? "")?.[1]?.trim() ?? "";
    verdictLine = (word, reason) => word ? `${word}.${reason ? ` ${reason.trim().replaceAll(/\s+/g, " ")}` : ""}` : "";
    resultOf = (report) => bodyOf(sections(report).parts, "Result").join(" ").replaceAll(/\s+/g, " ").trim();
  }
});

// commands/whoami.impl.ts
var whoami_impl_exports = {};
__export(whoami_impl_exports, {
  runWhoami: () => runWhoami
});
function runWhoami() {
  say(JSON.stringify(identity()));
}
var init_whoami_impl = __esm({
  "commands/whoami.impl.ts"() {
    "use strict";
    init_identity();
    init_output();
  }
});

// node_modules/.pnpm/@stricli+core@1.3.0/node_modules/@stricli/core/dist/index.js
var ExitCode = {
  /**
   * Error was thrown by or otherwise caused by an integration.
   */
  IntegrationError: -10,
  /**
   * Unable to find a command in the application with the given command line arguments.
   */
  UnknownCommand: -5,
  /**
   * Unable to parse the specified arguments.
   */
  InvalidArgument: -4,
  /**
   * An error was thrown while loading the context for a command run.
   */
  ContextLoadError: -3,
  /**
   * Failed to load command module.
   */
  CommandLoadError: -2,
  /**
   * An unexpected error was thrown by or not caught by this library.
   */
  InternalError: -1,
  /**
   * Command executed successfully.
   */
  Success: 0,
  /**
   * Command module unexpectedly threw an error.
   */
  CommandRunError: 1
};
function convertKebabCaseToCamelCase(str) {
  return str.replace(/-./g, (match) => match[1].toUpperCase());
}
function convertCamelCaseToKebabCase(name) {
  return Array.from(name).map((char, i) => {
    const upper = char.toUpperCase();
    const lower = char.toLowerCase();
    if (i === 0 || upper !== char || upper === lower) {
      return char;
    }
    return `-${lower}`;
  }).join("");
}
function newSparseMatrix(defaultValue) {
  const values = /* @__PURE__ */ new Map();
  return {
    get: (...args) => {
      return values.get(args.join(",")) ?? defaultValue;
    },
    set: (value2, ...args) => {
      values.set(args.join(","), value2);
    }
    // toString([iMin, iMax], [jMin, jMax]) {
    //   const rows: string[] = [];
    //   for (let i = iMin; i <= iMax; ++i) {
    //     const row: string[] = [];
    //     for (let j = jMin; j <= jMax; ++j) {
    //       row.push(this.get(i, j).toString());
    //     }
    //     rows.push(row.join(", "));
    //   }
    //   return rows.join("\n");
    // },
  };
}
function damerauLevenshtein(a, b, options) {
  const { threshold, weights } = options;
  if (a === b) {
    return 0;
  }
  const lengthDiff = Math.abs(a.length - b.length);
  if (typeof threshold === "number" && lengthDiff > threshold) {
    return Infinity;
  }
  const matrix = newSparseMatrix(Infinity);
  matrix.set(0, -1, -1);
  for (let j = 0; j < b.length; ++j) {
    matrix.set((j + 1) * weights.insertion, -1, j);
  }
  for (let i = 0; i < a.length; ++i) {
    matrix.set((i + 1) * weights.deletion, i, -1);
  }
  let prevRowMinDistance = -Infinity;
  for (let i = 0; i < a.length; ++i) {
    let rowMinDistance = Infinity;
    for (let j = 0; j <= b.length - 1; ++j) {
      const cost = a[i] === b[j] ? 0 : 1;
      const distances = [
        // deletion
        matrix.get(i - 1, j) + weights.deletion,
        // insertion
        matrix.get(i, j - 1) + weights.insertion,
        // substitution
        matrix.get(i - 1, j - 1) + cost * weights.substitution
      ];
      if (a[i] === b[j - 1] && a[i - 1] === b[j]) {
        distances.push(matrix.get(i - 2, j - 2) + cost * weights.transposition);
      }
      const minDistance = Math.min(...distances);
      matrix.set(minDistance, i, j);
      if (minDistance < rowMinDistance) {
        rowMinDistance = minDistance;
      }
    }
    if (rowMinDistance > threshold) {
      if (prevRowMinDistance > threshold) {
        return Infinity;
      }
      prevRowMinDistance = rowMinDistance;
    } else {
      prevRowMinDistance = -Infinity;
    }
  }
  const distance = matrix.get(a.length - 1, b.length - 1);
  if (distance > threshold) {
    return Infinity;
  }
  return distance;
}
function compareAlternatives(a, b, target) {
  const cmp = a[1] - b[1];
  if (cmp !== 0) {
    return cmp;
  }
  const aStartsWith = a[0].startsWith(target);
  const bStartsWith = b[0].startsWith(target);
  if (aStartsWith && !bStartsWith) {
    return -1;
  } else if (!aStartsWith && bStartsWith) {
    return 1;
  }
  return a[0].localeCompare(b[0]);
}
function filterClosestAlternatives(target, alternatives, options) {
  const validAlternatives = alternatives.map((alt) => [alt, damerauLevenshtein(target, alt, options)]).filter(([, dist]) => dist <= options.threshold);
  const minDistance = Math.min(...validAlternatives.map(([, dist]) => dist));
  return validAlternatives.filter(([, dist]) => dist === minDistance).sort((a, b) => compareAlternatives(a, b, target)).map(([alt]) => alt);
}
var InternalError = class extends Error {
};
function formatException(exc) {
  if (exc instanceof Error) {
    return exc.stack ?? String(exc);
  }
  return String(exc);
}
function maximum(arr1, arr2) {
  const maxValues = [];
  const maxLength = Math.max(arr1.length, arr2.length);
  for (let i = 0; i < maxLength; ++i) {
    maxValues[i] = Math.max(arr1[i], arr2[i]);
  }
  return maxValues;
}
function formatRowsWithColumns(cells, separators) {
  if (cells.length === 0) {
    return [];
  }
  const startingLengths = Array(Math.max(...cells.map((cellRow) => cellRow.length))).fill(0, 0);
  const maxLengths = cells.reduce((acc, cellRow) => {
    const lengths = cellRow.map((cell) => cell.length);
    return maximum(acc, lengths);
  }, startingLengths);
  return cells.map((cellRow) => {
    const firstCell = (cellRow[0] ?? "").padEnd(maxLengths[0]);
    return cellRow.slice(1).reduce(
      (parts, str, i, arr) => {
        const paddedStr = arr.length === i + 1 ? str : str.padEnd(maxLengths[i + 1]);
        return [...parts, separators?.[i] ?? " ", paddedStr];
      },
      [firstCell]
    ).join("").trimEnd();
  });
}
function joinWithGrammar(parts, grammar) {
  if (parts.length <= 1) {
    return parts[0] ?? "";
  }
  if (parts.length === 2) {
    return parts.join(` ${grammar.conjunction} `);
  }
  let allButLast = parts.slice(0, parts.length - 1).join(", ");
  if (grammar.serialComma) {
    allButLast += ",";
  }
  return [allButLast, grammar.conjunction, parts[parts.length - 1]].join(" ");
}
function group(array2, callback) {
  return array2.reduce((groupings, item) => {
    const key2 = callback(item);
    const groupItems = groupings[key2] ?? [];
    groupItems.push(item);
    groupings[key2] = groupItems;
    return groupings;
  }, {});
}
function groupBy(array2, selector) {
  return group(array2, (item) => item[selector]);
}
async function allSettledOrElse(values) {
  const results2 = await Promise.allSettled(values);
  const grouped = groupBy(results2, "status");
  if (grouped.rejected && grouped.rejected.length > 0) {
    return { status: "rejected", reasons: grouped.rejected.map((result) => result.reason) };
  }
  return { status: "fulfilled", value: grouped.fulfilled?.map((result) => result.value) ?? [] };
}
var TRUTHY_VALUES = /* @__PURE__ */ new Set(["true", "t", "yes", "y", "on", "1", ""]);
var FALSY_VALUES = /* @__PURE__ */ new Set(["false", "f", "no", "n", "off", "0"]);
var looseBooleanParser = (input) => {
  const value2 = input.toLowerCase();
  if (TRUTHY_VALUES.has(value2)) {
    return true;
  }
  if (FALSY_VALUES.has(value2)) {
    return false;
  }
  throw new SyntaxError(`Cannot convert ${input} to a boolean`);
};
var numberParser = (input) => {
  const value2 = Number(input);
  if (Number.isNaN(value2)) {
    throw new SyntaxError(`Cannot convert ${input} to a number`);
  }
  return value2;
};
var ArgumentScannerError = class extends InternalError {
  _brand;
};
function formatMessageForArgumentScannerError(error, formatter) {
  const errorType = error.constructor.name;
  const formatError = formatter[errorType];
  if (formatError) {
    return formatError(error);
  }
  return error.message;
}
function resolveAllowedNegationForFlags(flags2) {
  return Object.fromEntries(
    Object.entries(flags2).map(([internalFlagName, flag]) => {
      return [internalFlagName, flag.kind === "boolean" && flag.withNegated !== false];
    })
  );
}
function resolveAliases(flags2, aliases, scannerCaseStyle) {
  return Object.fromEntries(
    Object.entries(aliases).map(([alias, internalFlagName_]) => {
      const internalFlagName = internalFlagName_;
      const flag = flags2[internalFlagName];
      if (!flag) {
        const externalFlagName = asExternal(internalFlagName, scannerCaseStyle);
        throw new FlagNotFoundError(externalFlagName, [], alias);
      }
      return [alias, [internalFlagName, flag]];
    })
  );
}
var FlagNotFoundError = class extends ArgumentScannerError {
  /**
   * Command line input that triggered this error.
   */
  input;
  /**
   * Set of proposed suggestions that are similar to the input.
   */
  corrections;
  /**
   * Set if error was caused indirectly by an alias.
   * This indicates that something is wrong with the command configuration itself.
   */
  aliasName;
  constructor(input, corrections, aliasName) {
    let message = `No flag registered for --${input}`;
    if (aliasName) {
      message += ` (aliased from -${aliasName})`;
    } else if (corrections.length > 0) {
      const formattedCorrections = joinWithGrammar(
        corrections.map((correction) => `--${correction}`),
        {
          kind: "conjunctive",
          conjunction: "or",
          serialComma: true
        }
      );
      message += `, did you mean ${formattedCorrections}?`;
    }
    super(message);
    this.input = input;
    this.corrections = corrections;
    this.aliasName = aliasName;
  }
};
var AliasNotFoundError = class extends ArgumentScannerError {
  /**
   * Command line input that triggered this error.
   */
  input;
  constructor(input) {
    super(`No alias registered for -${input}`);
    this.input = input;
  }
};
function getPlaceholder(param, index) {
  if (param.placeholder) {
    return param.placeholder;
  }
  return typeof index === "number" ? `arg${index}` : "args";
}
function asExternal(internal, scannerCaseStyle) {
  return scannerCaseStyle === "allow-kebab-for-camel" ? convertCamelCaseToKebabCase(internal) : internal;
}
var ArgumentParseError = class extends ArgumentScannerError {
  /**
   * External name of flag or placeholder for positional argument that was parsing this input.
   */
  externalFlagNameOrPlaceholder;
  /**
   * Command line input that triggered this error.
   */
  input;
  /**
   * Raw exception thrown from parse function.
   */
  exception;
  constructor(externalFlagNameOrPlaceholder, input, exception) {
    super(
      `Failed to parse "${input}" for ${externalFlagNameOrPlaceholder}: ${exception instanceof Error ? exception.message : String(exception)}`
    );
    this.externalFlagNameOrPlaceholder = externalFlagNameOrPlaceholder;
    this.input = input;
    this.exception = exception;
  }
};
function parseInput(externalFlagNameOrPlaceholder, parameter, input, context) {
  try {
    return parameter.parse.call(context, input);
  } catch (exc) {
    throw new ArgumentParseError(externalFlagNameOrPlaceholder, input, exc);
  }
}
var EnumValidationError = class extends ArgumentScannerError {
  /**
   * External name of flag that was parsing this input.
   */
  externalFlagName;
  /**
   * Command line input that triggered this error.
   */
  input;
  /**
   * All possible enum values.
   */
  values;
  constructor(externalFlagName, input, values, corrections) {
    let message = `Expected "${input}" to be one of (${values.join("|")})`;
    if (corrections.length > 0) {
      const formattedCorrections = joinWithGrammar(
        corrections.map((str) => `"${str}"`),
        {
          kind: "conjunctive",
          conjunction: "or",
          serialComma: true
        }
      );
      message += `, did you mean ${formattedCorrections}?`;
    }
    super(message);
    this.externalFlagName = externalFlagName;
    this.input = input;
    this.values = values;
  }
};
var UnsatisfiedFlagError = class extends ArgumentScannerError {
  /**
   * External name of flag that was active when this error was thrown.
   */
  externalFlagName;
  /**
   * External name of flag that interrupted the original flag.
   */
  nextFlagName;
  constructor(externalFlagName, nextFlagName) {
    let message = `Expected input for flag --${externalFlagName}`;
    if (nextFlagName) {
      message += ` but encountered --${nextFlagName} instead`;
    }
    super(message);
    this.externalFlagName = externalFlagName;
    this.nextFlagName = nextFlagName;
  }
};
var UnexpectedPositionalError = class extends ArgumentScannerError {
  /**
   * Expected (maximum) count of positional arguments.
   */
  expectedCount;
  /**
   * Command line input that triggered this error.
   */
  input;
  constructor(expectedCount, input) {
    super(`Too many arguments, expected ${expectedCount} but encountered "${input}"`);
    this.expectedCount = expectedCount;
    this.input = input;
  }
};
var UnsatisfiedPositionalError = class extends ArgumentScannerError {
  /**
   * Placeholder for positional argument that was active when this error was thrown.
   */
  placeholder;
  /**
   * If specified, indicates the minimum number of arguments that are expected and the last argument count.
   */
  limit;
  constructor(placeholder, limit) {
    let message;
    if (limit) {
      message = `Expected at least ${limit[0]} argument(s) for ${placeholder}`;
      if (limit[1] === 0) {
        message += " but found none";
      } else {
        message += ` but only found ${limit[1]}`;
      }
    } else {
      message = `Expected argument for ${placeholder}`;
    }
    super(message);
    this.placeholder = placeholder;
    this.limit = limit;
  }
};
function undoNegation(flagName) {
  if (flagName.startsWith("no") && flagName.length > 2) {
    if (flagName[2] === "-") {
      return flagName.slice(4);
    }
    const firstChar = flagName[2];
    const firstUpper = firstChar.toUpperCase();
    if (firstChar !== firstUpper) {
      return;
    }
    const firstLower = firstChar.toLowerCase();
    return firstLower + flagName.slice(3);
  }
}
function findInternalFlagMatch(externalFlagName, flags2, allowsNegation, config) {
  const internalFlagName = externalFlagName;
  let flag = flags2[internalFlagName];
  let foundFlagWithNegatedFalse;
  let foundFlagWithNegatedFalseFromKebabConversion = false;
  if (!flag) {
    const internalWithoutNegation = undoNegation(internalFlagName);
    if (internalWithoutNegation) {
      flag = flags2[internalWithoutNegation];
      if (flag) {
        if (allowsNegation[internalWithoutNegation]) {
          return [internalWithoutNegation, flag, true];
        } else {
          foundFlagWithNegatedFalse = internalWithoutNegation;
          flag = void 0;
        }
      }
    }
  }
  const camelCaseFlagName = convertKebabCaseToCamelCase(externalFlagName);
  if (config.caseStyle === "allow-kebab-for-camel" && !flag) {
    flag = flags2[camelCaseFlagName];
    if (flag) {
      return [camelCaseFlagName, flag];
    }
    const camelCaseWithoutNegation = undoNegation(camelCaseFlagName);
    if (camelCaseWithoutNegation) {
      flag = flags2[camelCaseWithoutNegation];
      if (flag) {
        if (allowsNegation[camelCaseWithoutNegation]) {
          return [camelCaseWithoutNegation, flag, true];
        } else {
          foundFlagWithNegatedFalse = camelCaseWithoutNegation;
          foundFlagWithNegatedFalseFromKebabConversion = true;
          flag = void 0;
        }
      }
    }
  }
  if (!flag) {
    if (foundFlagWithNegatedFalse) {
      let correction = foundFlagWithNegatedFalse;
      if (foundFlagWithNegatedFalseFromKebabConversion && externalFlagName.includes("-")) {
        correction = convertCamelCaseToKebabCase(foundFlagWithNegatedFalse);
      }
      throw new FlagNotFoundError(externalFlagName, [correction]);
    }
    if (camelCaseFlagName in flags2) {
      throw new FlagNotFoundError(externalFlagName, [camelCaseFlagName]);
    }
    const kebabCaseFlagName = convertCamelCaseToKebabCase(externalFlagName);
    if (kebabCaseFlagName in flags2) {
      throw new FlagNotFoundError(externalFlagName, [kebabCaseFlagName]);
    }
    const corrections = filterClosestAlternatives(internalFlagName, Object.keys(flags2), config.distanceOptions);
    throw new FlagNotFoundError(externalFlagName, corrections);
  }
  return [internalFlagName, flag];
}
function isNiladic(namedFlagWithNegation) {
  if (namedFlagWithNegation[1].kind === "boolean" || namedFlagWithNegation[1].kind === "counter") {
    return true;
  }
  return false;
}
var FLAG_SHORTHAND_PATTERN = /^-([a-z]+)$/i;
var FLAG_NAME_PATTERN = /^--([a-z][a-z-.\d_]+)$/i;
function findFlagsByArgument(arg, flags2, allowsNegation, resolvedAliases, config) {
  const shorthandMatch = FLAG_SHORTHAND_PATTERN.exec(arg);
  if (shorthandMatch) {
    const batch = shorthandMatch[1];
    return Array.from(batch).map((alias) => {
      const aliasName = alias;
      const namedFlag = resolvedAliases[aliasName];
      if (!namedFlag) {
        throw new AliasNotFoundError(aliasName);
      }
      return namedFlag;
    });
  }
  const flagNameMatch = FLAG_NAME_PATTERN.exec(arg);
  if (flagNameMatch) {
    const externalFlagName = flagNameMatch[1];
    return [findInternalFlagMatch(externalFlagName, flags2, allowsNegation, config)];
  }
  return [];
}
var FLAG_NAME_VALUE_PATTERN = /^--([a-z][a-z-.\d_]+)=(.+)$/i;
var ALIAS_VALUE_PATTERN = /^-([a-z])=(.+)$/i;
var InvalidNegatedFlagSyntaxError = class extends ArgumentScannerError {
  /**
   * External name of flag that was active when this error was thrown.
   */
  externalFlagName;
  /**
   * Input text equivalent to right hand side of input
   */
  valueText;
  constructor(externalFlagName, valueText) {
    super(`Cannot negate flag --${externalFlagName} and pass "${valueText}" as value`);
    this.externalFlagName = externalFlagName;
    this.valueText = valueText;
  }
};
function findFlagByArgumentWithInput(arg, flags2, allowsNegation, resolvedAliases, config) {
  const flagsNameMatch = FLAG_NAME_VALUE_PATTERN.exec(arg);
  if (flagsNameMatch) {
    const externalFlagName = flagsNameMatch[1];
    const namedFlag = findInternalFlagMatch(externalFlagName, flags2, allowsNegation, config);
    const valueText = flagsNameMatch[2];
    if (namedFlag[2]) {
      throw new InvalidNegatedFlagSyntaxError(externalFlagName, valueText);
    }
    return [namedFlag, valueText];
  }
  const aliasValueMatch = ALIAS_VALUE_PATTERN.exec(arg);
  if (aliasValueMatch) {
    const aliasName = aliasValueMatch[1];
    const namedFlag = resolvedAliases[aliasName];
    if (!namedFlag) {
      throw new AliasNotFoundError(aliasName);
    }
    const valueText = aliasValueMatch[2];
    return [namedFlag, valueText];
  }
}
async function parseInputsForFlag(externalFlagName, flag, inputs, config, context) {
  if (!inputs) {
    if ("default" in flag && typeof flag.default !== "undefined") {
      if (flag.kind === "boolean") {
        return flag.default;
      }
      if (flag.kind === "enum") {
        if ("variadic" in flag && flag.variadic && Array.isArray(flag.default)) {
          const defaultArray = flag.default;
          for (const value2 of defaultArray) {
            if (!flag.values.includes(value2)) {
              const corrections = filterClosestAlternatives(value2, flag.values, config.distanceOptions);
              throw new EnumValidationError(externalFlagName, value2, flag.values, corrections);
            }
          }
          return flag.default;
        }
        return flag.default;
      }
      if ("variadic" in flag && flag.variadic && Array.isArray(flag.default)) {
        const defaultArray = flag.default;
        return Promise.all(defaultArray.map((input2) => parseInput(externalFlagName, flag, input2, context)));
      }
      return parseInput(externalFlagName, flag, flag.default, context);
    }
    if (flag.optional) {
      return;
    }
    if (flag.kind === "boolean") {
      return false;
    } else if (flag.kind === "counter") {
      return 0;
    }
    throw new UnsatisfiedFlagError(externalFlagName);
  }
  if (flag.kind === "counter") {
    return inputs.reduce((total, input2) => {
      try {
        return total + numberParser.call(context, input2);
      } catch (exc) {
        throw new ArgumentParseError(externalFlagName, input2, exc);
      }
    }, 0);
  }
  if ("variadic" in flag && flag.variadic) {
    if (flag.kind === "enum") {
      for (const input2 of inputs) {
        if (!flag.values.includes(input2)) {
          const corrections = filterClosestAlternatives(input2, flag.values, config.distanceOptions);
          throw new EnumValidationError(externalFlagName, input2, flag.values, corrections);
        }
      }
      return inputs;
    }
    return Promise.all(inputs.map((input2) => parseInput(externalFlagName, flag, input2, context)));
  }
  const input = inputs[0];
  if (flag.kind === "boolean") {
    try {
      return looseBooleanParser.call(context, input);
    } catch (exc) {
      throw new ArgumentParseError(externalFlagName, input, exc);
    }
  }
  if (flag.kind === "enum") {
    if (!flag.values.includes(input)) {
      const corrections = filterClosestAlternatives(input, flag.values, config.distanceOptions);
      throw new EnumValidationError(externalFlagName, input, flag.values, corrections);
    }
    return input;
  }
  return parseInput(externalFlagName, flag, input, context);
}
var UnexpectedFlagError = class extends ArgumentScannerError {
  /**
   * External name of flag that was parsing this input.
   */
  externalFlagName;
  /**
   * Command line input that was previously encountered by this flag.
   */
  previousInput;
  /**
   * Command line input that triggered this error.
   */
  input;
  constructor(externalFlagName, previousInput, input) {
    super(`Too many arguments for --${externalFlagName}, encountered "${input}" after "${previousInput}"`);
    this.externalFlagName = externalFlagName;
    this.previousInput = previousInput;
    this.input = input;
  }
};
function isVariadicFlag(flag) {
  if (flag.kind === "counter") {
    return true;
  }
  if ("variadic" in flag) {
    return Boolean(flag.variadic);
  }
  return false;
}
function storeInput(flagInputs, scannerCaseStyle, [internalFlagName, flag], input) {
  const inputs = flagInputs.get(internalFlagName) ?? [];
  if (inputs.length > 0 && !isVariadicFlag(flag)) {
    const externalFlagName = asExternal(internalFlagName, scannerCaseStyle);
    throw new UnexpectedFlagError(externalFlagName, inputs[0], input);
  }
  if ("variadic" in flag && typeof flag.variadic === "string") {
    const multipleInputs = input.split(flag.variadic);
    flagInputs.set(internalFlagName, [...inputs, ...multipleInputs]);
  } else {
    flagInputs.set(internalFlagName, [...inputs, input]);
  }
}
function isFlagSatisfiedByInputs(flags2, flagInputs, key2) {
  const inputs = flagInputs.get(key2);
  if (inputs) {
    const flag = flags2[key2];
    if (isVariadicFlag(flag)) {
      return false;
    }
    return true;
  }
  return false;
}
function buildArgumentScanner(parameters, config) {
  const { flags: flags2 = {}, aliases = {}, positional: positional2 = { kind: "tuple", parameters: [] } } = parameters;
  const allowsNegation = resolveAllowedNegationForFlags(flags2);
  const resolvedAliases = resolveAliases(flags2, aliases, config.caseStyle);
  const positionalInputs = [];
  const flagInputs = /* @__PURE__ */ new Map();
  let positionalIndex = 0;
  let activeFlag;
  let treatInputsAsArguments = false;
  return {
    next: (input) => {
      if (!treatInputsAsArguments && config.allowArgumentEscapeSequence && input === "--") {
        if (activeFlag) {
          if (activeFlag[1].kind === "parsed" && activeFlag[1].inferEmpty) {
            storeInput(flagInputs, config.caseStyle, activeFlag, "");
            activeFlag = void 0;
          } else {
            const externalFlagName = asExternal(activeFlag[0], config.caseStyle);
            throw new UnsatisfiedFlagError(externalFlagName);
          }
        }
        treatInputsAsArguments = true;
        return;
      }
      if (!treatInputsAsArguments) {
        const flagInput = findFlagByArgumentWithInput(input, flags2, allowsNegation, resolvedAliases, config);
        if (flagInput) {
          if (activeFlag) {
            if (activeFlag[1].kind === "parsed" && activeFlag[1].inferEmpty) {
              storeInput(flagInputs, config.caseStyle, activeFlag, "");
              activeFlag = void 0;
            } else {
              const externalFlagName = asExternal(activeFlag[0], config.caseStyle);
              const nextExternalFlagName = asExternal(flagInput[0][0], config.caseStyle);
              throw new UnsatisfiedFlagError(externalFlagName, nextExternalFlagName);
            }
          }
          storeInput(flagInputs, config.caseStyle, ...flagInput);
          return;
        }
        const nextFlags = findFlagsByArgument(input, flags2, allowsNegation, resolvedAliases, config);
        if (nextFlags.length > 0) {
          if (activeFlag) {
            if (activeFlag[1].kind === "parsed" && activeFlag[1].inferEmpty) {
              storeInput(flagInputs, config.caseStyle, activeFlag, "");
              activeFlag = void 0;
            } else {
              const externalFlagName = asExternal(activeFlag[0], config.caseStyle);
              const nextFlagName = asExternal(nextFlags[0][0], config.caseStyle);
              throw new UnsatisfiedFlagError(externalFlagName, nextFlagName);
            }
          }
          if (nextFlags.every(isNiladic)) {
            for (const nextFlag of nextFlags) {
              if (nextFlag[1].kind === "boolean") {
                storeInput(flagInputs, config.caseStyle, nextFlag, nextFlag[2] ? "false" : "true");
              } else {
                storeInput(flagInputs, config.caseStyle, nextFlag, "1");
              }
            }
          } else if (nextFlags.length > 1) {
            const nextFlagExpectingArg = nextFlags.find((nextFlag) => !isNiladic(nextFlag));
            const externalFlagName = asExternal(nextFlagExpectingArg[0], config.caseStyle);
            throw new UnsatisfiedFlagError(externalFlagName);
          } else {
            activeFlag = nextFlags[0];
          }
          return;
        }
      }
      if (activeFlag) {
        storeInput(flagInputs, config.caseStyle, activeFlag, input);
        activeFlag = void 0;
      } else {
        if (positional2.kind === "tuple") {
          if (positionalIndex >= positional2.parameters.length) {
            throw new UnexpectedPositionalError(positional2.parameters.length, input);
          }
        } else {
          if (typeof positional2.maximum === "number" && positionalIndex >= positional2.maximum) {
            throw new UnexpectedPositionalError(positional2.maximum, input);
          }
        }
        positionalInputs[positionalIndex] = input;
        ++positionalIndex;
      }
    },
    parseArguments: async (context) => {
      const errors = [];
      let positionalValues_p;
      if (positional2.kind === "array") {
        if (typeof positional2.minimum === "number" && positionalIndex < positional2.minimum) {
          errors.push(
            new UnsatisfiedPositionalError(getPlaceholder(positional2.parameter), [
              positional2.minimum,
              positionalIndex
            ])
          );
        }
        positionalValues_p = allSettledOrElse(
          positionalInputs.map(async (input, i) => {
            const placeholder = getPlaceholder(positional2.parameter, i + 1);
            return parseInput(placeholder, positional2.parameter, input, context);
          })
        );
      } else {
        positionalValues_p = allSettledOrElse(
          positional2.parameters.map(async (param, i) => {
            const placeholder = getPlaceholder(param, i + 1);
            const input = positionalInputs[i];
            if (typeof input !== "string") {
              if (typeof param.default === "string") {
                return parseInput(placeholder, param, param.default, context);
              }
              if (param.optional) {
                return;
              }
              throw new UnsatisfiedPositionalError(placeholder);
            }
            return parseInput(placeholder, param, input, context);
          })
        );
      }
      if (activeFlag && activeFlag[1].kind === "parsed" && activeFlag[1].inferEmpty) {
        storeInput(flagInputs, config.caseStyle, activeFlag, "");
        activeFlag = void 0;
      }
      const flagEntries_p = allSettledOrElse(
        Object.entries(flags2).map(async (entry) => {
          const [internalFlagName, flag] = entry;
          const externalFlagName = asExternal(internalFlagName, config.caseStyle);
          if (activeFlag && activeFlag[0] === internalFlagName) {
            throw new UnsatisfiedFlagError(externalFlagName);
          }
          const inputs = flagInputs.get(internalFlagName);
          const value2 = await parseInputsForFlag(externalFlagName, flag, inputs, config, context);
          return [internalFlagName, value2];
        })
      );
      const [positionalValuesResult, flagEntriesResult] = await Promise.all([positionalValues_p, flagEntries_p]);
      if (positionalValuesResult.status === "rejected") {
        for (const reason of positionalValuesResult.reasons) {
          errors.push(reason);
        }
      }
      if (flagEntriesResult.status === "rejected") {
        for (const reason of flagEntriesResult.reasons) {
          errors.push(reason);
        }
      }
      if (errors.length > 0) {
        return { success: false, errors };
      }
      if (positionalValuesResult.status === "rejected") {
        throw new InternalError("Unknown failure while scanning positional arguments");
      }
      if (flagEntriesResult.status === "rejected") {
        throw new InternalError("Unknown failure while scanning flag arguments");
      }
      const parsedFlags = Object.fromEntries(flagEntriesResult.value);
      return { success: true, arguments: [parsedFlags, ...positionalValuesResult.value] };
    },
    proposeCompletions: async ({ partial, completionConfig, text: text2, context }) => {
      if (activeFlag) {
        return proposeFlagCompletionsForPartialInput(activeFlag[1], context, partial);
      }
      const completions = [];
      if (!treatInputsAsArguments) {
        const shorthandMatch = FLAG_SHORTHAND_PATTERN.exec(partial);
        if (completionConfig.includeAliases) {
          if (partial === "" || partial === "-") {
            const incompleteAliases = Object.entries(aliases).filter(
              (entry) => !isFlagSatisfiedByInputs(flags2, flagInputs, entry[1])
            );
            for (const [alias] of incompleteAliases) {
              const flag = resolvedAliases[alias];
              if (flag) {
                completions.push({
                  kind: "argument:flag",
                  completion: `-${alias}`,
                  brief: flag[1].brief
                });
              }
            }
          } else if (shorthandMatch) {
            const partialAliases = Array.from(shorthandMatch[1]);
            const flagInputsIncludingPartial = new Map(flagInputs);
            for (const alias of partialAliases) {
              const namedFlag = resolvedAliases[alias];
              if (!namedFlag) {
                throw new AliasNotFoundError(alias);
              }
              storeInput(
                flagInputsIncludingPartial,
                config.caseStyle,
                namedFlag,
                namedFlag[1].kind === "boolean" ? "true" : "1"
              );
            }
            const lastAlias = partialAliases[partialAliases.length - 1];
            if (lastAlias) {
              const namedFlag = resolvedAliases[lastAlias];
              if (namedFlag) {
                completions.push({
                  kind: "argument:flag",
                  completion: partial,
                  brief: namedFlag[1].brief
                });
              }
            }
            const incompleteAliases = Object.entries(aliases).filter(
              (entry) => !isFlagSatisfiedByInputs(
                flags2,
                flagInputsIncludingPartial,
                entry[1]
              )
            );
            for (const [alias] of incompleteAliases) {
              const flag = resolvedAliases[alias];
              if (flag) {
                completions.push({
                  kind: "argument:flag",
                  completion: `${partial}${alias}`,
                  brief: flag[1].brief
                });
              }
            }
          }
        }
        if (partial === "" || partial === "-" || partial.startsWith("--")) {
          if (config.allowArgumentEscapeSequence) {
            completions.push({
              kind: "argument:flag",
              completion: "--",
              brief: text2.briefs.argumentEscapeSequence
            });
          }
          let incompleteFlags = Object.entries(flags2).filter(
            ([flagName]) => !isFlagSatisfiedByInputs(flags2, flagInputs, flagName)
          );
          if (config.caseStyle === "allow-kebab-for-camel") {
            incompleteFlags = incompleteFlags.map(([flagName, param]) => {
              return [convertCamelCaseToKebabCase(flagName), param];
            });
          }
          const possibleFlags = incompleteFlags.map(([flagName, param]) => [`--${flagName}`, param]).filter(([flagName]) => flagName.startsWith(partial));
          completions.push(
            ...possibleFlags.map(([name, param]) => {
              return {
                kind: "argument:flag",
                completion: name,
                brief: param.brief
              };
            })
          );
        }
      }
      if (positional2.kind === "array") {
        if (positional2.parameter.proposeCompletions) {
          if (typeof positional2.maximum !== "number" || positionalIndex < positional2.maximum) {
            const positionalCompletions = await positional2.parameter.proposeCompletions.call(
              context,
              partial
            );
            completions.push(
              ...positionalCompletions.map((value2) => {
                return {
                  kind: "argument:value",
                  completion: value2,
                  brief: positional2.parameter.brief
                };
              })
            );
          }
        }
      } else {
        const nextPositional = positional2.parameters[positionalIndex];
        if (nextPositional?.proposeCompletions) {
          const positionalCompletions = await nextPositional.proposeCompletions.call(context, partial);
          completions.push(
            ...positionalCompletions.map((value2) => {
              return {
                kind: "argument:value",
                completion: value2,
                brief: nextPositional.brief
              };
            })
          );
        }
      }
      return completions.filter(({ completion }) => completion.startsWith(partial));
    }
  };
}
async function proposeFlagCompletionsForPartialInput(flag, context, partial) {
  if (typeof flag.variadic === "string") {
    if (partial.endsWith(flag.variadic)) {
      return proposeFlagCompletionsForPartialInput(flag, context, "");
    }
  }
  let values;
  if (flag.kind === "enum") {
    values = flag.values;
  } else if (flag.proposeCompletions) {
    values = await flag.proposeCompletions.call(context, partial);
  } else {
    values = [];
  }
  return values.map((value2) => {
    return {
      kind: "argument:value",
      completion: value2,
      brief: flag.brief
    };
  }).filter(({ completion }) => completion.startsWith(partial));
}
function listAllRouteNamesAndAliasesForScan(routeMap, scannerCaseStyle, config) {
  const displayCaseStyle = scannerCaseStyle === "allow-kebab-for-camel" ? "convert-camel-to-kebab" : scannerCaseStyle;
  let entries = routeMap.getAllEntries();
  if (!config.includeHiddenRoutes) {
    entries = entries.filter((entry) => !entry.hidden);
  }
  return entries.flatMap((entry) => {
    const routeName = entry.name[displayCaseStyle];
    if (config.includeAliases) {
      return [routeName, ...entry.aliases];
    }
    return [routeName];
  });
}
async function runCommand({ loader, parameters }, {
  context,
  inputs,
  scannerConfig,
  errorFormatting,
  determineExitCode,
  ansiColorByStream
}) {
  let parsedArguments;
  try {
    const scanner = buildArgumentScanner(parameters, scannerConfig);
    for (const input of inputs) {
      scanner.next(input);
    }
    const result = await scanner.parseArguments(context);
    if (result.success) {
      parsedArguments = result.arguments;
    } else {
      for (const error of result.errors) {
        const errorMessage = errorFormatting.exceptionWhileParsingArguments(error, ansiColorByStream.stderr);
        context.process.stderr.write(
          ansiColorByStream.stderr ? `\x1B[1m\x1B[31m${errorMessage}\x1B[39m\x1B[22m
` : `${errorMessage}
`
        );
      }
      return ExitCode.InvalidArgument;
    }
  } catch (exc) {
    const errorMessage = errorFormatting.exceptionWhileParsingArguments(exc, ansiColorByStream.stderr);
    context.process.stderr.write(
      ansiColorByStream.stderr ? `\x1B[1m\x1B[31m${errorMessage}\x1B[39m\x1B[22m
` : `${errorMessage}
`
    );
    return ExitCode.InvalidArgument;
  }
  let commandFunction;
  try {
    const loaded = await loader();
    if (typeof loaded === "function") {
      commandFunction = loaded;
    } else {
      commandFunction = loaded.default;
    }
  } catch (exc) {
    const errorMessage = errorFormatting.exceptionWhileLoadingCommandFunction(exc, ansiColorByStream.stderr);
    context.process.stderr.write(
      ansiColorByStream.stderr ? `\x1B[1m\x1B[31m${errorMessage}\x1B[39m\x1B[22m
` : `${errorMessage}
`
    );
    return ExitCode.CommandLoadError;
  }
  try {
    const result = await commandFunction.call(context, ...parsedArguments);
    if (result instanceof Error) {
      const errorMessage = errorFormatting.commandErrorResult(result, ansiColorByStream.stderr);
      context.process.stderr.write(
        ansiColorByStream.stderr ? `\x1B[1m\x1B[31m${errorMessage}\x1B[39m\x1B[22m
` : `${errorMessage}
`
      );
      if (determineExitCode) {
        return determineExitCode(result);
      }
      return ExitCode.CommandRunError;
    }
  } catch (exc) {
    const errorMessage = errorFormatting.exceptionWhileRunningCommand(exc, ansiColorByStream.stderr);
    context.process.stderr.write(
      ansiColorByStream.stderr ? `\x1B[1m\x1B[31m${errorMessage}\x1B[39m\x1B[22m
` : `${errorMessage}
`
    );
    if (determineExitCode) {
      return determineExitCode(exc);
    }
    return ExitCode.CommandRunError;
  }
  return ExitCode.Success;
}
var RouteMapSymbol = /* @__PURE__ */ Symbol("RouteMap");
var CommandSymbol = /* @__PURE__ */ Symbol("Command");
function buildRouteScanner(root2, config, startingPrefix, additionalFlags) {
  const prefix = [...startingPrefix];
  const unprocessedInputs = [];
  const flags2 = {};
  for (const additionalFlag of additionalFlags) {
    flags2[additionalFlag.name] = additionalFlag;
  }
  const aliases = {};
  for (const additionalFlag of additionalFlags) {
    if (additionalFlag.aliases) {
      for (const alias of additionalFlag.aliases) {
        aliases[alias] = additionalFlag.name;
      }
    }
  }
  const resolvedAliases = resolveAliases(flags2, aliases, config.caseStyle);
  let activeFlag;
  let parent;
  let current = root2;
  let target;
  let treatInputsAsArguments = false;
  return {
    next: (input) => {
      if (!treatInputsAsArguments && config.allowArgumentEscapeSequence && input === "--") {
        treatInputsAsArguments = true;
        unprocessedInputs.push(input);
        return;
      }
      if (!treatInputsAsArguments && !activeFlag) {
        try {
          const nextFlags = findFlagsByArgument(input, flags2, {}, resolvedAliases, config);
          for (const currentFlag of nextFlags) {
            if (!currentFlag[1].global && current !== root2) {
              continue;
            }
            activeFlag = currentFlag[1];
            target = current;
            return;
          }
        } catch {
        }
      }
      if (target || treatInputsAsArguments) {
        unprocessedInputs.push(input);
        return;
      }
      if (current.kind === CommandSymbol) {
        target = current;
        unprocessedInputs.push(input);
        return;
      }
      const camelCaseRouteName = convertKebabCaseToCamelCase(input);
      let internalRouteName = input;
      let next = current.getRoutingTargetForInput(internalRouteName);
      if (config.caseStyle === "allow-kebab-for-camel" && !next) {
        next = current.getRoutingTargetForInput(camelCaseRouteName);
        if (next) {
          internalRouteName = camelCaseRouteName;
        }
      }
      if (!next) {
        const defaultCommand = current.getDefaultCommand();
        unprocessedInputs.push(input);
        if (defaultCommand) {
          parent = [current, ""];
          current = defaultCommand;
          return;
        }
        return { input, routeMap: current };
      }
      parent = [current, input];
      current = next;
      prefix.push(input);
    },
    finish: () => {
      target = target ?? current;
      if (target.kind === RouteMapSymbol && !activeFlag) {
        const defaultCommand = target.getDefaultCommand();
        if (defaultCommand) {
          parent = [target, ""];
          target = defaultCommand;
        }
      }
      const aliases2 = parent ? parent[0].getOtherAliasesForInput(parent[1], config.caseStyle) : { original: [], "convert-camel-to-kebab": [] };
      return {
        target,
        unprocessedInputs,
        prefix,
        aliases: aliases2,
        activeFlag
      };
    }
  };
}
function checkEnvironmentVariable(process2, varName) {
  const value2 = process2.env?.[varName];
  return typeof value2 === "string" && looseBooleanParser(value2);
}
var text_en = {
  headers: {
    usage: "USAGE",
    aliases: "ALIASES",
    commands: "COMMANDS",
    flags: "FLAGS",
    arguments: "ARGUMENTS"
  },
  keywords: {
    default: "default =",
    separator: "separator ="
  },
  briefs: {
    help: "Print help information and exit",
    helpAll: "Print help information (including hidden commands/flags) and exit",
    version: "Print version information and exit",
    argumentEscapeSequence: "All subsequent inputs should be interpreted as arguments"
  },
  noCommandRegisteredForInput({ input, corrections }) {
    const errorMessage = `No command registered for \`${input}\``;
    if (corrections.length > 0) {
      const formattedCorrections = joinWithGrammar(corrections, {
        kind: "conjunctive",
        conjunction: "or",
        serialComma: true
      });
      return `${errorMessage}, did you mean ${formattedCorrections}?`;
    } else {
      return errorMessage;
    }
  },
  noTextAvailableForLocale({ requestedLocale, defaultLocale }) {
    return `Application does not support "${requestedLocale}" locale, defaulting to "${defaultLocale}"`;
  },
  exceptionWhileParsingArguments(exc) {
    if (exc instanceof ArgumentScannerError) {
      return formatMessageForArgumentScannerError(exc, {});
    }
    return `Unable to parse arguments, ${(this.formatException ?? formatException)(exc)}`;
  },
  exceptionWhileLoadingCommandFunction(exc) {
    return `Unable to load command function, ${(this.formatException ?? formatException)(exc)}`;
  },
  exceptionWhileLoadingCommandContext(exc) {
    return `Unable to load command context, ${(this.formatException ?? formatException)(exc)}`;
  },
  exceptionWhileRunningCommand(exc) {
    return `Command failed, ${(this.formatException ?? formatException)(exc)}`;
  },
  exceptionWhileRunningIntegrationHook({ exception, hook, integration }) {
    return `Unexpected exception thrown by '${integration}' integration during '${hook}' hook.
${(this.formatException ?? formatException)(exception)}`;
  },
  exceptionWhileRunningIntegrationFlag({ exception, integration }) {
    return `Unexpected exception thrown by "--${integration}" flag from the '${integration}' integration.
${(this.formatException ?? formatException)(exception)}`;
  },
  commandErrorResult(err) {
    return err.message;
  },
  currentVersionIsNotLatest({ currentVersion, latestVersion, upgradeCommand }) {
    if (upgradeCommand) {
      return `Latest available version is ${latestVersion} (currently running ${currentVersion}), upgrade with "${upgradeCommand}"`;
    }
    return `Latest available version is ${latestVersion} (currently running ${currentVersion})`;
  }
};
function defaultTextLoader(locale) {
  if (locale.startsWith("en")) {
    return text_en;
  }
}
function shouldUseAnsiColor(process2, stream, config) {
  return !config.disableAnsiColor && !checkEnvironmentVariable(process2, "STRICLI_NO_COLOR") && (stream.getColorDepth?.(process2.env) ?? 1) >= 4;
}
function shouldUseAnsiColorForStreams(process2, config) {
  return {
    stdout: shouldUseAnsiColor(process2, process2.stdout, config),
    stderr: shouldUseAnsiColor(process2, process2.stderr, config)
  };
}
function validateCaseStyleCompatibility(scan2, display) {
  if (scan2 === "original" && display === "convert-camel-to-kebab") {
    throw new Error("Cannot convert route and flag names on display (convert-camel-to-kebab) but scan as original");
  }
}
function help({
  alias = "h",
  includeHidden = false,
  formatting,
  ...config
}) {
  return {
    validate(_root, config2) {
      validateCaseStyleCompatibility(config2.scanner.caseStyle, formatting.caseStyle);
    },
    flag: {
      ...config,
      global: true,
      aliases: alias === false ? [] : [alias],
      async run(app, { text: text2, ansiColorByStream, result, additionalFlags }) {
        this.process.stdout.write(
          result.target.formatHelp({
            prefix: result.prefix,
            additionalFlags,
            includeArgumentEscapeSequenceFlag: app.config.scanner.allowArgumentEscapeSequence,
            includeHidden,
            config: formatting,
            aliases: result.aliases[formatting.caseStyle],
            text: text2,
            ansiColor: ansiColorByStream.stdout
          })
        );
      }
    }
  };
}
function version({
  info,
  alias = "v",
  hook = "app:start",
  ...config
}) {
  let versionCheck;
  if (info.getLatestVersion) {
    const getLatestVersion = info.getLatestVersion;
    versionCheck = async function({ text: text2, ansiColorByStream }) {
      if (checkEnvironmentVariable(this.process, "STRICLI_SKIP_VERSION_CHECK")) {
        return;
      }
      let currentVersion;
      if ("currentVersion" in info) {
        currentVersion = info.currentVersion;
      } else {
        currentVersion = await info.getCurrentVersion.call(this);
      }
      const latestVersion = await getLatestVersion.call(this, currentVersion);
      if (latestVersion && currentVersion !== latestVersion) {
        const warningMessage = text2.currentVersionIsNotLatest({
          currentVersion,
          latestVersion,
          upgradeCommand: info.upgradeCommand,
          ansiColor: ansiColorByStream.stderr
        });
        this.process.stderr.write(
          ansiColorByStream.stderr ? `\x1B[1m\x1B[33m${warningMessage}\x1B[39m\x1B[22m
` : `${warningMessage}
`
        );
      }
    };
  }
  return {
    hooks: versionCheck ? { [hook]: versionCheck } : {},
    flag: {
      ...config,
      defaultForRouteMap: false,
      global: false,
      aliases: alias === false ? [] : [alias],
      async run() {
        let currentVersion;
        if ("currentVersion" in info) {
          currentVersion = info.currentVersion;
        } else {
          currentVersion = await info.getCurrentVersion.call(this);
        }
        this.process.stdout.write(currentVersion + "\n");
      }
    }
  };
}
async function runHook(integrations, hookName, context, args) {
  for (const [name, integration] of Object.entries(integrations)) {
    const hook = integration.hooks?.[hookName];
    if (hook) {
      try {
        await hook.call(context, args);
      } catch (exc) {
        const errorMessage = args.text.exceptionWhileRunningIntegrationHook({
          exception: exc,
          hook: hookName,
          integration: name,
          ansiColor: args.ansiColorByStream.stderr
        });
        context.process.stderr.write(
          args.ansiColorByStream.stderr ? `\x1B[1m\x1B[31m${errorMessage}\x1B[39m\x1B[22m
` : `${errorMessage}
`
        );
        return ExitCode.IntegrationError;
      }
    }
  }
}
function checkIntegrationsForCollisions(integrations, caseStyle) {
  let routeMapDefault;
  const flagNames = new Set(Object.keys(integrations));
  const aliases = /* @__PURE__ */ new Map();
  for (const [name, integration] of Object.entries(integrations)) {
    if (caseStyle === "allow-kebab-for-camel") {
      const camelCase = convertKebabCaseToCamelCase(name);
      if (camelCase !== name && flagNames.has(camelCase)) {
        throw new InternalError(
          `Multiple integrations are trying to use the same flag name (with 'allow-kebab-for-camel'): '${name}' and '${camelCase}'`
        );
      }
    }
    if (integration.flag) {
      if (integration.flag.defaultForRouteMap) {
        if (routeMapDefault) {
          throw new InternalError(
            `Multiple integrations provide a default flag for route maps: '${routeMapDefault}' and '${name}'`
          );
        }
        routeMapDefault = name;
      }
      for (const alias of integration.flag.aliases ?? []) {
        const flagForAlias = aliases.get(alias);
        if (flagForAlias) {
          throw new InternalError(
            `Multiple integrations are trying to use the same flag alias "-${alias}": '${flagForAlias}' and '${name}'`
          );
        }
        aliases.set(alias, name);
      }
    }
  }
}
function checkIntegrationsForFlagNameConflicts(root2, additionalFlags, caseStyle) {
  function checkForConflicts(target, prefix) {
    if (target.kind === CommandSymbol) {
      const relevantFlags = root2 === target ? additionalFlags : additionalFlags.filter(({ global }) => global);
      for (const { name, aliases } of relevantFlags) {
        if (target.usesFlag(name, caseStyle)) {
          throw new InternalError(
            `'${name}' integration provides a flag that would override: "${[...prefix, `--${name}`].join(" ")}"`
          );
        }
        for (const alias of aliases ?? []) {
          if (target.usesFlag(alias, caseStyle)) {
            throw new InternalError(
              `'${name}' integration provides a flag with an alias that would override: "${[...prefix, `-${alias}`].join(" ")}"`
            );
          }
        }
      }
    } else {
      for (const entry of target.getAllEntries()) {
        checkForConflicts(entry.target, [...prefix, entry.name.original]);
      }
    }
  }
  checkForConflicts(root2, []);
}
function gatherAdditionalFlagsFromIntegrations(integrations) {
  const flags2 = [];
  for (const [name, integration] of Object.entries(integrations)) {
    if (integration.flag) {
      flags2.push({ ...integration.flag, name });
    }
  }
  return flags2;
}
function validateIntegrations(integrations, root2, config) {
  for (const [name, integration] of Object.entries(integrations)) {
    try {
      integration.validate?.(root2, config);
    } catch (exc) {
      throw new InternalError(`Integration '${name}' failed validation: ${String(exc)}`, { cause: exc });
    }
  }
}
function gatherDefaultIntegrations(config, text2) {
  const integrations = {
    help: help({
      brief: text2.briefs.help,
      alias: "h",
      defaultForRouteMap: true,
      includeHidden: false,
      formatting: config.documentation
    }),
    helpAll: help({
      brief: text2.briefs.helpAll,
      alias: "H",
      hidden: !config.documentation.alwaysShowHelpAllFlag,
      includeHidden: true,
      formatting: config.documentation
    })
  };
  if (config.versionInfo) {
    integrations["version"] = version({
      brief: text2.briefs.version,
      info: config.versionInfo,
      alias: "v",
      hook: "app:start"
    });
  }
  return integrations;
}
async function runApplication(app, rawInputs, context) {
  const ansiColorByStream = shouldUseAnsiColorForStreams(context.process, app.config.documentation);
  let text2 = app.defaultText;
  if (context.locale && "loadText" in app.config.localization) {
    const localeText = app.config.localization.loadText(context.locale);
    if (localeText) {
      text2 = localeText;
    } else {
      const warningMessage = text2.noTextAvailableForLocale({
        requestedLocale: context.locale,
        defaultLocale: app.config.localization.defaultLocale,
        ansiColor: ansiColorByStream.stderr
      });
      context.process.stderr.write(
        ansiColorByStream.stderr ? `\x1B[1m\x1B[33m${warningMessage}\x1B[39m\x1B[22m
` : `${warningMessage}
`
      );
    }
  }
  const hookStartExitCode = await runHook(app.integrations, "app:start", context, {
    text: text2,
    ansiColorByStream
  });
  if (typeof hookStartExitCode === "number") {
    return hookStartExitCode;
  }
  const exitCode = await scanInputsAndRunTarget(app, rawInputs, context, text2, ansiColorByStream);
  const hookEndExitCode = await runHook(app.integrations, "app:end", context, {
    text: text2,
    ansiColorByStream,
    exitCode
  });
  if (typeof hookEndExitCode === "number") {
    return hookEndExitCode;
  }
  return exitCode;
}
async function scanInputsAndRunTarget(app, rawInputs, context, text2, ansiColorByStream) {
  const additionalFlags = gatherAdditionalFlagsFromIntegrations(app.integrations);
  const inputs = rawInputs.slice();
  const scanner = buildRouteScanner(app.root, app.config.scanner, [app.config.name], additionalFlags);
  let error;
  while (inputs.length > 0 && !error) {
    const arg = inputs.shift();
    error = scanner.next(arg);
  }
  if (error) {
    const routeNames = listAllRouteNamesAndAliasesForScan(
      error.routeMap,
      app.config.scanner.caseStyle,
      app.config.completion
    );
    const corrections = filterClosestAlternatives(error.input, routeNames, app.config.scanner.distanceOptions).map(
      (str) => `\`${str}\``
    );
    const errorMessage = text2.noCommandRegisteredForInput({
      input: error.input,
      corrections,
      ansiColor: ansiColorByStream.stderr
    });
    context.process.stderr.write(
      ansiColorByStream.stderr ? `\x1B[1m\x1B[31m${errorMessage}\x1B[39m\x1B[22m
` : `${errorMessage}
`
    );
    return ExitCode.UnknownCommand;
  }
  let { activeFlag, ...result } = scanner.finish();
  if (activeFlag || result.target.kind === RouteMapSymbol) {
    if (!activeFlag) {
      activeFlag = additionalFlags.find((flag) => flag.defaultForRouteMap);
    }
    if (activeFlag) {
      let additionalFlagsForTarget = additionalFlags;
      if (result.target !== app.root) {
        additionalFlagsForTarget = additionalFlagsForTarget.filter((flag) => flag.global);
      }
      try {
        await activeFlag.run.call(context, app, {
          text: text2,
          ansiColorByStream,
          result,
          additionalFlags: additionalFlagsForTarget
        });
      } catch (exc) {
        const errorMessage = text2.exceptionWhileRunningIntegrationFlag({
          exception: exc,
          ansiColor: ansiColorByStream.stderr,
          integration: activeFlag.name
        });
        context.process.stderr.write(
          ansiColorByStream.stderr ? `\x1B[1m\x1B[31m${errorMessage}\x1B[39m\x1B[22m
` : `${errorMessage}
`
        );
        return ExitCode.IntegrationError;
      }
    }
    return ExitCode.Success;
  }
  let commandContext;
  if ("forCommand" in context) {
    try {
      commandContext = await context.forCommand({ prefix: result.prefix });
    } catch (exc) {
      const errorMessage = text2.exceptionWhileLoadingCommandContext(exc, ansiColorByStream.stderr);
      context.process.stderr.write(
        ansiColorByStream.stderr ? `\x1B[1m\x1B[31m${errorMessage}\x1B[39m\x1B[22m` : errorMessage
      );
      return ExitCode.ContextLoadError;
    }
  } else {
    commandContext = context;
  }
  const hookStartExitCode = await runHook(app.integrations, "command:start", commandContext, {
    text: text2,
    ansiColorByStream,
    result
  });
  if (typeof hookStartExitCode === "number") {
    return hookStartExitCode;
  }
  const exitCode = await runCommand(result.target, {
    context: commandContext,
    inputs: result.unprocessedInputs,
    scannerConfig: app.config.scanner,
    errorFormatting: text2,
    determineExitCode: app.config.determineExitCode,
    ansiColorByStream
  });
  const hookEndExitCode = await runHook(app.integrations, "command:end", commandContext, {
    text: text2,
    ansiColorByStream,
    result,
    exitCode
  });
  if (typeof hookEndExitCode === "number") {
    return hookEndExitCode;
  }
  return exitCode;
}
function hasDefault(flag) {
  return "default" in flag && typeof flag.default !== "undefined";
}
function isOptionalAtRuntime(flag) {
  return flag.optional ?? hasDefault(flag);
}
function withDefaultFormattingConfiguration(config, scannerCaseStyle) {
  let displayCaseStyle;
  if (config.caseStyle) {
    displayCaseStyle = config.caseStyle;
  } else if (scannerCaseStyle === "allow-kebab-for-camel") {
    displayCaseStyle = "convert-camel-to-kebab";
  } else {
    displayCaseStyle = scannerCaseStyle;
  }
  validateCaseStyleCompatibility(scannerCaseStyle, displayCaseStyle);
  return {
    useAliasInUsageLine: config.useAliasInUsageLine ?? false,
    onlyRequiredInUsageLine: config.onlyRequiredInUsageLine ?? false,
    caseStyle: displayCaseStyle
  };
}
function wrapRequiredFlag(text2) {
  return `(${text2})`;
}
function wrapOptionalFlag(text2) {
  return `[${text2}]`;
}
function wrapVariadicFlag(text2) {
  return `${text2}...`;
}
function wrapRequiredParameter(text2) {
  return `<${text2}>`;
}
function wrapOptionalParameter(text2) {
  return `[<${text2}>]`;
}
function wrapVariadicParameter(text2) {
  return `<${text2}>...`;
}
function formatUsageLineForParameters(parameters, args) {
  const flagsUsage = Object.entries(parameters.flags ?? {}).filter(([, flag]) => {
    if (flag.hidden) {
      return false;
    }
    if (args.config.onlyRequiredInUsageLine && isOptionalAtRuntime(flag)) {
      return false;
    }
    return true;
  }).map(([name, flag]) => {
    let displayName = args.config.caseStyle === "convert-camel-to-kebab" ? `--${convertCamelCaseToKebabCase(name)}` : `--${name}`;
    if (parameters.aliases && args.config.useAliasInUsageLine) {
      const aliases = Object.entries(parameters.aliases).filter((entry) => entry[1] === name);
      if (aliases.length === 1 && aliases[0]) {
        displayName = `-${aliases[0][0]}`;
      }
    }
    if (flag.kind === "boolean") {
      return [flag, displayName];
    }
    if (flag.kind === "enum" && typeof flag.placeholder !== "string") {
      return [flag, `${displayName} ${flag.values.join("|")}`];
    }
    const placeholder = flag.placeholder ?? "value";
    return [flag, `${displayName} ${placeholder}`];
  }).map(([flag, usage]) => {
    if (flag.kind === "parsed" && flag.variadic) {
      if (isOptionalAtRuntime(flag)) {
        return wrapVariadicFlag(wrapOptionalFlag(usage));
      }
      return wrapVariadicFlag(wrapRequiredFlag(usage));
    }
    if (isOptionalAtRuntime(flag)) {
      return wrapOptionalFlag(usage);
    }
    return wrapRequiredFlag(usage);
  });
  let positionalUsage = [];
  const positional2 = parameters.positional;
  if (positional2) {
    if (positional2.kind === "array") {
      positionalUsage = [wrapVariadicParameter(positional2.parameter.placeholder ?? "args")];
    } else {
      let parameters2 = positional2.parameters;
      if (args.config.onlyRequiredInUsageLine) {
        parameters2 = parameters2.filter((param) => !param.optional && typeof param.default === "undefined");
      }
      positionalUsage = parameters2.map((param, i) => {
        const argName = param.placeholder ?? `arg${i + 1}`;
        return param.optional || typeof param.default !== "undefined" ? wrapOptionalParameter(argName) : wrapRequiredParameter(argName);
      });
    }
  }
  return [...args.prefix, ...flagsUsage, ...positionalUsage].join(" ");
}
function formatForDisplay(flagName, displayCaseStyle) {
  if (displayCaseStyle === "convert-camel-to-kebab") {
    return convertCamelCaseToKebabCase(flagName);
  }
  return flagName;
}
function formatAsNegated(flagName, displayCaseStyle) {
  if (displayCaseStyle === "convert-camel-to-kebab") {
    return `no-${convertCamelCaseToKebabCase(flagName)}`;
  }
  return `no${flagName[0].toUpperCase()}${flagName.slice(1)}`;
}
function withDefaults(config) {
  const scannerCaseStyle = config.scanner?.caseStyle ?? "original";
  const scannerConfig = {
    caseStyle: scannerCaseStyle,
    allowArgumentEscapeSequence: config.scanner?.allowArgumentEscapeSequence ?? false,
    distanceOptions: config.scanner?.distanceOptions ?? {
      threshold: 7,
      weights: {
        insertion: 1,
        deletion: 3,
        substitution: 2,
        transposition: 0
      }
    }
  };
  const documentationConfig = {
    alwaysShowHelpAllFlag: config.documentation?.alwaysShowHelpAllFlag ?? false,
    disableAnsiColor: config.documentation?.disableAnsiColor ?? false,
    ...withDefaultFormattingConfiguration(config.documentation ?? {}, scannerCaseStyle)
  };
  const completionConfig = {
    includeAliases: config.completion?.includeAliases ?? documentationConfig.useAliasInUsageLine,
    includeHiddenRoutes: config.completion?.includeHiddenRoutes ?? false,
    ...config.completion
  };
  return {
    ...config,
    scanner: scannerConfig,
    completion: completionConfig,
    documentation: documentationConfig,
    localization: {
      defaultLocale: "en",
      loadText: defaultTextLoader,
      ...config.localization
    }
  };
}
function buildApplication(root2, appConfig, integrations) {
  const config = withDefaults(appConfig);
  let defaultText;
  if ("text" in config.localization) {
    defaultText = config.localization.text;
  } else {
    const text2 = config.localization.loadText(config.localization.defaultLocale);
    if (!text2) {
      throw new InternalError(`No text available for the default locale "${config.localization.defaultLocale}"`);
    }
    defaultText = text2;
  }
  if (integrations) {
    checkIntegrationsForCollisions(integrations, config.scanner.caseStyle);
  } else {
    integrations = gatherDefaultIntegrations(config, defaultText);
  }
  const additionalFlags = gatherAdditionalFlagsFromIntegrations(integrations);
  checkIntegrationsForFlagNameConflicts(root2, additionalFlags, config.scanner.caseStyle);
  validateIntegrations(integrations, root2, config);
  return {
    root: root2,
    config,
    defaultText,
    integrations
  };
}
function formatRowForAdditionalFlag(flag, caseStyle) {
  return {
    aliases: flag.aliases ? flag.aliases.map((alias) => `-${alias}`).join(" ") : "",
    flagName: `--${formatForDisplay(flag.name, caseStyle)}`,
    brief: flag.brief,
    hidden: flag.hidden
  };
}
function formatDocumentationForFlagParameters(flags2, aliases, args) {
  const { keywords } = args.text;
  const visibleFlags = Object.entries(flags2).filter(([, flag]) => {
    if (flag.hidden && !args.includeHidden) {
      return false;
    }
    return true;
  });
  const atLeastOneOptional = visibleFlags.some(([, flag]) => isOptionalAtRuntime(flag));
  const rows3 = visibleFlags.map(([name, flag]) => {
    const aliasStrings = Object.entries(aliases).filter((entry) => entry[1] === name).map(([alias]) => `-${alias}`);
    let flagName = "--" + formatForDisplay(name, args.config.caseStyle);
    if (flag.kind === "boolean" && flag.default !== false && flag.withNegated !== false) {
      const negatedFlagName = formatAsNegated(name, args.config.caseStyle);
      flagName = `${flagName}/--${negatedFlagName}`;
    }
    if (isOptionalAtRuntime(flag)) {
      flagName = `[${flagName}]`;
    } else if (atLeastOneOptional) {
      flagName = ` ${flagName}`;
    }
    if (flag.kind === "parsed" && flag.variadic) {
      flagName = `${flagName}...`;
    }
    const suffixParts = [];
    if (flag.kind === "enum") {
      const choices = flag.values.join("|");
      suffixParts.push(choices);
    }
    if (hasDefault(flag)) {
      const defaultKeyword = args.ansiColor ? `\x1B[2m${keywords.default}\x1B[22m` : keywords.default;
      let defaultValue;
      if (Array.isArray(flag.default)) {
        if (flag.default.length === 0) {
          defaultValue = "[]";
        } else {
          const separator = "variadic" in flag && typeof flag.variadic === "string" ? flag.variadic : " ";
          defaultValue = flag.default.join(separator);
        }
      } else {
        defaultValue = flag.default === "" ? `""` : String(flag.default);
      }
      suffixParts.push(`${defaultKeyword} ${defaultValue}`);
    }
    if ("variadic" in flag && typeof flag.variadic === "string") {
      const separatorKeyword = args.ansiColor ? `\x1B[2m${keywords.separator}\x1B[22m` : keywords.separator;
      suffixParts.push(`${separatorKeyword} ${flag.variadic}`);
    }
    const suffix = suffixParts.length > 0 ? `[${suffixParts.join(", ")}]` : void 0;
    return {
      aliases: aliasStrings.join(" "),
      flagName,
      brief: flag.brief,
      suffix,
      hidden: flag.hidden
    };
  });
  for (const flag of args.additionalFlags) {
    if (flag.hidden && !args.includeHidden) {
      continue;
    }
    const row = formatRowForAdditionalFlag(flag, args.config.caseStyle);
    rows3.push({
      ...row,
      flagName: atLeastOneOptional ? ` ${row.flagName}` : row.flagName
    });
  }
  if (args.includeArgumentEscapeSequenceFlag) {
    rows3.push({
      aliases: "",
      flagName: atLeastOneOptional ? " --" : "--",
      brief: args.text.briefs.argumentEscapeSequence
    });
  }
  return formatRowsWithColumns(
    rows3.map((row) => {
      if (!args.ansiColor) {
        return [row.aliases, row.flagName, row.brief, row.suffix ?? ""];
      }
      return [
        row.hidden ? `\x1B[2m${row.aliases}\x1B[22m` : `\x1B[1m${row.aliases}\x1B[22m`,
        row.hidden ? `\x1B[2m${row.flagName}\x1B[22m` : `\x1B[1m${row.flagName}\x1B[22m`,
        row.hidden ? `\x1B[2;3m${row.brief}\x1B[22;23m` : `\x1B[;;3m${row.brief}\x1B[;;;23m`,
        row.suffix ?? ""
      ];
    }),
    [" ", "  ", " "]
  );
}
function* generateUsageLinesForAdditionalFlags(flags2, includeHidden, caseStyle, useAliasInUsageLine) {
  for (const flag of flags2) {
    if (flag.hidden && !includeHidden) {
      continue;
    }
    if (useAliasInUsageLine && flag.aliases && flag.aliases.length > 0) {
      yield `-${flag.aliases[0]}`;
    } else {
      yield `--${formatForDisplay(flag.name, caseStyle)}`;
    }
  }
}
function formatDocumentationForPositionalParameters(positional2, args) {
  if (positional2.kind === "array") {
    const name = positional2.parameter.placeholder ?? "args";
    const argName = args.ansiColor ? `\x1B[1m${name}...\x1B[22m` : `${name}...`;
    const brief = args.ansiColor ? `\x1B[3m${positional2.parameter.brief}\x1B[23m` : positional2.parameter.brief;
    return formatRowsWithColumns([[argName, brief]], ["  "]);
  }
  const { keywords } = args.text;
  const atLeastOneOptional = positional2.parameters.some((def) => def.optional);
  return formatRowsWithColumns(
    positional2.parameters.map((def, i) => {
      let name = def.placeholder ?? `arg${i + 1}`;
      let suffix;
      if (def.optional) {
        name = `[${name}]`;
      } else if (atLeastOneOptional) {
        name = ` ${name}`;
      }
      if (def.default) {
        const defaultKeyword = args.ansiColor ? `\x1B[2m${keywords.default}\x1B[22m` : keywords.default;
        suffix = `[${defaultKeyword} ${def.default}]`;
      }
      return [
        args.ansiColor ? `\x1B[1m${name}\x1B[22m` : name,
        args.ansiColor ? `\x1B[3m${def.brief}\x1B[23m` : def.brief,
        suffix ?? ""
      ];
    }),
    ["  ", " "]
  );
}
function* generateCommandHelpLines(parameters, docs, args) {
  const { brief, fullDescription, customUsage } = docs;
  const { headers } = args.text;
  const prefix = args.prefix.join(" ");
  yield args.ansiColor ? `\x1B[4m${headers.usage}\x1B[24m` : headers.usage;
  if (customUsage) {
    for (const usage of customUsage) {
      if (typeof usage === "string") {
        yield `  ${prefix} ${usage}`;
      } else {
        const brief2 = args.ansiColor ? `\x1B[3m${usage.brief}\x1B[23m` : usage.brief;
        yield `  ${prefix} ${usage.input}
    ${brief2}`;
      }
    }
  } else {
    yield `  ${formatUsageLineForParameters(parameters, args)}`;
  }
  for (const line2 of generateUsageLinesForAdditionalFlags(
    args.additionalFlags,
    args.includeHidden,
    args.config.caseStyle,
    args.config.useAliasInUsageLine
  )) {
    yield `  ${prefix} ${line2}`;
  }
  yield "";
  yield fullDescription ?? brief;
  if (args.aliases && args.aliases.length > 0) {
    const aliasPrefix = args.prefix.slice(0, -1).join(" ");
    yield "";
    yield args.ansiColor ? `\x1B[4m${headers.aliases}\x1B[24m` : headers.aliases;
    for (const alias of args.aliases) {
      yield `  ${aliasPrefix} ${alias}`;
    }
  }
  yield "";
  yield args.ansiColor ? `\x1B[4m${headers.flags}\x1B[24m` : headers.flags;
  for (const line2 of formatDocumentationForFlagParameters(parameters.flags ?? {}, parameters.aliases ?? {}, args)) {
    yield `  ${line2}`;
  }
  const positional2 = parameters.positional ?? { kind: "tuple", parameters: [] };
  if (positional2.kind === "array" || positional2.parameters.length > 0) {
    yield "";
    yield args.ansiColor ? `\x1B[4m${headers.arguments}\x1B[24m` : headers.arguments;
    for (const line2 of formatDocumentationForPositionalParameters(positional2, args)) {
      yield `  ${line2}`;
    }
  }
}
function* asNegationFlagNames(flagName) {
  yield `no-${convertCamelCaseToKebabCase(flagName)}`;
  yield `no${flagName[0].toUpperCase()}${flagName.slice(1)}`;
}
function checkForNegationCollisions(flags2) {
  const flagsAllowingNegation = Object.entries(flags2).filter(([, flag]) => flag.kind === "boolean" && !flag.optional);
  for (const [internalFlagName] of flagsAllowingNegation) {
    for (const negatedFlagName of asNegationFlagNames(internalFlagName)) {
      if (negatedFlagName in flags2) {
        throw new InternalError(
          `Unable to allow negation for --${internalFlagName} as it conflicts with --${negatedFlagName}`
        );
      }
    }
  }
}
function checkForInvalidVariadicSeparators(flags2) {
  for (const [internalFlagName, flag] of Object.entries(flags2)) {
    if ("variadic" in flag && typeof flag.variadic === "string") {
      if (flag.variadic.length < 1) {
        throw new InternalError(
          `Unable to use "" as variadic separator for --${internalFlagName} as it is empty`
        );
      }
      if (/\s/.test(flag.variadic)) {
        throw new InternalError(
          `Unable to use "${flag.variadic}" as variadic separator for --${internalFlagName} as it contains whitespace`
        );
      }
    }
  }
}
function buildCommand(builderArgs) {
  const { flags: flags2 = {}, aliases = {} } = builderArgs.parameters;
  checkForNegationCollisions(flags2);
  checkForInvalidVariadicSeparators(flags2);
  let loader;
  if ("func" in builderArgs) {
    loader = async () => builderArgs.func;
  } else {
    loader = builderArgs.loader;
  }
  return {
    kind: CommandSymbol,
    loader,
    parameters: builderArgs.parameters,
    get brief() {
      return builderArgs.docs.brief;
    },
    /* v8 ignore next -- @preserve */
    get fullDescription() {
      return builderArgs.docs.fullDescription;
    },
    formatUsageLine: (args) => {
      return formatUsageLineForParameters(builderArgs.parameters, args);
    },
    formatHelp: (args) => {
      const lines = [
        ...generateCommandHelpLines(builderArgs.parameters, builderArgs.docs, args)
      ];
      const text2 = lines.join("\n");
      return text2 + "\n";
    },
    usesFlag: (flagName, caseStyle) => {
      if (caseStyle === "allow-kebab-for-camel") {
        const kebabCase = convertCamelCaseToKebabCase(flagName);
        if (kebabCase in flags2) {
          return true;
        }
      }
      return Boolean(flagName in flags2 || flagName in aliases);
    }
  };
}
function* generateRouteMapHelpLines(routes, docs, args) {
  const { brief, fullDescription, hideRoute } = docs;
  const { headers } = args.text;
  yield args.ansiColor ? `\x1B[4m${headers.usage}\x1B[24m` : headers.usage;
  for (const [name, route2] of Object.entries(routes)) {
    if (!hideRoute || !hideRoute[name] || args.includeHidden) {
      const externalRouteName = args.config.caseStyle === "convert-camel-to-kebab" ? convertCamelCaseToKebabCase(name) : name;
      yield `  ${route2.formatUsageLine({
        ...args,
        prefix: [...args.prefix, externalRouteName]
      })}`;
    }
  }
  const prefix = args.prefix.join(" ");
  for (const line2 of generateUsageLinesForAdditionalFlags(
    args.additionalFlags,
    args.includeHidden,
    args.config.caseStyle,
    args.config.useAliasInUsageLine
  )) {
    yield `  ${prefix} ${line2}`;
  }
  yield "";
  yield fullDescription ?? brief;
  if (args.aliases && args.aliases.length > 0) {
    const aliasPrefix = args.prefix.slice(0, -1).join(" ");
    yield "";
    yield args.ansiColor ? `\x1B[4m${headers.aliases}\x1B[24m` : headers.aliases;
    for (const alias of args.aliases) {
      yield `  ${aliasPrefix} ${alias}`;
    }
  }
  yield "";
  yield args.ansiColor ? `\x1B[4m${headers.flags}\x1B[24m` : headers.flags;
  for (const line2 of formatDocumentationForFlagParameters({}, {}, args)) {
    yield `  ${line2}`;
  }
  yield "";
  yield args.ansiColor ? `\x1B[4m${headers.commands}\x1B[24m` : headers.commands;
  const visibleRoutes = Object.entries(routes).filter(
    ([name]) => !hideRoute || !hideRoute[name] || args.includeHidden
  );
  const rows3 = visibleRoutes.map(([internalRouteName, route2]) => {
    const externalRouteName = formatForDisplay(internalRouteName, args.config.caseStyle);
    return {
      routeName: externalRouteName,
      brief: route2.brief,
      hidden: hideRoute && hideRoute[internalRouteName]
    };
  });
  const formattedRows = formatRowsWithColumns(
    rows3.map((row) => {
      if (!args.ansiColor) {
        return [row.routeName, row.brief];
      }
      return [
        row.hidden ? `\x1B[2m${row.routeName}\x1B[22m` : `\x1B[1m${row.routeName}\x1B[22m`,
        row.hidden ? `\x1B[2;3m${row.brief}\x1B[22;23m` : `\x1B[;;3m${row.brief}\x1B[;;;23m`
      ];
    }),
    ["  "]
  );
  for (const line2 of formattedRows) {
    yield `  ${line2}`;
  }
}
function buildRouteMap({
  routes,
  defaultCommand: defaultCommandRoute,
  docs,
  aliases
}) {
  if (Object.entries(routes).length === 0) {
    throw new InternalError("Route map must contain at least one route");
  }
  const activeAliases = aliases ?? {};
  const aliasesByRoute = /* @__PURE__ */ new Map();
  for (const [alias, routeName] of Object.entries(activeAliases)) {
    if (alias in routes) {
      throw new InternalError(`Cannot use '${alias}' as an alias when a route with that name already exists`);
    }
    const routeAliases = aliasesByRoute.get(routeName) ?? [];
    aliasesByRoute.set(routeName, [...routeAliases, alias]);
  }
  const defaultCommand = defaultCommandRoute ? routes[defaultCommandRoute] : void 0;
  if (defaultCommand && defaultCommand.kind === RouteMapSymbol) {
    throw new InternalError(
      `Cannot use '${defaultCommandRoute}' as the default command because it is not a Command`
    );
  }
  const resolveRouteName = (input) => {
    if (input in activeAliases) {
      return activeAliases[input];
    } else if (input in routes) {
      return input;
    }
  };
  return {
    kind: RouteMapSymbol,
    get brief() {
      return docs.brief;
    },
    /* v8 ignore next -- @preserve */
    get fullDescription() {
      return docs.fullDescription;
    },
    formatUsageLine(args) {
      const routeNames = this.getAllEntries().filter((entry) => !entry.hidden).map((entry) => entry.name[args.config.caseStyle]);
      return `${args.prefix.join(" ")} ${routeNames.join("|")} ...`;
    },
    formatHelp: (args) => {
      const lines = [...generateRouteMapHelpLines(routes, docs, args)];
      const text2 = lines.join("\n");
      return text2 + "\n";
    },
    getDefaultCommand: () => {
      return defaultCommand;
    },
    getOtherAliasesForInput: (input, caseStyle) => {
      if (defaultCommandRoute) {
        if (input === defaultCommandRoute) {
          return {
            original: [""],
            "convert-camel-to-kebab": [""]
          };
        }
        if (input === "") {
          return {
            original: [defaultCommandRoute],
            "convert-camel-to-kebab": [defaultCommandRoute]
          };
        }
      }
      const camelInput = convertKebabCaseToCamelCase(input);
      let routeName = resolveRouteName(input);
      if (!routeName && caseStyle === "allow-kebab-for-camel") {
        routeName = resolveRouteName(camelInput);
      }
      if (!routeName) {
        return {
          original: [],
          "convert-camel-to-kebab": []
        };
      }
      const otherAliases = [routeName, ...aliasesByRoute.get(routeName) ?? []].filter(
        (alias) => alias !== input && alias !== camelInput
      );
      return {
        original: otherAliases,
        "convert-camel-to-kebab": otherAliases.map(convertCamelCaseToKebabCase)
      };
    },
    getRoutingTargetForInput: (input) => {
      const routeName = input in activeAliases ? activeAliases[input] : input;
      return routes[routeName];
    },
    getAllEntries() {
      const hiddenRoutes = docs.hideRoute;
      return Object.entries(routes).map(([originalRouteName, target]) => {
        return {
          name: {
            original: originalRouteName,
            "convert-camel-to-kebab": convertCamelCaseToKebabCase(originalRouteName)
          },
          target,
          aliases: aliasesByRoute.get(originalRouteName) ?? [],
          hidden: hiddenRoutes?.[originalRouteName] ?? false
        };
      });
    }
  };
}
async function run(app, inputs, context) {
  const exitCode = await runApplication(app, inputs, context);
  context.process.exitCode ??= exitCode;
}

// commands/app.ts
init_refusal();
init_store();

// commands/help.ts
var flags = (declared) => Object.assign(/* @__PURE__ */ Object.create(null), declared);
var value = (placeholder, brief) => ({ kind: "parsed", parse: String, placeholder, brief });
var optional = (placeholder, brief) => ({ ...value(placeholder, brief), optional: true });
var repeatable = (placeholder, brief) => ({ ...optional(placeholder, brief), variadic: true });
var toggle = (brief) => ({ kind: "boolean", brief, optional: true, withNegated: false });
var positional = (placeholder, brief) => ({ kind: "tuple", parameters: [{ parse: String, placeholder, brief }] });
var help2 = (summary, refusals2, example) => [summary, "", "Refused:", ...refusals2.map((r) => `  - ${r}`), "", "Example:", `  ${example}`].join("\n");
var parseRefusal = "an unknown flag or argument, a flag given twice, a value given to a flag that takes none";
var stateRefusals = ["no run.json for the feature or a malformed record in it, a config.yaml outside the YAML subset", parseRefusal];
var runRefusal = "another Run bound to this session (team binds run.json's Run and says so) that Orca refuses to replace";

// commands/accept.spec.ts
var accept = buildCommand({
  loader: async () => (await Promise.resolve().then(() => (init_accept_impl(), accept_impl_exports))).runAccept,
  parameters: {
    flags: flags({
      material: optional("PATH", "the document the PO decides on (default: the review report)"),
      unreviewed: optional("REASON", "why changes since the review target need no review, for example a merge of the base branch")
    })
  },
  docs: {
    brief: "after a pass review, open Gate 2",
    fullDescription: help2(
      [
        "After a review submitted as pass: verify (as team verify --reuse), open the gate2 Orca gate on the review",
        "Task, record the review as processed in run.json and set the board to in-review.",
        "Usage: team accept [feature] [--material PATH] [--unreviewed REASON]"
      ].join("\n"),
      [
        "no dispatched review Task, a Builder Task after it, or a review whose stored verdict is not pass",
        "uncommitted changes in the workspace",
        "without --unreviewed: files changed since the review target, or a review without a usable target",
        "an open gate2 of another Task or with other material than --material",
        "a verify that fails, or that leaves uncommitted changes or another HEAD; a gate Orca refuses (nothing is recorded)",
        "a value starting with FILL:",
        runRefusal,
        ...stateRefusals
      ],
      "team accept csv --material .team/csv/reports/delivery.md"
    )
  }
});

// commands/agents.spec.ts
var agents = buildCommand({
  loader: async () => (await Promise.resolve().then(() => (init_agents_impl(), agents_impl_exports))).runAgents,
  parameters: {
    flags: flags({
      json: toggle("full lists and per-model effort levels"),
      check: toggle("validate .team/config.yaml models against this host; exit 1 on errors")
    })
  },
  docs: {
    brief: "agents and models on this host",
    fullDescription: help2(
      "Orca agents on this host: CLI, launch flags Orca passes, own default model, the models each lists\n(read-only local sources).",
      [
        "--json with --check",
        "--check outside a git repo, without .team/config.yaml, or with config errors",
        "orca agent installed failing, a config.yaml outside the YAML subset",
        parseRefusal
      ],
      "team agents --check"
    )
  }
});

// commands/app.ts
init_board_rules();

// commands/board.spec.ts
var board = buildCommand({
  loader: async () => (await Promise.resolve().then(() => (init_board_impl(), board_impl_exports))).runBoard,
  parameters: { flags: flags({}), positional: positional("status", "todo, in-progress, in-review or completed") },
  docs: {
    brief: "set the workspace status",
    fullDescription: help2(
      "Set the board status of the feature workspace.\nUsage: team board [feature] <todo|in-progress|in-review|completed>",
      ["no <status>, a status Orca refuses", ...stateRefusals],
      "team board csv in-review"
    )
  }
});

// commands/close.spec.ts
var close = buildCommand({
  loader: async () => (await Promise.resolve().then(() => (init_close_impl(), close_impl_exports))).runClose,
  parameters: {
    flags: flags({
      merge: toggle("first merge the feature branch into the base branch (--no-ff) in the main checkout and verify there"),
      "remove-worktree": toggle("remove the feature worktree"),
      "delete-branch": toggle("with --remove-worktree: delete its branch too (says when Orca or git kept it)"),
      "stop-workers": toggle("first stop the workers of Tasks still dispatched, and cancel those Tasks")
    })
  },
  docs: {
    brief: "finish an accepted feature",
    fullDescription: help2(
      [
        "After the PO accepts the delivery: optional merge (then bin/setup in the team repo), release every recorded worker, board completed, optional",
        "worktree removal; recorded as closed in run.json.",
        "Usage: team close [feature] [--merge] [--remove-worktree [--delete-branch]] [--stop-workers]"
      ].join("\n"),
      [
        "an open gate2 (team gate resolve gate2 --answer ... first)",
        "a worker Task still dispatched in Orca, without --stop-workers",
        "--delete-branch without --remove-worktree",
        "--remove-worktree or --merge when the workspace is the main checkout or has uncommitted changes; --remove-worktree from inside the worktree",
        "--merge while another Run of the repo is not closed (one team solo created closes at its final QC verdict)",
        "--merge when the main checkout is not on the base branch or has uncommitted changes",
        "a merge conflict (merge aborted), a verify or bin/setup that fails after the merge (merge kept); nothing is closed",
        runRefusal,
        ...stateRefusals
      ],
      "team close csv --remove-worktree"
    )
  }
});

// commands/dispatch.rules.ts
var dispatchMissing = { "task-id|spec": "<task-id|spec> required" };

// commands/dispatch.spec.ts
var terminalFlag = optional("HANDLE", "start on a kept terminal instead of a new worker");
var dispatchRefusals = [
  "--terminal with --reuse, or --catalog with either; --reuse of a role with no worker terminal",
  "a Task or spec not recorded in run.json, a Task without Routing (not created by team task)",
  "a --catalog entry outside the Task's tier",
  "a Reviewer whose tier is not above every Builder's, in a Builder's terminal, or on a kept terminal whose tier is not (or is unknown)",
  "a worker-start Orca refuses (routing.jsonl and run.json are left as they were)",
  "a local write failing after the worker started (the Dispatch id is named; do not dispatch again)"
];
var dispatch = buildCommand({
  loader: async () => (await Promise.resolve().then(() => (init_dispatch_impl(), dispatch_impl_exports))).runDispatch,
  parameters: {
    flags: flags({
      terminal: terminalFlag,
      reuse: optional("ROLE", "the terminal of that role's last worker"),
      catalog: optional("ALIAS", "retry on another entry of the Task's tier (stop the failed Dispatch first)")
    }),
    positional: positional("task-id|spec", "Task id, or its spec: a path or a file name in specs/")
  },
  docs: {
    brief: "start the worker",
    fullDescription: help2(
      "Start a worker (--keep-open) on the feature workspace or a kept terminal, append routing.jsonl, record\nthe Dispatch and prefill the report.\nUsage: team dispatch [feature] <task-id|spec> [flags]",
      [...dispatchRefusals, runRefusal, ...stateRefusals],
      "team dispatch csv task_1234"
    )
  }
});

// commands/app.ts
init_finding_rules();

// commands/finding.spec.ts
var addRefusals = [
  "add: no --task, --axis standards|spec, --severity must|should, --location <file:line> or text; a --task that is not a review or re-review Task, or is already submitted"
];
var answerRefusals = [
  "answer: an unknown ID, a finding that is not open, not exactly one of --commit and --reject, empty evidence, a commit not in the branch"
];
var verifyRefusals = ["verify: an unknown ID, a finding that is not answered, no resolved|open, empty --evidence"];
var listRefusals = ["list: an unknown --status, a --task that is not a review or re-review Task"];
var addExample = 'team finding add --task task_1 --axis spec --severity must --location src/a.ts:12 "export drops the header"';
var add = buildCommand({
  loader: async () => (await Promise.resolve().then(() => (init_finding_impl(), finding_impl_exports))).addFinding,
  parameters: {
    flags: flags({
      task: value("ID", "the review or re-review Task that found it"),
      axis: value("AXIS", "standards (IDs S<n>) or spec (IDs P<n>)"),
      severity: value("LEVEL", "must or should"),
      location: value("FILE:LINE", "where it is")
    }),
    positional: positional("text", "impact and evidence")
  },
  docs: {
    brief: "record a finding and print its ID",
    fullDescription: help2("Record a finding and print its ID.", [...addRefusals, ...stateRefusals], addExample)
  }
});
var answer = buildCommand({
  loader: async () => (await Promise.resolve().then(() => (init_finding_impl(), finding_impl_exports))).answerFinding,
  parameters: {
    flags: flags({ commit: optional("SHA", "the commit that fixes it"), reject: optional("TEXT", "evidence that it is wrong") }),
    positional: positional("ID", "S<n> or P<n>")
  },
  docs: {
    brief: "answer an open finding with a commit or a rejection",
    fullDescription: help2(
      "Answer an open finding with a fix commit or a rejection with evidence.",
      [...answerRefusals, ...stateRefusals],
      "team finding answer P1 --commit 1a2b3c4"
    )
  }
});
var verify = buildCommand({
  loader: async () => (await Promise.resolve().then(() => (init_finding_impl(), finding_impl_exports))).verifyFinding,
  parameters: {
    flags: flags({ evidence: value("TEXT", "what you checked") }),
    positional: {
      kind: "tuple",
      parameters: [
        { parse: String, placeholder: "ID", brief: "S<n> or P<n>" },
        { parse: String, placeholder: "resolved|open", brief: "whether the answer settles it" }
      ]
    }
  },
  docs: {
    brief: "mark an answered finding resolved or open",
    fullDescription: help2(
      "Mark an answered finding resolved, or open again.",
      [...verifyRefusals, ...stateRefusals],
      'team finding verify P1 resolved --evidence "test passes"'
    )
  }
});
var list4 = buildCommand({
  loader: async () => (await Promise.resolve().then(() => (init_finding_impl(), finding_impl_exports))).listFindings,
  parameters: { flags: flags({ task: optional("ID", "findings of one review or re-review Task"), status: optional("STATUS", "open, answered or resolved") }) },
  docs: {
    brief: "ID, status, severity, Task, location and text of each finding",
    fullDescription: help2(
      "Print ID, status, severity, Task, location and text of each finding, tab separated.",
      [...listRefusals, ...stateRefusals],
      "team finding list --status open"
    )
  }
});
var findingActions = { add, answer, verify, list: list4 };
var finding = buildRouteMap({
  routes: findingActions,
  docs: {
    brief: "review findings as records: add, answer, verify, list",
    fullDescription: help2(
      "Review findings as records: add, answer, verify, list.\nUsage: team finding [feature] <add|answer|verify|list> ...",
      [...addRefusals, ...answerRefusals, ...verifyRefusals, ...listRefusals, "no action or an unknown action", ...stateRefusals],
      addExample
    )
  }
});

// commands/app.ts
init_gate_rules();

// commands/gate.spec.ts
init_gate_rules();
var openRefusals = [
  `open: no NAME (${gateNameRule}), no --material, a --task not in run.json, or an open gate of the same NAME, gate2 on a closed Run, a close still running after 60s`
];
var resolveRefusals = [
  `resolve: no NAME or id (${gateNameRule}), no --answer, or no open gate of that NAME or id, or another --answer than the one recorded when retrying`
];
var openExample = "team gate open gate1 --material .team/csv/spec.md";
var open2 = buildCommand({
  loader: async () => (await Promise.resolve().then(() => (init_gate_impl(), gate_impl_exports))).openGate,
  parameters: {
    flags: flags({
      material: value("PATH", "the document the PO decides on"),
      question: optional("TEXT", 'the question (default: "PO decision for <NAME>")'),
      task: optional("ID", "Task of the gate (default: the latest Task, else a planning Task team creates)"),
      options: optional("JSON", "answer options, passed to Orca")
    }),
    positional: positional("NAME", "gate1, gate2, g-ui, g-pr, g-reply, g-scope or any label")
  },
  docs: {
    brief: "create the gate on a Task, material path in its question",
    fullDescription: help2("Create the gate on a Task, material path in its question.", [...openRefusals, runRefusal, ...stateRefusals], openExample)
  }
});
var resolve2 = buildCommand({
  loader: async () => (await Promise.resolve().then(() => (init_gate_impl(), gate_impl_exports))).resolveGate,
  parameters: {
    flags: flags({ answer: value("TEXT", "the PO's answer") }),
    positional: positional("NAME|gate-id", "name or id of the gate")
  },
  docs: {
    brief: "pass the PO's answer and close the latest open gate of that name",
    fullDescription: help2(
      "Pass the PO's answer and close the latest open gate of that name.",
      [...resolveRefusals, runRefusal, ...stateRefusals],
      "team gate resolve gate1 --answer approved"
    )
  }
});
var list5 = buildCommand({
  loader: async () => (await Promise.resolve().then(() => (init_gate_impl(), gate_impl_exports))).listGates,
  parameters: { flags: flags({}) },
  docs: {
    brief: "status, name, gate id, Task and material of every gate",
    fullDescription: help2("Print status, name, gate id, Task and material of every gate.", stateRefusals, "team gate list")
  }
});
var gateActions = { open: open2, resolve: resolve2, list: list5 };
var gate = buildRouteMap({
  routes: gateActions,
  docs: {
    brief: "PO gates as Orca decision gates: open, resolve, list (accept opens gate2 itself)",
    fullDescription: help2(
      "PO gates as Orca decision gates: open, resolve, list (accept opens gate2 itself).\nUsage: team gate [feature] <open|resolve|list> ...",
      [...openRefusals, ...resolveRefusals, "no action or an unknown action", runRefusal, ...stateRefusals],
      openExample
    )
  }
});

// commands/spec.spec.ts
var specFlags = {
  catalog: optional("ALIAS", "models.catalog entry; its tier comes from models.tiers"),
  tier: optional("TIER", "fast|work|top; must contain the catalog entry (needed when several do and the role's tier is not one)"),
  selection: optional("TEXT", "why this tier and entry (Selection:)"),
  ticket: optional("PATH", "ticket file; replaces --goal and --scope"),
  goal: optional("TEXT", "observable result, for Tasks without a ticket"),
  scope: optional("TEXT", "entry points and editable paths, for Tasks without a ticket"),
  kind: optional("KIND", "build|review|fix|re-review|delivery|close|merge|other (default by role)"),
  round: optional("N", "round number; required for fix and re-review"),
  cause: optional("CAUSE", "defect|requirements|scope|standards"),
  reuse: optional("ROLE", "continue on that role's last worker: copy its Routing"),
  target: optional("REV", "commit a review reads (Review-Target:)"),
  name: optional("SUFFIX", "file name suffix"),
  constraint: repeatable("TEXT", "added to Constraints"),
  skill: repeatable("PATH", "added to Skills"),
  ref: repeatable("TEXT", "added to Refs")
};
var specRefusals = [
  "a flag value that starts with FILL: (an unfilled template line)",
  "no --selection, neither --catalog nor --reuse, or no --goal and --scope without --ticket (the flags are named)",
  "an unknown role (builder, reviewer, support-engineer)",
  "a bad --kind or --cause, a fix or re-review without a positive --round, a --name that is not a file name part",
  "--ticket with --goal or --scope, a --ticket that is not a file, a --target that is no commit",
  "a --catalog alias not in models.catalog, disabled, without agent, in no tier or in several without --tier and none is models.roles.<role>.tier, or not in --tier",
  "--reuse of a role with no dispatched Task, or with another --tier",
  "a Reviewer catalog whose tier is not above every Builder's (top is enough when a Builder is top)"
];
var spec = buildCommand({
  loader: async () => (await Promise.resolve().then(() => (init_spec_impl(), spec_impl_exports))).runSpec,
  parameters: { flags: flags(specFlags), positional: positional("role", "builder, reviewer or support-engineer") },
  docs: {
    brief: "write a Task spec",
    fullDescription: help2(
      [
        "Write specs/NN-<role>[-rN|-NAME].md, record its facts in run.json and print its path.",
        "Usage: team spec [feature] <role> [flags]",
        "Selection, Goal and Scope come from the flags only. The file is output: it is never read back.",
        "Constraints already carry worker communication, browser, matt.*, human_only and the gortex rule."
      ].join("\n"),
      [...specRefusals, ...stateRefusals],
      'team spec csv builder --catalog claude-work --ticket .team/csv/issues/01-export.md --selection "bounded port"'
    )
  }
});

// commands/review.spec.ts
var { selection, constraint, skill, ref, tier } = specFlags;
var roundFlags = { selection, constraint, skill, ref };
var review = buildCommand({
  loader: async () => (await Promise.resolve().then(() => (init_rounds_impl(), rounds_impl_exports))).runReview,
  parameters: {
    flags: flags({
      catalog: value("ALIAS", "models.catalog entry of a tier above the Builder's"),
      tier,
      base: optional("REF", "review base...HEAD (default: the last passed revision in the branch, else the base branch)"),
      ...roundFlags
    })
  },
  docs: {
    brief: "review a build on a new Reviewer",
    fullDescription: help2(
      [
        "After a build submitted as implemented: run precheck and start a Reviewer on base...HEAD, with the ticket,",
        "the Builder report and the precheck log as Refs; records the build as processed in run.json.",
        "Usage: team review [feature] --catalog A [flags]"
      ].join("\n"),
      [
        "no dispatched Builder Task, or the last one is a fix (team rereview) or already has its review",
        "a build whose stored verdict is not implemented",
        "a --base that is no commit",
        ...dispatchRefusals,
        runRefusal,
        ...stateRefusals
      ],
      "team review csv --catalog codex-top"
    )
  }
});

// commands/fix.spec.ts
var { cause, round: round2 } = specFlags;
var fix = buildCommand({
  loader: async () => (await Promise.resolve().then(() => (init_rounds_impl(), rounds_impl_exports))).runFix,
  parameters: { flags: flags({ cause, round: round2, ...roundFlags }) },
  docs: {
    brief: "fix round on the same Builder",
    fullDescription: help2(
      [
        "After a review submitted as changes requested: fix round N (review round + 1) on the same Builder and work,",
        "listing the open findings; records the review as processed in run.json.",
        "Usage: team fix [feature] [flags]"
      ].join("\n"),
      [
        "no review Task, or a Builder Task already follows the last one",
        "a review whose stored verdict is not changes requested",
        "a --round that is not the next one; round 3 or later without --round N (after the PO approves it)",
        ...dispatchRefusals,
        runRefusal,
        ...stateRefusals
      ],
      "team fix csv"
    )
  }
});

// commands/app.ts
init_init_rules();

// commands/init.spec.ts
var init = buildCommand({
  loader: async () => (await Promise.resolve().then(() => (init_init_impl(), init_impl_exports))).runInit,
  parameters: {
    flags: flags({
      objective: value("TEXT", "what the Run delivers"),
      branch: optional("BRANCH", "feature branch (default: feat/<feature>)"),
      base: optional("REF", "base branch (default: branches.base, else main)"),
      here: toggle("use the current checkout instead of a new worktree")
    }),
    positional: positional("feature", "feature name")
  },
  docs: {
    brief: "worktree, .team, Orca Run",
    fullDescription: help2(
      [
        "Worktree (or current checkout with --here), .team and worktree_links links, feature directories,",
        "Orca Run, run.json, handoff.md skeleton, board in-progress. A rerun reuses run.json."
      ].join("\n"),
      [
        'no <feature> or one starting with "-", no --objective, not inside a git repo',
        "a worktree or run-create receipt without a path or Run id, a config.yaml outside the YAML subset",
        runRefusal,
        parseRefusal
      ],
      'team init csv --objective "CSV export"'
    )
  }
});

// commands/pr-preflight.spec.ts
var prPreflight = buildCommand({
  loader: async () => (await Promise.resolve().then(() => (init_checks_impl(), checks_impl_exports))).runPreflight,
  parameters: {
    flags: flags({ remote: optional("NAME", "remote of the target branch (default: origin)") }),
    positional: positional("target", "branch the PR goes to")
  },
  docs: {
    brief: "checks before a PR from a long-lived branch",
    fullDescription: help2(
      [
        "Fetch, then list the outgoing commits by author, the commits of other authors that are on no remote branch",
        "and not in target (ask the PO), and the wip commits with their live lines.",
        "Usage: team pr-preflight [feature] <target> [--remote NAME]"
      ].join("\n"),
      ["no <target>, a fetch that fails, a target the remote does not have", ...stateRefusals],
      "team pr-preflight csv main"
    )
  }
});

// commands/precheck.spec.ts
var precheck2 = buildCommand({
  loader: async () => (await Promise.resolve().then(() => (init_checks_impl(), checks_impl_exports))).runPrecheck,
  parameters: {
    flags: flags({ base: optional("REF", "check base...HEAD (default: the last passed revision in the branch, else the base branch)") })
  },
  docs: {
    brief: "mechanical review checks",
    fullDescription: help2(
      [
        "Mechanical review checks of base...HEAD, logged as logs/precheck-<sha>-<inputs>.log and reused for the same",
        'inputs. "must:" lines (empty range, conflict markers, AGENTS.md/CLAUDE.md changed, secrets) exit 1; "look:"',
        "lines need judgment (deleted tests, fewer assertions, skip or lint-off markers, check config, commits to",
        "squash, large files, conflicts with the base branch). Lists the criteria of the last Builder Task's ticket.",
        "Usage: team precheck [feature] [--base REF]"
      ].join("\n"),
      ["a --base that is no commit", ...stateRefusals],
      "team precheck csv --base main"
    )
  }
});

// commands/read.spec.ts
var read3 = buildCommand({
  loader: async () => (await Promise.resolve().then(() => (init_read_impl(), read_impl_exports))).runRead,
  parameters: {
    flags: flags({ last: optional("N", "number of messages (default: 5)") }),
    positional: positional("task-id|role", "Task id, or a role for its last dispatched Task")
  },
  docs: {
    brief: "last transcript messages of a worker",
    fullDescription: help2(
      "The last messages with text of the Task's latest Dispatch.\nUsage: team read [feature] <task-id|role> [--last N]",
      ["no <task-id|role>, or one without a Dispatch in run.json", "a --last that is not a positive number", ...stateRefusals],
      "team read csv builder --last 3"
    )
  }
});

// commands/rereview.spec.ts
var rereview = buildCommand({
  loader: async () => (await Promise.resolve().then(() => (init_rounds_impl(), rounds_impl_exports))).runRereview,
  parameters: { flags: flags(roundFlags) },
  docs: {
    brief: "scoped re-review on the same Reviewer",
    fullDescription: help2(
      [
        "After a fix submitted as implemented: run precheck and send the same Reviewer the prior findings and the",
        "fix delta; records the fix as processed in run.json.",
        "Usage: team rereview [feature] [flags]"
      ].join("\n"),
      [
        "no dispatched Builder Task, the last one is no fix, or it already has its review",
        "a fix whose stored verdict is not implemented, or that answers no review",
        ...dispatchRefusals,
        runRefusal,
        ...stateRefusals
      ],
      "team rereview csv"
    )
  }
});

// commands/retry.spec.ts
var retry = buildCommand({
  loader: async () => (await Promise.resolve().then(() => (init_retry_impl(), retry_impl_exports))).runRetry,
  parameters: {
    flags: flags({
      reason: optional("TEXT", "the error the worker hit; required without --fresh"),
      fresh: toggle("the worker did not fail: start the Task over in a new session, for example a fix round on a new Builder"),
      catalog: optional("ALIAS", "another entry of the Task's tier (default: the entry of the stopped Dispatch)")
    }),
    positional: positional("task-id|role", "Task id, or a role for its last dispatched Task")
  },
  docs: {
    brief: "stop a worker and dispatch its Task to a new one",
    fullDescription: help2(
      [
        "Stop the latest Dispatch of the Task, set the Task ready and dispatch it to a new worker session, never to a",
        "kept terminal; adds a Retry line with the reason to handoff.md.",
        "Usage: team retry [feature] <task-id|role> --reason TEXT | --fresh [--catalog ALIAS]"
      ].join("\n"),
      [
        "neither --reason nor --fresh, a value starting with FILL:",
        "no <task-id|role>, or one without a Dispatch in run.json",
        "a completed Task (a new round is team fix, rereview or start)",
        ...dispatchRefusals,
        runRefusal,
        ...stateRefusals
      ],
      'team retry csv builder --reason "insufficient balance" --catalog codex-work'
    )
  }
});

// commands/review.rules.ts
var reviewMissing = { catalog: "--catalog required (a catalog entry of a tier above the Builder's)" };

// commands/solo.spec.ts
var solo = buildCommand({
  loader: async () => (await Promise.resolve().then(() => (init_solo_impl(), solo_impl_exports))).runSolo,
  parameters: {
    flags: flags({
      role: value("ROLE", "qc"),
      goal: value("TEXT", "what the session works on"),
      scope: optional("TEXT", "limits of the work (default: set by the session within the Goal)"),
      base: optional("REF", "base branch of a new Run (default: branches.base, else main)")
    }),
    positional: positional("feature", "feature name")
  },
  docs: {
    brief: "PO-invoked session with its own Task",
    fullDescription: help2(
      [
        "For a session the PO started: init on the current checkout and branch, spec, Orca Task, Dispatch to this",
        "terminal and prefilled report. A rerun resumes the role's open Task and keeps its report. team submit finishes it,",
        "and with a final verdict closes a Run that solo created (solo opens it again).",
        "Usage: team solo <feature> --role qc --goal TEXT [--scope TEXT] [--base REF]"
      ].join("\n"),
      [
        'no <feature> or one starting with "-", a --role other than qc, no --goal, a value starting with FILL:',
        "not inside a git repo, a config.yaml outside the YAML subset, a malformed run.json",
        "a task-create Orca refuses (its spec is removed), a receipt without an id",
        runRefusal,
        parseRefusal
      ],
      'team solo login --role qc --goal "QC fix/login"'
    )
  }
});

// commands/spec.rules.ts
var specMissing = { role: "<role> required (builder, reviewer, support-engineer)" };

// commands/status.spec.ts
var status = buildCommand({
  loader: async () => (await Promise.resolve().then(() => (init_status_impl(), status_impl_exports))).runStatus,
  parameters: { flags: flags({ json: toggle("print feature, run, stage, next, tasks and warnings as JSON") }) },
  docs: {
    brief: "Tasks, Dispatches, reports and verdicts",
    fullDescription: help2(
      [
        "Prints the stage (planning, building, in review, fix round N, Gate 2 pending or resolved, closed; qc or qc done for a",
        'solo Run) and the next team command ("-" when none is certain), both from run.json, then',
        'the Orca Tasks of the Run with their latest Dispatch, report path and stored verdict ("missing": finished',
        "without one). Warns about a completed or failed build, fix or review no round command processed (a new build records a passed review).",
        "Usage: team status [feature] [--json]"
      ].join("\n"),
      ["a task list Orca refuses", runRefusal, ...stateRefusals],
      "team status csv"
    )
  }
});

// commands/submit.rules.ts
var submitMissing = { report: "<report path> required (the spec's Output)" };

// commands/submit.spec.ts
var refusals = [
  "no report path, a report that does not exist or is not the Task of its Role in run.json, unfilled FILL lines, an empty Evidence (QC: or Findings)",
  "a report that is not the Output file of its Task (an archived one), or of a Dispatch that was replaced",
  "a ## Result that starts with a verdict word; a flag of another role; two verdict flags; a flag without a reason; --verdict missing or outside the list of the role",
  "QC --verdict blocked on a Task already completed by an earlier verdict",
  "Builder implemented: uncommitted changes, no green team verify at HEAD, an open Must fix; Reviewer pass: no green team verify at HEAD",
  "no --from and no Orca session here; --summary or a reason starting with FILL:"
];
var submit = buildCommand({
  loader: async () => (await Promise.resolve().then(() => (init_submit_impl(), submit_impl_exports))).submitReport,
  parameters: {
    flags: flags({
      summary: optional("TEXT", "the worker_done body (default: ## Result)"),
      check: toggle("check only: stores nothing, leaves the report a draft"),
      from: optional("ID", "orca_session_id:... of the worker (default: this session)"),
      verdict: optional("WORD", "QC: ship, fix first, needs human, blocked; Support Engineer: confirmed, not reproduced, needs clarification, blocked"),
      partial: optional("REASON", "Builder: partial"),
      blocked: optional("REASON", "Builder and Reviewer: blocked"),
      failed: optional("REASON", "Builder: failed"),
      inconclusive: optional("REASON", "Reviewer: inconclusive")
    }),
    positional: positional("report", "the Output path of the Task spec")
  },
  docs: {
    brief: "check a worker report, store its verdict and send worker_done",
    fullDescription: help2(
      "Check the prefilled report, store the verdict on its Task, write it into the report and send worker_done\n(outcome failed for blocked and failed). Builder: implemented unless --partial|--blocked|--failed.\nReviewer: Standards and Spec come from the team finding records; changes requested while a Must fix is\nopen or not verified, else pass. QC completes its Task unless blocked; that also closes a Run team solo\ncreated, once all its Tasks are completed QC Tasks.",
      [...refusals, ...stateRefusals],
      'team submit .team/csv/reports/01-builder.md --partial "export of empty files left"'
    )
  }
});

// commands/start.rules.ts
var startMissing = { "spec|role": "<spec|role> required" };

// commands/task.spec.ts
var taskFlags = {
  title: optional("TEXT", "Task title (default: the ticket name or the Goal's first clause, with the kind for a follow-up)"),
  deps: optional("ID,ID", "Tasks this one waits for")
};
var taskRefusals = [
  "a spec that is not a file or was not written by team spec",
  "a Reviewer whose tier is not above every Builder's",
  "a first review whose last Builder Task of the same work is a fix (team rereview, or --kind re-review)",
  "no --title when the ticket file name gives none, a task-create Orca refuses"
];
var task = buildCommand({
  loader: async () => (await Promise.resolve().then(() => (init_task_impl(), task_impl_exports))).runTask,
  parameters: { flags: flags(taskFlags), positional: positional("spec", "path printed by team spec, or its file name in specs/") },
  docs: {
    brief: "create the Orca Task",
    fullDescription: help2(
      "Create the Orca Task from what team spec generated (edits to the file are dropped) and record the Task facts in run.json. Prints the Task id.\nUsage: team task [feature] <spec> [flags]",
      [...taskRefusals, runRefusal, ...stateRefusals],
      "team task csv .team/csv/specs/01-builder.md"
    )
  }
});

// commands/start.spec.ts
var start3 = buildCommand({
  loader: async () => (await Promise.resolve().then(() => (init_start_impl(), start_impl_exports))).runStart,
  parameters: {
    flags: flags({ ...specFlags, ...taskFlags, terminal: terminalFlag }),
    positional: positional("spec|role", "a role writes the spec first; a spec (a path or a file name in specs/) is used as it is")
  },
  docs: {
    brief: "spec + task + dispatch",
    fullDescription: help2(
      "spec, task and dispatch in one step; a spec that start wrote is removed when the Task is refused.\nUsage: team start [feature] <spec|role> [spec, task and dispatch flags]",
      ["spec flags other than --reuse with an existing spec file", ...specRefusals, ...taskRefusals, ...dispatchRefusals, runRefusal, ...stateRefusals],
      'team start csv builder --catalog claude-work --ticket .team/csv/issues/01-export.md --selection "bounded port"'
    )
  }
});

// commands/app.ts
init_task_rules();

// commands/verify.spec.ts
var verify2 = buildCommand({
  loader: async () => (await Promise.resolve().then(() => (init_checks_impl(), checks_impl_exports))).runVerify,
  parameters: { flags: flags({ reuse: toggle("keep a green log at the same clean HEAD and the same commands.verify") }) },
  docs: {
    brief: "run commands.verify and log it",
    fullDescription: help2(
      [
        "Run commands.verify in the feature workspace, logged as logs/verify-<sha>.log with the result per command;",
        "exit 1 when one fails. commands.serial: true waits for other verifies, commands.parallel: true runs the",
        "commands at the same time. With uncommitted changes the log is named -dirty and does not count for submit.",
        "Usage: team verify [feature] [--reuse]"
      ].join("\n"),
      stateRefusals,
      "team verify csv --reuse"
    )
  }
});

// commands/whoami.spec.ts
var whoami = buildCommand({
  loader: async () => (await Promise.resolve().then(() => (init_whoami_impl(), whoami_impl_exports))).runWhoami,
  parameters: { flags: flags({}) },
  docs: {
    brief: "this session's Orca identity",
    fullDescription: help2(
      "Terminal handle, Orca session, agent, kind and repo of this session as JSON, as team init records it; null where unknown.",
      [parseRefusal],
      "team whoami"
    )
  }
});

// commands/app.ts
var command = (route2, missing, more = {}) => ({
  route: route2,
  missing: { "": missing },
  feature: true,
  ...more
});
var commands = {
  init: command(init, initMissing, { feature: false, toggles: ["--here"] }),
  spec: command(spec, specMissing),
  task: command(task, taskMissing),
  dispatch: command(dispatch, dispatchMissing),
  start: command(start3, startMissing),
  review: command(review, reviewMissing),
  fix: command(fix, {}),
  rereview: command(rereview, {}),
  precheck: command(precheck2, {}),
  accept: command(accept, {}),
  status: command(status, {}, { toggles: ["--json"] }),
  board: command(board, boardMissing),
  read: command(read3, {}),
  close: command(close, {}, { toggles: ["--merge", "--remove-worktree", "--delete-branch", "--stop-workers"] }),
  retry: command(retry, {}, { toggles: ["--fresh"] }),
  "pr-preflight": command(prPreflight, {}),
  verify: command(verify2, {}, { toggles: ["--reuse"] }),
  solo: command(solo, { role: "--role must be qc", goal: "--goal required" }, { feature: false }),
  submit: command(submit, submitMissing, { feature: false, toggles: ["--check"] }),
  gate: { route: gate, actions: gateActions, missing: gateMissing, feature: true },
  finding: { route: finding, actions: findingActions, missing: findingMissing, feature: true },
  agents: command(agents, {}, { feature: false, toggles: ["--json", "--check"] }),
  whoami: command(whoami, {}, { feature: false })
};
var isCommand = (name) => Object.hasOwn(commands, name);
var root = buildRouteMap({
  routes: Object.fromEntries(Object.entries(commands).flatMap(([name, c]) => c ? [[name, c.route]] : [])),
  docs: {
    brief: "worktrees, Tasks, workers, reports and gates of a team Run",
    fullDescription: [
      "Usage: team <command> [feature] [args]",
      "",
      "[feature] may be omitted after init: team picks $TEAM_FEATURE, else the feature whose workspace",
      "is the current checkout, else the only feature in .team/.",
      "",
      "team <command> --help: flags and refusals of a command.",
      "Call it as `team ...` or by path, never through a shell variable: the dashboard links the",
      "session to the Run from the command line plus the JSON marker team prints on stderr.",
      "Env: TEAM_FEATURE, TEAM_ORCA_BIN (orca), TEAM_ORCA_ENV (local), AGENT_SKILLS_DIR."
    ].join("\n")
  }
});
function scanMessage(label, args, error) {
  const [name = "", action = ""] = label.split(" ");
  const missing = (param) => commands[name]?.missing[action]?.[param];
  if (error instanceof FlagNotFoundError) {
    return `${label}: unknown ${args.find((a) => a === `--${error.input}` || a.startsWith(`--${error.input}=`)) ?? error.input}`;
  }
  if (error instanceof AliasNotFoundError) {
    const named2 = (missing("NAME") ?? missing("NAME|gate-id")) !== void 0;
    return `${label}: unknown -${error.input}${named2 ? `; ${gateNameRule}` : ""}`;
  }
  if (error instanceof UnexpectedPositionalError) {
    return `${label}: unknown ${error.input}`;
  }
  if (error instanceof UnsatisfiedFlagError) {
    const flag = `--${error.externalFlagName}`;
    const given = args.some((a) => a === flag || a.startsWith(`${flag}=`));
    return `${label}: ${(given ? void 0 : missing(error.externalFlagName)) ?? `${flag} needs a value`}`;
  }
  if (error instanceof UnsatisfiedPositionalError) {
    return `${label}: ${missing(error.placeholder) ?? `${error.placeholder} required`}`;
  }
  if (error instanceof UnexpectedFlagError) {
    return `${label}: --${error.externalFlagName} given twice`;
  }
  return `${label}: ${error.message}`;
}
function application(label, args) {
  const failed = (error) => `team: ${error.message}`;
  const text2 = {
    ...text_en,
    exceptionWhileParsingArguments: (error) => `team: ${scanMessage(label, args, error)}`,
    exceptionWhileLoadingCommandFunction: failed,
    exceptionWhileRunningCommand: failed
  };
  return buildApplication(root, {
    name: "team",
    documentation: { disableAnsiColor: true },
    localization: { loadText: () => text2 },
    determineExitCode: () => 1
  });
}
var helpFlags = /* @__PURE__ */ new Set(["--help", "-h", "--helpAll", "-H"]);
var togglesOf = (name) => /* @__PURE__ */ new Set([...helpFlags, ...commands[name]?.toggles ?? []]);
function refuseToggleValues(name, args) {
  const toggles = togglesOf(name);
  const valued = (arg) => /^--[a-z-]{2,}$/i.test(arg) && !toggles.has(arg);
  let awaiting = false;
  for (const arg of args) {
    const [, flag] = /^(--?[a-z-]+)=/i.exec(arg) ?? [];
    if (!awaiting && flag && toggles.has(flag)) {
      throw new Refusal(`${name}: ${flag} takes no value`);
    }
    awaiting = !awaiting && valued(arg);
  }
}
function normalize(args, toggles) {
  const out = [];
  let awaiting = false;
  for (const arg of args) {
    const [, flag, value2 = ""] = /^(--[a-z-]{2,})=(.*)$/is.exec(arg) ?? [];
    if (awaiting && arg.startsWith("-") && !arg.includes("\n")) {
      out.push(`${out.pop() ?? ""}=${arg}`);
      awaiting = false;
    } else if (!awaiting && flag && (value2 === "" || value2.includes("\n"))) {
      out.push(flag, value2);
    } else {
      out.push(arg);
      awaiting = !awaiting && /^--[a-z-]{2,}$/i.test(arg) && !toggles.has(arg);
    }
  }
  return out;
}
function isFeature(name) {
  try {
    return hasState(name);
  } catch {
    return false;
  }
}
function route(name, args) {
  const { actions, feature: takesFeature } = commands[name] ?? { feature: false };
  const toggles = togglesOf(name);
  const [first = ""] = args;
  const help3 = normalize(args, toggles).some((a) => helpFlags.has(a));
  const candidate = takesFeature && first !== "" && !first.startsWith("-");
  const feature = candidate && isFeature(first) ? first : void 0;
  const skip = feature !== void 0 || help3 && candidate && actions !== void 0 && !Object.hasOwn(actions, first);
  const rest = normalize(skip ? args.slice(1) : args, toggles);
  const action = rest.at(0);
  if (actions && !help3 && !Object.hasOwn(actions, action ?? "")) {
    const names = Object.keys(actions).join("|");
    throw new Refusal(action === void 0 ? `${name}: ${names} required` : `${name}: unknown ${action} (${names})`);
  }
  return { feature, inputs: [name, ...rest], label: actions ? `${name} ${action ?? ""}` : name };
}
async function runApp([name = "", ...args], stdout = process.stdout) {
  const { feature, inputs, label } = isCommand(name) ? route(name, args) : { feature: void 0, inputs: [name], label: name };
  const app = application(label, inputs);
  const streams = { stdout, stderr: process.stderr };
  const context = { process: streams, feature };
  await run(app, inputs, context);
  const code = Number(streams.exitCode);
  process.exitCode = code < 0 ? 1 : code || process.exitCode;
}

// main.ts
var helpWords = /* @__PURE__ */ new Set(["help", "--help", "-h"]);
async function main([name = "help", ...args]) {
  refuseToggleValues("team", [name]);
  refuseToggleValues(name, args);
  if (helpWords.has(name)) {
    await runApp(["--help"]);
  } else if (isCommand(name)) {
    await runApp([name, ...args]);
  } else {
    process.stderr.write(`team: unknown command ${name}
`);
    await runApp(["--help"], process.stderr);
    process.exitCode = 2;
  }
}
try {
  await main(process.argv.slice(2));
} catch (error) {
  process.stderr.write(`team: ${error.message}
`);
  process.exitCode = 1;
}
/*! Bundled license information:

@stricli/core/dist/index.js:
  (* v8 ignore next -- @preserve *)
  (* v8 ignore if -- @preserve *)
  (* v8 ignore else -- @preserve *)
*/
