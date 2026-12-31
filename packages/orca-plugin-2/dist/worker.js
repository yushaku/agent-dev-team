import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);
var __knownSymbol = (name, symbol) => (symbol = Symbol[name]) ? symbol : /* @__PURE__ */ Symbol.for("Symbol." + name);
var __typeError = (msg) => {
  throw TypeError(msg);
};
var __using = (stack, value, async) => {
  if (value != null) {
    if (typeof value !== "object" && typeof value !== "function") __typeError("Object expected");
    var dispose, inner;
    if (async) dispose = value[__knownSymbol("asyncDispose")];
    if (dispose === void 0) {
      dispose = value[__knownSymbol("dispose")];
      if (async) inner = dispose;
    }
    if (typeof dispose !== "function") __typeError("Object not disposable");
    if (inner) dispose = function() {
      try {
        inner.call(this);
      } catch (e) {
        return Promise.reject(e);
      }
    };
    stack.push([async, dispose, value]);
  } else if (async) {
    stack.push([async]);
  }
  return value;
};
var __callDispose = (stack, error, hasError) => {
  var E = typeof SuppressedError === "function" ? SuppressedError : function(e, s, m, _) {
    return _ = Error(m), _.name = "SuppressedError", _.error = e, _.suppressed = s, _;
  };
  var fail = (e) => error = hasError ? new E(e, error, "An error was suppressed during disposal") : (hasError = true, e);
  var next = (it) => {
    while (it = stack.pop()) {
      try {
        var result = it[1] && it[1].call(it[2]);
        if (it[0]) return Promise.resolve(result).then(next, (e) => (fail(e), next()));
      } catch (e) {
        fail(e);
      }
    }
    if (hasError) throw error;
  };
  return next();
};

// ../cli/domain/config.ts
var reviewedRole = (config, role2) => Object.hasOwn(config.roles, role2) ? config.roles[role2].reviews : void 0;
var checkRoles = (config) => (config.roleOrder ?? Object.keys(config.roles)).filter((role2) => reviewedRole(config, role2) !== void 0);
var defaultConfig = {
  base: "main",
  maxAgents: 3,
  catalog: {},
  tiers: { fast: [], work: [], top: [] },
  roles: {
    builder: { tier: "work", skill: "team-builder" },
    reviewer: { tier: "top", skill: "team-reviewer", reviews: "builder" },
    "support-engineer": { tier: "work", skill: "team-support-engineer" }
  },
  policies: {},
  hooks: {}
};

// ../cli/domain/upcast.ts
var upcasters = {};
function upcast(event2) {
  let current = event2;
  let step = upcasters[current.type]?.[current.v];
  while (step) {
    current = step(current);
    step = upcasters[current.type]?.[current.v];
  }
  return current;
}

// ../telemetry/src/events.ts
import { existsSync as existsSync2 } from "node:fs";

// ../telemetry/src/read.ts
import { existsSync } from "node:fs";

// ../telemetry/src/schema.ts
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
var FILTER_ATTRIBUTES = { project: "team.project", feature: "team.feature", runId: "team.run_id", ticket: "team.ticket" };
var EVENT_SEQ = "team.event.seq";
var attributeSql = (name) => `json_extract(attributes, '$."${name}"')`;
var MIGRATIONS = [
  `
  CREATE TABLE resources (id INTEGER PRIMARY KEY, attributes TEXT NOT NULL UNIQUE);
  CREATE TABLE spans (
    trace_id TEXT NOT NULL, span_id TEXT NOT NULL, parent_span_id TEXT, resource_id INTEGER NOT NULL REFERENCES resources,
    name TEXT NOT NULL, kind TEXT NOT NULL, start_ns INTEGER NOT NULL, end_ns INTEGER NOT NULL,
    status TEXT NOT NULL, status_message TEXT, attributes TEXT NOT NULL, links TEXT NOT NULL,
    PRIMARY KEY (trace_id, span_id)
  );
  CREATE TABLE span_events (
    trace_id TEXT NOT NULL, span_id TEXT NOT NULL, time_ns INTEGER NOT NULL, name TEXT NOT NULL, attributes TEXT NOT NULL,
    FOREIGN KEY (trace_id, span_id) REFERENCES spans
  );
  CREATE INDEX span_events_span ON span_events (trace_id, span_id);
  CREATE TABLE logs (
    time_ns INTEGER NOT NULL, severity TEXT NOT NULL, body TEXT NOT NULL, attributes TEXT NOT NULL,
    trace_id TEXT, span_id TEXT, resource_id INTEGER NOT NULL REFERENCES resources
  );
  CREATE TABLE metric_points (
    name TEXT NOT NULL, kind TEXT NOT NULL CHECK (kind IN ('counter', 'gauge', 'histogram')), time_ns INTEGER NOT NULL,
    value REAL NOT NULL, attributes TEXT NOT NULL, resource_id INTEGER NOT NULL REFERENCES resources
  );
  CREATE INDEX spans_time ON spans (start_ns);
  CREATE INDEX spans_trace ON spans (trace_id);
  CREATE INDEX spans_feature ON spans (json_extract(attributes, '$."team.feature"'));
  CREATE INDEX spans_run ON spans (json_extract(attributes, '$."team.run_id"'));
  CREATE INDEX spans_ticket ON spans (json_extract(attributes, '$."team.ticket"'));
  CREATE INDEX logs_time ON logs (time_ns);
  CREATE INDEX logs_trace ON logs (trace_id);
  CREATE INDEX logs_feature ON logs (json_extract(attributes, '$."team.feature"'));
  CREATE INDEX logs_run ON logs (json_extract(attributes, '$."team.run_id"'));
  CREATE INDEX logs_ticket ON logs (json_extract(attributes, '$."team.ticket"'));
  CREATE INDEX metric_points_time ON metric_points (time_ns);
  CREATE INDEX metric_points_feature ON metric_points (json_extract(attributes, '$."team.feature"'));
  CREATE INDEX metric_points_run ON metric_points (json_extract(attributes, '$."team.run_id"'));
  CREATE INDEX metric_points_ticket ON metric_points (json_extract(attributes, '$."team.ticket"'));
  `,
  `
  CREATE UNIQUE INDEX logs_event ON logs (json_extract(attributes, '$."team.project"'), json_extract(attributes, '$."team.event.seq"'))
    WHERE json_extract(attributes, '$."team.event.seq"') IS NOT NULL;
  `
];
var BUSY_MS = 2e3;
var contended = (error) => [5, 6].includes(error.errcode % 256);
var userVersion = (db) => Number(db.prepare("PRAGMA user_version").get()?.["user_version"]);
function migrate(db, migrations = MIGRATIONS) {
  const known = (version) => {
    if (version > migrations.length) {
      throw new Error(`telemetry database is version ${String(version)}, newer than this release's ${String(migrations.length)}; update it`);
    }
    return version;
  };
  if (known(userVersion(db)) === migrations.length) {
    return;
  }
  db.exec("BEGIN IMMEDIATE");
  try {
    for (const migration of migrations.slice(known(userVersion(db)))) {
      db.exec(migration);
    }
    db.exec(`PRAGMA user_version = ${String(migrations.length)}; COMMIT`);
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
function useWal(db) {
  const giveUp = Date.now() + BUSY_MS;
  for (; ; ) {
    try {
      db.exec("PRAGMA journal_mode = WAL");
      return;
    } catch (error) {
      if (!contended(error) || Date.now() > giveUp) {
        throw error;
      }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10);
    }
  }
}
function openDatabase(path) {
  mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  try {
    db.exec(`PRAGMA busy_timeout = ${String(BUSY_MS)}`);
    if (userVersion(db) <= MIGRATIONS.length) {
      useWal(db);
    }
    migrate(db);
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

// ../telemetry/src/read.ts
var text = (value) => String(value);
var json = (value) => JSON.parse(text(value));
var attributes = (row) => json(row["attributes"]);
function select(db, sql, values) {
  const statement = db.prepare(sql);
  statement.setReadBigInts(true);
  return statement.all(...values);
}
function rows(db, table, time3, filter, eventsOnly = false) {
  const sqlOf = (name) => attributeSql(name).replace("attributes", "t.attributes");
  const conditions = [
    [`t.${time3} >= ?`, filter.fromNs],
    [`t.${time3} < ?`, filter.toNs],
    // A caller's shared ReadFilter may carry a trace id; metric_points has no such column.
    ["t.trace_id = ?", table === "metric_points" ? void 0 : filter.traceId],
    ...Object.entries(FILTER_ATTRIBUTES).map(([key, name]) => [
      `${sqlOf(name)} = ?`,
      filter[key]
    ])
  ];
  const used = conditions.filter((condition) => condition[1] !== void 0);
  const all = [...used.map(([sql]) => sql), ...eventsOnly ? [`${sqlOf(EVENT_SEQ)} IS NOT NULL`] : []];
  const where = all.length ? `WHERE ${all.join(" AND ")}` : "";
  return select(
    db,
    `SELECT t.*, r.attributes AS resource FROM ${table} t JOIN resources r ON r.id = t.resource_id ${where} ORDER BY t.${time3}, t.rowid`,
    used.map(([, value]) => value)
  );
}
function read(path, query) {
  if (!existsSync(path)) {
    return [];
  }
  const db = openDatabase(path);
  try {
    return query(db);
  } finally {
    db.close();
  }
}
var traceOf = (row) => ({
  ...row["trace_id"] === null ? {} : { traceId: text(row["trace_id"]) },
  ...row["span_id"] === null ? {} : { spanId: text(row["span_id"]) }
});
var spanEvents = (db, row) => select(db, "SELECT * FROM span_events WHERE trace_id = ? AND span_id = ? ORDER BY time_ns, rowid", [text(row["trace_id"]), text(row["span_id"])]).map(
  (event2) => ({
    timeNs: event2["time_ns"],
    name: text(event2["name"]),
    attributes: attributes(event2)
  })
);
var readSpans = (path, filter = {}) => read(
  path,
  (db) => rows(db, "spans", "start_ns", filter).map((row) => ({
    traceId: text(row["trace_id"]),
    spanId: text(row["span_id"]),
    ...row["parent_span_id"] === null ? {} : { parentSpanId: text(row["parent_span_id"]) },
    name: text(row["name"]),
    kind: text(row["kind"]),
    startNs: row["start_ns"],
    endNs: row["end_ns"],
    status: {
      code: text(row["status"]),
      ...row["status_message"] === null ? {} : { message: text(row["status_message"]) }
    },
    attributes: attributes(row),
    links: json(row["links"]),
    events: spanEvents(db, row),
    resource: json(row["resource"])
  }))
);
var logs = (path, filter, eventsOnly) => read(
  path,
  (db) => rows(db, "logs", "time_ns", filter, eventsOnly).map((row) => ({
    timeNs: row["time_ns"],
    severity: text(row["severity"]),
    body: text(row["body"]),
    attributes: attributes(row),
    ...traceOf(row),
    resource: json(row["resource"])
  }))
);
var readEventLogs = (path, filter) => logs(path, filter, true);

// ../telemetry/src/events.ts
var REVIEW_ROLES = "team.review_roles";
function eventProjects(path) {
  if (!existsSync2(path)) {
    return [];
  }
  const db = openDatabase(path);
  try {
    const sql = `SELECT DISTINCT ${attributeSql(FILTER_ATTRIBUTES.project)} AS project FROM logs WHERE ${attributeSql(EVENT_SEQ)} IS NOT NULL`;
    return db.prepare(sql).all().map((row) => String(row["project"]));
  } finally {
    db.close();
  }
}
function readEvents(path, filter = {}) {
  return readEventLogs(path, filter).map(({ attributes: attributes2, traceId }) => ({
    ...traceId !== void 0 && { traceId },
    project: String(attributes2["team.project"]),
    seq: Number(attributes2[EVENT_SEQ]),
    feature: String(attributes2["team.feature"]),
    runId: String(attributes2["team.run_id"]),
    type: String(attributes2["team.event.type"]),
    v: Number(attributes2["team.event.v"]),
    actor: String(attributes2["team.event.actor"]),
    data: JSON.parse(String(attributes2["team.event.data"])),
    at: String(attributes2["team.event.at"]),
    ...REVIEW_ROLES in attributes2 && { reviewRoles: attributes2[REVIEW_ROLES] }
  })).sort((a, b) => a.project.localeCompare(b.project) || a.seq - b.seq);
}

// ../telemetry/src/location.ts
import { homedir } from "node:os";
import { join } from "node:path";
var telemetryDbPath = (env2) => join(env2["AGENT_TELEMETRY_HOME"] || join(env2["HOME"] || homedir(), ".agents", "telemetry"), "telemetry.db");

// ../orca-plugin/ledger/json.ts
function parse(text3) {
  return JSON.parse(text3);
}
function object(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value : {};
}
function objects(value) {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.map(object);
}
var text2 = (value) => typeof value === "string" ? value : "";
var string = (value) => typeof value === "string" ? value : void 0;
var number = (value) => typeof value === "number" ? value : void 0;
var boolean = (value) => typeof value === "boolean" ? value : void 0;
var unknown = (value) => value;
function array(read3) {
  return (value) => {
    if (!Array.isArray(value)) {
      return;
    }
    return value.flatMap((item) => {
      const result = read3(item);
      return result === void 0 ? [] : [result];
    });
  };
}
function fields(shape) {
  return (value) => {
    if (value === null || typeof value !== "object" || Array.isArray(value)) {
      return;
    }
    const source = object(value);
    const result = { ...source };
    for (const [key, read3] of Object.entries(shape)) {
      if (key in source) {
        const decoded = read3(source[key]);
        if (source[key] !== null && source[key] !== void 0 && decoded === void 0) {
          return;
        }
        result[key] = decoded;
      }
    }
    return result;
  };
}
function dictionary(read3) {
  return (value) => {
    const entries = Object.entries(object(value));
    const result = {};
    for (const [key, item] of entries) {
      const decoded = read3(item);
      if (decoded === void 0) {
        return;
      }
      result[key] = decoded;
    }
    return result;
  };
}
function requiredFields(shape) {
  const read3 = fields(shape);
  return (value) => {
    const result = read3(value);
    if (!result || Object.keys(shape).some((key) => result[key] === void 0)) {
      return;
    }
    return result;
  };
}
function nullable(read3) {
  return (value) => value === null ? null : read3(value);
}
function pair(first, second) {
  return (value) => {
    if (!Array.isArray(value) || value.length !== 2) {
      return;
    }
    const a = first(value[0]), b = second(value[1]);
    return a === void 0 || b === void 0 ? void 0 : [a, b];
  };
}
function required(value) {
  if (value === null || value === void 0) {
    throw new Error("Required value is missing");
  }
  return value;
}

// ../orca-plugin/ledger/adapters/transcript.ts
var usage = fields({
  input_tokens: number,
  output_tokens: number,
  cached_input_tokens: number,
  cache_read_input_tokens: number,
  cache_creation_input_tokens: number,
  cache_write_input_tokens: number,
  reasoning_output_tokens: number,
  output_tokens_details: fields({ thinking_tokens: number }),
  inputTokens: number,
  outputTokens: number,
  cacheReadTokens: number,
  cacheWriteTokens: number,
  input: number,
  output: number,
  cacheRead: number,
  cacheWrite: number,
  reasoning: number,
  total_tokens: number
});
var part = fields({ type: string, text: string, name: string, id: string, input: unknown, arguments: unknown });
var content = (value) => typeof value === "string" ? value : array(part)(value);
var stamp = (value) => typeof value === "number" && Number.isFinite(value) ? new Date(value).toISOString() : string(value);
var nestedCall = fields({ arguments: unknown, args: string, name: string, status: string });
var message = fields({
  role: string,
  content,
  id: string,
  model: string,
  provider: string,
  thinkingLevel: string,
  usage,
  token_usage: usage,
  timestamp: stamp,
  toolCallId: string,
  isError: boolean,
  nestedCalls: fields({ calls: array(nestedCall) }),
  details: fields({ calls: array(nestedCall) })
});
var payload = fields({
  id: string,
  session_id: string,
  cwd: string,
  originator: string,
  model: string,
  effort: string,
  reasoning_effort: string,
  turn_id: string,
  type: string,
  role: string,
  name: string,
  input: unknown,
  arguments: unknown,
  action: unknown,
  git: fields({ branch: string }),
  source: unknown,
  usage,
  info: fields({ last_token_usage: usage, total_token_usage: usage }),
  content: array(part)
});
var readTranscript = fields({
  type: string,
  timestamp: string,
  id: string,
  sessionId: string,
  cwd: string,
  gitBranch: string,
  entrypoint: string,
  isMeta: boolean,
  effort: string,
  perTurnEffort: string,
  name: string,
  provider: string,
  modelId: string,
  thinkingLevel: string,
  model: string,
  usage,
  message,
  payload,
  messages: array(message),
  working_dir: string,
  title: string,
  provider_key: string,
  parent_id: string,
  created_at: string,
  updated_at: string,
  system_prompt: string,
  // Only hook_success content (a string) is read; file and hook_additional_context attachments carry objects or arrays.
  attachment: fields({ type: string, content: (value) => typeof value === "string" ? value : null })
});
function transcript(value) {
  const result = readTranscript(value);
  if (value && !result) {
    throw new TypeError("Invalid transcript record");
  }
  return result;
}

// ../orca-plugin/ledger/config.ts
var env = process.env;

// ../orca-plugin/ledger/adapters/claude.ts
import { existsSync as existsSync4 } from "node:fs";
import { homedir as homedir4 } from "node:os";
import { basename as basename3, join as join5 } from "node:path";

// ../orca-plugin/ledger/session.ts
import { existsSync as existsSync3, readFileSync as readFileSync2, realpathSync as realpathSync3 } from "node:fs";

// ../orca-plugin/ledger/metadata.ts
import { readFileSync, readdirSync, statSync as statSync2, realpathSync as realpathSync2 } from "node:fs";
import { homedir as homedir2 } from "node:os";
import { basename, dirname as dirname2, join as join3, normalize, resolve as resolve2, relative } from "node:path";

// ../orca-plugin/ledger/roots.ts
import { realpathSync, statSync } from "node:fs";
import { join as join2, resolve } from "node:path";
import { fileURLToPath } from "node:url";
function teamRoot() {
  const root = resolve(env.AGENT_TEAM_HOME || fileURLToPath(new URL("../../..", import.meta.url)));
  if (!statSync(join2(root, "skills"), { throwIfNoEntry: false })?.isDirectory()) {
    throw new Error("AGENT_TEAM_HOME must point to a team checkout containing skills/ (" + root + ")");
  }
  return realpathSync(root);
}

// ../orca-plugin/ledger/metadata.ts
var home = homedir2();
var teams = teamRoot();
var skills = env.AGENT_SKILLS_DIR || join3(home, ".agents/skills");
var SENIOR = ["senior-backend", "senior-frontend"];
var SOLO = [...SENIOR, "qc"];
function read2(path) {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return "";
  }
}
function ls(path) {
  try {
    return readdirSync(path);
  } catch {
    return [];
  }
}
function dir(path) {
  return statSync2(path, { throwIfNoEntry: false })?.isDirectory();
}
function installed(base) {
  return ls(base).filter((n) => statSync2(join3(base, n, "SKILL.md"), { throwIfNoEntry: false })?.isFile()).sort();
}
function roleConfig() {
  const roles = {}, known = ["anti-ai", "security", "perf-a11y"];
  for (const name of installed(join3(teams, "skills"))) {
    if (name.startsWith("team-")) {
      const role2 = name.slice(5);
      known.push(role2);
      const text3 = read2(join3(teams, "skills", name, "SKILL.md")).match(/\*\*Runs on:\*\*\s*(.+)/)?.[1];
      if (text3) {
        roles[role2] = {
          agent: null,
          tier: text3.match(/tier (top|work|fast)/)?.[1] || null,
          text: text3.trim().slice(0, 200)
        };
      }
    } else if (["orchestrator", "researcher", "solution-architect", ...SOLO].includes(name)) {
      known.push(name);
    }
  }
  return {
    roles_cfg: { tiers: {}, order: ["fast", "work", "top"], roles },
    known_roles: known.sort(),
    skills_installed: installed(skills)
  };
}
function checkout(cwd) {
  if (!cwd) {
    return null;
  }
  for (let root = resolve2(cwd); ; root = dirname2(root)) {
    const git = join3(root, ".git"), st = statSync2(git, { throwIfNoEntry: false });
    if (st?.isDirectory()) {
      return root;
    }
    if (st?.isFile()) {
      const target = resolve2(
        root,
        read2(git).trim().replace(/^gitdir: /, "")
      );
      const common = read2(join3(target, "commondir")).trim();
      return common ? dirname2(resolve2(target, common)) : null;
    }
    if (dirname2(root) === root) {
      return null;
    }
  }
}
var NO_REPO = "(ngo\xE0i repo)";
function repoOf(cwd) {
  if (!cwd) {
    return [NO_REPO, "?"];
  }
  const p = normalize(cwd), root = checkout(p);
  if (root) {
    return [basename(root), p === root || p.startsWith(root + "/") ? "(main)" : basename(p)];
  }
  const [r, w] = p.startsWith(home + "/orca/workspaces/") ? p.slice((home + "/orca/workspaces/").length).split("/") : [];
  return r && w ? [r, w] : [NO_REPO, p === home || p.startsWith(home + "/") ? "~" + p.slice(home.length) : p];
}

// ../orca-plugin/ledger/session.ts
import { homedir as homedir3 } from "node:os";
import { basename as basename2, dirname as dirname3, isAbsolute, join as join4, resolve as resolve3 } from "node:path";
var solutionArchitect = "solution-architect";
function span(ts, model, effort, tokens2, key, kind, context2) {
  const s = { ts, model, effort, tokens: tokens2, key, kind };
  if (context2) {
    s.context = context2;
  }
  return s;
}
var tsOf = (s) => {
  if (!s) {
    return null;
  }
  const stamp2 = s.replace(" ", "T");
  const ms = Date.parse(/[zZ]|[+-]\d\d:\d\d$/.test(stamp2) ? stamp2 : stamp2 + "Z");
  if (!Number.isFinite(ms)) {
    return null;
  }
  return Math.floor(ms / 1e3) + Number("0." + String(stamp2.match(/\.(\d+)/)?.[1]?.slice(0, 6) || 0));
};
function json2(text3) {
  try {
    return parse(text3);
  } catch {
    return null;
  }
}
var aliases = Object.fromEntries(
  Object.entries({
    builder: "build fix qa qa-tests delivery deliver poc",
    reviewer: "review re-review review+security verify",
    "doc-keeper": "docs doc",
    designer: "design ux",
    "perf-a11y": "perf a11y",
    orchestrator: "close",
    "tech-lead": "product spec pm tidy plan arch architect",
    researcher: "research",
    "support-engineer": "investigate investigator support",
    [solutionArchitect]: "solution sa solution-architect arch-review"
  }).flatMap(([role2, words]) => words.split(" ").map((w) => [w, role2]))
);
var roleFile = /(?:roles|checks)\/([a-z0-9-]+)\.md|skills\/(researcher|solution-architect|senior-backend|senior-frontend|qc)\/SKILL\.md|skills\/team-([a-z0-9-]+)\//;
function role(word) {
  if (Object.hasOwn(aliases, word)) {
    return aliases[word];
  }
  if (["anti-ai", "security", "perf-a11y", "tech-lead", "designer"].includes(word)) {
    return word;
  }
  if (!/^[a-z0-9-]+$/.test(word)) {
    return null;
  }
  const skill = ["orchestrator", solutionArchitect, "researcher", ...SOLO].includes(word) ? word : "team-" + word;
  return existsSync3(join4(teams, "skills", skill, "SKILL.md")) ? word : null;
}
function newSession(agent, id) {
  return {
    agent,
    id,
    cwd: null,
    branch: null,
    start: null,
    end: null,
    originator: null,
    skills: [],
    tasks: [],
    hooks: {},
    dispatcher: false,
    subagent: false,
    spans: [],
    preview: "",
    role_line: null,
    discussion: null
  };
}
function command(args) {
  let v = typeof args === "string" ? json2(args) : args;
  if (!v && typeof args === "string") {
    return Array.from(args.matchAll(/\bcmd\s*:\s*(["'`])((?:\\.|(?!\1).)*)\1/gs), (m) => m[2].replaceAll("\\n", "\n")).join("\n");
  }
  if (v && !Array.isArray(v) && typeof v === "object") {
    v = object(v).command || object(v).cmd;
  }
  if (Array.isArray(v)) {
    return v.filter((x) => String(x).includes(" ")).join("\n") || v.join(" ");
  }
  return typeof v === "string" ? v : "";
}
var valueFlags = /* @__PURE__ */ new Set([
  "-g",
  "--glob",
  "-t",
  "--type",
  "-T",
  "--type-not",
  "-m",
  "--max-count",
  "-A",
  "-B",
  "-C",
  "--include",
  "--exclude",
  "--exclude-dir",
  "-f",
  "--file",
  "--max-depth",
  "--max-columns"
]);
function trackedRepos() {
  try {
    const config = readFileSync2(join4(homedir3(), ".gortex", "config.yaml"), "utf8");
    return new Set([...config.matchAll(/^\s+(?:-\s+)?path:\s*(.+?)\s*$/gm)].map((m) => m[1].replace(/^(['"])(.*)\1$/, "$2")));
  } catch {
    return /* @__PURE__ */ new Set();
  }
}
function mainCheckout(root) {
  try {
    return /^gitdir:\s*(.+)\/\.git\/worktrees\/[^/]+\s*$/.exec(readFileSync2(join4(root, ".git"), "utf8"))?.[1] ?? null;
  } catch {
    return null;
  }
}
function indexedWorktree(dir2) {
  const tracked = trackedRepos();
  if (!tracked.size) {
    return false;
  }
  let start;
  try {
    start = realpathSync3(dir2);
  } catch {
    return false;
  }
  for (let root = start; ; root = dirname3(root)) {
    if (tracked.has(root)) {
      return true;
    }
    if (existsSync3(join4(root, ".git")) || root === dirname3(root)) {
      return tracked.has(mainCheckout(root) ?? "");
    }
  }
}
var gortexTool = /gortex_+(?:explore|search|relations|trace|analyze)$/i;
var gortexCommand = /(?:^|[;&|(\s'"`])gortex\s+(?:call\s+)?(?:explore|search|relations|query|node|trace|flow|analyze|affected|files|context)\b|gortex_+(?:explore|search|relations|trace|analyze)\s*\(/;
function symbolSearch(cmd, cwd, workdir) {
  let indexed = false;
  const dir2 = workdir?.replace(/^~(?=\/|$)/, homedir3());
  const base = searchBase(dir2, cwd);
  if (base) {
    const cd = cmd.match(/^\s*cd\s+("[^"]+"|'[^']+'|\S+)\s*(?:&&|;)/);
    const rel = cd?.[1]?.replace(/^['"]|['"]$/g, "").replace(/^~(?=\/|$)/, homedir3()) || ".";
    indexed = indexedWorktree(resolve3(base, rel));
  }
  const decl = "(?:(?:export\\s+)?(?:async\\s+)?(?:function|class|def|interface|type|const|let|var|func|fn)\\s+)?";
  const ident = decl + "[A-Za-z_$][A-Za-z0-9_$]*", symbol = new RegExp("^" + ident + "(?:\\|" + ident + ")*$");
  const shape = /[a-z][A-Z]|[A-Z][a-z]+[A-Z]|[A-Za-z]_[A-Za-z]|^(?:function|class|def|interface|type|func|fn)\s/;
  function search(argv) {
    while (argv.length && (["rtk", "command", "sudo", "git"].includes(argv[0]) || argv[0].includes("="))) {
      argv.shift();
    }
    if (!["rg", "grep", "egrep"].includes(basename2(argv.shift() || ""))) {
      return false;
    }
    const pats = [];
    for (let i = 0; i < argv.length; i++) {
      const a = argv[i];
      if (a === "-e" || a === "--regexp") {
        pats.push(argv[++i] || "");
        continue;
      }
      if (a.startsWith("--regexp=")) {
        pats.push(a.slice(9));
        continue;
      }
      if (valueFlags.has(a)) {
        i++;
        continue;
      }
      if (a.startsWith("-")) {
        continue;
      }
      if (!pats.length) {
        pats.push(a);
      }
      break;
    }
    return pats.some((p) => symbol.test(p) && shape.test(p));
  }
  return shellWords(cmd.replaceAll("\\b", ""), true).some(search) ? { indexed } : null;
}
function shellWords(cmd, splitCommands) {
  const commands = [[]];
  let word = "", quote = "", escaped = false;
  for (const ch of cmd) {
    if (escaped) {
      word += escapedCharacter(quote, ch);
      escaped = false;
    } else if (ch === "\\" && quote !== "'") {
      escaped = true;
    } else if (quote) {
      if (ch === quote) {
        quote = "";
      } else {
        word += ch;
      }
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (/\s/.test(ch) || splitCommands && /[;&|()<>]/.test(ch)) {
      if (word) {
        required(commands.at(-1)).push(word);
        word = "";
      }
      if (!/\s/.test(ch)) {
        commands.push([]);
      }
    } else {
      word += ch;
    }
  }
  if (quote || escaped) {
    return [];
  }
  if (word) {
    required(commands.at(-1)).push(word);
  }
  return commands;
}
function standardTools(name, args, scan = true) {
  const a = object(typeof args === "string" ? json2(args) : args), events = [];
  if (gortexTool.test(name)) {
    events.push({ kind: "search", mode: "gortex" });
  } else if (/gortex_+read$/i.test(name)) {
    events.push({ kind: "read", name, path: text2(object(a.target).file), partial: true });
  } else if (/^(read|view|read_file)$/i.test(name)) {
    events.push({
      kind: "read",
      name,
      path: text2(a.file_path) || text2(a.path),
      partial: ["limit", "offset", "start_line", "end_line", "view_range", "line_range"].some((k) => a[k])
    });
  } else if (/^(grep|glob|find_files|search_files|agentgrep)$/i.test(name)) {
    events.push({ kind: "search", mode: /glob|find/i.test(name) ? "find" : "grep" });
  }
  if (name === "activate_skill" && typeof a.name === "string") {
    events.push({ kind: "skill", name: a.name });
  } else if (scan) {
    const raw = typeof args === "string" ? args : JSON.stringify(args);
    for (const re of [/\/skills\/([\w.-]+)\/SKILL\.md/g, /orca skills get ([\w.-]+)/g]) {
      for (const m of raw.matchAll(re)) {
        events.push({ kind: "skill", name: m[1] });
      }
    }
  }
  events.push({
    kind: "command",
    command: command(args),
    workdir: typeof a.workdir === "string" ? a.workdir : null,
    text: typeof args === "string" ? args : null
  });
  return events;
}
function applyTool(s, events, ts) {
  recordEvents(events, s, ts);
  const commandEvent = events.find((e) => e.kind === "command");
  const named = events.find((e) => e.kind === "search" || e.kind === "read");
  if (!commandEvent && !named) {
    return;
  }
  const cmd = commandEvent?.command ?? "";
  discussionRead(s, events, cmd);
  s.tool_count = (s.tool_count || 0) + 1;
  recordSearch(s, ts, named, cmd, commandEvent);
  commandRuns(commandEvent, cmd, s, ts);
}
var teamCallers = /* @__PURE__ */ new WeakSet();
var teamCall = /(?:^|[\s;&|('"`/])team\s+(?:init|task|dispatch|start|review|fix|rereview|solo)\b/;
var teamMarker = /(?:\\n|\\r|^|")\{(\\*)"team\1":\1"(?:init|task|dispatch|start)\1",\1"run\1":\1"(run_[0-9a-z]+)\1"/g;
function commandRuns(commandEvent, cmd, s, ts) {
  const text3 = commandEvent?.text ?? null;
  if (teamCall.test(cmd) || text3 !== null && teamCall.test(text3)) {
    teamCallers.add(s);
  }
  for (const m of cmd.matchAll(
    /(?:^|[;&|(\n]|\bsh\s+-l?c\s+['"])\s*(?:rtk\s+(?:proxy\s+)?)?orca\s+orchestration\s+(worker-start|task-create|dispatch|run-use)\b(?![^;&|\n]*--help)/g
  )) {
    s.dispatcher = true;
    const flag = m[1] === "run-use" ? "--id" : "--run";
    const tail = cmd.slice(m.index + m[0].length).split(/[;\n]/, 1)[0];
    const argv = shellWords(tail, false)[0] || [];
    for (const [i, arg] of argv.entries()) {
      const run2 = runArgument(arg, flag, argv, i);
      if (run2 && /^run_[0-9a-z]+$/.test(run2) && s.runs?.at(-1)?.[0] !== run2) {
        (s.runs ??= []).push([run2, ts]);
      }
    }
  }
}
function runArgument(arg, flag, argv, i) {
  if (arg === flag) {
    return argv[i + 1];
  }
  if (arg.startsWith(flag + "=")) {
    return arg.slice(flag.length + 1);
  }
  return "";
}
function recordSearch(s, ts, named, cmd, commandEvent) {
  const search = (k) => (s.search ??= []).push([k, ts]);
  if (named?.kind === "search" && named.mode === "gortex" || gortexCommand.test(cmd)) {
    search("gortex");
  } else if (named?.kind === "read") {
    search(named.partial ? "read_part" : "read_full");
  } else if (named?.kind === "search") {
    search(named.mode);
  } else {
    for (const [kind, re] of Object.entries({
      rg: /(?:^|[;&|(\s'"`])rg\s/,
      grep: /(?:^|[;&|(\s'"`])grep\s/,
      find: /(?:^|[;&|(\s'"`])(?:find|fd)\s/,
      read_full: /(?:^|[;&(\s'"`])cat\s+[^|<>]*[\w/.]/,
      read_part: /(?:^|[;&(\s'"`])(?:head|tail|sed\s+-n)\s+[^|]*[\p{L}\p{N}_/.]+\.[\p{L}\p{N}_]+/u
    })) {
      if (re.test(cmd)) {
        search(kind);
      }
    }
    const symbol = /(?:^|[;&|(\s'"`])(?:rg|grep)\s/.test(cmd) ? symbolSearch(cmd, s.cwd, commandEvent?.workdir ?? null) : null;
    if (symbol) {
      search("rg_symbol");
      if (symbol.indexed) {
        search("rg_symbol_indexed");
      }
    }
  }
}
function discussionRead(s, events, cmd) {
  if ((s.tool_count || 0) < 5 && !s.discussion_read) {
    const read3 = events.find((e) => e.kind === "read" && e.name === "Read"), m = read3?.kind === "read" && roleFile.exec(read3.path);
    s.discussion_read = m && ["researcher", solutionArchitect].includes(m[1] || m[2]) ? m[1] || m[2] : cmd.match(/\b(?:cat|sed|head)\b[^;&|\n]*\b(?:roles\/|skills\/)(researcher|solution-architect)(?:\.md|\/SKILL\.md)/i)?.[1]?.toLowerCase() || null;
  }
}
function recordEvents(events, s, ts) {
  for (const e of events) {
    if (e.kind === "skill") {
      s.skills.push([e.name, ts]);
    } else if (e.kind === "result") {
      teamRuns(s, e.text, ts);
    } else if (e.kind === "run") {
      s.dispatcher = true;
      if (s.runs?.at(-1)?.[0] !== e.id) {
        (s.runs ??= []).push([e.id, ts]);
      }
    }
  }
}
function teamRuns(s, raw, ts) {
  if (!teamCallers.has(s) || !raw.includes("team")) {
    return;
  }
  for (const m of raw.matchAll(teamMarker)) {
    s.dispatcher = true;
    if (s.runs?.at(-1)?.[0] !== m[2]) {
      (s.runs ??= []).push([m[2], ts]);
    }
  }
}
function tasks(s, txt, ts) {
  for (const m of txt.matchAll(/Your task ID is:\s*(task_[0-9a-f]+)/g)) {
    if (s.tasks.at(-1)?.[0] !== m[1]) {
      s.tasks.push([m[1], ts]);
    }
  }
}
function hook(s, txt, ts) {
  const head = (txt || "").slice(0, 200);
  if (head.includes("PONYTAIL MODE ACTIVE")) {
    const hooks = s.hooks ??= {};
    if (!Object.hasOwn(hooks, "ponytail")) {
      hooks.ponytail = [ts, head.match(/level:\s*([\w-]+)/)?.[1] || ""];
    }
  }
}
function finish(s, first) {
  s.preview = Array.from(first.replace(/\s+/g, " ").trim()).slice(0, 160).join("");
  const line = first.match(/^\s*role\s*:\s*(.+)$/im)?.[1] || "";
  const m = roleFile.exec(line);
  s.role_line = m ? role(m[1] || m[2] || m[3]) || m[1] || m[2] || m[3] : role(line.match(/^\s*([a-z][\w+-]*)/i)?.[1]?.toLowerCase() || "");
  s.discussion = discussion(s, first.slice(0, 400));
  const tid = first.match(/Your task ID is:\s*(task_[0-9a-f]+)/)?.[1];
  if (tid && !s.tasks.some((x) => x[0] === tid)) {
    s.tasks.unshift([tid, s.start]);
  }
  return s;
}
function bounds(s, ts) {
  if (ts) {
    s.start = Math.min(s.start ?? ts, ts);
    s.end = Math.max(s.end ?? ts, ts);
  }
}
function branch(s, ts, cwd, branch2, source = "message_context") {
  const prev = s.branch_segments?.at(-1);
  const moved = !!cwd && cwd !== prev?.cwd;
  const ctx = {
    cwd: cwd || prev?.cwd || null,
    branch: branch2 ?? (moved ? null : prev?.branch ?? null),
    branch_source: branchSource(branch2, source, moved, prev)
  };
  if (!sameContext(prev, ctx)) {
    (s.branch_segments ??= []).push({ ...ctx, at: ts });
  }
  return ctx;
}
function branchSource(branch2, source, moved, prev) {
  if (branch2 !== null && branch2 !== void 0) {
    return source;
  }
  if (moved) {
    return "unavailable";
  }
  return prev?.branch_source || "unavailable";
}
function discussion(s, head) {
  if (s.subagent || s.title?.startsWith("Subagent:")) {
    return null;
  }
  if (/\blàm\s+researcher\b|\b(?:act|work)\s+as\s+(?:the\s+)?researcher\b|^\s*role\s*:\s*research(er)?\b/im.test(head)) {
    return "researcher";
  }
  if (/\blàm\s+(?:solution\s+architect(?:ure)?|SA)\b|\b(?:act|work)\s+as\s+(?:the\s+)?solution\s+architect\b|^\s*role\s*:\s*solution\s+architect(?:ure)?\b/im.test(
    head
  )) {
    return solutionArchitect;
  }
  return s.discussion_read || null;
}
function searchBase(dir2, cwd) {
  if (!dir2) {
    return cwd;
  }
  if (isAbsolute(dir2)) {
    return dir2;
  }
  return cwd ? resolve3(cwd, dir2) : null;
}
function escapedCharacter(quote, ch) {
  return quote && ch !== quote && ch !== "\\" ? "\\" + ch : ch;
}
function sameContext(previous, current) {
  return previous !== void 0 && previous.cwd === current.cwd && previous.branch === current.branch && previous.branch_source === current.branch_source;
}

// ../orca-plugin/ledger/adapters/claude.ts
var tools = (name, args) => {
  const a = object(typeof args === "string" ? json2(args) : args);
  const skill = (text2(a.skill) || text2(a.name) || text2(a.command)).split(":").pop()?.replace(/^[/ ]+|[/ ]+$/g, "");
  const events = standardTools(name, args, ["Read", "Bash"].includes(name));
  return name === "Skill" && skill ? [{ kind: "skill", name: skill }, ...events] : events;
};
var tool = (s, name, args, ts) => {
  applyTool(s, tools(name, args), ts);
};
var claude = {
  kind: "claude",
  id: "claude",
  colour: "var(--mauve)",
  root: ".claude/projects",
  capture: { strategy: "jsonl-append", extension: ".jsonl" },
  note: "M\u1ED7i d\xF2ng assistant c\xF3 message.usage (input, cache \u0111\u1ECDc, cache ghi, output, thinking); c\xF9ng message.id l\u1EB7p l\u1EA1i theo t\u1EEBng kh\u1ED1i n\u1ED9i dung n\xEAn ch\u1EC9 \u0111\u1EBFm m\u1ED9t l\u1EA7n, k\u1EC3 c\u1EA3 gi\u1EEFa c\xE1c file. G\u1ED3m c\u1EA3 file subagent.",
  tools,
  parse(path, text3) {
    const s = { ...newSession("claude", basename3(path).replace(/\.jsonl?$/, "")), sid: null };
    s.subagent = path.includes("/subagents/");
    let first = "";
    const records = /* @__PURE__ */ new Map();
    for (const line of text3.split("\n")) {
      const d = transcript(json2(line));
      if (!d) {
        continue;
      }
      const ts = tsOf(d.timestamp), t = d.type;
      if (d.attachment?.type === "hook_success") {
        hook(s, d.attachment.content || "", ts);
        continue;
      }
      if (!/"type":"(?:user|assistant)"/.test(line) || !["user", "assistant"].includes(t || "")) {
        continue;
      }
      const ctx = sessionContext(s, ts, d);
      const m = d.message || {}, content2 = m.content;
      if (t === "user") {
        first = userMessage(content2, first, d, s, ts, line);
      } else {
        assistantMessage(m, records, ts, d, ctx, content2, s);
      }
    }
    s.id = s.subagent ? (s.sid || "?") + ":" + s.id : s.sid || s.id;
    s.spans = Array.from(records.values()).sort((a, b) => (a.ts || 0) - (b.ts || 0));
    return finish(s, first);
  },
  /** A file the replay finds without a session id takes the one of its previous generation. */
  inherits: (s) => !s.sid
};
function sessionContext(s, ts, d) {
  bounds(s, ts);
  s.sid ||= d.sessionId ?? null;
  s.cwd ||= d.cwd ?? null;
  s.branch ||= d.gitBranch ?? null;
  s.originator ||= d.entrypoint ?? null;
  const ctx = branch(s, ts, d.cwd, d.gitBranch);
  return ctx;
}
function assistantMessage(m, records, ts, d, ctx, content2, s) {
  const u = m.usage;
  if (u && m.id && m.model && m.model !== "<synthetic>") {
    records.set(
      m.id,
      span(
        ts,
        m.model,
        d.effort || d.perTurnEffort || null,
        {
          fresh: u.input_tokens || 0,
          cacheRead: u.cache_read_input_tokens || 0,
          cacheWrite: u.cache_creation_input_tokens || 0,
          output: u.output_tokens || 0,
          reasoning: u.output_tokens_details?.thinking_tokens || 0
        },
        m.id,
        "call",
        ctx
      )
    );
  }
  if (Array.isArray(content2)) {
    for (const c of content2) {
      if (c.type === "tool_use") {
        tool(s, c.name || "", c.input || {}, ts);
      }
    }
  }
}
function userMessage(content2, first, d, s, ts, line) {
  const txt = typeof content2 === "string" ? content2 : (content2 || []).filter((c) => c?.type === "text").map((c) => c.text || "").join(" ");
  if (!first && !d.isMeta && !txt.trimStart().startsWith("<")) {
    first = txt;
  }
  tasks(s, txt, ts);
  if (Array.isArray(content2) && content2.some((c) => c.type === "tool_result")) {
    applyTool(s, [{ kind: "result", text: line }], ts);
  }
  for (const [, raw] of txt.matchAll(/<command-name>\/([^<\s]+)<\/command-name>/g)) {
    const name = raw.split(":").at(-1) || "";
    if (raw.includes(":") || [env.AGENT_SKILLS_DIR || join5(homedir4(), ".agents/skills"), join5(homedir4(), ".claude/skills")].some((dir2) => existsSync4(join5(dir2, name)))) {
      applyTool(s, [{ kind: "skill", name }], ts);
    }
  }
  return first;
}

// ../orca-plugin/ledger/adapters/codex.ts
import { basename as basename4 } from "node:path";
var tool2 = (s, name, args, ts) => {
  applyTool(s, standardTools(name, args), ts);
};
var codex = {
  kind: "codex",
  id: "codex",
  colour: "var(--green)",
  root: ".codex/sessions",
  capture: { strategy: "jsonl-append", extension: ".jsonl" },
  note: "M\u1ED7i b\u1EA3n ghi token_usage_record l\xE0 m\u1ED9t l\u01B0\u1EE3t g\u1ECDi; input tr\u1EEB cached_input_tokens (input c\u1EE7a Codex \u0111\xE3 g\u1ED3m cache). Model v\xE0 effort l\u1EA5y t\u1EEB turn_context c\u1EE7a c\xF9ng turn.",
  tools: standardTools,
  parse(path, text3) {
    const s = newSession("codex", basename4(path).replace(/\.jsonl?$/, ""));
    let first = "", ctx = { cwd: null, branch: null }, turn = [null, null], lastTotal = null;
    const turns = /* @__PURE__ */ new Map(), counts = [];
    for (const line of text3.split("\n")) {
      if (captureResult(s, line)) {
        continue;
      }
      const d = transcript(json2(line));
      if (!d) {
        continue;
      }
      const ts = tsOf(d.timestamp), t = d.type;
      const p = d.payload || {};
      bounds(s, ts);
      if (t === "session_meta") {
        ctx = sessionMeta(s, p, ctx, ts);
      } else if (t === "turn_context") {
        ({ turn, ctx } = turnContext(turn, p, s, ctx, ts, turns));
      } else if (t === "token_usage_record" || t === "event_msg" && p.type === "token_count") {
        const record = t === "token_usage_record", u = record ? p.usage || {} : p.info?.last_token_usage;
        const total = totalUsage(p);
        if (!u || !record && total === lastTotal) {
          continue;
        }
        if (!record) {
          lastTotal = total;
        }
        recordUsage(record, turns, p, turn, ctx, u, s, counts, ts);
      } else if (t === "response_item") {
        first = responseItem(p, s, ts, first);
      }
    }
    if (!s.spans.length) {
      s.spans = counts;
    }
    return finish(s, first);
  },
  /** A rollout without its session_meta line takes the session id of its previous generation. */
  inherits: (s, path, text3) => s.id === basename4(path, ".jsonl") && !/"session_meta"/.test(text3)
};
function turnContext(turn, p, s, ctx, ts, turns) {
  turn = [p.model ?? null, p.effort || p.reasoning_effort || null];
  s.cwd ||= p.cwd ?? null;
  ctx = branch(s, ts, p.cwd, p.git?.branch);
  if (p.turn_id) {
    turns.set(p.turn_id, [turn, ctx]);
  }
  return { turn, ctx };
}
function sessionMeta(s, p, ctx, ts) {
  s.id = p.id || p.session_id || s.id;
  s.cwd = p.cwd ?? null;
  s.originator = p.originator ?? null;
  if (object(object(p.source).subagent).other === "guardian") {
    s.auxiliary = true;
  }
  s.branch = p.git?.branch ?? null;
  ctx = branch(s, ts, p.cwd, s.branch, "session");
  return ctx;
}
function recordUsage(record, turns, p, turn, ctx, u, s, counts, ts) {
  const [[model, eff], context2] = record && turns.get(p.turn_id || "") || [turn, ctx];
  const cached = u.cached_input_tokens || 0;
  (record ? s.spans : counts).push(
    span(
      ts,
      model || "?",
      eff,
      {
        fresh: Math.max(0, (u.input_tokens || 0) - cached),
        cacheRead: cached,
        cacheWrite: u.cache_write_input_tokens || 0,
        output: u.output_tokens || 0,
        reasoning: u.reasoning_output_tokens || 0
      },
      null,
      "call",
      context2
    )
  );
}
function responseItem(p, s, ts, first) {
  if (p.type === "message" && p.role === "developer") {
    for (const c of p.content || []) {
      hook(s, c.text || "", ts);
    }
  }
  if (p.type === "message" && p.role === "user") {
    const txt = (p.content || []).map((c) => c?.text || "").join(" ");
    tasks(s, txt, ts);
    if (!first && !/^(<|# AGENTS.md)/.test(txt.trimStart())) {
      first = txt;
    }
  } else if (["custom_tool_call", "function_call", "local_shell_call"].includes(p.type || "") && p.name !== "apply_patch") {
    tool2(s, p.name || "", p.input || p.arguments || p.action || "", ts);
  }
  return first;
}
function captureResult(s, line) {
  if (/"(custom_tool_call_output|function_call_output|reasoning|item_completed|world_state)"/.test(line.slice(0, 220))) {
    if (/"(?:custom_tool_call_output|function_call_output)"/.test(line.slice(0, 220))) {
      applyTool(s, [{ kind: "result", text: line }], tsOf(line.match(/"timestamp":"([^"]+)"/)?.[1]));
    }
    return true;
  }
  return false;
}
function totalUsage(p) {
  return p.info?.total_token_usage?.total_tokens ?? null;
}

// ../orca-plugin/ledger/adapters/command-code.ts
import { basename as basename5 } from "node:path";
var commandCode2 = "command-code";
var tool3 = (s, name, args, ts) => {
  applyTool(s, standardTools(name, args), ts);
};
var commandCode = {
  kind: "commandcode",
  id: commandCode2,
  root: ".commandcode/projects",
  capture: { strategy: "jsonl-append", extension: ".jsonl", exclude: /\.checkpoints\.jsonl$/ },
  note: "JSONL m\u1ED7i phi\xEAn m\u1ED9t file trong projects/<slug>/; m\u1ED7i tin nh\u1EAFn assistant c\xF3 usage (inputTokens \u0111\xE3 g\u1ED3m cache \u0111\u1ECDc, cache ghi, output) l\xE0 m\u1ED9t l\u01B0\u1EE3t g\u1ECDi, \u0111\u1EBFm theo id tin nh\u1EAFn n\xEAn ph\u1EA7n l\u1ECBch s\u1EED \u0111\u01B0\u1EE3c replay kh\xF4ng \u0111\u1EBFm hai l\u1EA7n. Repo l\u1EA5y t\u1EEB cwd c\u1EE7a phi\xEAn; file kh\xF4ng ghi nh\xE1nh n\xEAn ph\u1EA7n l\u1EDBn phi\xEAn kh\xF4ng thu\u1ED9c t\xEDnh theo feature.",
  tools: standardTools,
  parse(path, text3) {
    const s = newSession(commandCode2, basename5(path).replace(/\.jsonl?$/, ""));
    let first = "", ctx = { cwd: null, branch: null };
    const records = /* @__PURE__ */ new Map();
    for (const line of text3.split("\n")) {
      const d = transcript(json2(line));
      if (!d) {
        continue;
      }
      const ts = tsOf(d.timestamp), t = d.type;
      if (t === "session") {
        s.id = d.id || s.id;
        s.cwd = d.cwd ?? null;
        s.originator ??= commandCode2;
        ctx = branch(s, ts, s.cwd, null, "session");
        continue;
      }
      if (t !== "message") {
        continue;
      }
      bounds(s, ts);
      s.cwd ||= d.cwd ?? null;
      const m = d.message || {}, content2 = Array.isArray(m.content) ? m.content : [], txt = content2.filter((c) => c.type === "text").map((c) => c.text || "").join(" ");
      if (m.role === "user") {
        if (!first && !txt.trimStart().startsWith("<")) {
          first = txt;
        }
        tasks(s, txt, ts);
        if (content2.some((c) => c.type === "tool_result")) {
          applyTool(s, [{ kind: "result", text: line }], ts);
        }
      } else if (m.role === "assistant") {
        assistantMessage2(d, s, records, ts, ctx, content2);
      }
    }
    s.spans = Array.from(records.values()).sort((a, b) => (a.ts || 0) - (b.ts || 0));
    return finish(s, first);
  }
};
function assistantMessage2(d, s, records, ts, ctx, content2) {
  const u = d.usage;
  if (u) {
    const cr = u.cacheReadTokens || 0;
    const mid = s.id + ":" + String(d.id);
    if (!records.has(mid)) {
      records.set(
        mid,
        span(
          ts,
          d.model || "?",
          null,
          {
            fresh: Math.max(0, (u.inputTokens || 0) - cr),
            cacheRead: cr,
            cacheWrite: u.cacheWriteTokens || 0,
            output: u.outputTokens || 0,
            reasoning: 0
          },
          mid,
          "call",
          ctx
        )
      );
    }
  }
  for (const c of content2) {
    if (c.type === "tool_use") {
      tool3(s, c.name || "", c.input || {}, ts);
    }
  }
}

// ../orca-plugin/ledger/adapters/hermes.ts
var sessionBase = requiredFields({ id: string, started_at: number });
var sessionExtra = fields({
  title: string,
  cwd: string,
  git_branch: string,
  ended_at: number,
  source: string,
  model: string,
  input_tokens: number,
  cache_read_tokens: number,
  cache_write_tokens: number,
  output_tokens: number,
  reasoning_tokens: number
});
function hermesSession(value) {
  const base = sessionBase(value), extra = sessionExtra(value);
  return base && extra ? { ...base, ...extra } : void 0;
}
var messageBase = requiredFields({ timestamp: number });
var messageExtra = fields({ id: unknown, role: string, content: string, tool_calls: string, tool_name: string, active: number });
function hermesMessage(value) {
  const base = messageBase(value), extra = messageExtra(value);
  return base && extra ? { ...base, ...extra } : void 0;
}
var tools2 = (name, args) => standardTools(name, args, false);
var tool4 = (s, name, args, ts) => {
  applyTool(s, tools2(name, args), ts);
};
function parseHermes(r, messages) {
  const s = newSession("hermes", r.id);
  delete s.hooks;
  s.title = r.title || "";
  s.tool_count = 0;
  s.runs = [];
  s.search = [];
  s.cwd = r.cwd ?? null;
  s.branch = r.git_branch ?? null;
  s.start = r.started_at;
  s.end = r.ended_at || r.started_at;
  s.sid = r.id;
  s.originator = "hermes:" + (r.source || "?");
  let first = "";
  for (const m of messages) {
    if (m.role === "user") {
      let txt = (m.content || "").trimStart();
      const match = txt.match(/^\[IMPORTANT: The user has invoked the "([^"]+)" skill/);
      if (match) {
        applyTool(s, [{ kind: "skill", name: match[1] }], m.timestamp);
        txt = txt.split("The user has provided the following instruction alongside the skill invocation:").slice(1).join("");
      }
      if (!first && !/^[<[]/.test(txt)) {
        first = txt;
      }
    } else if (m.role === "assistant") {
      const calls = objects(json2(m.tool_calls));
      if (Array.isArray(calls)) {
        for (const c of calls) {
          tool4(s, text2(object(c.function).name), object(c.function).arguments || "", m.timestamp);
        }
      }
    } else if (m.role === "tool" && m.tool_name === "skill_view") {
      const name = text2(object(json2(m.content)).name);
      if (name) {
        applyTool(s, [{ kind: "skill", name }], m.timestamp);
      }
    }
  }
  delete s.tool_count;
  s.discussion_read ??= null;
  aggregateUsage(s, r);
  return finish(s, first);
}
var hermes = {
  kind: "hermes",
  id: "hermes",
  colour: "var(--peach)",
  root: ".hermes/state.db",
  capture: {
    strategy: "sqlite-tables",
    tables: [
      { name: "sessions", full: true },
      {
        name: "messages",
        lookBack: 256,
        // Messages are updated in place: a session whose counts or newest rowid changed is rescanned.
        fingerprint: {
          requires: ["session_id", "active", "compacted"],
          sql: "SELECT session_id,count(*) AS n,sum(active) AS active,sum(compacted) AS compacted,CAST(max(rowid) AS TEXT) AS latest FROM messages GROUP BY session_id"
        }
      },
      { name: "system_prompts", optional: true },
      { name: "session_model_usage", full: true, optional: true }
    ]
  },
  note: "SQLite \u0111\u1ECDc ch\u1EC9: m\u1ED9t h\xE0ng sessions m\u1ED7i phi\xEAn v\u1EDBi token t\u1ED5ng h\u1EE3p, x\u1EBFp v\xE0o ng\xE0y b\u1EAFt \u0111\u1EA7u phi\xEAn. Kh\xF4ng c\xF3 s\u1ED1 l\u01B0\u1EE3t g\u1ECDi hay context m\u1ED7i l\u01B0\u1EE3t, n\xEAn kh\xF4ng ph\xE2n b\u1ED5 khi phi\xEAn ch\u1EE9a nhi\u1EC1u Run ho\u1EB7c Task.",
  tools: tools2,
  skillRoot: { path: ".hermes/skills", label: "Hermes" },
  rows: {
    head: ["sessions"],
    children: ["messages"],
    parse(rows2) {
      let session;
      const messages = /* @__PURE__ */ new Map();
      for (const { item, row } of rows2) {
        if (item.startsWith("sessions/")) {
          session = hermesSession(row);
        } else {
          const message3 = hermesMessage(row);
          if (message3) {
            messages.set(message3.id ?? item, message3);
          }
        }
      }
      if (!session || !Number.isFinite(session.started_at)) {
        return null;
      }
      const active = [...messages.values()].filter((r) => r.active === 1).sort((a, b) => a.timestamp - b.timestamp);
      return parseHermes(session, active);
    }
  }
};
function aggregateUsage(s, r) {
  s.spans = [
    span(
      s.start,
      r.model || "unknown",
      null,
      {
        fresh: r.input_tokens || 0,
        cacheRead: r.cache_read_tokens || 0,
        cacheWrite: r.cache_write_tokens || 0,
        output: r.output_tokens || 0,
        reasoning: r.reasoning_tokens || 0
      },
      null,
      "aggregate"
    )
  ];
}

// ../orca-plugin/ledger/adapters/jcode.ts
import { readFileSync as readFileSync3, statSync as statSync3 } from "node:fs";
import { basename as basename6, join as join6, resolve as resolve4 } from "node:path";

// ../orca-plugin/ledger/replay.ts
function union(older, newer, key) {
  const positions = /* @__PURE__ */ new Map();
  older.forEach((value, i2) => {
    const k = key(value);
    const indexes = positions.get(k);
    if (indexes) {
      indexes.push(i2);
    } else {
      positions.set(k, [i2]);
    }
  });
  const counts = /* @__PURE__ */ new Map();
  const matches = newer.map((value) => {
    const k = key(value);
    const count = counts.get(k) || 0;
    counts.set(k, count + 1);
    return positions.get(k)?.[count];
  });
  const shared = new Set(matches);
  const result = [];
  let i = 0;
  function copyUntil(end) {
    while (i < end) {
      if (!shared.has(i)) {
        result.push(older[i]);
      }
      i++;
    }
  }
  const lastAnchor = matches.findLastIndex((index) => index !== void 0);
  newer.forEach((value, n) => {
    if (n > lastAnchor) {
      copyUntil(older.length);
    } else if (matches[n] !== void 0) {
      copyUntil(matches[n]);
    }
    result.push(value);
  });
  copyUntil(older.length);
  return result;
}

// ../orca-plugin/ledger/adapters/jcode.ts
var tool5 = (s, name, args, ts) => {
  applyTool(s, standardTools(name, args), ts);
};
var jcode = {
  kind: "jcode",
  id: "jcode",
  root: ".jcode/sessions",
  capture: { strategy: "json-whole", extension: ".json" },
  note: "M\u1ED7i phi\xEAn l\xE0 m\u1ED9t file JSON; token_usage c\u1EE7a t\u1EEBng tin nh\u1EAFn assistant (input, cache \u0111\u1ECDc, cache ghi, output). Kh\xF4ng c\xF3 effort.",
  tools: standardTools,
  parse(path, text3) {
    const s = newSession("jcode", basename6(path).replace(/\.jsonl?$/, ""));
    let first = "";
    const d = transcript(parse(text3));
    if (!d) {
      throw new Error("Invalid Jcode session");
    }
    s.id = d.id || s.id;
    s.cwd = d.working_dir ?? null;
    s.title = d.title || "";
    s.originator = d.provider_key ?? null;
    s.subagent = !!d.parent_id;
    checkoutBranch(s);
    for (const m of d.messages || []) {
      const content2 = Array.isArray(m.content) ? m.content : [];
      const ts = tsOf(m.timestamp);
      bounds(s, ts);
      if (m.role === "user") {
        const txt = content2.filter((c) => c?.type === "text").map((c) => c.text || "").join(" ");
        tasks(s, txt, ts);
        if (!first && !txt.trimStart().startsWith("<")) {
          first = txt;
        }
      } else if (m.role === "assistant") {
        assistantMessage3(m, s, ts, d, content2);
      }
    }
    s.start ??= tsOf(d.created_at);
    s.end ??= tsOf(d.updated_at);
    finish(s, first);
    if (d.system_prompt?.startsWith("You are the ambient agent")) {
      s.role_line = s.discussion = null;
      s.tasks = [];
    }
    return s;
  },
  /** A whole-file session is rewritten in place: its messages merge by id, or by their content. */
  merge(old, fresh) {
    const a = object(parse(old)), b = object(parse(fresh));
    b.messages = union(
      objects(a.messages),
      objects(b.messages),
      (m) => typeof m.id === "string" || typeof m.id === "number" ? "id:" + String(m.id) : JSON.stringify(m)
    );
    return JSON.stringify(b);
  }
};
function checkoutBranch(s) {
  if (s.cwd) {
    try {
      let git = join6(s.cwd, ".git");
      if (statSync3(git).isFile()) {
        git = resolve4(s.cwd, readFileSync3(git, "utf8").split("gitdir:")[1].trim());
      }
      const ref = readFileSync3(join6(git, "HEAD"), "utf8").trim();
      s.branch = ref.startsWith("ref: refs/heads/") ? ref.slice(16) : ref.slice(0, 8);
    } catch {
    }
  }
}
function assistantMessage3(m, s, ts, d, content2) {
  const u = m.token_usage;
  if (u && Object.keys(u).length) {
    s.spans.push(
      span(
        ts,
        d.model || "?",
        null,
        {
          fresh: u.input_tokens || 0,
          cacheRead: u.cache_read_input_tokens || 0,
          cacheWrite: u.cache_creation_input_tokens || 0,
          output: u.output_tokens || 0,
          reasoning: 0
        },
        null,
        "call"
      )
    );
  }
  for (const c of content2) {
    if (c.type === "tool_use") {
      tool5(s, c.name || "", c.input || {}, ts);
    }
  }
}

// ../orca-plugin/ledger/adapters/opencode.ts
var usageKeys = ["fresh", "cacheRead", "cacheWrite", "output", "reasoning"];
var zero = () => ({ fresh: 0, cacheRead: 0, cacheWrite: 0, output: 0, reasoning: 0 });
var readModel = fields({ id: string, providerID: string, variant: string });
var time = fields({ completed: number, created: number });
var readPart = fields({
  type: string,
  name: string,
  time,
  state: fields({ input: unknown, status: string, output: string, content: array(fields({ text: string })) })
});
var readMessage = fields({
  time,
  text: string,
  model: readModel,
  tokens: fields({ input: number, output: number, reasoning: number, cache: fields({ read: number, write: number }) })
});
var modelName = (m) => {
  if (m?.id) {
    if (m.providerID) {
      return m.providerID + "/" + m.id;
    }
    return m.id;
  }
  return null;
};
var tools3 = (name, args) => {
  const input = args;
  const skill = input.name ?? input.id;
  return name === "skill" && typeof skill === "string" ? [{ kind: "skill", name: skill }, ...standardTools(name, args)] : standardTools(name, args);
};
var tool6 = (s, name, args, ts) => {
  applyTool(s, tools3(name, args), ts);
};
function parseOpenCode(r, messages, parts) {
  const s = newSession("opencode", r.id);
  const sec = (ms) => ms ? ms / 1e3 : null;
  s.sid = r.id;
  s.title = r.title || "";
  s.cwd = r.directory || null;
  s.subagent = !!r.parent_id;
  s.originator = "opencode" + (r.agent ? ":" + r.agent : "");
  bounds(s, sec(r.time_created));
  bounds(s, sec(r.time_updated));
  const byMessage = /* @__PURE__ */ new Map();
  for (const p of parts) {
    const list = byMessage.get(p.message_id || "");
    if (list) {
      list.push(p);
    } else {
      byMessage.set(p.message_id || "", [p]);
    }
  }
  let first = "";
  const sum2 = zero();
  for (const m of [...messages].sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0))) {
    const d = readMessage(json2(m.data)) || {};
    const ts = sec(d.time?.completed ?? d.time?.created ?? m.time_created);
    bounds(s, ts);
    if (m.type === "user") {
      const txt = typeof d.text === "string" ? d.text : "";
      tasks(s, txt, ts);
      if (!first && !txt.trimStart().startsWith("<")) {
        first = txt;
      }
    } else if (m.type === "assistant") {
      assistantUsage(d, sum2, s, ts, m);
    }
    messageTools(byMessage, m, sec, s);
  }
  residualUsage(r, sum2, s);
  delete s.tool_count;
  s.discussion_read ??= null;
  return finish(s, first);
}
var opencode = {
  kind: "opencode",
  id: "opencode",
  colour: "var(--blue)",
  root: ".local/share/opencode/opencode.db",
  capture: {
    strategy: "sqlite-tables",
    tables: [
      { name: "session_v2", full: true },
      // Rows are updated in place (an assistant message gets its tokens when it completes, a tool part its result): a session whose row count or latest time_updated changed is rescanned.
      {
        name: "session_message",
        fingerprint: { sql: "SELECT session_id,count(*) AS n,max(time_updated) AS updated FROM session_message GROUP BY session_id", keyed: "table" }
      },
      {
        name: "session_part",
        where: "type='tool'",
        fingerprint: {
          sql: "SELECT session_id,count(*) AS n,max(time_updated) AS updated FROM session_part WHERE type='tool' GROUP BY session_id",
          keyed: "table"
        }
      }
    ]
  },
  note: "SQLite \u0111\u1ECDc ch\u1EC9 (schema session_v2): m\u1ED7i tin nh\u1EAFn assistant trong session_message l\xE0 m\u1ED9t l\u01B0\u1EE3t g\u1ECDi (input kh\xF4ng g\u1ED3m cache, cache \u0111\u1ECDc, cache ghi, output; reasoning c\u1ED9ng v\xE0o output). Ph\u1EA7n ch\xEAnh gi\u1EEFa t\u1ED5ng c\u1EE7a session_v2 v\xE0 t\u1ED5ng c\xE1c tin nh\u1EAFn (vd. l\u01B0\u1EE3t \u0111\u1EB7t ti\xEAu \u0111\u1EC1) th\xE0nh m\u1ED9t l\u01B0\u1EE3t g\u1ECDi l\xFAc b\u1EAFt \u0111\u1EA7u phi\xEAn. Tool l\u1EA5y t\u1EEB session_part lo\u1EA1i tool.",
  tools: tools3,
  rows: {
    head: ["session_v2"],
    children: ["session_message", "session_part"],
    parse(rows2) {
      let session;
      const messages = /* @__PURE__ */ new Map(), parts = /* @__PURE__ */ new Map();
      for (const { table, row } of rows2) {
        const r = row;
        if (table === "session_v2") {
          if (!session || (r.time_updated ?? 0) >= (session.time_updated ?? 0)) {
            session = r;
          }
          continue;
        }
        const map = table === "session_message" ? messages : parts, key = table === "session_message" ? r.id : String(r.message_id) + "/" + String(r.ordinal), old = map.get(key);
        if (!old || (r.time_updated ?? 0) >= (old.time_updated ?? 0)) {
          map.set(key, r);
        }
      }
      if (!session || !Number.isFinite(session.time_created)) {
        return null;
      }
      return parseOpenCode(session, [...messages.values()], [...parts.values()]);
    }
  }
};
function residualUsage(r, sum2, s) {
  const total = {
    fresh: r.tokens_input || 0,
    cacheRead: r.tokens_cache_read || 0,
    cacheWrite: r.tokens_cache_write || 0,
    output: r.tokens_output || 0,
    reasoning: r.tokens_reasoning || 0
  };
  const rest = zero();
  for (const k of usageKeys) {
    rest[k] = Math.max(0, total[k] - sum2[k]);
  }
  if (usageKeys.some((k) => rest[k] > 0)) {
    const model = readModel(json2(r.model));
    s.spans.unshift(span(s.start, modelName(model) || "?", null, { ...rest, output: rest.output + rest.reasoning }, "oc:" + r.id + ":rest", "residual"));
  }
}
function messageTools(byMessage, m, sec, s) {
  for (const p of (byMessage.get(m.id || "") || []).sort((a, b) => (a.ordinal ?? 0) - (b.ordinal ?? 0))) {
    const c = readPart(json2(p.data));
    if (c?.type !== "tool" || !c.name) {
      continue;
    }
    const input = c.state?.input || {}, at = sec(c.time?.completed ?? c.time?.created ?? p.time_created);
    tool6(s, c.name, input, at);
    const out = c.state?.status === "completed" ? c.state.output ?? (c.state.content || []).map((x) => x.text || "").join("\n") : "";
    if (typeof out === "string" && out) {
      applyTool(s, [{ kind: "result", text: JSON.stringify(out) }], at);
    }
  }
}
function assistantUsage(d, sum2, s, ts, m) {
  const t = d.tokens || {}, u = { fresh: t.input || 0, cacheRead: t.cache?.read || 0, cacheWrite: t.cache?.write || 0, output: t.output || 0, reasoning: t.reasoning || 0 };
  for (const k of usageKeys) {
    sum2[k] += u[k];
  }
  if (usageKeys.some((k) => u[k] > 0)) {
    const variant = d.model?.variant;
    s.spans.push(
      span(
        ts,
        modelName(d.model) || "?",
        variant && variant !== "default" ? variant : null,
        { ...u, output: u.output + u.reasoning },
        "oc:" + String(m.id),
        "call"
      )
    );
  }
}

// ../orca-plugin/ledger/adapters/pi.ts
import { basename as basename7 } from "node:path";
var tool7 = (s, name, args, ts) => {
  applyTool(s, standardTools(name, args), ts);
};
var pi = {
  kind: "pi",
  id: "pi",
  root: ".pi/agent/sessions",
  capture: { strategy: "jsonl-append", extension: ".jsonl" },
  note: "JSONL: c\u1ED9ng input, cacheRead, cacheWrite v\xE0 output c\u1EE7a assistant, usage, compaction v\xE0 branch_summary tr\xEAn m\u1ECDi nh\xE1nh l\u1ECBch s\u1EED; reasoning n\u1EB1m trong output. ID v\xE0 th\u1EDDi \u0111i\u1EC3m b\u1EA3n ghi ch\u1ED1ng \u0111\u1EBFm tr\xF9ng khi fork/replay. Model gi\u1EEF provider; Run l\u1EA5y t\u1EEB l\u1EC7nh \u0111i\u1EC1u ph\u1ED1i v\xE0 bi\xEAn nh\u1EADn t\u1EA1o Run th\xE0nh c\xF4ng.",
  tools: standardTools,
  parse(path, text3) {
    const s = newSession("pi", basename7(path).replace(/\.jsonl?$/, ""));
    let first = "", ctx = { cwd: null, branch: null };
    const turn = [null, null];
    const records = /* @__PURE__ */ new Map();
    const piRunCreates = /* @__PURE__ */ new Set();
    const createsRun = (args) => shellWords(command(args), true).some(
      (argv) => argv.some((word, i) => basename7(word) === "orca" && argv[i + 1] === "orchestration" && argv[i + 2] === "run-create") && !argv.includes("--help")
    );
    for (const line of text3.split("\n")) {
      const d = transcript(json2(line));
      if (!d) {
        continue;
      }
      const ts = tsOf(d.timestamp), t = d.type;
      bounds(s, ts);
      ctx = sessionContext2(t, s, d, ctx, ts, turn);
      const m = d.message || {}, content2 = Array.isArray(m.content) ? m.content : [], txt = typeof m.content === "string" ? m.content : content2.filter((c) => c.type === "text").map((c) => c.text || "").join("\n");
      if (t === "message" && m.role === "user") {
        if (!first) {
          first = txt;
        }
        tasks(s, txt, ts);
      }
      assistantTools(t, m, content2, s, ts, createsRun, piRunCreates);
      if (t === "message" && m.role === "toolResult") {
        toolResult(piRunCreates, m, s, ts, createsRun, line, txt);
      }
      const usage2 = messageUsage(t, m, d);
      if (usage2) {
        recordUsage2(m, d, s, records, ts, turn, usage2, ctx);
      }
    }
    s.spans = Array.from(records.values()).sort((a, b) => (a.ts || 0) - (b.ts || 0));
    return finish(s, first);
  },
  /** A session file without its header takes the session id of its previous generation. */
  inherits: (s, path, text3) => s.id === basename7(path, ".jsonl") && !/"type"\s*:\s*"session"/.test(text3)
};
function messageUsage(t, m, d) {
  if (t === "message" && m.role === "assistant") {
    return m.usage;
  }
  if (["usage", "compaction", "branch_summary"].includes(t || "")) {
    return d.usage;
  }
  return null;
}
function recordUsage2(m, d, s, records, ts, turn, usage2, ctx) {
  const provider = m.provider || d.provider, model = m.model || d.model, key = "pi:" + (d.id ? d.id + ":" + String(d.timestamp) : s.id + ":" + String(d.timestamp));
  records.set(
    key,
    span(
      ts,
      usageModel(model, provider, turn),
      m.thinkingLevel ?? turn[1],
      {
        fresh: usage2.input || 0,
        cacheRead: usage2.cacheRead || 0,
        cacheWrite: usage2.cacheWrite || 0,
        output: usage2.output || 0,
        reasoning: usage2.reasoning || 0
      },
      key,
      "call",
      ctx
    )
  );
}
function usageModel(model, provider, turn) {
  if (model) {
    if (provider) {
      return provider + "/" + model;
    }
    return model;
  }
  return turn[0] || "?";
}
function toolResult(piRunCreates, m, s, ts, createsRun, line, txt) {
  let created = piRunCreates.delete(m.toolCallId || "");
  const nested = m.nestedCalls?.calls || m.details?.calls || [];
  for (const c of nested) {
    const args = c.arguments || json2(c.args) || {};
    tool7(s, c.name || "", args, ts);
    if (c.status === "ok" && createsRun(args)) {
      created = true;
    }
  }
  if (!m.isError) {
    applyTool(s, [{ kind: "result", text: line }], ts);
  }
  if (created && !m.isError) {
    for (const line2 of txt.split("\n")) {
      const receipt = object(json2(line2)), run2 = receipt.ok === true ? object(receipt.result).runId || object(object(receipt.result).run).id : null;
      if (typeof run2 === "string" && /^run_[0-9a-z]+$/.test(run2)) {
        applyTool(s, [{ kind: "run", id: run2 }], ts);
      }
    }
  }
}
function assistantTools(t, m, content2, s, ts, createsRun, piRunCreates) {
  if (t === "message" && m.role === "assistant") {
    for (const c of content2) {
      if (c.type === "toolCall") {
        tool7(s, c.name || "", c.arguments || {}, ts);
        if (createsRun(c.arguments)) {
          piRunCreates.add(c.id || "");
        }
      }
    }
  }
}
function sessionContext2(t, s, d, ctx, ts, turn) {
  if (t === "session") {
    s.id = d.id || s.id;
    s.cwd = d.cwd ?? null;
    ctx = branch(s, ts, s.cwd, null, "session");
  } else if (t === "session_info") {
    s.title = d.name || "";
  } else if (t === "model_change") {
    turn[0] = d.provider ? d.provider + "/" + (d.modelId || "") : d.modelId || null;
  } else if (t === "thinking_level_change") {
    turn[1] = d.thinkingLevel ?? null;
  }
  return ctx;
}

// ../orca-plugin/ledger/adapters/rtk.ts
var rtk = {
  kind: "rtk",
  root: "Library/Application Support/rtk/history.db",
  commands: "commands",
  capture: { strategy: "sqlite-tables", tables: [{ name: "commands" }] },
  note: "SQLite \u0111\u1ECDc ch\u1EC9: m\u1ED7i l\u1EC7nh RTK l\xE0 m\u1ED9t b\u1EA3n ghi commands (token g\u1ED1c, token ti\u1EBFt ki\u1EC7m, th\u1EDDi gian ch\u1EA1y, d\u1EF1 \xE1n)."
};

// ../orca-plugin/ledger/registry.ts
var SOURCES = [claude, codex, jcode, pi, hermes, rtk, opencode, commandCode];
var isAgent = (source) => "tools" in source;
var adapters = () => SOURCES.filter(isAgent);
var sourceOf = (kind) => SOURCES.find((s) => s.kind === kind);

// ../orca-plugin/ledger/derived.ts
var PARSER_VERSION = 16;

// ../orca-plugin/ledger/orca-json.ts
function entity(shape) {
  const read3 = fields(shape);
  return (value) => {
    const result = read3(value);
    const id = typeof value === "object" && value !== null && "id" in value ? string(value.id) : void 0;
    return result && id ? { ...result, id } : void 0;
  };
}
var run = entity({ status: string, objective: string, created_at: string, coordinator_handle: string });
var task = fields({ id: string, title: string, task_title: string, spec: string, status: string, created_at: string, completed_at: string });
var gate = fields({ id: string, task_id: string, question: string, resolution: string, status: string, created_at: string, resolved_at: string });
var worker = fields({
  dispatchId: string,
  taskId: string,
  agentTerminalHandle: string,
  runId: string,
  dispatchStatus: string,
  worktreeId: string,
  startOptions: fields({ launch: fields({ effective: fields({ agent: string, model: string, effort: string }) }) })
});
var message2 = fields({ id: string, from_handle: string, to_handle: string, created_at: string, subject: string, type: string, body: string });
var orcaResult = fields({
  runs: array(run),
  tasks: array(task),
  gates: array(gate),
  workers: array(worker),
  messages: array(message2),
  dispatch: fields({ taskId: string, dispatchedAt: string, completedAt: string }),
  worker,
  nextCursor: string,
  page: fields({ nextCursor: string, hasMore: boolean }),
  scope: fields({ source: string })
});
var measurement = fields({ kind: string, round: number, cause: string });
var routingEntry = fields({ task: string, tier: string, catalog: string, agent: string, model: string, effort: string, dispatch: string });

// ../orca-plugin/ledger/run-data.ts
import { realpathSync as realpathSync4 } from "node:fs";
import { basename as basename8, isAbsolute as isAbsolute2 } from "node:path";
function measurement2(t) {
  const match = /^Measurement:\s*(.+)$/m.exec(t.spec || "");
  const result = { kind: "unknown", round: null, cause: null, source: "unknown" };
  if (match) {
    const d = measurement(json2(match[1]));
    if (!d) {
      return result;
    }
    if (["build", "review", "fix", "re-review", "delivery", "close", "spec", "qa", "merge", "other"].includes(d.kind || "")) {
      Object.assign(result, { kind: d.kind, source: "metadata" });
    }
    if (typeof d.round === "number" && Number.isInteger(d.round) && d.round > 0) {
      result.round = d.round;
    }
    if (["defect", "requirements", "scope", "standards"].includes(d.cause || "")) {
      result.cause = d.cause || null;
    }
  } else {
    const title = (t.task_title || t.title || "").toLowerCase();
    const kind = titleKind(title);
    if (kind) {
      Object.assign(result, { kind, source: "title" });
    }
  }
  return result;
}
function titleKind(title) {
  if (/\bre-?review\b/.test(title)) {
    return "re-review";
  }
  if (/\bfix\b/.test(title)) {
    return "fix";
  }
  return {
    builder: "build",
    build: "build",
    reviewer: "review",
    review: "review",
    verify: "review",
    delivery: "delivery",
    deliver: "delivery",
    close: "close",
    spec: "spec",
    qa: "qa"
  }[title.split(":")[0].trim()];
}
function routing(t) {
  const raw = Array.from((t.spec || "").matchAll(/^Routing:\s*(.+)$/gm), (m) => routingEntry(json2(m[1])));
  const path = t.spec?.match(/^Routing-log:\s*(.+)$/m)?.[1].trim();
  if (path && isAbsolute2(path) && path.includes("/.team/") && basename8(path) === "routing.jsonl") {
    try {
      const real = realpathSync4(path), team = realpathSync4(path.split("/.team/")[0] + "/.team");
      if (real.startsWith(team + "/")) {
        raw.push(
          ...read2(real).split("\n").map((line) => routingEntry(json2(line))).filter((x) => x?.task === t.id)
        );
      }
    } catch {
    }
  }
  return raw.filter((d) => d && ["top", "work", "fast"].includes(d.tier || "") && !!d.catalog?.trim() && !!d.agent?.trim() && true).map(
    (d) => Object.fromEntries(
      ["tier", "catalog", "agent", "model", "effort", "dispatch"].map((k) => [k, d?.[k] ?? null])
    )
  );
}
function stage(r, ts, gs) {
  if (r.status === "merged" || r.status === "cancelled" || r.status === "canceled") {
    return r.status === "canceled" ? "cancelled" : r.status;
  }
  if (ts.some((t) => t.measurement.kind === "merge" && t.status === "completed")) {
    return "merged";
  }
  const pending = gs.filter((g) => g.kind === "pending");
  if (pending.length) {
    return pending.some((g) => g.stage === "delivery") ? "awaiting_delivery" : "awaiting_approval";
  }
  for (const s of ["failed", "blocked"]) {
    if (ts.some((t) => t.status === s)) {
      return s;
    }
  }
  if (ts.length && ts.every((t) => ["cancelled", "canceled"].includes(t.status))) {
    return "cancelled";
  }
  if (ts.some((t) => !["completed", "cancelled", "canceled"].includes(t.status))) {
    return "in_progress";
  }
  return gs.some((g) => g.stage === "delivery" && g.kind === "approve") && ts.some((t) => t.measurement.kind === "delivery" && t.status === "completed") ? "delivered" : "unknown";
}
function runData(rows2, now, fetched_at) {
  const details = /* @__PURE__ */ new Map(), listed = /* @__PURE__ */ new Map(), dispatches2 = [], tasks2 = /* @__PURE__ */ new Map(), runs = [];
  readRunRows(rows2, listed, dispatches2, details);
  const errors = [];
  for (const r of listed.values()) {
    const rid = r.id, info = details.get(rid) || {};
    if (!info.tasks || !info.gates || !info.workers) {
      errors.push(rid);
      continue;
    }
    const rtasks = runTasks(info.tasks, rid, tasks2);
    const gates = info.gates.map((g) => {
      const answer = (g.resolution || "").trim(), kind = gateKind(g.status, answer);
      return {
        id: g.id,
        task: g.task_id ?? null,
        question: g.question || "",
        answer,
        kind,
        stage: tasks2.get(g.task_id)?.measurement.kind === "close" || /^\[gate2\]/.test(g.question || "") ? "delivery" : "other",
        created: tsOf(g.created_at),
        resolved: tsOf(g.resolved_at)
      };
    });
    const { workers, known, events } = runEvents(info.workers, dispatches2, tasks2, gates);
    inboxEvents(rid, r, workers, known, tasks2, info, events);
    events.sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));
    const state = stage(r, rtasks, gates), objective = (r.objective || "").slice(0, 160), created = tsOf(r.created_at);
    dispatchTasks(dispatches2, tasks2, rid);
    const {
      repo,
      delivered_at,
      end,
      wait,
      attention
    } = runTiming(rtasks, objective, gates, state, now);
    runs.push({
      id: rid,
      ...r.coordinator_handle ? { coordinator_handle: r.coordinator_handle } : {},
      objective,
      created,
      tasks: rtasks,
      gates,
      stage: state,
      events,
      messages_available: !!info.messages,
      messages_limited: (info.messages?.length || 0) >= 500,
      repo,
      delivered_at,
      lead_seconds: created ? Math.max(0, end - created) : null,
      gate_wait_seconds: wait,
      attention
    });
  }
  return {
    runs,
    tasks: tasks2,
    dispatches: dispatches2,
    available: fetched_at !== null,
    error: errors.length ? "Thi\u1EBFu d\u1EEF li\u1EC7u Orca: " + errors.join(", ") : null,
    fetched_at
  };
}
function readRunRows(rows2, listed, dispatches2, details) {
  for (const { path, data } of rows2) {
    const [cmd, ...args] = array(string)(parse(String(path))) || [];
    const d = orcaResult(parse(String(data)));
    if (!d) {
      continue;
    }
    if (cmd === "run-list") {
      for (const r of d.runs || []) {
        listed.set(r.id, r);
      }
      continue;
    }
    if (cmd === "worker-show") {
      workerDispatch(d, dispatches2, args);
      continue;
    }
    const rid = args[args.indexOf("--run") + 1];
    if (!details.has(rid)) {
      details.set(rid, {});
    }
    const info = required(details.get(rid));
    for (const key of ["tasks", "gates", "workers", "messages"]) {
      if (d[key]) {
        Object.assign(info, {
          [key]: [...info[key] || [], ...d[key].filter((entry) => key === "workers" || "id" in entry && typeof entry.id === "string")]
        });
      }
    }
  }
}
function workerDispatch(d, dispatches2, args) {
  const v = d.dispatch || {}, w = d.worker || {}, e = w.startOptions?.launch?.effective || {};
  dispatches2.push({
    id: args[1],
    task: v.taskId,
    agent: e.agent ?? null,
    model: e.model ?? null,
    effort: e.effort ?? null,
    wt: (w.worktreeId || "").split("::").at(-1),
    from: tsOf(v.dispatchedAt),
    to: tsOf(v.completedAt)
  });
}
function runTiming(rtasks, objective, gates, state, now) {
  const repos = rtasks.map((t) => t.repo).filter((r) => r && r !== NO_REPO);
  const repo = repos.sort((a, b) => repos.filter((r) => r === b).length - repos.filter((r) => r === a).length)[0] || NO_REPO;
  const delivery = gates.filter((g) => g.stage === "delivery" && g.kind === "approve" && !!g.resolved).map((g) => g.resolved);
  const delivered_at = ["delivered", "merged"].includes(state) && delivery.length ? Math.max(...delivery) : null, end = delivered_at || now;
  let last = 0, wait = 0;
  for (const g of gates.filter((g2) => !!g2.created && g2.created <= end).sort((a, b) => a.created - b.created)) {
    const b = Math.min(end, g.resolved || end);
    wait += Math.max(0, b - Math.max(last, g.created));
    last = Math.max(last, b);
  }
  const attention = gates.filter((g) => g.kind === "pending").map((g) => ({
    kind: "gate",
    text: g.question,
    waiting_seconds: g.created ? Math.max(0, now - g.created) : null
  }));
  attention.push(
    ...rtasks.filter((t) => ["blocked", "failed"].includes(t.status)).map((t) => ({ kind: "task", text: t.title, waiting_seconds: null }))
  );
  return { repo, delivered_at, end, wait, attention };
}
function dispatchTasks(dispatches2, tasks2, rid) {
  for (const d of dispatches2) {
    const t = tasks2.get(d.task);
    if (t?.run !== rid) {
      continue;
    }
    const rt = t.routing.find((x) => x.dispatch === d.id) || (t.routing.length === 1 ? t.routing[0] : void 0);
    Object.assign(t, { agent: d.agent ?? rt?.agent ?? null, model: d.model ?? rt?.model ?? null, effort: d.effort ?? rt?.effort ?? null });
    if (d.from) {
      t.started = Math.min(t.started || d.from, d.from);
    }
    if (d.to) {
      t.ended = Math.max(t.ended || d.to, d.to);
    }
    [t.repo, t.worktree] = d.wt ? repoOf(d.wt) : [null, null];
  }
}
function inboxEvents(rid, r, workers, known, tasks2, info, events) {
  function endpoint(handle, at) {
    if (handle === "run:" + rid || handle && handle === r.coordinator_handle) {
      return ["Orchestrator", false, null, "coordinator"];
    }
    const w = workers.find((w2) => w2.dispatchId === handle?.replace(/^dispatch:/, "")) || workers.filter((w2) => {
      const from = known.get(w2.dispatchId)?.from;
      return w2.agentTerminalHandle === handle && from !== null && from !== void 0 && from > 0 && from <= at;
    }).sort((a, b) => (known.get(b.dispatchId)?.from ?? 0) - (known.get(a.dispatchId)?.from ?? 0)).at(0);
    return w ? [tasks2.get(w.taskId)?.title || w.dispatchId, true, w.taskId ?? null, w.agentTerminalHandle || w.dispatchId] : [handle || "Kh\xF4ng r\xF5", false, null, handle || "unknown"];
  }
  for (const m of info.messages || []) {
    const at = tsOf(m.created_at);
    if (!at) {
      continue;
    }
    const [from, sw, from_task, from_actor] = endpoint(m.from_handle, at), [to, tw, to_task, to_actor] = endpoint(m.to_handle, at);
    events.push({
      id: m.id,
      at,
      kind: sw && tw ? "peer" : "message",
      from,
      to,
      text: m.subject || m.type || "Tin nh\u1EAFn",
      body: m.body || "",
      type: m.type ?? null,
      from_task,
      to_task,
      from_actor,
      to_actor
    });
  }
}
function runEvents(entries, dispatches2, tasks2, gates) {
  const events = [];
  const workers = entries.filter((w) => !!w.dispatchId);
  const known = new Map(dispatches2.map((d) => [d.id, d]));
  for (const w of workers) {
    const d = known.get(w.dispatchId), t = tasks2.get(w.taskId);
    if (d?.from) {
      events.push({
        id: "dispatch:" + d.id,
        at: d.from,
        kind: "dispatch",
        from: "Orchestrator",
        to: t?.title || d.id,
        text: "Giao vi\u1EC7c",
        body: d.id,
        from_actor: "coordinator",
        to_actor: w.agentTerminalHandle || d.id,
        to_task: w.taskId ?? null
      });
    }
  }
  gateEvents(gates, events);
  return { workers, known, events };
}
function gateEvents(gates, events) {
  for (const g of gates) {
    for (const answer of [false, true]) {
      gateEvent(g, answer, events);
    }
  }
}
function gateEvent(g, answer, events) {
  const at = answer ? g.resolved : g.created;
  if (!at) {
    return;
  }
  const kind = answer ? "gate_answer" : "gate_question";
  events.push({
    id: g.id + ":" + kind,
    at,
    kind,
    from: answer ? "PO" : "Orchestrator",
    to: answer ? "Orchestrator" : "PO",
    from_actor: answer ? "po" : "coordinator",
    to_actor: answer ? "coordinator" : "po",
    text: answer ? g.answer : g.question,
    body: answer ? g.question : ""
  });
}
function runTasks(entries, rid, tasks2) {
  return entries.map((t) => {
    const title = t.task_title || t.title || "", m = measurement2(t), text3 = title.trim().replace(/^[#\s]*(?:task:\s*)?/i, "");
    const head = (text3.includes(":") ? text3.split(":")[0] : text3.split(/\s/)[0]).toLowerCase();
    const roleId = head.split(/[\s+/,]+/).map((w) => role(w) || role(w.replace(/-\w*\d\w*$/, "")) || role(w.split("-")[0])).find(Boolean);
    const task2 = {
      id: t.id,
      run: rid,
      title: title.slice(0, 120),
      role: role(t.spec?.match(/^Role:[ \t]*([a-z-]+)/im)?.[1].toLowerCase() || "") || roleId || (["qa", "delivery"].includes(m.kind) ? "builder" : null),
      status: t.status ?? null,
      created: tsOf(t.created_at),
      completed: tsOf(t.completed_at),
      agent: null,
      model: null,
      effort: null,
      repo: null,
      worktree: null,
      measurement: m,
      routing: routing(t)
    };
    tasks2.set(t.id, task2);
    return task2;
  });
}
function gateKind(status, answer) {
  if (status !== "resolved") {
    return "pending";
  }
  if (/^approve/i.test(answer)) {
    return "approve";
  }
  return /^changes/i.test(answer) ? "changes" : "other";
}

// src/ledger.ts
import { existsSync as existsSync5 } from "node:fs";
import { homedir as homedir5 } from "node:os";
import { join as join7 } from "node:path";
import { DatabaseSync as DatabaseSync2 } from "node:sqlite";
function openLedger() {
  const path = join7(process.env["AGENT_LEDGER_HOME"] || join7(homedir5(), ".agents/ledger"), "ledger.sqlite");
  return existsSync5(path) ? new DatabaseSync2(path, { readOnly: true, timeout: 3e3 }) : null;
}

// src/handoffs.ts
function readHandoffs({ runId }) {
  var _stack = [];
  try {
    const db = __using(_stack, openLedger());
    if (!db?.prepare("SELECT 1 FROM sqlite_schema WHERE name = 'dashboard_orca'").get()) {
      return null;
    }
    const rows2 = db.prepare("SELECT path,data FROM dashboard_orca WHERE version=? ORDER BY source").all(PARSER_VERSION);
    const { runs, dispatches: dispatches2 } = runData(rows2, Date.now() / 1e3, null);
    const run2 = runs.find(({ id }) => id === runId);
    if (!run2) {
      return null;
    }
    const tasks2 = new Map(run2.tasks.map((task2) => [task2.id, task2]));
    const blocks = [];
    for (const dispatch of dispatches2) {
      const task2 = dispatch.task ? tasks2.get(dispatch.task) : void 0;
      if (task2 && dispatch.from !== null) {
        blocks.push({
          title: task2.title || "Giao vi\u1EC7c",
          role: task2.role || "Worker",
          start: dispatch.from,
          end: dispatch.to,
          kind: "worker"
        });
      }
    }
    for (const gate2 of run2.gates) {
      if (gate2.created !== null) {
        blocks.push({
          title: gate2.question.slice(0, 180) || "Ch\u1EDD duy\u1EC7t",
          role: gate2.stage === "delivery" ? "Duy\u1EC7t b\xE0n giao" : "Duy\u1EC7t",
          start: gate2.created,
          end: gate2.resolved,
          kind: "gate"
        });
      }
    }
    const roleOf = (actor, task2) => actor === "coordinator" ? "orchestrator" : tasks2.get(task2 ?? "")?.role ?? null;
    const events = run2.events.map(({ at, kind, from, to, text: text3, body, from_actor, from_task, to_actor, to_task }) => ({
      at,
      kind,
      role: roleOf(from_actor, from_task),
      toRole: roleOf(to_actor, to_task),
      from,
      to,
      text: text3.slice(0, 180),
      excerpt: kind === "message" || kind === "peer" ? `${body.slice(0, 300)}${body.length > 300 ? "\u2026" : ""}` : ""
    }));
    blocks.sort((a, b) => a.start - b.start);
    const start = Math.min(run2.created ?? Infinity, blocks[0]?.start ?? Infinity, events[0]?.at ?? Infinity);
    return { title: run2.objective, start: Number.isFinite(start) ? start : 0, blocks, events };
  } catch (_) {
    var _error = _, _hasError = true;
  } finally {
    __callDispose(_stack, _error, _hasError);
  }
}

// ../cli/domain/events.ts
var field = (event2, key) => {
  const value = event2.data[key];
  return typeof value === "string" ? value : "";
};

// ../cli/domain/state.ts
var dispatchedType = "task.dispatched";
var noFacts = (feature, checkRoles2) => ({
  feature,
  checkRoles: checkRoles2,
  runId: "-",
  branch: "",
  base: "",
  closed: false,
  gates: {},
  workspaces: {},
  lastTicketIn: {},
  tickets: [],
  integrations: [],
  paths: {},
  links: {},
  synced: [],
  reports: [],
  dispatches: {},
  submissions: [],
  overrides: []
});
function untilClosed(events) {
  const closed = events.findIndex(({ type }) => type === "run.closed");
  return closed === -1 ? events : events.slice(0, closed + 1);
}
function gateWaits(events) {
  const open = /* @__PURE__ */ new Map();
  const ended = [];
  let facts = noFacts("", []);
  for (const event2 of untilClosed(events)) {
    facts = apply(facts, event2);
    for (const [gate3, opened] of open) {
      if (facts.closed || facts.gates[gate3] !== "open") {
        ended.push({ gate: gate3, opened, ended: event2 });
        open.delete(gate3);
      }
    }
    const gate2 = field(event2, "gate");
    if (event2.type === "gate.opened" && !open.has(gate2)) {
      open.set(gate2, event2);
    }
  }
  const waiting = [...open].map(([gate2, opened]) => ({ gate: gate2, opened }));
  return [...ended, ...waiting].sort((a, b) => a.opened.seq - b.opened.seq);
}
function ticketHistory(events, checkRoles2) {
  const last = /* @__PURE__ */ new Map();
  let facts = noFacts("", checkRoles2);
  const counted = untilClosed(events);
  for (const event2 of counted) {
    facts = apply(facts, event2);
    for (const ticket of facts.tickets) {
      last.set(ticket.no, ticket);
    }
  }
  const planned2 = new Set(facts.tickets.map(({ no }) => no));
  const worked = new Set(counted.filter(({ type }) => type === dispatchedType).map((event2) => ticketNo(field(event2, "ticket"))));
  return inOrder([...last.values()].filter(({ no }) => planned2.has(no) || worked.has(no)));
}
function apply(facts, event2) {
  switch (event2.type) {
    case "run.started": {
      return { ...facts, runId: event2.runId, branch: field(event2, "branch"), base: field(event2, "base") };
    }
    case "tickets.planned": {
      const plan = event2.data.tickets;
      const paths = Object.fromEntries(plan.flatMap(({ no, path }) => path ? [[ticketNo(no), path]] : []));
      return { ...facts, gates: withoutGate2(facts.gates), tickets: planned(facts.tickets, event2), paths: { ...facts.paths, ...paths } };
    }
    case "gate.opened": {
      return { ...facts, gates: { ...facts.gates, [field(event2, "gate")]: "open" } };
    }
    case "gate.resolved": {
      return { ...facts, gates: { ...facts.gates, [field(event2, "gate")]: event2.data.approved === true ? "approved" : "rejected" } };
    }
    case "task.dispatched": {
      const path = field(event2, "workspace");
      const no = ticketNo(field(event2, "ticket"));
      const workspaces = path ? { ...facts.workspaces, [no]: path } : facts.workspaces;
      const lastTicketIn = path ? { ...facts.lastTicketIn, [path]: no } : facts.lastTicketIn;
      const task2 = { ticket: no, role: field(event2, "role"), round: event2.data.round, seq: event2.seq, at: event2.at };
      const dispatches2 = { ...facts.dispatches, [field(event2, "orca_task_id")]: task2 };
      return { ...facts, workspaces, lastTicketIn, dispatches: dispatches2, gates: withoutGate2(facts.gates), tickets: dispatched(facts.tickets, event2) };
    }
    case "report.submitted": {
      return withReport(withSubmission(facts, event2), event2);
    }
    case "ticket.integrated": {
      const no = field(event2, "ticket");
      const commit = field(event2, "commit");
      const integrations = [...facts.integrations, integrationOf(facts, no, event2)];
      return { ...facts, integrations, tickets: facts.tickets.map((ticket) => ticket.no === no ? { ...ticket, integrated: commit } : ticket) };
    }
    case "tracker.synced": {
      const op = field(event2, "op");
      const task2 = field(event2, "task_id");
      const no = op.slice(op.indexOf(":") + 1);
      if (!task2 || facts.links[no] === task2) {
        return { ...facts, synced: [...facts.synced, op] };
      }
      const synced = facts.synced.filter((made) => !made.startsWith(`status:${no}:`));
      return { ...facts, links: { ...facts.links, [no]: task2 }, synced: [...synced, op] };
    }
    case "policy.overridden": {
      return { ...facts, overrides: [...facts.overrides, field(event2, "policy")] };
    }
    // Findings and the team repo's inbox (domain/inbox.ts): the Run goes on as before.
    case "retro.finding":
    case "feedback.received":
    case "feedback.triaged": {
      return facts;
    }
    case "run.closed": {
      return { ...facts, closed: true };
    }
  }
}
var withoutGate2 = (gates) => Object.fromEntries(Object.entries(gates).filter(([gate2]) => gate2 !== "gate2"));
var ticketNo = (no) => String(no).padStart(2, "0");
var inOrder = (tickets) => tickets.toSorted((a, b) => a.no.localeCompare(b.no, "en", { numeric: true }));
function planned(tickets, event2) {
  const plan = event2.data.tickets;
  return inOrder(
    plan.map(({ no, blocked_by = [] }) => ({
      round: 1,
      checks: {},
      ...tickets.find((ticket) => ticket.no === ticketNo(no)),
      no: ticketNo(no),
      blockedBy: blocked_by.map(ticketNo)
    }))
  );
}
function dispatched(tickets, event2) {
  const no = ticketNo(field(event2, "ticket"));
  const ticket = {
    // `team dispatch` refuses a ticket outside the plan; a recorded one still shows.
    ...tickets.find((known) => known.no === no) ?? { no, blockedBy: [], checks: {} },
    round: event2.data.round,
    taskOut: { id: field(event2, "orca_task_id"), role: field(event2, "role") }
  };
  return inOrder([...tickets.filter((known) => known.no !== no), ticket]);
}
function withSubmission(facts, event2) {
  const id = field(event2, "orca_task_id");
  if (!Object.hasOwn(facts.dispatches, id)) {
    return facts;
  }
  const { ticket, role: role2, round, at } = facts.dispatches[id];
  const ms = Date.parse(event2.at) - Date.parse(at);
  const submission = { ticket, role: role2, round, task: id, ms, seq: event2.seq, verdict: field(event2, "verdict"), commit: field(event2, "commit") };
  return { ...facts, submissions: [...facts.submissions, submission] };
}
function integrationOf({ integrations, submissions, dispatches: dispatches2 }, ticket, { seq, at }) {
  const earlier = integrations.filter((known) => known.ticket === ticket);
  const since = earlier.at(-1)?.seq ?? 0;
  const reported = new Set(submissions.map(({ task: task2 }) => task2));
  const unreported = Object.entries(dispatches2).filter(([id, sent]) => sent.ticket === ticket && sent.seq > since && !reported.has(id)).length;
  const work = submissions.filter((given) => given.ticket === ticket && given.seq > since);
  return { ticket, n: earlier.length + 1, seq, at, work, unreported };
}
function withReport(facts, event2) {
  const ticket = facts.tickets.find(({ taskOut: taskOut2 }) => taskOut2?.id === field(event2, "orca_task_id"));
  if (!ticket?.taskOut) {
    return facts;
  }
  const { taskOut, integrated, ...rest } = ticket;
  const report = { role: taskOut.role, verdict: field(event2, "verdict") };
  const isCheck = facts.checkRoles.includes(report.role);
  const isBuild = report.role === builder;
  const before = isBuild ? {} : ticket.checks;
  const checks = isCheck ? { ...before, [report.role]: report.verdict } : before;
  const newRound = !asksChanges(ticket) && asksChanges({ checks });
  const after = {
    ...rest,
    ...!isBuild && integrated !== void 0 && { integrated },
    ...isBuild && { build: report.verdict },
    report,
    checks,
    round: newRound ? ticket.round + 1 : ticket.round
  };
  return {
    ...facts,
    tickets: facts.tickets.map((known) => known === ticket ? after : known),
    reports: [...facts.reports, { ...report, seq: event2.seq, ticket: ticket.no, path: field(event2, "report_path"), commit: field(event2, "commit") }]
  };
}
var builder = "builder";
var changesRequested = "changes requested";
var asksChanges = ({ checks }) => Object.values(checks).includes(changesRequested);

// src/runs.ts
var projectOf = (span2) => span2.attributes["team.project"] ?? span2.resource?.["team.project"];
var atMs = (event2) => Date.parse(event2.at);
var barOf = (start, end, now) => ({
  startMs: atMs(start),
  endMs: end ? atMs(end) : now,
  running: end === void 0
});
function spansOf(spans, dispatched2, report) {
  const traces = new Set([dispatched2.traceId, report?.traceId].filter((id) => id !== void 0));
  const dispatchId = field(dispatched2, "dispatch_id");
  return spans.filter(
    (span2) => traces.has(span2.traceId) || span2.links.some((link) => link.traceId === dispatched2.traceId) || span2.attributes["team.dispatch_id"] === dispatchId
  );
}
function said(spans, name) {
  for (const attributes2 of spans.flatMap((span2) => [span2.attributes, ...span2.events.map((event2) => event2.attributes)])) {
    const value = attributes2[name];
    if (typeof value === "string") {
      return value;
    }
  }
  return null;
}
function kindOf(reviewRoles, role2, round) {
  if (reviewRoles.includes(role2)) {
    return "review";
  }
  return round > 1 ? "fix" : "build";
}
var reportOf = (events, dispatched2) => events.find((other) => other.type === "report.submitted" && field(other, "orca_task_id") === field(dispatched2, "orca_task_id"));
function dispatches(events, closed, { reviewRoles, spans, now }) {
  return events.filter((event2) => event2.type === "task.dispatched").map((event2) => {
    const report = reportOf(events, event2);
    const end = report ?? closed;
    const role2 = field(event2, "role");
    const round = Number(event2.data["round"]);
    const own = spansOf(spans, event2, report);
    return {
      ...barOf(event2, end, now),
      ticket: ticketNo(field(event2, "ticket")),
      kind: kindOf(reviewRoles, role2, round),
      role: role2,
      round,
      attempt: Number(event2.data["attempt"]),
      catalog: field(event2, "catalog") || null,
      agent: said(own, "team.agent"),
      model: said(own, "team.model"),
      verdict: report ? field(report, "verdict") : null
    };
  });
}
var sum = (values) => values.reduce((total, value) => total + value, 0);
var totals = (work, fixRounds) => ({
  workerMs: sum(work.map((w) => w.endMs - w.startMs)),
  fixRounds,
  attempts: work.length
});
function toRun(path, started, events, source) {
  const { reviewRoles, now } = source;
  const { feature, runId } = started;
  const closed = events.find((event2) => event2.type === "run.closed");
  const work = dispatches(events, closed, source);
  const tickets = ticketHistory(events, reviewRoles).map(({ no, round }) => {
    const own = work.filter((w) => w.ticket === no);
    return {
      ticket: no,
      ...totals(own, round - 1),
      dispatches: own.map(({ ticket: _ticket, ...dispatch }) => dispatch)
    };
  });
  const gates = gateWaits(events).map(({ gate: gate2, opened, ended }) => ({ gate: gate2, ...barOf(opened, ended, now) }));
  const summary = {
    project: path,
    feature,
    runId,
    objective: field(started, "objective").trim() || null,
    ...barOf(started, closed, now),
    ...totals(work, sum(tickets.map((ticket) => ticket.fixRounds))),
    tickets: tickets.length
  };
  return { summary, tickets, gates };
}
function runsOf({ path, reviewRoles, events }, spans, now) {
  const source = { reviewRoles, spans: spans.filter((span2) => projectOf(span2) === path), now };
  return events.filter((event2) => event2.type === "run.started").map((started) => {
    const own = [...untilClosed(events.filter((event2) => event2.feature === started.feature && event2.runId === started.runId))];
    return toRun(path, started, own, source);
  });
}
function runList(paths, read3, now) {
  const failed = [];
  const found = paths.flatMap((path) => {
    try {
      const runs = runsOf(read3(path), [], now);
      return runs.length > 0 ? [{ path, runs }] : [];
    } catch (error) {
      failed.push({ project: path, error: String(error) });
      return [];
    }
  });
  return {
    failed,
    runs: found.flatMap(({ runs }) => runs.map((run2) => run2.summary)).sort((a, b) => b.startMs - a.startMs).slice(0, 100),
    projects: found.map(({ path, runs }) => {
      const each = runs.map((run2) => run2.summary);
      return {
        project: path,
        runs: runs.length,
        workerMs: sum(each.map((run2) => run2.workerMs)),
        // Ticket numbers repeat from Run to Run, so fix rounds add up per Run.
        fixRounds: sum(each.map((run2) => run2.fixRounds)),
        attempts: sum(each.map((run2) => run2.attempts))
      };
    })
  };
}
function runDetail(project2, key, spans, now) {
  const run2 = runsOf(project2, spans, now).find(({ summary }) => summary.feature === key.feature && summary.runId === key.runId);
  return run2 ? { run: run2.summary, tickets: run2.tickets, gates: run2.gates } : null;
}

// ../orca-plugin/ledger/session-json.ts
var time2 = nullable(number);
var context = requiredFields({ cwd: nullable(string), branch: nullable(string) });
var readContext = (value) => {
  const base = context(value);
  return base ? { ...base, ...fields({ branch_source: string })(value) } : void 0;
};
var tokens = requiredFields({ fresh: number, cacheRead: number, cacheWrite: number, output: number, reasoning: number });
var readSpan = (value) => {
  const base = requiredFields({ ts: time2, model: string, effort: nullable(string), tokens, key: nullable(string), kind: string })(value);
  if (!base || base.kind !== "call" && base.kind !== "aggregate" && base.kind !== "residual") {
    return void 0;
  }
  const result = { ...base, kind: base.kind };
  const source = object(value);
  if ("context" in source) {
    result.context = readContext(source.context);
  }
  return result;
};
var event = pair(string, time2);
var readBase = requiredFields({
  agent: string,
  id: string,
  cwd: nullable(string),
  branch: nullable(string),
  start: time2,
  end: time2,
  originator: nullable(string),
  skills: array(event),
  tasks: array(event),
  subagent: boolean,
  spans: array(readSpan),
  preview: string,
  role_line: nullable(string),
  discussion: nullable(string)
});
var extraShape = {
  sid: nullable(string),
  hooks: dictionary(pair(time2, string)),
  dispatcher: boolean,
  search: array(event),
  runs: array(event),
  branch_segments: array((value) => {
    const ctx = readContext(value), at = requiredFields({ at: time2 })(value);
    return ctx && at ? { ...ctx, ...at } : void 0;
  }),
  title: string,
  tool_count: number,
  discussion_read: nullable(string),
  auxiliary: boolean
};
var readExtra = fields(extraShape);
function sessionJson(text3) {
  const value = parse(text3), base = readBase(value), extra = readExtra(value);
  if (!base || !extra) {
    throw new Error("Invalid cached session");
  }
  for (const [key, item] of Object.entries(extra)) {
    if (Object.hasOwn(extraShape, key)) {
      Object.assign(base, { [key]: item });
    }
  }
  return base;
}

// ../orca-plugin/ledger/dashboard.ts
import { relative as relative2, normalize as normalize2 } from "node:path";

// ../orca-plugin/ledger/features.ts
import { basename as basename9, join as join8 } from "node:path";
var median = (ns) => {
  const a = ns.slice().sort((a2, b) => a2 - b), i = Math.floor(a.length / 2);
  return a.length ? (a[i] + a[a.length - 1 >> 1]) / 2 : null;
};
function featureDir(repo, branch2) {
  const name = basename9(branch2 || "");
  return repo && !["", ".", ".."].includes(name) ? join8(repo, ".team", name) : null;
}
function rounds(folder) {
  if (!folder || !dir(join8(folder, "reports"))) {
    return null;
  }
  return new Set(
    ls(join8(folder, "reports")).filter((n) => /.*-builder-r.*\.md$/.test(n)).map((n) => n.match(/-builder-r(\d+)/)?.[1]).filter(Boolean).map(Number)
  ).size;
}

// ../orca-plugin/ledger/agents.ts
import { DatabaseSync as DatabaseSync3 } from "node:sqlite";
var AGENT_INVENTORY_TTL_MS = 10 * 60 * 1e3;
var AGENT_LABELS_MAX_AGE_MS = 24 * 60 * 60 * 1e3;
function readAgents(db, now = Date.now()) {
  const row = db.prepare("SELECT fetched_at, data FROM agent_inventory WHERE id=1").get();
  if (!row || now - Number(row.fetched_at) > AGENT_LABELS_MAX_AGE_MS) {
    return [];
  }
  try {
    return objects(parse(String(row.data))).flatMap(({ id, name }) => typeof id === "string" && id && typeof name === "string" && name ? [{ id, name }] : []);
  } catch {
    return [];
  }
}

// ../orca-plugin/ledger/sources.ts
import { homedir as homedir6 } from "node:os";
import { join as join9, resolve as resolve5 } from "node:path";
var SOURCE_PATHS = Object.fromEntries(SOURCES.map((s) => [s.kind, s.root]));
var rootOf = (kind, env2 = env) => resolve5(env2["AGENT_LEDGER_" + kind.toUpperCase()] || join9(homedir6(), required(sourceOf(kind)).root));
var SOURCE_NOTES = {
  ...Object.fromEntries(SOURCES.map((s) => [s.kind, s.note])),
  orca: "orca orchestration run-list, task-list, gate-list, worker-list, worker-show, inbox --json --full, l\xE0m m\u1EDBi \u1EDF n\u1EC1n. Orca kh\xF4ng ch\u1EA1y th\xEC c\xE1c tab kh\xE1c v\u1EABn ho\u1EA1t \u0111\u1ED9ng."
};
function readSources(db) {
  const saved = new Map(
    db.prepare("SELECT kind,path FROM source_roots").all().map((r) => [String(r.kind), String(r.path)])
  );
  const count = db.prepare("SELECT count(*) n FROM sources WHERE kind=? AND source_gone_at IS NULL");
  const home2 = homedir6();
  const shown = (path) => path === home2 || path.startsWith(home2 + "/") ? "~" + path.slice(home2.length) : path;
  return [...SOURCES.map((s) => s.kind), "orca"].map((kind) => {
    const n = Number(count.get(kind)?.n ?? 0), adapter = adapters().find((a) => a.kind === kind);
    return {
      kind,
      id: adapter?.id ?? kind,
      colour: adapter?.colour ?? null,
      path: shown(saved.get(kind) ?? (kind === "orca" ? env.AGENT_LEDGER_ORCA || "orca" : rootOf(kind))),
      files: sourceOf(kind) && sourceOf(kind)?.capture.strategy !== "sqlite-tables" ? n : null,
      present: n > 0,
      note: (kind === "orca" ? SOURCE_NOTES.orca : sourceOf(kind)?.note) ?? ""
    };
  });
}

// ../orca-plugin/ledger/assignment.ts
import { closeSync, constants, fstatSync, openSync, readSync, realpathSync as realpathSync5 } from "node:fs";
import { isAbsolute as isAbsolute3, sep } from "node:path";
function promptRole(text3) {
  const assigned = text3.match(
    /^(?:\s*Role:\s*|\s*(?:You are|Act as|Work as|Làm)\s+(?:(?:an?|the|independent|senior)\s+)*)(orchestrator|designer|builder|reviewer)\b/im
  );
  if (assigned) {
    return assigned[1].toLowerCase();
  }
  const invoked = text3.match(/^\s*[$/](?:team-)?(orchestrator|designer|builder|reviewer)\b/i);
  if (invoked) {
    return invoked[1].toLowerCase();
  }
  if (/^\s*[$/]design-taste-frontend\b/i.test(text3)) {
    return "designer";
  }
  const heading = text3.replace(/^#\s*(?:Brief:\s*)?/i, "").trim();
  if (/^#\s*Brief:\s*(?:Review|Re-review)\b/i.test(text3) || /^(?:Standards|Spec)\s+review\b/i.test(heading) || /^(?:Review|Re-review)\s+(?:(?:the|this|these)\s+)?(?:code|diff|changes|implementation|PR|pull request)\b/i.test(heading)) {
    return "reviewer";
  }
  const goal = text3.match(/^## Goal[ \t]*\r?\n([^\n]+)/m)?.[1] || "";
  if (/^(?:Build|Implement|Fix|Refactor)\b/i.test(heading) || /^## Build\s*$/m.test(text3) || /\b(?:Build|Implement|Refactor)\b/.test(goal)) {
    return "builder";
  }
  if (/^(?:Design|Redesign)\b/i.test(heading)) {
    return "designer";
  }
  return null;
}
function sessionAssignment(s) {
  const direct = promptRole(s.preview);
  if (direct) {
    return [direct, "prompt"];
  }
  const path = s.preview.match(/^Read\s+[`'"]?([^\s`'"]+\/\.team\/[^\s`'"]+\.md)\b/i)?.[1];
  if (!path || !isAbsolute3(path)) {
    return null;
  }
  let fd;
  try {
    const root = realpathSync5(path.slice(0, path.indexOf("/.team/") + 6));
    const real = realpathSync5(path);
    if (!real.startsWith(root + sep)) {
      return null;
    }
    fd = openSync(real, constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW);
    const stat = fstatSync(fd);
    if (!stat.isFile() || stat.size > 256e3) {
      return null;
    }
    const buffer = Buffer.alloc(Math.min(stat.size, 16e3));
    const text3 = buffer.subarray(0, readSync(fd, buffer, 0, buffer.length, 0)).toString("utf8");
    const explicit = text3.match(/^Role:[ \t]*([a-z-]+)/im)?.[1].toLowerCase();
    const assigned = explicit && role(explicit) || promptRole(text3);
    return assigned ? [assigned, "brief"] : null;
  } catch {
    return null;
  } finally {
    if (fd !== void 0) {
      closeSync(fd);
    }
  }
}

// ../orca-plugin/ledger/dashboard.ts
var date = (s) => {
  const d = new Date(s * 1e3);
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
};
var dict = () => ({});
var inc = (obj, k, n) => obj[k] = (obj[k] || 0) + n;
function assign(task2, s, assignment) {
  if (task2?.role) {
    return [aliases[task2.role] || task2.role, "orca"];
  }
  if (s.role_line) {
    return [aliases[s.role_line] || s.role_line, "role-line"];
  }
  if (assignment) {
    return assignment;
  }
  if (s.dispatcher) {
    return ["orchestrator", "dispatch"];
  }
  if ((s.title || "").toLowerCase().includes("orchestrator")) {
    return ["orchestrator", "title"];
  }
  const names = s.skills.map((e) => e[0]);
  if (names.includes("orchestrator")) {
    return ["orchestrator", "skill"];
  }
  const team = names.find((n) => n.startsWith("team-"))?.slice(5);
  if (team) {
    return [aliases[team] || team, "skill"];
  }
  const cmd = names.find((n) => ["solution-architect", "researcher"].includes(n));
  if (!task2 && cmd) {
    return [cmd, "skill"];
  }
  if (!task2 && s.discussion) {
    return [s.discussion, "discussion"];
  }
  return task2 ? ["worker", "orca"] : ["chat tr\u1EF1c ti\u1EBFp", null];
}
function rtk2(db, start, end) {
  if (!db.prepare("SELECT 1 FROM sources WHERE kind='rtk' LIMIT 1").get()) {
    return { available: false };
  }
  const query = (columns, group = "") => db.prepare("SELECT " + columns + " FROM dashboard_commands WHERE version=? AND timestamp>=? AND substr(timestamp,1,10)<=? " + group).all(PARSER_VERSION, start, end);
  const totals2 = "count(*) n,coalesce(sum(saved_tokens),0) saved,coalesce(sum(input_tokens),0) input";
  const percent = (r2) => Math.round(r2.saved / (r2.input || 1) * 1e3) / 10;
  const [r] = query(totals2 + ",coalesce(sum(output_tokens),0) output,coalesce(sum(exec_time_ms),0) time_ms");
  const pct = (row) => ({ ...row, pct: percent(row) });
  return {
    available: true,
    summary: {
      commands: r.n,
      input: r.input,
      output: r.output,
      saved: r.saved,
      pct: percent(r),
      time_ms: r.time_ms
    },
    by_cmd: query(
      "rtk_cmd cmd," + totals2 + ",coalesce(sum(output_tokens),0) output",
      "GROUP BY rtk_cmd ORDER BY saved DESC LIMIT 15"
    ).map(pct),
    daily: query(
      "substr(timestamp,1,10) date," + totals2 + ",coalesce(sum(output_tokens),0) output",
      "GROUP BY date ORDER BY date"
    ).map(pct),
    by_project: query(
      "project_path project," + totals2,
      "AND project_path!='' GROUP BY project_path ORDER BY saved DESC LIMIT 15"
    ).map((r2) => ({
      project: relative2(home, r2.project) || ".",
      n: r2.n,
      saved: r2.saved,
      pct: percent(r2)
    }))
  };
}
function build({ db }, days, now = Date.now() / 1e3, until = now) {
  const begin = performance.now(), midnight = new Date(until * 1e3);
  midnight.setHours(0, 0, 0, 0);
  midnight.setDate(midnight.getDate() - days + 1);
  const start = midnight.getTime() / 1e3;
  const parsed = db.prepare("SELECT data FROM dashboard_sessions WHERE version=? ORDER BY source,generation,sid").all(PARSER_VERSION).map((r) => sessionJson(String(r.data)));
  parsed.sort((a, b) => a.agent.localeCompare(b.agent) || Number(b.subagent) - Number(a.subagent) || (a.start || 0) - (b.start || 0));
  const assignments = new Map(parsed.map((s) => [s, sessionAssignment(s)]));
  const fetched = db.prepare("SELECT max(recorded_at) stamp FROM ingest_log WHERE source IN (SELECT id FROM sources WHERE kind='orca')").get();
  const orca = runData(
    db.prepare("SELECT path,data FROM dashboard_orca WHERE version=? ORDER BY source").all(PARSER_VERSION),
    now,
    tsOf(String(fetched?.stamp || ""))
  );
  const orcaRuns = orca.runs, tasks2 = orca.tasks;
  const runs = new Map(orcaRuns.map((r) => [r.id, r])), seen = /* @__PURE__ */ new Set(), sessionSets = /* @__PURE__ */ new Map(), orchActivity = /* @__PURE__ */ new Map();
  initializeRuns(runs, sessionSets, orchActivity);
  const sessions = [], parts = [], attribution = { total: 0, assigned: 0, unassigned: 0, inferred: 0, aggregate: 0, undated: 0 };
  const repos = /* @__PURE__ */ new Map(), repo = (cwd) => {
    let found = repos.get(cwd);
    if (!found) {
      repos.set(cwd, found = repoOf(cwd ?? ""));
    }
    return found;
  }, roots = /* @__PURE__ */ new Map();
  const { branches, isFeatureBranch } = projectSessions(
    parsed,
    repo,
    roots,
    orca,
    tasks2,
    seen,
    attribution,
    Math.min(now, until),
    runs,
    assignments,
    sessionSets,
    orchActivity,
    start,
    parts,
    sessions
  );
  nameRunRepos(orcaRuns, sessions);
  placeByRun(runs, sessions);
  for (const r of runs.values()) {
    const sum2 = (o) => Object.values(o).reduce((a, b) => a + b, 0);
    r.orchestrator_activity = [...orchActivity.get(r.id)?.values() ?? []];
    r.orchestrator_tokens = sum2(r.orchestrator_by_agent);
    r.worker_tokens = sum2(r.tokens) - r.orchestrator_tokens;
    r.tokens.sessions = sessionSets.get(r.id)?.size ?? 0;
    for (const t of r.tasks) {
      if (t.measurement.kind === "fix") {
        const cause = t.measurement.cause || "unknown", totals2 = r.fix_tokens_by_cause[cause] ??= dict();
        for (const [agent, n] of Object.entries(t.tokens)) {
          inc(totals2, agent, n);
        }
      }
      const folders = /* @__PURE__ */ new Set([t.worktree, ...branches.filter((b) => b.run_id === r.id && b.repo === t.repo && isFeatureBranch(b)).map((b) => b.branch)]);
      for (const name of folders) {
        const count = rounds(featureDir(roots.get(t.repo), name));
        if (count !== null && count >= (r.fix_rounds?.count ?? -1)) {
          r.fix_rounds = { count, source: "reports" };
        }
      }
    }
  }
  sessions.sort((a, b) => (b.start || 0) - (a.start || 0));
  return {
    generated_at: now,
    days,
    range_start: start,
    dates: Array.from({ length: days }, (_, i) => date(start + 86400 * i + 3600)),
    sessions,
    attribution,
    agents: readAgents(db, now * 1e3),
    sources: readSources(db),
    orca: { available: orca.available, error: orca.error, fetched_at: orca.fetched_at, runs: orcaRuns },
    ...roleConfig(),
    rtk: rtk2(db, date(start), date(until)),
    build_ms: Math.trunc(performance.now() - begin)
  };
}
function nameRunRepos(runs, sessions) {
  for (const r of runs.filter((r2) => r2.repo === NO_REPO)) {
    r.repo = sessions.find((s) => s.run_id === r.id && s.repo !== NO_REPO)?.repo ?? NO_REPO;
  }
}
function placeByRun(runs, sessions) {
  for (const s of sessions.filter((s2) => !s2.cwd)) {
    s.repo = runs.get(s.run_id)?.repo ?? s.repo;
  }
}
function projectSessions(parsed, repo, roots, orca, tasks2, seen, attribution, now, runs, assignments, sessionSets, orchActivity, start, parts, sessions) {
  for (const s of parsed) {
    const [repository, wt] = repo(s.cwd), root = checkout(s.cwd ?? "");
    if (root) {
      roots.set(repository, root);
    }
    const cwd = s.cwd;
    const ds = cwd ? orca.dispatches.filter((d) => d.wt && d.from && d.agent === s.agent && tasks2.has(d.task) && normalize2(d.wt) === normalize2(cwd)) : [];
    const active = (events, ts) => events?.filter((e) => (e[1] || s.start || 0) <= ts).at(-1)?.[0];
    const branchAt = (ts) => s.branch_segments ? s.branch_segments.findLast((x) => x.at === null || x.at <= ts) || { cwd: s.cwd, branch: null } : { cwd: s.cwd, branch: s.branch };
    const rows2 = /* @__PURE__ */ new Map(), branches2 = /* @__PURE__ */ new Map();
    const senior = s.skills.map((e) => e[0]).find((n) => SOLO.includes(n));
    sessionSpans(
      s,
      seen,
      attribution,
      now,
      tasks2,
      active,
      senior,
      runs,
      ds,
      assignments,
      sessionSets,
      orchActivity,
      start,
      rows2,
      repository,
      wt,
      branches2,
      repo,
      parts
    );
    const values = [...rows2.values()], target = (ts) => {
      const tid = active(s.tasks, ts), rid = active(s.runs, ts);
      return values.find((r) => tid ? r.task_id === tid : rid && r.run_id === rid) || values.at(0);
    };
    const same = (p, c) => p.cwd === c.cwd && p.branch === c.branch && p.branch_source === (c.branch_source || "session");
    for (const [name, ts] of s.skills) {
      if (!ts || ts < start || ts > now) {
        continue;
      }
      const r = target(ts);
      if (!r) {
        continue;
      }
      const p = r.feature_segments.find((p2) => same(p2, branchAt(ts)));
      for (const group of [r, p].filter((g) => g !== void 0)) {
        const value = group.skills[name] ??= [0, 0];
        value[0]++;
        value[1] = Math.max(value[1], ts);
      }
    }
    for (const [k, at] of s.search || []) {
      const ts = at || s.start, r = ts ? target(ts) : void 0;
      if (ts && ts >= start && ts <= now && r) {
        inc(r.search, k, 1);
      }
    }
    finishRows(values, s, start, now, same, branchAt, sessions);
  }
  const isFeatureBranch = (b) => !["", "main", "master", "HEAD"].includes((b.branch || "").trim()) && b.repo !== NO_REPO;
  const branches = sessions.flatMap((s) => s.feature_segments);
  return { branches, isFeatureBranch };
}
function finishRows(values, s, start, until, same, branchAt, sessions) {
  for (const [i, r] of values.entries()) {
    if (values.length > 1) {
      r.id += ":part:" + String(i);
    }
    const hooks = Object.entries(s.hooks || {}).filter((e) => Boolean(e[1][0] && e[1][0] >= start && e[1][0] <= until));
    const rowHooks = Object.fromEntries(hooks.map(([n, h]) => [n, h[1]]));
    for (const [j, p] of r.feature_segments.entries()) {
      p.id = r.id + ":branch:" + String(j);
      p.hooks = Object.fromEntries(hooks.filter(([, h]) => same(p, branchAt(h[0]))).map(([n, h]) => [n, h[1]]));
    }
    const largest = (obj) => Object.keys(obj).reduce((a, b) => obj[a] >= obj[b] ? a : b);
    const model = largest(r.models);
    const row = Object.assign(r, {
      hooks: rowHooks,
      model,
      effort: largest(Object.fromEntries(Object.entries(r.mix).filter(([k]) => k.startsWith(model + "|")))).split("|")[1],
      ctx_med: r.ctx.length ? Math.trunc(Number(median(r.ctx))) : null,
      ctx_max: r.ctx.length ? r.ctx.reduce((a, b) => Math.max(a, b)) : null,
      total: r.fin + r.cr + r.cw + r.out
    });
    if (row.aggregate) {
      row.calls = null;
    }
    sessions.push(row);
  }
}
function sessionSpans(s, seen, attribution, now, tasks2, active, senior, runs, ds, assignments, sessionSets, orchActivity, start, rows2, repository, wt, branches, repo, parts) {
  for (const call of s.spans.sort((a, b) => (a.ts || 0) - (b.ts || 0))) {
    const { ts, model, effort: eff, key: mid, context: ctx = { cwd: s.cwd, branch: s.branch } } = call, { fresh: fin, cacheRead: cr, cacheWrite: cw, output: out, reasoning: reason } = call.tokens;
    if (mid) {
      const key2 = JSON.stringify([s.agent, mid]);
      if (seen.has(key2)) {
        continue;
      }
      seen.add(key2);
    }
    const tot = fin + cr + cw + out;
    if (!ts) {
      attribution.undated += tot;
      continue;
    }
    if (ts > now) {
      continue;
    }
    const aggregate = call.kind === "aggregate";
    const assigned = spanAssignment(aggregate, s, void 0, tasks2, null, active, ts, senior, runs, ds, now, "unassigned");
    const { r, rid, t, source } = validateAssignment(assigned.rid, assigned.t, runs, assigned.source);
    const [role2, role_src] = r && !t ? ["orchestrator", "dispatch"] : assign(t, s, assignments.get(s) || null);
    countLifetime(r, s, tot, sessionSets, orchActivity, role2, ts, t);
    if (ts < start) {
      continue;
    }
    countWindow(attribution, tot, r, aggregate, source, s);
    const { key, row } = usageRow(t, aggregate, s, ds, ts, rid, role2, source, rows2, repository, wt, role_src);
    const p = branchSegment(ctx, key, branches, s, repo, rid, role2, call, ts, row, parts);
    p.total += tot;
    p.start = Math.min(p.start || ts, ts);
    p.end = Math.max(p.end || ts, ts);
    row.calls++;
    row.fin += fin;
    row.cr += cr;
    row.cw += cw;
    row.out += out;
    row.reason += reason;
    if (!aggregate) {
      row.ctx.push(fin + cr + cw);
    }
    const day = date(ts), hour = day + " " + String(new Date(ts * 1e3).getHours()).padStart(2, "0");
    for (const values of [row.days[day] ??= [0, 0, 0, 0], row.hours[hour] ??= [0, 0, 0, 0]]) {
      [fin, cr, cw, out].forEach((n, i) => values[i] += n);
    }
    inc(row.models, model, tot);
    inc(row.mix, model + "|" + (eff || "?"), tot);
  }
}
function countWindow(attribution, tot, r, aggregate, source, s) {
  attribution.total += tot;
  attribution[r ? "assigned" : "unassigned"] += tot;
  if (aggregate) {
    attribution.aggregate += tot;
  }
  if (source === "dispatch_window") {
    attribution.inferred += tot;
  }
  if (r) {
    inc(r.window_tokens, s.agent, tot);
  }
}
function validateAssignment(rid, t, runs, source) {
  rid = t?.run || rid;
  const r = runs.get(rid);
  if (!r) {
    rid = null;
    t = null;
    source = "unassigned";
  } else if (source === "unassigned") {
    source = t ? "task_id" : "run_id";
  }
  return { r, rid, t, source };
}
function branchSegment(ctx, key, branches, s, repo, rid, role2, call, ts, row, parts) {
  const branch_source = ctx.branch_source || "session", bk = JSON.stringify([key, ctx.cwd, ctx.branch, branch_source]);
  let p = branches.get(bk);
  if (!p) {
    p = {
      id: s.id,
      session_id: s.id,
      agent: s.agent,
      cwd: ctx.cwd,
      repo: repo(ctx.cwd)[0],
      branch: ctx.branch,
      run_id: rid ?? null,
      role: role2,
      start: (call.context ? ts : s.start) ?? ts,
      end: (call.context ? ts : s.end) ?? ts,
      total: 0,
      skills: dict(),
      hooks: dict(),
      branch_source
    };
    branches.set(bk, p);
    row.feature_segments.push(p);
    parts.push(p);
  }
  return p;
}
function usageRow(t, aggregate, s, ds, ts, rid, role2, source, rows2, repository, wt, role_src) {
  const matches = t && !aggregate && !s.auxiliary ? t.routing.filter(
    (a) => a.dispatch && a.agent === s.agent && ds.some((d) => d.task === t.id && d.id === a.dispatch && d.from !== null && d.from <= ts && ts <= (d.to || Infinity))
  ) : [];
  const routing2 = matches.length === 1 ? matches[0] : null, key = JSON.stringify([rid, t?.id, role2, source, routing2?.dispatch]);
  let row = rows2.get(key);
  if (!row) {
    row = {
      id: s.id,
      session_id: s.id,
      agent: s.agent,
      repo: repository,
      worktree: wt,
      branch: s.branch,
      cwd: s.cwd,
      role: role2,
      role_src,
      originator: (s.originator || "?") + (s.subagent ? " (subagent)" : ""),
      start: s.start,
      end: s.end,
      preview: s.preview,
      title: s.title || "",
      task_id: t?.id ?? null,
      task_title: t?.title ?? null,
      run_id: rid ?? null,
      attribution: source,
      aggregate,
      routing: routing2,
      calls: 0,
      fin: 0,
      cr: 0,
      cw: 0,
      out: 0,
      reason: 0,
      ctx: [],
      days: dict(),
      hours: dict(),
      t0: ts,
      mix: dict(),
      models: dict(),
      skills: dict(),
      search: dict(),
      feature_segments: []
    };
    rows2.set(key, row);
  }
  return { key, row };
}
function countLifetime(r, s, tot, sessionSets, orchActivity, role2, ts, t) {
  if (r) {
    inc(r.tokens, s.agent, tot);
    sessionSets.get(r.id)?.add(JSON.stringify([s.agent, s.id]));
    const map = orchActivity.get(r.id);
    if (role2 === "orchestrator" && map) {
      inc(r.orchestrator_by_agent, s.agent, tot);
      let a = map.get(s.agent);
      if (!a) {
        map.set(s.agent, a = { agent: s.agent, start: ts, end: ts, tokens: 0 });
      }
      a.start = Math.min(a.start, ts);
      a.end = Math.max(a.end, ts);
      a.tokens += tot;
    }
    if (t) {
      inc(t.tokens, s.agent, tot);
    }
  }
}
function spanAssignment(aggregate, s, t, tasks2, rid, active, ts, senior, runs, ds, now, source) {
  if (aggregate) {
    const tids = new Set(s.tasks.map((e) => e[0])), rids = new Set((s.runs || []).map((e) => e[0]));
    if (tids.size === 1 && !rids.size) {
      t = tasks2.get([...tids][0]);
    } else if (rids.size === 1 && !tids.size) {
      rid = [...rids][0];
    }
  } else if (s.tasks.length) {
    t = tasks2.get(active(s.tasks, ts));
  } else if (s.runs?.length) {
    rid = active(s.runs, ts);
    if (senior) {
      t = runs.get(rid)?.tasks.findLast((x) => x.role === senior && (x.created ?? 0) <= ts);
    }
  } else if (!s.dispatcher) {
    const ids = new Set(ds.filter((d) => d.from !== null && d.from <= ts && ts <= (d.to || now)).map((d) => d.task));
    if (ids.size === 1) {
      t = tasks2.get([...ids][0]);
      source = "dispatch_window";
    }
  }
  return { t, rid, source };
}
function initializeRuns(runs, sessionSets, orchActivity) {
  for (const r of runs.values()) {
    Object.assign(r, {
      tokens: dict(),
      window_tokens: dict(),
      orchestrator_by_agent: dict(),
      fix_tokens_by_cause: dict()
    });
    sessionSets.set(r.id, /* @__PURE__ */ new Set());
    orchActivity.set(r.id, /* @__PURE__ */ new Map());
    for (const t of r.tasks) {
      t.tokens = dict();
    }
  }
}

// src/usage.ts
function date2(value) {
  const day = /* @__PURE__ */ new Date(`${value}T00:00:00`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(day.getTime()) || day.getDate() !== Number(value.slice(8))) {
    throw new Error("Ng\xE0y ph\u1EA3i \u0111\xFAng \u0111\u1ECBnh d\u1EA1ng YYYY-MM-DD.");
  }
  return day;
}
function byProject({ sessions, orca }) {
  const runs = new Map(orca.runs.map((run2) => [run2.id, run2]));
  const projects = /* @__PURE__ */ new Map();
  for (const row of sessions) {
    if (row.total <= 0) {
      continue;
    }
    const run2 = row.run_id ? runs.get(row.run_id) : void 0;
    const repo = run2?.repo ?? row.repo;
    const tasks2 = projects.get(repo) ?? /* @__PURE__ */ new Map();
    projects.set(repo, tasks2);
    const id = row.run_id ? `run:${row.run_id}` : `folder:${row.worktree}`;
    const folder = row.worktree === "(main)" ? "Phi\xEAn l\u1EBB \u1EDF th\u01B0 m\u1EE5c g\u1ED1c" : `Phi\xEAn l\u1EBB \xB7 ${row.worktree === "?" ? "Kh\xF4ng r\xF5 th\u01B0 m\u1EE5c" : row.worktree}`;
    const title = row.run_id ? run2?.objective || `Run ${row.run_id}` : folder;
    const task2 = tasks2.get(id) ?? { id, title, tokens: 0, sessions: /* @__PURE__ */ new Set() };
    task2.tokens += row.total;
    task2.sessions.add(JSON.stringify([row.agent, row.session_id]));
    tasks2.set(id, task2);
  }
  return [...projects].map(([repo, groups]) => {
    const tasks2 = [...groups.values()].map((task2) => ({ ...task2, sessions: task2.sessions.size })).sort((a, b) => b.tokens - a.tokens);
    return { name: repo === NO_REPO ? "Ngo\xE0i project" : repo, tokens: tasks2.reduce((sum2, task2) => sum2 + task2.tokens, 0), tasks: tasks2 };
  }).sort((a, b) => b.tokens - a.tokens);
}
function readUsage({ start, end }) {
  var _stack = [];
  try {
    date2(start);
    const last = date2(end);
    const days = (Date.parse(end) - Date.parse(start)) / 864e5 + 1;
    if (days < 1) {
      throw new Error("Ng\xE0y k\u1EBFt th\xFAc ph\u1EA3i t\u1EEB ng\xE0y b\u1EAFt \u0111\u1EA7u tr\u1EDF \u0111i.");
    }
    last.setDate(last.getDate() + 1);
    const db = __using(_stack, openLedger());
    if (!db?.prepare("SELECT 1 FROM sqlite_schema WHERE name = 'dashboard_sessions'").get()) {
      return { available: false, projects: [] };
    }
    db.exec("BEGIN");
    const result = byProject(build({ db }, days, Date.now() / 1e3, (last.getTime() - 1) / 1e3));
    db.exec("COMMIT");
    return { available: true, projects: result };
  } catch (_) {
    var _error = _, _hasError = true;
  } finally {
    __callDispose(_stack, _error, _hasError);
  }
}

// src/worker.ts
var FALLBACK_ROLES = checkRoles(defaultConfig);
function project(path) {
  const records = readEvents(telemetryDbPath(process.env), { project: path });
  return {
    path,
    // The newest export knows the config best; it speaks for the older events too.
    reviewRoles: records.findLast((record) => record.reviewRoles !== void 0)?.reviewRoles ?? FALLBACK_ROLES,
    events: records.map(
      ({ project: _project, reviewRoles: _roles, type, actor, ...event2 }) => upcast({ ...event2, type, actor })
    )
  };
}
function activate(orca) {
  orca.panels.handle("telemetry.usage", readUsage);
  orca.panels.handle("telemetry.handoffs", readHandoffs);
  orca.panels.handle("telemetry.runs", () => runList(eventProjects(telemetryDbPath(process.env)), project, Date.now()));
  orca.panels.handle("telemetry.run", (key) => runDetail(project(key.project), key, readSpans(telemetryDbPath(process.env)), Date.now()));
  orca.events.on("agent.status.changed", () => {
    orca.panels.post("telemetry.changed", {});
  });
}
export {
  activate as default
};
