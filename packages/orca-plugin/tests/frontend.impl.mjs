import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { SourceTextModule, SyntheticModule } from "node:vm";
const optHomebrewBin = "/opt/homebrew/bin";
const cliMessage = "#cli-message";
const cliRefresh = "#cli-refresh";
const claudeClaudeSonnet55Medium = "claude|claude-sonnet-5-5|medium";
const claudeClaudeOpus55Medium = "claude|claude-opus-5-5|medium";
const taskSearch = "#task-search";
const cTaskSearch = "#c-task-search";
const rtkCommands = "rtk-commands";
const overallTimeline = "#overall-timeline";
const orchTime = "#orch-time";
const earlyTask = "Early task";
const toggleHost = "#toggle-host";
const toggleToggle = "#toggle-toggle";
const detailBody = "#detail-body";
const cSearchAgent = "#c-search-agent";

const elements = new Map();
function element(id) {
  if (!elements.has(id)) {
    elements.set(id, {
      id,
      style: {},
      innerHTML: "",
      textContent: "",
      title: "",
      listeners: {},
      showModal() {
        this.open = true;
      },
      close() {
        this.open = false;
      },
      focus() {},
      setCustomValidity(message) {
        this.validationMessage = message;
      },
      reportValidity() {
        return !this.validationMessage && !!this.value;
      },
      setAttribute() {},
      getAttribute() {
        return null;
      },
      addEventListener(event, fn) {
        this.listeners[event] = fn;
      },
    });
  }
  return elements.get(id);
}
globalThis.document = {
  querySelector: element,
  getElementById() {
    return null;
  },
  querySelectorAll: (s) => (s === ".dash-view" ? ["tk-tong-quan", "tk-theo-repo", "tk-agents-tools", "tk-cli-tools"].map(element) : []),
  addEventListener() {},
};
globalThis.window = { innerWidth: 1000, addEventListener() {} };
globalThis.localStorage = {
  getItem() {
    return null;
  },
  setItem() {},
};
globalThis.location = { hash: "" };
globalThis.history = { replaceState() {} };

const C = await import("../dashboard-web/js/lib/charts.js");
const { repoTree, renderRepos } = await import("../dashboard-web/js/tabs/repos.js");
const { renderRoles, roleStats } = await import("../dashboard-web/js/tabs/roles.js");
const { renderRoleSkills } = await import("../dashboard-web/js/tabs/role-skills.js");
const { runDetail, renderRunTimeline, communicationDiagram } = await import("../dashboard-web/js/tabs/run-timeline.js");
const { renderOverall } = await import("../dashboard-web/js/tabs/overall.js");
const { renderCliTools, showCliTools } = await import("../dashboard-web/js/tabs/cli-tools.js");
const { renderTaskRoleSearch, renderSearch, toggleSearchKind, setSearchView } = await import("../dashboard-web/js/tabs/search.js");
const { renderSkills } = await import("../dashboard-web/js/tabs/skills.js");
const { renderRtkCommands } = await import("../dashboard-web/js/tabs/tokens.js");
const { trim } = await import("../src/trim.ts");

test("CLI inventory groups actual sources, filters and escapes machine filenames", () => {
  const data = {
    warnings: [],
    tools: [
      {
        name: "<new-tool>",
        description: "Inspect <projects> & files",
        description_source: 'npm · "example"',
        source: "npm",
        package: "@local/example",
        version: "1.2",
        path: "/bin/<new-tool>",
        resolved_path: "/packages/<new-tool>",
        alternatives: [{ path: "/old/<new-tool>", source: "Homebrew" }],
      },
      { name: "another", source: "/custom/bin", package: "", version: "", path: "/custom/bin/another", resolved_path: "/custom/bin/another", alternatives: [] },
      { name: "hidden-brew", source: optHomebrewBin },
      { name: "hidden-cloud", source: "/opt/homebrew/share/google-cloud-sdk/bin" },
    ],
  };
  renderCliTools(data);
  assert.equal(element(cliMessage).hidden, true);
  assert.match(element("#cli-list").innerHTML, /&lt;new-tool&gt;/);
  assert.doesNotMatch(element("#cli-list").innerHTML, /<new-tool>/);
  assert.match(element("#cli-list").innerHTML, /Inspect &lt;projects&gt; &amp; files/);
  assert.match(element("#cli-list").innerHTML, /title="npm · &quot;example&quot;"/);
  assert.doesNotMatch(element("#cli-list").innerHTML, /hidden-brew|hidden-cloud/);
  renderCliTools(data, " EXAMPLE ");
  assert.match(element("#cli-list").innerHTML, /&lt;new-tool&gt;/);
  assert.doesNotMatch(element("#cli-list").innerHTML, /another/);
  renderCliTools(data, "inspect <projects>");
  assert.match(element("#cli-list").innerHTML, /&lt;new-tool&gt;/);
  assert.doesNotMatch(element("#cli-list").innerHTML, /another/);
  renderCliTools(data, "missing");
  assert.match(element("#cli-list").innerHTML, /Không tìm thấy/);
  renderCliTools(data, "hidden-brew", true);
  assert.match(element("#cli-list").innerHTML, /Không tìm thấy/);
});

test("CLI inventory hides the user's own script folders and names /Applications without the slash", () => {
  const tool = (name, source) => ({ name, source, package: "", version: "", path: source + "/" + name });
  const tools = [
    tool("team-script", "/Users/me/.agents/teams/bin"),
    tool("home-script", "/Users/me/bin"),
    tool("kept-script", "/Users/me/project/bin"),
    tool("app-command", "/Applications"),
  ];
  renderCliTools({ warnings: [], tools });
  const html = element("#cli-list").innerHTML;
  assert.doesNotMatch(html, /team-script|home-script/);
  assert.match(html, /kept-script/);
  assert.match(html, /<summary>Applications </);
  renderCliTools({ warnings: [], tools }, "app-command");
  assert.match(element("#cli-list").innerHTML, /app-command/);
  assert.doesNotMatch(element("#cli-list").innerHTML, /kept-script/);
});

test("Homebrew hides only confirmed dependencies by default and labels each installation", () => {
  const tool = (name, source, install_kind) => ({
    name,
    source,
    install_kind,
    package: name,
    version: "1",
    path: "/bin/" + name,
    resolved_path: "/bin/" + name,
    alternatives: [],
  });
  const inventory = {
    warnings: [],
    tools: [
      tool("requested-tool", "Homebrew", "app"),
      tool("automatic-library", "Homebrew", "dependency"),
      tool("legacy-tool", "Homebrew", "unknown"),
      tool("other-tool", "npm", "dependency"),
    ],
  };
  renderCliTools(inventory);
  let html = element("#cli-list").innerHTML;
  assert.match(html, /requested-tool/);
  assert.match(html, /Cài trực tiếp/);
  assert.match(html, /legacy-tool/);
  assert.match(html, /Chưa rõ cách cài/);
  assert.match(html, /other-tool/);
  assert.doesNotMatch(html, /automatic-library/);
  renderCliTools(inventory, "", true);
  html = element("#cli-list").innerHTML;
  assert.match(html, /automatic-library/);
  assert.match(html, /Dependency/);
  renderCliTools(inventory, "automatic-library");
  assert.match(element("#cli-list").innerHTML, /Không tìm thấy/);
});

test("Homebrew groups package versions, keeps sibling commands in search and expands long command lists", () => {
  const tools = Array.from({ length: 8 }, (_, i) => ({
    name: `command-${i}`,
    source: "Homebrew",
    package: "<suite>",
    version: "2.0",
    install_kind: "app",
    path: `/bin/command-${i}`,
    description: i === 0 ? "Suite utilities" : "",
    description_source: "Homebrew · suite",
  }));
  tools.push({ ...tools[0], name: "old-command", version: "1.0" });
  const inventory = { warnings: [], tools };
  renderCliTools(inventory);
  let html = element("#cli-list").innerHTML;
  assert.equal((html.match(/class="cli-card cli-package-card"/g) || []).length, 2);
  assert.match(html, /\(2 package\)/);
  assert.match(html, /&lt;suite&gt;/);
  assert.doesNotMatch(html, /<suite>/);
  assert.match(html, /2 lệnh khác/);
  assert.match(html, /class="cli-package-more"><summary>/);
  renderCliTools(inventory, "command-7");
  html = element("#cli-list").innerHTML;
  assert.equal((html.match(/class="cli-card cli-package-card"/g) || []).length, 1);
  assert.match(html, /command-0/);
  assert.match(html, /command-7/);
  assert.match(html, /class="cli-package-more" open/);
  assert.match(html, /Suite utilities/);
  assert.doesNotMatch(html, /old-command/);
});

test("all CLI sources share package cards without merging sources or unnamed commands", () => {
  const tool = (name, source, pkg = "shared-suite") => ({
    name,
    source,
    package: pkg,
    version: "1.0",
    path: `/bin/${name}`,
    description: `${source} description`,
    description_source: `${source} · metadata`,
  });
  const inventory = {
    warnings: [],
    tools: [tool("npm-main", "npm"), tool("npm-helper", "npm"), tool("uv-main", "uv"), tool("local-a", "/local/bin", ""), tool("local-b", "/local/bin", "")],
  };
  renderCliTools(inventory);
  let html = element("#cli-list").innerHTML;
  assert.equal((html.match(/class="cli-card cli-package-card"/g) || []).length, 4);
  assert.doesNotMatch(html, /Cài trực tiếp|Chưa rõ cách cài|Dependency/);
  assert.match(html, /2 mục/);
  renderCliTools(inventory, "npm-helper");
  html = element("#cli-list").innerHTML;
  assert.equal((html.match(/class="cli-card cli-package-card"/g) || []).length, 1);
  assert.match(html, /npm-main/);
  assert.match(html, /npm-helper/);
  assert.doesNotMatch(html, /uv-main|local-a|local-b/);
  assert.match(html, /npm description/);
});

test("CLI inventory loads independently, retries failures and rescans new commands", async () => {
  const originalFetch = globalThis.fetch;
  element("#cli-query").value = "";
  const data = { machine: "local", system: "Darwin", generated_at: 1, directories: ["/bin"], warnings: [], sources: {}, tools: [] };
  try {
    globalThis.fetch = async (url) => {
      assert.equal(url, "/api/cli-tools");
      return { ok: false, status: 503 };
    };
    await showCliTools();
    assert.equal(element(cliMessage).hidden, false);
    assert.match(element(cliMessage).textContent, /Không quét được.*503/);
    assert.equal(element(cliRefresh).disabled, false);
    globalThis.fetch = async () => ({ ok: false, status: 413 });
    await element(cliRefresh).listeners.click();
    assert.match(element(cliMessage).textContent, /quá lớn/);
    globalThis.fetch = async () => ({ ok: true, json: async () => data });
    await element(cliRefresh).listeners.click();
    assert.equal(element(cliMessage).hidden, true);
    assert.match(element("#cli-list").innerHTML, /Không tìm thấy/);
    data.tools.push({
      name: "brand-new",
      source: "custom",
      package: "",
      version: "",
      path: "/bin/brand-new",
      resolved_path: "/bin/brand-new",
      alternatives: [],
    });
    data.sources.custom = 1;
    data.sources[optHomebrewBin] = 1;
    data.sources["/opt/homebrew/share/google-cloud-sdk/bin"] = 5;
    await element(cliRefresh).listeners.click();
    assert.match(element("#cli-list").innerHTML, /brand-new/);
    data.tools.push({ name: "dependency-only", source: "Homebrew", package: "lib", install_kind: "dependency" });
    data.sources.Homebrew = 1;
    await element(cliRefresh).listeners.click();
    assert.doesNotMatch(element("#cli-list").innerHTML, /dependency-only/);
    element("#cli-list").listeners.change({ target: { id: "cli-dependencies", checked: true } });
    assert.match(element("#cli-list").innerHTML, /dependency-only/);
    assert.match(element("#cli-list").innerHTML, /type="checkbox" checked/);
    element("#cli-list").listeners.change({ target: { id: "cli-dependencies", checked: false } });
    assert.doesNotMatch(element("#cli-list").innerHTML, /dependency-only/);
    globalThis.fetch = async () => {
      throw new Error("offline");
    };
    await element(cliRefresh).listeners.click();
    assert.match(element(cliMessage).textContent, /giữ kết quả lần quét trước/);
    assert.match(element("#cli-list").innerHTML, /brand-new/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("role charts resolve model colours after rebuilding the palette", () => {
  const sessions = ["a", "b"].map((model) => ({
    role: "builder",
    agent: "codex",
    model,
    mix: { [model + "|high"]: 1 },
    total: 1,
    ctx: [1],
  }));
  C.state.data = { sessions, roles_cfg: { tiers: {}, order: [], roles: {} } };
  C.buildMixColours();
  renderRoles(sessions);
  assert.match(element("#c-roles").innerHTML, /<svg/);
  assert.match(element("#c-roles").innerHTML, /builder/);
});

test("model colour intensity follows model class and effort rather than token volume", () => {
  const session = (model, effort, total) => ({ agent: "claude", model, mix: { [model + "|" + effort]: total } });
  const sessions = [
    session("claude-haiku-5-5", "medium", 10000),
    session("claude-sonnet-5-5", "medium", 100),
    session("claude-opus-5-5", "medium", 1),
    session("claude-sonnet-5-5", "high", 1),
  ];
  C.state.data = { sessions };
  C.buildMixColours();
  const intensity = (key) => Number(C.mixCol(key).match(/ (\d+)%/)[1]);
  assert.ok(intensity("claude|claude-haiku-5-5|medium") < intensity(claudeClaudeSonnet55Medium));
  assert.ok(intensity(claudeClaudeSonnet55Medium) < intensity(claudeClaudeOpus55Medium));
  assert.ok(intensity(claudeClaudeSonnet55Medium) < intensity("claude|claude-sonnet-5-5|high"));
  const before = C.mixCol(claudeClaudeOpus55Medium);
  C.state.data = { sessions: [session("claude-opus-5-5", "medium", 999999)] };
  C.buildMixColours();
  assert.equal(C.mixCol(claudeClaudeOpus55Medium), before);
  C.state.data = { sessions: [{ ...session("anthropic/claude-opus-5-5", "medium", 1), agent: "pi" }, session("unknown", "high", 1)] };
  C.buildMixColours();
  assert.equal(C.mixCol("pi|anthropic/claude-opus-5-5|medium"), C.mixc(C.COL.pi, 96));
  assert.equal(C.mixCol("claude|unknown|high"), C.mixc(C.COL.claude, 70));
});

test("role skill matrix counts agent loads and hook injections per role", () => {
  C.state.data = { sessions: [], roles_cfg: { tiers: {}, order: [], roles: {} } };
  const sessions = [
    { role: "builder", agent: "codex", session_id: "a", task_id: "t1", start: 5, skills: { tdd: [3, 10] }, hooks: { tdd: 1, ponytail: 1 } },
    { role: "reviewer", agent: "claude", session_id: "b", task_id: "t2", start: 6, skills: {}, hooks: {} },
  ];
  renderRoleSkills(sessions);
  const html = element("#c-role-skills").innerHTML;
  assert.match(html, /class="role-skills"/);
  assert.match(html, /builder/);
  assert.match(html, /tdd/);
  assert.match(html, /ponytail/);
  assert.doesNotMatch(html, /reviewer/);
  renderRoleSkills([sessions[1]]);
  assert.match(element("#c-role-skills").innerHTML, /Chưa có skill/);
});

test("Tasks shows code-search usage by role only after filtering a project", () => {
  C.state.repo = "dashboard";
  const sessions = [
    { role: "builder", search: { gortex: 2, rg: 1 } },
    { role: "builder", search: { grep: 3 } },
    { role: "reviewer", search: { find: 1 } },
  ];
  renderTaskRoleSearch(sessions);
  assert.equal(element(taskSearch).hidden, false);
  assert.match(element(cTaskSearch).innerHTML, /Tool search code/);
  assert.match(element(cTaskSearch).innerHTML, /builder/);
  assert.match(element(cTaskSearch).innerHTML, /reviewer/);

  C.state.repo = "";
  renderTaskRoleSearch(sessions);
  assert.equal(element(taskSearch).hidden, true);
  C.state.runF = "run_1";
  renderTaskRoleSearch(sessions);
  assert.equal(element(taskSearch).hidden, false);
  C.state.runF = "";
});

test("Tasks role chart tooltip shows symbol rg lookups without drawing or counting them", () => {
  C.state.repo = "dashboard";
  renderTaskRoleSearch([
    { role: "builder", search: { rg: 1, rg_symbol: 4 } },
    { role: "reviewer", search: { rg: 2 } },
  ]);
  const html = element(cTaskSearch).innerHTML;
  assert.match(html, /rg\/grep tìm symbol: 4/);
  assert.equal((html.match(/rg\/grep tìm symbol/g) || []).length, 1);
  assert.doesNotMatch(html, /rg_symbol/);
  C.state.repo = "";
});

async function checkDateRange() {
  const previous = { days: C.state.days, from: C.state.from, to: C.state.to };
  const start = element("#range-start"),
    end = element("#range-end");
  const requests = [];
  globalThis.fetch = async (url) => {
    requests.push(url);
    return { ok: true, json: async () => ({ sessions: [], orca: { runs: [] }, generated_at: 1 }) };
  };
  try {
    start.value = "2026-11-10";
    end.value = "2026-11-12";
    end.listeners.change();
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(requests[0], "/api/data?days=3&end=2026-11-12");
    end.value = "2026-11-09";
    end.listeners.change();
    assert.equal(requests.length, 1);
    assert.ok(end.validationMessage);
    assert.equal(C.state.to, "2026-11-12");
  } finally {
    Object.assign(C.state, previous);
  }
}

async function checkAutoRefresh(dash, data) {
  const originalInterval = globalThis.setInterval;
  let tick;
  try {
    globalThis.setInterval = (fn, ms) => {
      assert.equal(ms, 60000);
      tick = fn;
      return null;
    };
    dash.namespace.show();
    await new Promise((resolve) => setImmediate(resolve));
    let refreshes = 0;
    globalThis.fetch = async () => {
      refreshes++;
      return { ok: true, json: async () => data };
    };
    tick();
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(refreshes, 1);
    C.state.loading = true;
    tick();
    assert.equal(refreshes, 1);
    C.state.loading = false;
    assert.equal(Object.hasOwn(C.state, "auto"), false);
    const html = await readFile(new URL("../dashboard-web/index.html", import.meta.url), "utf8");
    assert.doesNotMatch(html, /id="(?:auto|refresh|sync-status|updated)"/);
  } finally {
    globalThis.setInterval = originalInterval;
  }
}

test("load distinguishes fetch failures from render failures and recovers", async () => {
  let renderError;
  const rendered = [];
  const dash = new SourceTextModule(await readFile(new URL("../dashboard-web/js/dash.js", import.meta.url), "utf8"));
  await dash.link((specifier) => {
    const exports =
      specifier === "./lib/charts.js"
        ? C
        : {
            renderOverall() {
              rendered.push("timeline");
            },
            renderOverview() {
              rendered.push("overview");
              if (renderError) {
                throw renderError;
              }
            },
            renderRoles() {
              rendered.push("roles");
            },
            renderRoleSkills() {
              rendered.push("role-skills");
            },
            renderRepos() {
              rendered.push("repos");
            },
            renderSessionCharts() {
              rendered.push("sessions");
            },
            showSession() {},
            showCliTools() {
              rendered.push("cli-tools");
            },
            renderSkills() {
              rendered.push("skills");
            },
            renderRtkCommands() {
              rendered.push(rtkCommands);
            },
            renderSearch() {
              rendered.push("search");
            },
            renderTaskRoleSearch() {
              rendered.push("task-search");
            },
            toggleSearchKind() {
              return true;
            },
            setSearchView() {
              return true;
            },
          };
    return new SyntheticModule(Object.keys(exports), function () {
      for (const [name, value] of Object.entries(exports)) {
        this.setExport(name, value);
      }
    });
  });
  await dash.evaluate();
  const { load } = dash.namespace;
  const data = { sessions: [], orca: { runs: [] }, generated_at: 1 };
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => ({ ok: false, status: 503 });
    await load();
    assert.equal(C.state.errKind, "fetch");
    assert.match(C.state.err, /HTTP 503/);
    assert.equal(C.state.loading, false);

    globalThis.fetch = async () => ({ ok: true, json: async () => data });
    renderError = new ReferenceError("missing chart binding");
    await load();
    assert.equal(C.state.errKind, "render");
    assert.match(C.state.err, /missing chart binding/);
    assert.equal(C.state.err, renderError.message);
    assert.equal(C.state.loading, false);

    renderError = null;
    rendered.length = 0;
    await load();
    assert.deepEqual(rendered, ["overview"]);
    assert.equal(C.state.err, "");
    // The repo filter lists the repos of sessions and Orca Runs; the snapshot has no `features`.
    data.sessions = [
      {
        repo: "alpha",
        agent: "codex",
        role: "builder",
        worktree: "w",
        total: 1,
        mix: {},
        fin: 1,
        cr: 0,
        cw: 0,
        out: 0,
        models: {},
        days: {},
        calls: 1,
        start: 1,
        end: 2,
        search: {},
        skills: {},
        hooks: {},
      },
    ];
    data.sessions.push({ ...data.sessions[0], repo: "(ngoài repo)" });
    data.orca.runs = [
      {
        repo: "beta",
        id: "r",
        tasks: [],
        gates: [],
        events: [],
        tokens: {},
        window_tokens: {},
        orchestrator_by_agent: {},
        fix_tokens_by_cause: {},
        orchestrator_activity: [],
      },
    ];
    await load();
    assert.match(element("#f-repo").innerHTML, /alpha/);
    assert.match(element("#f-repo").innerHTML, /beta/);
    assert.doesNotMatch(element("#f-repo").innerHTML, /ngoài repo/);
    data.sessions = [];
    data.orca.runs = [];
    rendered.length = 0;
    dash.namespace.showView("tk-theo-repo");
    assert.deepEqual(rendered.sort(), ["repos", "role-skills", "roles", "sessions", "task-search", "timeline"]);
    rendered.length = 0;
    dash.namespace.showView("tk-agents-tools");
    assert.deepEqual(rendered, ["skills", "search", rtkCommands]);
    rendered.length = 0;
    dash.namespace.showView("tk-skills");
    assert.deepEqual(rendered, ["skills", "search", rtkCommands]);
    rendered.length = 0;
    dash.namespace.showView("tk-search");
    assert.deepEqual(rendered, ["skills", "search", rtkCommands]);
    rendered.length = 0;
    dash.namespace.showView("tk-cli-tools");
    assert.deepEqual(rendered, ["cli-tools"]);
    assert.equal(element(".dash-head").hidden, true);
    dash.namespace.showView("tk-tong-quan");
    assert.equal(element(".dash-head").hidden, false);
    await checkAutoRefresh(dash, data);
    await checkDateRange();
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("fix tasks sharing a round count as one round; Gate 1 is not delivery", () => {
  const tasks = [
    { id: "a", title: "builder: fix a", status: "completed", measurement: { kind: "fix", round: 1, source: "metadata" } },
    { id: "b", title: "builder: fix b", status: "completed", measurement: { kind: "fix", round: 1, source: "metadata" } },
    { id: "c", title: "fix: legacy", status: "completed", measurement: { kind: "fix", round: null, source: "title" } },
  ];
  const info = runDetail({ tasks, gates: [{ kind: "approve", stage: "spec" }], stage: "unknown" });
  assert.equal(info.fix, 3);
  assert.equal(info.rounds, 1);
  assert.equal(info.unknownRounds, 1);
  assert.equal(info.estimated, 1);
  assert.match(info.st[1], /chưa rõ delivery/);
});

test("run timeline stays hidden when filtered sessions have no Run", () => {
  C.state.repo = C.state.wt = C.state.agent = C.state.role = C.state.runF = "";
  C.state.data = {
    sessions: [],
    generated_at: 1000,
    range_start: 1,
    orca: {
      available: true,
      error: null,
      runs: [
        {
          id: "run_a",
          objective: "test",
          created: 100,
          repo: "test",
          stage: "unknown",
          tasks: [],
          gates: [{ kind: "approve", stage: "spec" }],
          tokens: { codex: 20, sessions: 1 },
          window_tokens: { codex: 10 },
          orchestrator_by_agent: { codex: 5 },
        },
      ],
    },
  };
  const s = { id: "s", session_id: "s", total: 10, calls: 1, role: "orchestrator", agent: "codex", run_id: null };
  renderOverall([s]);
  assert.equal(element(overallTimeline).hidden, true);
});

test("run timeline distinguishes blocked and queued tasks from running work", () => {
  C.state.data = { generated_at: 1000 };
  const tasks = ["blocked", "pending", "in_progress", "completed"].map((status, n) => ({
    id: String(n),
    title: "Task " + status,
    role: "builder",
    status,
    created: 100,
    started: status === "pending" ? null : 200,
    completed: status === "completed" ? 500 : null,
    tokens: {},
  }));
  const r = { id: "timeline", objective: "Test run", created: 100, repo: "test", tasks, gates: [], tokens: {} };
  C.runChart(runDetail(r), () => 0, "", "#timeline");
  const html = element("#timeline").innerHTML;
  assert.match(html, /Bị chặn/);
  assert.match(html, /Chưa chạy/);
  assert.match(html, /Đang chạy/);
  assert.match(html, /Đã xong/);
  assert.match(html, /class="flame-rows"/);
  assert.doesNotMatch(html, /Vai builder, bấm để lọc/);
});

test("run timeline puts each role in its own lane, Orchestrator first and PO last", () => {
  C.state.data = { generated_at: 1000 };
  const task = (id, role, start, end) => ({
    id,
    title: role + ": " + id,
    role,
    status: "completed",
    created: start,
    started: start,
    completed: end,
    tokens: {},
  });
  const r = {
    id: "lanes",
    objective: "Lanes",
    created: 100,
    repo: "test",
    tasks: [task("first", "builder", 100, 300), task("check", "reviewer", 300, 400), task("again", "builder", 400, 500), task("side", "builder", 450, 600)],
    gates: [{ id: "g", created: 600, resolved: 700, kind: "approve", question: "Ship?" }],
    events: [{ id: "d", at: 100, kind: "dispatch", from: "Orchestrator", to: "builder: first", text: "Giao việc" }],
    orchestrator_by_agent: { codex: 3 },
  };
  C.setAgents({ orca: { runs: [r] } });
  C.runChart(runDetail(r), () => 0, "", "#lanes");
  const html = element("#lanes").innerHTML;
  const lanes = [...html.matchAll(/class="lane-name" x="0" y="(\d+)"[^>]*>([^<]*)</g)].map((m) => [m[2], Number(m[1])]);
  assert.deepEqual(
    lanes.map(([name]) => name),
    ["Orchestrator", "builder", "reviewer", "PO"],
  );
  assert.match(html, /class="lane-mark"/);
  assert.match(html, />first</, "the role prefix is dropped inside its lane");
  assert.doesNotMatch(html, />builder: first</);
  const rowOf = (name) => Number(html.match(new RegExp(`data-name="${name}"[^>]*>\\s*<rect x="[\\d.]+" y="(\\d+)"`))[1]);
  const builder = lanes.find(([name]) => name === "builder")[1];
  assert.ok(rowOf("again") < rowOf("side"), "overlapping tasks of one role take two rows");
  assert.ok(rowOf("first") === rowOf("again") && rowOf("first") > builder - 20);
  assert.ok(rowOf("check") > rowOf("side"), "the reviewer lane sits below both builder rows");
});

test("tooltip shows a title and one bullet per line, escaped", () => {
  const attr = C.A({ tip: ["Tab <b>", "30 token", null, "2\nphiên"] }).match(/data-tip="([^"]*)"/)[1];
  assert.equal(attr, "Tab &lt;b&gt;\n30 token\n2 phiên");
  C.showTip({ getAttribute: () => "Tab <b>\n30 token\n2 phiên" }, 0, 0);
  assert.equal(element("#tip").innerHTML, "<strong>Tab &lt;b&gt;</strong><ul><li>30 token</li><li>2 phiên</li></ul>");
  C.showTip({ getAttribute: () => "Một dòng" }, 0, 0);
  assert.equal(element("#tip").innerHTML, "<strong>Một dòng</strong>");
  C.hideTip();
});

test("repo chart groups main and worker worktrees by Run without merging different Runs", () => {
  C.state.data = {
    orca: {
      runs: [
        { id: "one", repo: "bisou", objective: "Tab cache" },
        { id: "two", repo: "bisou", objective: "Other work" },
      ],
    },
  };
  const row = (run_id, worktree, total) => ({ repo: "bisou", run_id, worktree, total, agent: "codex", calls: 1, end: 1 });
  const sessions = [row("one", "(main)", 10), row("one", "tab-cache", 20), row("two", "tab-cache", 5), row(null, "(main)", 2)];
  const tree = repoTree(sessions);
  assert.equal(tree.length, 1);
  assert.equal(tree[0].a.t, 37);
  assert.equal(tree[0].wts.length, 3);
  const run = tree[0].wts.find((x) => x.filter === "runF:one");
  assert.equal(run.name, "Tab cache");
  assert.equal(run.a.t, 30);
  assert.equal(run.kind, "Mã Run: one");
  const fallback = tree[0].wts.find((x) => x.filter === "wt:bisou/(main)");
  assert.equal(fallback.name, "Phiên lẻ ở thư mục gốc của repo");
  assert.equal(fallback.a.t, 2);
  renderRepos(sessions);
  const html = element("#c-tree").innerHTML;
  const labels = [...html.matchAll(/<text[^>]*>([^<]*)</g)].map((m) => m[1]).join(" ");
  assert.match(labels, /Repo bisou · 37/);
  assert.match(labels, /Tab cache 30 token · 2 phiên/);
  assert.match(labels, /Other work/);
  assert.doesNotMatch(labels, /Run one/);
  assert.match(html, /Mã Run: one/);
});

test("timeline includes observed orchestrator activity and respects role filters", () => {
  C.state.data = { generated_at: 1000 };
  const r = {
    id: "orch",
    objective: "Work",
    created: 100,
    repo: "test",
    tasks: [],
    gates: [],
    orchestrator_activity: [{ agent: "codex", start: 90, end: 300, tokens: 10 }],
    orchestrator_by_agent: { codex: 10 },
  };
  C.setAgents({ orca: { runs: [r] }, agents: [{ id: "codex", name: "Codex" }] });
  C.runChart(runDetail(r), () => 0, "", orchTime);
  assert.match(element(orchTime).innerHTML, /Orchestrator/);
  assert.match(element(orchTime).innerHTML, /Codex/);
  C.runChart(runDetail(r), () => 0, "builder", "#orch-filter");
  assert.doesNotMatch(element("#orch-filter").innerHTML, /Orchestrator/);
});

test("run timeline renders the chart and the communication diagram", () => {
  C.state.agent = "";
  C.state.data = { generated_at: 1000 };
  const r = {
    id: "toggle",
    objective: "Toggle",
    created: 100,
    repo: "test",
    gates: [],
    tasks: [
      {
        id: "late",
        title: "Late task",
        measurement: { kind: "review", source: "metadata" },
        created: 300,
        started: 300,
        completed: 500,
        status: "completed",
        tokens: { codex: 80 },
      },
      {
        id: "early",
        title: earlyTask,
        measurement: { kind: "build", source: "metadata" },
        created: 100,
        started: 100,
        completed: 200,
        status: "completed",
        tokens: { codex: 20 },
      },
    ],
    orchestrator_by_agent: { codex: 10 },
    events: [{ id: "peer", at: 400, kind: "peer", from: "Reviewer", to: "Builder", text: "Check <API>", body: "Reproduce & fix" }],
  };
  C.setAgents({ orca: { runs: [r] } });
  renderRunTimeline([runDetail(r)], r.id, "", toggleHost, "toggle-");
  assert.equal((element(toggleHost).innerHTML.match(/<figure /g) || []).length, 2);
  assert.match(element(toggleHost).innerHTML, /<figure class="chart"><h4[^>]*>Điều phối &amp; trao đổi/);
  assert.match(element(toggleHost).innerHTML, /Run:<\/strong> Toggle/);
  assert.match(element(toggleHost).innerHTML, /build × 1/);
  assert.match(element(toggleHost).innerHTML, /review × 1/);
  assert.doesNotMatch(element(toggleHost).innerHTML, /Các sự kiện trong toàn bộ run/);
  const time = element(toggleToggle).innerHTML;
  assert.match(time, /Early task[\s\S]*Late task/);
  assert.match(time, /110 token/);
  assert.match(time, /run-chart-toolbar"><h4>Toggle<\/h4><span class="run-pill /);
  assert.doesNotMatch(time, /data-metric/);
  assert.match(element(toggleHost).innerHTML, /Reviewer → Builder/);
  assert.match(element(toggleHost).innerHTML, /Check &lt;API&gt;/);
});

test("gates without tasks stay visible", () => {
  C.state.data = { generated_at: 1000 };
  const r = {
    id: "zero",
    objective: "Zero",
    created: 100,
    repo: "test",
    tasks: [{ id: "zero", title: "No tokens", created: 200, status: "pending", tokens: {} }],
    gates: [{ id: "g", created: 300, kind: "pending", question: "Approve?" }],
    events: [{ id: "g", at: 300, kind: "gate_question", from: "Orchestrator", to: "PO", text: "Approve?" }],
  };
  C.runChart(runDetail(r), () => 0, "", "#zero-time");
  assert.match(element("#zero-time").innerHTML, /Approve\?/);
});

test("short runs get several minute ticks", () => {
  const ticks = C.timeTicks(1794900780, 1794901380, 5);
  assert.ok(ticks.length >= 3);
  assert.ok(ticks.every(([at]) => at >= 1794900780 && at <= 1794901380));
});

test("clicking a run block opens its details with the task's messages", () => {
  C.state.data = { generated_at: 1000 };
  const r = {
    id: "pick",
    objective: "Pick",
    created: 100,
    repo: "test",
    gates: [],
    tasks: [{ id: "build", title: "builder: <fix>", role: "builder", status: "completed", started: 100, completed: 300, model: "gpt", tokens: {} }],
    events: [
      { id: "d", at: 100, kind: "dispatch", from: "Orchestrator", to: "builder", to_task: "build", text: "Giao việc" },
      { id: "m", at: 200, kind: "message", from: "builder", to: "Orchestrator", from_task: "build", text: "Done & green" },
      { id: "x", at: 250, kind: "message", from: "other", to: "Orchestrator", from_task: "other", text: "Unrelated" },
    ],
  };
  C.runChart(runDetail(r), () => 0, "", "#pick-chart");
  const chart = element("#pick-chart");
  assert.match(chart.innerHTML, /Bấm một khối để xem chi tiết/);
  assert.doesNotMatch(chart.innerHTML, /data-zoom/);
  const before = chart.innerHTML;
  element("#detail").open = false;
  chart.listeners.click({ target: { closest: () => ({ dataset: { block: "0" } }) } });
  assert.equal(chart.innerHTML, before, "the chart is not redrawn or filtered");
  assert.equal(element("#detail").open, true);
  assert.equal(element("#detail-title").textContent, "builder: <fix>");
  const body = element(detailBody).innerHTML;
  assert.match(body, /Mã task: <code>build<\/code>/);
  assert.match(body, /Trao đổi · 2/);
  assert.match(body, /Done &amp; green/);
  assert.doesNotMatch(body, /Unrelated/);
});

test("communication diagram orders arrows, keeps worker lanes stable and opens escaped details", () => {
  const r = {
    id: "mail",
    coordinator_handle: "term_coordinator<address>",
    tasks: [
      { id: "build1", role: "builder" },
      { id: "build2", role: "builder" },
      { id: "review", role: "reviewer" },
    ],
    events: [
      {
        id: "later",
        at: 300,
        kind: "peer",
        from: "Build task 2",
        to: "Reviewer",
        from_task: "build2",
        to_task: "review",
        from_actor: "worker:a",
        to_actor: "worker:b",
        text: "Review <API>",
        body: "Details & evidence",
      },
      {
        id: "first",
        at: 100,
        kind: "dispatch",
        from: "Orchestrator",
        to: "Build task 1",
        to_task: "build1",
        from_actor: "coordinator",
        to_actor: "worker:a",
        text: "Giao việc",
      },
      { id: "self", at: 400, kind: "message", from: "Reviewer", to: "Reviewer", from_actor: "worker:b", to_actor: "worker:b", text: "Self note" },
    ],
  };
  const html = communicationDiagram(r, "mail-view");
  assert.match(html, /communication-diagram/);
  assert.equal((html.match(/class="participant"/g) || []).length, 3);
  assert.ok(html.indexOf('data-event="0"') < html.indexOf('data-event="1"'));
  assert.match(html, /marker-end=/);
  assert.doesNotMatch(html, /<ol>/);
  C.state.data = { generated_at: 1000 };
  r.tasks = [];
  r.gates = [];
  r.created = 100;
  r.objective = "Mail";
  renderRunTimeline([runDetail(r)], r.id, "", "#mail-host", "test-");
  element("#test-mail-events").listeners.click({
    target: {
      closest() {
        return { dataset: { event: "1" } };
      },
    },
  });
  assert.match(element(detailBody).innerHTML, /Review &lt;API&gt;/);
  assert.match(element(detailBody).innerHTML, /Details &amp; evidence/);
  assert.equal(element("#detail").open, true);
  assert.equal(element("#detail-title").textContent, "Chi tiết trao đổi");
  assert.doesNotMatch(html, /Chọn một mũi tên|event-detail/);
  let prevented = false;
  element("#test-mail-events").listeners.keydown({
    type: "keydown",
    key: " ",
    preventDefault() {
      prevented = true;
    },
    target: {
      closest() {
        return { dataset: { event: "0" } };
      },
    },
  });
  assert.equal(prevented, true);
  assert.match(element(detailBody).innerHTML, /Giao việc/);
  assert.match(element(detailBody).innerHTML, /Địa chỉ Orchestrator/);
  assert.match(element(detailBody).innerHTML, /term_coordinator&lt;address&gt;/);
});

test("a narrow run chart keeps every block inside its width", () => {
  C.state.data = { generated_at: 1000 };
  const title = "A task title that is far longer than a sidebar can show on one line";
  const tasks = [1, 2].map((n) => ({
    id: "n" + n,
    title,
    role: "builder",
    status: "completed",
    created: n * 100,
    started: n * 100,
    completed: 900,
    tokens: { codex: n * 1e6 },
  }));
  const r = { id: "slim", objective: "Slim", created: 100, repo: "test", tasks, gates: [], tokens: {} };
  C.setAgents({ orca: { runs: [r] } });
  element("#slim").clientWidth = 348; // 300 after the padding
  C.runChart(runDetail(r), (t) => t.tokens.codex, "", "#slim");
  const html = element("#slim").innerHTML;
  assert.match(html, /class="flame-axis" viewBox="0 0 300 /);
  assert.match(html, /class="flame-rows" viewBox="0 0 300 /);
  const bars = [...html.matchAll(/<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)"/g)].map((m) => m.slice(1).map(Number));
  assert.equal(bars.length, 2);
  assert.ok(bars.every(([x, , w]) => x >= 84 && x + w <= 300.1));
  assert.match(html, />A task title[^<]*…</);
});

test("a narrow communication diagram merges worker lanes by role and never scrolls sideways", () => {
  const tasks = ["b1", "b2", "r1"].map((id) => ({ id, role: id[0] === "b" ? "builder" : "reviewer" }));
  const events = tasks.map((t, n) => ({
    at: n * 60,
    kind: "dispatch",
    from: "Orchestrator",
    from_actor: "coordinator",
    to: `${t.role}: task <${t.id}>`,
    to_actor: "w-" + t.id,
    to_task: t.id,
    text: "Giao việc",
  }));
  events.push({ at: 300, kind: "gate_question", from: "Orchestrator", from_actor: "coordinator", to: "PO", to_actor: "po", text: "Approve?" });
  const draw = (width) => communicationDiagram({ tasks, events }, "narrow", width),
    lanes = (html) => [...html.matchAll(/class="participant"[^>]*><strong>([^<]*)/g)].map((m) => m[1]),
    drawn = (html) => Number(html.match(/communication-diagram compact" style="width:100%"[\s\S]*?<svg width="([\d.]+)"/)[1]);
  assert.equal(lanes(draw(1100)).length, 5);
  const byRole = draw(280);
  assert.deepEqual(lanes(byRole), ["PO", "Orchestrator", "builder", "reviewer"]);
  assert.match(byRole, /2 agent/);
  assert.match(byRole, /builder: task &lt;b1&gt;/);
  assert.match(byRole, /Approve\?/);
  assert.equal(drawn(byRole), 280);
  assert.deepEqual(lanes(draw(220)), ["PO", "Orchestrator", "worker"]);
  assert.equal(drawn(draw(220)), 220);
});

test("run detail needs an explicit Run filter matching the filtered sessions", () => {
  Object.assign(C.state, { repo: "", wt: "", agent: "", role: "", runF: "", taskF: "" });
  const runs = ["a", "b"].map((id) => ({ id, objective: id, created: 100, repo: "test", tasks: [], gates: [] }));
  C.state.data = { generated_at: 1000, orca: { runs } };
  const row = (run_id) => ({ run_id });
  renderOverall([row("a")]);
  assert.equal(element(overallTimeline).hidden, true);
  C.state.repo = "test";
  renderOverall([row("a"), row("b")]);
  assert.equal(element(overallTimeline).hidden, true);
  renderOverall([row("a")]);
  assert.equal(element(overallTimeline).hidden, true);
  C.state.runF = "a";
  renderOverall([row("a")]);
  assert.equal(element(overallTimeline).hidden, false);
  C.state.runF = "b";
  renderOverall([row("b")]);
  assert.equal(element(overallTimeline).hidden, false);
  assert.match(element("#overall-run-list").innerHTML, /overall-g-b/);
  renderOverall([row("a")]);
  assert.equal(element(overallTimeline).hidden, true);
  assert.equal(element("#overall-run-list").innerHTML, "");
});

test("role tier checks use Task routing rather than model-name guesses", () => {
  C.state.data = { roles_cfg: { tiers: {}, order: ["fast", "work", "top"], roles: { builder: { tier: "work" } } } };
  const row = (model, effort, routing) => ({ role: "builder", agent: "custom-agent", model, effort, routing, mix: {}, total: 10 });
  const routing = { agent: "custom-agent", model: "my-model", tier: "fast", effort: "medium" };
  const stats = roleStats([row("my-model", "high", routing), row("other-model", "high", routing), row("gpt-looks-expensive", "high", null)])[0];
  assert.equal(stats.def.tier, "fast");
  assert.equal(stats.mismatch, 1);
  assert.equal(stats.effHi, 1);
  assert.equal(roleStats([row("gpt-looks-expensive", "high", null)])[0].mismatch, 0);
});

test("Tools legend toggles code-search chart categories", () => {
  C.state.searchHidden = [];
  C.state.data = { sessions: [] };
  const sessions = [
    { agent: "claude", role: "builder", repo: "r", worktree: "w1", total: 100, search: { gortex: 3, rg: 1 } },
    { agent: "codex", role: "builder", repo: "r", worktree: "w2", total: 300, search: { rg: 4, read_full: 2 } },
  ];
  C.setAgents({ sessions, agents: [{ id: "claude", name: "Claude Code" }] });
  renderSearch(sessions);
  assert.match(element(cSearchAgent).innerHTML, /Gortex/);
  assert.match(element(cSearchAgent).innerHTML, /Claude Code/);
  setSearchView("worktree");
  renderSearch(sessions);
  assert.match(element(cSearchAgent).innerHTML, /r\/w2/);
  setSearchView("role");
  renderSearch(sessions);
  assert.match(element(cSearchAgent).innerHTML, /builder/);
  setSearchView("agent");
  renderSearch(sessions);
  assert.match(element(cSearchAgent).innerHTML, /data-toggle="search:rg"/);
  assert.match(element(cSearchAgent).innerHTML, /aria-pressed="true"/);

  assert.equal(toggleSearchKind("rg"), true);
  renderSearch(sessions);
  const html = element(cSearchAgent).innerHTML;
  assert.match(html, /data-toggle="search:rg"[^>]*aria-pressed="false"/);
  assert.doesNotMatch(html, /style="fill:var\(--blue\)"/);
  assert.equal(toggleSearchKind("not-a-kind"), false);
  C.state.searchHidden = [];
});

test("the Agents tools view renders the same from the worker's trimmed snapshot as from the full data", () => {
  const session = (agent, role, worktree, extra) => ({
    id: agent + role,
    agent,
    role,
    repo: "r",
    worktree,
    total: 100,
    start: 100,
    skills: {},
    hooks: {},
    search: {},
    cwd: "/x",
    ctx: [1, 2],
    models: { m: 1 },
    feature_segments: [{ tokens: 1 }],
    ...extra,
  });
  const full = {
    sessions: [
      session("claude", "builder", "w1", { skills: { tdd: [3, 500], "code-review": [1, 400] }, search: { gortex: 4, rg_symbol: 2, read_full: 9 } }),
      session("codex", "reviewer", "w2", { skills: { tdd: [1, 450] }, hooks: { ponytail: [100, "lite"] }, search: { rg: 5, find: 1 } }),
    ],
    skills_installed: ["tdd", "code-review", "unused-skill"],
    rtk: {
      available: true,
      by_cmd: [
        { cmd: "git", n: 7, saved: 5000, pct: 70 },
        { cmd: "rg", n: 3, saved: 900, pct: 40 },
      ],
    },
    orca: { runs: [] },
    roles_cfg: { roles: {} },
  };
  const draw = (data) => {
    C.state.data = data;
    C.setAgents(data);
    C.state.searchHidden = [];
    renderSkills(data.sessions);
    renderSearch(data.sessions);
    renderRtkCommands();
    return ["#c-skills", cSearchAgent, "#c-rtk-cmd"].map((id) => element(id).innerHTML);
  };
  const fromFull = draw(full);
  const trimmed = trim(full, 600);
  assert.ok(trimmed.rtk && trimmed.skills_installed, "rtk and skills_installed survive the trim");
  const fromTrimmed = draw(JSON.parse(JSON.stringify(trimmed)));
  assert.deepEqual(fromTrimmed, fromFull);
  assert.match(fromTrimmed[0], /unused-skill/);
  assert.match(fromTrimmed[2], /git/);
  assert.ok(fromTrimmed.every((html) => html.length > 50 && !/NaN|undefined/.test(html)));
});

test("Overview orders the token parts by agent usage, highest first", async () => {
  const { renderOverview } = await import("../dashboard-web/js/tabs/overview.js");
  const session = (agent, total) => ({
    id: agent,
    agent,
    repo: "r",
    worktree: "w",
    start: 1,
    total,
    fin: total,
    cr: 0,
    cw: 0,
    out: 0,
    reason: 0,
    calls: 1,
    days: {},
    mix: {},
  });
  const sessions = [session("claude", 10), session("codex", 30), session("pi", 20)];
  C.state.data = { sessions, days: 2, dates: ["2026-11-01", "2026-11-02"], agents: [], orca: { runs: [] } };
  C.setAgents(C.state.data);
  renderOverview(sessions);
  const html = element("#c-parts").innerHTML;
  const order = [...new Set([...html.matchAll(/data-f="agent:(\w+)"/g)].map((m) => m[1]))];
  assert.deepEqual(order, ["codex", "pi", "claude"]);
});

test("Overview lists work outside any repo by folder and hides the section when there is none", async () => {
  const { renderOverview } = await import("../dashboard-web/js/tabs/overview.js");
  const session = (id, repo, worktree, total) => ({
    id,
    agent: "claude",
    repo,
    worktree,
    start: 1,
    total,
    fin: total,
    cr: 0,
    cw: 0,
    out: 0,
    reason: 0,
    calls: 1,
    days: {},
    mix: {},
  });
  const sessions = [
    session("a", "r", "w", 60),
    session("b", C.NO_REPO, "~/Downloads", 10),
    session("c", C.NO_REPO, "~/Documents/notes", 25),
    session("d", C.NO_REPO, "?", 5),
  ];
  C.state.data = { sessions, days: 2, dates: ["2026-11-01", "2026-11-02"], agents: [], orca: { runs: [] } };
  C.setAgents(C.state.data);
  renderOverview(sessions);
  const section = element("#c-no-repo");
  assert.equal(section.hidden, false);
  assert.match(section.innerHTML, /40 token, 40\.0% tổng token/);
  const folders = [...new Set([...section.innerHTML.matchAll(/data-f="wt:\(ngoài repo\)\/([^"]+)"/g)].map((m) => m[1]))];
  assert.deepEqual(folders, ["~/Documents/notes", "~/Downloads", "?"]);
  assert.match(section.innerHTML, /Không rõ thư mục/);
  assert.match(element("#kpi").innerHTML, />100</, "the total still counts them");
  renderOverview(sessions.slice(0, 1));
  assert.equal(section.hidden, true);
});

test("Agents tools lists show the top 10 rows until each one is expanded", () => {
  const names = Array.from({ length: 13 }, (_, i) => "item-" + String(i).padStart(2, "0"));
  const sessions = names.map((name, i) => ({
    agent: "claude",
    role: "builder",
    repo: "r",
    worktree: name,
    start: 1,
    total: 1,
    skills: { [name]: [20 - i, 1] },
    search: { rg: 20 - i },
  }));
  C.state.data = { sessions, rtk: { available: true, by_cmd: names.map((cmd, i) => ({ cmd, n: 1, saved: 20 - i, pct: 1 })) } };
  C.state.searchHidden = [];
  C.setAgents(C.state.data);
  setSearchView("worktree");
  const lists = ["#c-skills", cSearchAgent, "#c-rtk-cmd"];
  const draw = () => {
    renderSkills(sessions);
    renderSearch(sessions);
    renderRtkCommands();
    return lists.map((id) => element(id).innerHTML);
  };
  const collapsed = (html) => /item-09/.test(html) && !/item-10/.test(html) && /aria-expanded="false">Xem thêm \(3\)</.test(html);
  try {
    assert.deepEqual(draw().map(collapsed), [true, true, true]);
    for (const id of lists) {
      C.toggleList(id);
      const html = draw()[lists.indexOf(id)];
      assert.match(html, /item-12/);
      assert.ok(html.includes(`data-toggle="more:${id}" aria-expanded="true">Thu gọn<`));
      assert.equal(draw().filter(collapsed).length, 2, "the other lists stay collapsed");
      C.toggleList(id);
      assert.ok(collapsed(draw()[lists.indexOf(id)]));
    }
    sessions.length = 10;
    C.state.data.rtk.by_cmd.length = 10;
    assert.ok(
      draw().every((html) => !html.includes("list-more")),
      "ten rows need no button",
    );
  } finally {
    setSearchView("agent");
  }
});

test("Gortex percentage ignores file reads", () => {
  C.state.searchHidden = [];
  C.state.data = { sessions: [] };
  renderSearch([
    { agent: "claude", role: "builder", repo: "r", worktree: "w1", total: 100, search: { gortex: 1, rg: 1, read_full: 8 } },
    { agent: "codex", role: "builder", repo: "r", worktree: "w2", total: 100, search: { read_part: 5 } },
  ]);
  const html = element(cSearchAgent).innerHTML;
  assert.match(html, /gortex 50%/);
  assert.doesNotMatch(html, /gortex 10%/);
  assert.doesNotMatch(html, /NaN|Infinity/);
});

test("Overview renders only summary metrics and charts", async () => {
  const { renderOverview } = await import("../dashboard-web/js/tabs/overview.js");
  C.state.data = { days: 7, dates: ["2026-11-25"], sessions: [] };
  renderOverview([]);
  assert.equal((element("#kpi").innerHTML.match(/class="card tile"/g) || []).length, 4);
  for (const id of ["#c-daily", "#c-parts", "#c-mix", "#c-top"]) {
    assert.match(element(id).innerHTML, /class="empty"/);
    assert.doesNotMatch(element(id).innerHTML, /<table|<figcaption/);
  }
});

test("every tab renders an agent outside the legacy four with a label and a stable colour", async () => {
  const { renderOverview } = await import("../dashboard-web/js/tabs/overview.js");
  const { renderSessionCharts } = await import("../dashboard-web/js/tabs/sessions.js");
  const session = (agent, id) => ({
    id,
    agent,
    role: "builder",
    repo: "r",
    worktree: "w",
    total: 1000,
    fin: 100,
    cr: 200,
    cw: 300,
    out: 400,
    start: 1764028800000,
    t0: 1764028800000,
    calls: 3,
    model: "m",
    effort: "high",
    mix: { "m|high": 1000 },
    ctx: [1],
    skills: { tdd: [1, 100] },
    hooks: {},
    search: { rg: 2 },
    buckets: {},
    days: {},
    hours: {},
  });
  const sessions = [session("claude", "a"), session("jcode", "b")];
  const data = {
    days: 7,
    dates: ["2026-11-25"],
    range_start: 1764028800000,
    generated_at: 1764115200000,
    sessions,
    skills_installed: ["tdd"],
    roles_cfg: { tiers: {}, order: [], roles: {} },
    orca: { runs: [{ id: "run", tokens: { sessions: 1, jcode: 5 }, tasks: [], orchestrator_by_agent: { jcode: 2 }, orchestrator_activity: [] }] },
  };
  C.state.data = data;
  C.state.agent = "";
  C.setAgents(data);
  C.buildMixColours();
  assert.deepEqual(C.AGENTS, ["claude", "jcode"]);
  renderOverview(sessions);
  renderSessionCharts(sessions);
  renderSkills(sessions);
  renderSearch(sessions);
  renderRoles(sessions);
  const col = C.COL.jcode;
  assert.notEqual(col, C.COL.claude);
  assert.equal(C.COL.claude, "var(--claude)");
  for (const id of ["#c-daily", "#c-parts", "#c-top", "#c-scatter", "#c-skills", cSearchAgent]) {
    const html = element(id).innerHTML;
    assert.match(html, /jcode/, id + " names the agent");
    assert.doesNotMatch(html, /NaN|undefined/, id);
  }
  assert.ok(element("#c-daily").innerHTML.includes(col), "same colour in the stack");
  assert.ok(element("#c-top").innerHTML.includes(col), "same colour in top sessions");
  assert.equal(
    C.sum(C.agentsF(), (a) => data.orca.runs[0].tokens[a] || 0),
    5,
    "Run totals include the new agent",
  );
  C.state.agent = "jcode";
  assert.deepEqual(C.agentsF(), ["jcode"]);
  C.state.agent = "";
});

test("the Run timeline shows Orca's agent names, and falls back to raw ids", () => {
  const task = { id: "t1", title: "Build", role: "builder", status: "completed", agent: "pi", created: 100, started: 100, completed: 200, tokens: { pi: 7 } };
  const run = { id: "named", objective: "Named", created: 100, repo: "sample", tasks: [task], gates: [], tokens: {}, orchestrator_by_agent: {}, events: [] };
  C.state.repo = "";
  C.state.data = { generated_at: 1000, orca: { runs: [run] }, agents: [{ id: "pi", name: "Pi" }] };
  C.setAgents(C.state.data);
  assert.match(
    communicationDiagram(
      {
        ...run,
        events: [{ id: "e", at: 150, kind: "dispatch", from: "Orchestrator", to: "Build", to_task: "t1", from_actor: "c", to_actor: "w", text: "go" }],
      },
      "names-view",
    ),
    /<span>Pi · #/,
  );
  C.setAgents({ ...C.state.data, agents: [] });
});

test("code search groups by agent id and names the row when drawn", () => {
  C.state.searchHidden = [];
  C.state.data = { sessions: [] };
  const sessions = [
    { agent: "opencode", role: "builder", repo: "r", worktree: "w1", total: 1, search: { gortex: 3 } },
    { agent: "opencode2", role: "builder", repo: "r", worktree: "w2", total: 1, search: { rg: 4 } },
    { agent: "other", role: "builder", repo: "r", worktree: "w3", total: 1, search: { grep: 2 } },
  ];
  C.setAgents({
    sessions,
    agents: [
      { id: "opencode", name: "OpenCode" },
      { id: "opencode2", name: "OpenCode" },
      { id: "other", name: "opencode" },
    ],
  });
  setSearchView("agent");
  renderSearch(sessions);
  const html = element(cSearchAgent).innerHTML;
  assert.equal((html.match(/>OpenCode<\/text>/g) || []).length, 2, "two ids with one display name stay two rows");
  assert.equal((html.match(/>opencode<\/text>/g) || []).length, 1, "a raw id equal to another label is its own row");
});

test("the worker's panel snapshot keeps adapter colours and registry order for the charts", async () => {
  const { prepare } = await import("../src/trim.ts");
  const sources = [
    { id: "codex", kind: "codex", colour: "var(--green)" },
    { id: "claude", kind: "claude", colour: "var(--mauve)" },
  ];
  const data = {
    generated_at: 1,
    days: 7,
    sessions: [{ agent: "claude" }, { agent: "zeta" }, { agent: "codex" }],
    orca: { runs: [] },
    agents: [{ id: "codex", name: "Codex" }],
    sources,
  };
  const seen = JSON.parse(prepare(data).text);
  assert.deepEqual(seen.sources, sources);
  C.setAgents(seen);
  assert.deepEqual([...C.AGENTS], ["codex", "claude", "zeta"], "declared agents first, in registry order");
  assert.equal(C.COL.codex, "var(--green)");
  assert.equal(C.COL.claude, "var(--mauve)");
  assert.equal(C.AG.codex, "Codex");
});
