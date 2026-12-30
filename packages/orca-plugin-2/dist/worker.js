import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);

// ../cli/domain/config.ts
var reviewedRole = (config, role) => Object.hasOwn(config.roles, role) ? config.roles[role].reviews : void 0;
var checkRoles = (config) => (config.roleOrder ?? Object.keys(config.roles)).filter((role) => reviewedRole(config, role) !== void 0);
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
function upcast(event) {
  let current = event;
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
function rows(db, table, time, filter, eventsOnly = false) {
  const sqlOf = (name) => attributeSql(name).replace("attributes", "t.attributes");
  const conditions = [
    [`t.${time} >= ?`, filter.fromNs],
    [`t.${time} < ?`, filter.toNs],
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
    `SELECT t.*, r.attributes AS resource FROM ${table} t JOIN resources r ON r.id = t.resource_id ${where} ORDER BY t.${time}, t.rowid`,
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
  (event) => ({
    timeNs: event["time_ns"],
    name: text(event["name"]),
    attributes: attributes(event)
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
var telemetryDbPath = (env) => join(env["AGENT_TELEMETRY_HOME"] || join(env["HOME"] || homedir(), ".agents", "telemetry"), "telemetry.db");

// ../cli/domain/events.ts
var field = (event, key) => {
  const value = event.data[key];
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
  for (const event of untilClosed(events)) {
    facts = apply(facts, event);
    for (const [gate2, opened] of open) {
      if (facts.closed || facts.gates[gate2] !== "open") {
        ended.push({ gate: gate2, opened, ended: event });
        open.delete(gate2);
      }
    }
    const gate = field(event, "gate");
    if (event.type === "gate.opened" && !open.has(gate)) {
      open.set(gate, event);
    }
  }
  const waiting = [...open].map(([gate, opened]) => ({ gate, opened }));
  return [...ended, ...waiting].sort((a, b) => a.opened.seq - b.opened.seq);
}
function ticketHistory(events, checkRoles2) {
  const last = /* @__PURE__ */ new Map();
  let facts = noFacts("", checkRoles2);
  const counted = untilClosed(events);
  for (const event of counted) {
    facts = apply(facts, event);
    for (const ticket of facts.tickets) {
      last.set(ticket.no, ticket);
    }
  }
  const planned2 = new Set(facts.tickets.map(({ no }) => no));
  const worked = new Set(counted.filter(({ type }) => type === dispatchedType).map((event) => ticketNo(field(event, "ticket"))));
  return inOrder([...last.values()].filter(({ no }) => planned2.has(no) || worked.has(no)));
}
function apply(facts, event) {
  switch (event.type) {
    case "run.started": {
      return { ...facts, runId: event.runId, branch: field(event, "branch"), base: field(event, "base") };
    }
    case "tickets.planned": {
      const plan = event.data.tickets;
      const paths = Object.fromEntries(plan.flatMap(({ no, path }) => path ? [[ticketNo(no), path]] : []));
      return { ...facts, gates: withoutGate2(facts.gates), tickets: planned(facts.tickets, event), paths: { ...facts.paths, ...paths } };
    }
    case "gate.opened": {
      return { ...facts, gates: { ...facts.gates, [field(event, "gate")]: "open" } };
    }
    case "gate.resolved": {
      return { ...facts, gates: { ...facts.gates, [field(event, "gate")]: event.data.approved === true ? "approved" : "rejected" } };
    }
    case "task.dispatched": {
      const path = field(event, "workspace");
      const no = ticketNo(field(event, "ticket"));
      const workspaces = path ? { ...facts.workspaces, [no]: path } : facts.workspaces;
      const lastTicketIn = path ? { ...facts.lastTicketIn, [path]: no } : facts.lastTicketIn;
      const task = { ticket: no, role: field(event, "role"), round: event.data.round, seq: event.seq, at: event.at };
      const dispatches2 = { ...facts.dispatches, [field(event, "orca_task_id")]: task };
      return { ...facts, workspaces, lastTicketIn, dispatches: dispatches2, gates: withoutGate2(facts.gates), tickets: dispatched(facts.tickets, event) };
    }
    case "report.submitted": {
      return withReport(withSubmission(facts, event), event);
    }
    case "ticket.integrated": {
      const no = field(event, "ticket");
      const commit = field(event, "commit");
      const integrations = [...facts.integrations, integrationOf(facts, no, event)];
      return { ...facts, integrations, tickets: facts.tickets.map((ticket) => ticket.no === no ? { ...ticket, integrated: commit } : ticket) };
    }
    case "tracker.synced": {
      const op = field(event, "op");
      const task = field(event, "task_id");
      const no = op.slice(op.indexOf(":") + 1);
      if (!task || facts.links[no] === task) {
        return { ...facts, synced: [...facts.synced, op] };
      }
      const synced = facts.synced.filter((made) => !made.startsWith(`status:${no}:`));
      return { ...facts, links: { ...facts.links, [no]: task }, synced: [...synced, op] };
    }
    case "policy.overridden": {
      return { ...facts, overrides: [...facts.overrides, field(event, "policy")] };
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
var withoutGate2 = (gates) => Object.fromEntries(Object.entries(gates).filter(([gate]) => gate !== "gate2"));
var ticketNo = (no) => String(no).padStart(2, "0");
var inOrder = (tickets) => tickets.toSorted((a, b) => a.no.localeCompare(b.no, "en", { numeric: true }));
function planned(tickets, event) {
  const plan = event.data.tickets;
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
function dispatched(tickets, event) {
  const no = ticketNo(field(event, "ticket"));
  const ticket = {
    // `team dispatch` refuses a ticket outside the plan; a recorded one still shows.
    ...tickets.find((known) => known.no === no) ?? { no, blockedBy: [], checks: {} },
    round: event.data.round,
    taskOut: { id: field(event, "orca_task_id"), role: field(event, "role") }
  };
  return inOrder([...tickets.filter((known) => known.no !== no), ticket]);
}
function withSubmission(facts, event) {
  const id = field(event, "orca_task_id");
  if (!Object.hasOwn(facts.dispatches, id)) {
    return facts;
  }
  const { ticket, role, round, at } = facts.dispatches[id];
  const ms = Date.parse(event.at) - Date.parse(at);
  const submission = { ticket, role, round, task: id, ms, seq: event.seq, verdict: field(event, "verdict"), commit: field(event, "commit") };
  return { ...facts, submissions: [...facts.submissions, submission] };
}
function integrationOf({ integrations, submissions, dispatches: dispatches2 }, ticket, { seq, at }) {
  const earlier = integrations.filter((known) => known.ticket === ticket);
  const since = earlier.at(-1)?.seq ?? 0;
  const reported = new Set(submissions.map(({ task }) => task));
  const unreported = Object.entries(dispatches2).filter(([id, sent]) => sent.ticket === ticket && sent.seq > since && !reported.has(id)).length;
  const work = submissions.filter((given) => given.ticket === ticket && given.seq > since);
  return { ticket, n: earlier.length + 1, seq, at, work, unreported };
}
function withReport(facts, event) {
  const ticket = facts.tickets.find(({ taskOut: taskOut2 }) => taskOut2?.id === field(event, "orca_task_id"));
  if (!ticket?.taskOut) {
    return facts;
  }
  const { taskOut, integrated, ...rest } = ticket;
  const report = { role: taskOut.role, verdict: field(event, "verdict") };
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
    reports: [...facts.reports, { ...report, seq: event.seq, ticket: ticket.no, path: field(event, "report_path"), commit: field(event, "commit") }]
  };
}
var builder = "builder";
var changesRequested = "changes requested";
var asksChanges = ({ checks }) => Object.values(checks).includes(changesRequested);

// src/runs.ts
var projectOf = (span) => span.attributes["team.project"] ?? span.resource?.["team.project"];
var atMs = (event) => Date.parse(event.at);
var barOf = (start, end, now) => ({
  startMs: atMs(start),
  endMs: end ? atMs(end) : now,
  running: end === void 0
});
function spansOf(spans, dispatched2, report) {
  const traces = new Set([dispatched2.traceId, report?.traceId].filter((id) => id !== void 0));
  const dispatchId = field(dispatched2, "dispatch_id");
  return spans.filter(
    (span) => traces.has(span.traceId) || span.links.some((link) => link.traceId === dispatched2.traceId) || span.attributes["team.dispatch_id"] === dispatchId
  );
}
function said(spans, name) {
  for (const attributes2 of spans.flatMap((span) => [span.attributes, ...span.events.map((event) => event.attributes)])) {
    const value = attributes2[name];
    if (typeof value === "string") {
      return value;
    }
  }
  return null;
}
function kindOf(reviewRoles, role, round) {
  if (reviewRoles.includes(role)) {
    return "review";
  }
  return round > 1 ? "fix" : "build";
}
var reportOf = (events, dispatched2) => events.find((other) => other.type === "report.submitted" && field(other, "orca_task_id") === field(dispatched2, "orca_task_id"));
function dispatches(events, closed, { reviewRoles, spans, now }) {
  return events.filter((event) => event.type === "task.dispatched").map((event) => {
    const report = reportOf(events, event);
    const end = report ?? closed;
    const role = field(event, "role");
    const round = Number(event.data["round"]);
    const own = spansOf(spans, event, report);
    return {
      ...barOf(event, end, now),
      ticket: ticketNo(field(event, "ticket")),
      kind: kindOf(reviewRoles, role, round),
      role,
      round,
      attempt: Number(event.data["attempt"]),
      catalog: field(event, "catalog") || null,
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
  const closed = events.find((event) => event.type === "run.closed");
  const work = dispatches(events, closed, source);
  const tickets = ticketHistory(events, reviewRoles).map(({ no, round }) => {
    const own = work.filter((w) => w.ticket === no);
    return {
      ticket: no,
      ...totals(own, round - 1),
      dispatches: own.map(({ ticket: _ticket, ...dispatch }) => dispatch)
    };
  });
  const gates = gateWaits(events).map(({ gate, opened, ended }) => ({ gate, ...barOf(opened, ended, now) }));
  const summary = {
    project: path,
    feature,
    runId,
    ...barOf(started, closed, now),
    ...totals(work, sum(tickets.map((ticket) => ticket.fixRounds))),
    tickets: tickets.length
  };
  return { summary, tickets, gates };
}
function runsOf({ path, reviewRoles, events }, spans, now) {
  const source = { reviewRoles, spans: spans.filter((span) => projectOf(span) === path), now };
  return events.filter((event) => event.type === "run.started").map((started) => {
    const own = [...untilClosed(events.filter((event) => event.feature === started.feature && event.runId === started.runId))];
    return toRun(path, started, own, source);
  });
}
function runList(paths, read2, now) {
  const failed = [];
  const found = paths.flatMap((path) => {
    try {
      const runs = runsOf(read2(path), [], now);
      return runs.length > 0 ? [{ path, runs }] : [];
    } catch (error) {
      failed.push({ project: path, error: String(error) });
      return [];
    }
  });
  return {
    failed,
    runs: found.flatMap(({ runs }) => runs.map((run) => run.summary)).sort((a, b) => b.startMs - a.startMs).slice(0, 100),
    projects: found.map(({ path, runs }) => {
      const each = runs.map((run) => run.summary);
      return {
        project: path,
        runs: runs.length,
        workerMs: sum(each.map((run) => run.workerMs)),
        // Ticket numbers repeat from Run to Run, so fix rounds add up per Run.
        fixRounds: sum(each.map((run) => run.fixRounds)),
        attempts: sum(each.map((run) => run.attempts))
      };
    })
  };
}
function runDetail(project2, key, spans, now) {
  const run = runsOf(project2, spans, now).find(({ summary }) => summary.feature === key.feature && summary.runId === key.runId);
  return run ? { run: run.summary, tickets: run.tickets, gates: run.gates } : null;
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
      ({ project: _project, reviewRoles: _roles, type, actor, ...event }) => upcast({ ...event, type, actor })
    )
  };
}
function activate(orca) {
  orca.panels.handle("telemetry.runs", () => runList(eventProjects(telemetryDbPath(process.env)), project, Date.now()));
  orca.panels.handle("telemetry.run", (key) => runDetail(project(key.project), key, readSpans(telemetryDbPath(process.env)), Date.now()));
  orca.events.on("agent.status.changed", () => {
    orca.panels.post("telemetry.changed", {});
  });
}
export {
  activate as default
};
