const filterHint = "Bấm để lọc";
const dataTip = "[data-tip]";
/* Token dashboard tab: usage of every agent in the ledger, and Orca runs, from GET /api/data (ported from the old dashboard page). */
export const $ = (s) => document.querySelector(s);
export const esc = (v) =>
  String(v === null || v === undefined ? "" : v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
/* Agents come from the loaded snapshot (setAgents), never from a fixed list. */
/* Display names from Orca's installed-agent inventory (data.agents); without them the raw id is the label. */
let LABELS = {};
/* Reserved summary keys in Run token maps: not agents. */
const RESERVED_KEYS = new Set(["sessions"]);
export const AG = new Proxy(
  {},
  {
    get: (_, k) => {
      if (typeof k === "string") {
        if (Object.hasOwn(LABELS, k)) {
          return LABELS[k];
        }
        return k;
      }
      return;
    },
  },
);
export const AGENTS = [];
export const zeroAg = () => Object.fromEntries(AGENTS.map((a) => [a, 0]));
export function setAgents(data) {
  const ids = new Set();
  const add = (a) => typeof a === "string" && a && !RESERVED_KEYS.has(a) && ids.add(a);
  // Only agents with observed usage: a token map key counts when its value is positive; a task's declared agent alone does not.
  const addKeys = (m) => m && Object.entries(m).forEach(([a, v]) => Number(v) > 0 && add(a));
  (data?.sessions || []).forEach((s) => add(s.agent));
  (data?.orca?.runs || []).forEach((r) => {
    addKeys(r.tokens);
    addKeys(r.window_tokens);
    addKeys(r.orchestrator_by_agent);
    Object.values(r.fix_tokens_by_cause || {}).forEach(addKeys);
    (r.orchestrator_activity || []).forEach((a) => add(a.agent));
    (r.tasks || []).forEach((t) => addKeys(t.tokens));
  });
  /* Agents that declare a colour (the snapshot's sources, in registry order) come first, in that order. */
  COLOURS = Object.fromEntries(
    (Array.isArray(data?.sources) ? data.sources : []).filter((x) => x && typeof x.id === "string" && x.colour).map((x) => [x.id, x.colour]),
  );
  const declared = Object.keys(COLOURS);
  const rank = (a) => (declared.includes(a) ? declared.indexOf(a) : declared.length);
  AGENTS.splice(0, AGENTS.length, ...[...ids].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b)));
  LABELS = Object.fromEntries(
    (Array.isArray(data?.agents) ? data.agents : [])
      .filter((a) => a && typeof a.id === "string" && typeof a.name === "string" && a.name)
      .map((a) => [a.id, a.name]),
  );
  if (state.agent && !AGENTS.includes(state.agent)) {
    state.agent = "";
  }
}
/* The repo name ledger/metadata.ts gives work outside any Git repository. */
export const NO_REPO = "(ngoài repo)";
export const state = { days: 7, from: "", to: "", repo: "", agent: "", role: "", wt: "", runF: "", taskF: "", searchHidden: [], data: null, timer: null };
try {
  const s = JSON.parse(localStorage.getItem("team-dashboard") || "{}");
  Object.assign(state, {
    days: s.days || 7,
    from: s.from || "",
    to: s.to || "",
    repo: s.repo || "",
    agent: s.agent || "",
    role: s.role || "",
    wt: s.wt || "",
    runF: s.runF || "",
    taskF: s.taskF || "",
    searchHidden: Array.isArray(s.searchHidden) ? s.searchHidden : [],
  });
} catch {
  /* Storage or layout access is optional; keep the in-memory defaults. */
}
const localDate = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
if (!state.from || !state.to) {
  const end = new Date(),
    start = new Date();
  start.setDate(start.getDate() - state.days + 1);
  state.from = localDate(start);
  state.to = localDate(end);
}
export const persist = () => {
  try {
    localStorage.setItem(
      "team-dashboard",
      JSON.stringify({
        days: state.days,
        from: state.from,
        to: state.to,
        repo: state.repo,
        agent: state.agent,
        role: state.role,
        wt: state.wt,
        runF: state.runF,
        taskF: state.taskF,
        searchHidden: state.searchHidden,
      }),
    );
  } catch {
    /* Storage or layout access is optional; keep the in-memory defaults. */
  }
};

/* ---------- colours: one meaning each ---------- */
/* An agent that declares a colour (its adapter, carried in the snapshot's sources) uses it; set by setAgents. */
let COLOURS = {};
/* Any other agent gets a colour that depends only on its id (a hash), so it never changes with what else is loaded; two ids may share one.
   Swatches: a hue every 10 degrees (skipping 18 degrees around the legacy mauve, green, blue and peach) in two steps. Each is a light-dark() pair
   whose two lightness values are searched so the fill keeps at least 3:1 against both chart backgrounds of its theme (--mantle and --base in
   app.css and orca-panel.css). One fixed colour cannot do that on both themes, hence the pair; the page's color-scheme picks the side. */
const BG = { dark: ["#292c3c", "#303446"], light: ["#e6e9ef", "#eff1f5"] };
export const MIN_CONTRAST = 3;
const LEGACY_HUES = [20, 100, 220, 272];
const hueGap = (a, b) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));
const hsl = (h, s, l) => {
  const k = (n) => (n + h / 30) % 12,
    a = s * Math.min(l, 1 - l);
  return [0, 8, 4].map((n) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1)));
};
const lum = (rgb) => {
  const [r, g, b] = rgb.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const hexLum = (x) => lum([1, 3, 5].map((i) => parseInt(x.slice(i, i + 2), 16) / 255));
const ratio = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
const ok = (h, l, theme) => BG[theme].every((bg) => ratio(lum(hsl(h, 0.65, l / 100)), hexLum(bg)) >= MIN_CONTRAST);
function swatchesFor(h) {
  let dark = 40;
  while (dark < 90 && !ok(h, dark, "dark")) {
    dark++;
  }
  let light = 70;
  while (light > 10 && !ok(h, light, "light")) {
    light--;
  }
  return [0, 9].map((d) => `light-dark(hsl(${h} 65% ${light - d}%), hsl(${h} 65% ${Math.min(dark + d, 90)}%))`);
}
export const AGENT_SWATCHES = Array.from({ length: 36 }, (_, i) => i * 10)
  .filter((h) => LEGACY_HUES.every((l) => hueGap(h, l) > 18))
  .flatMap(swatchesFor);
const swatchOf = (a) => {
  let h = 5381;
  for (const c of String(a)) {
    h = (Math.imul(h, 33) ^ c.charCodeAt(0)) >>> 0;
  }
  return h % AGENT_SWATCHES.length;
};
/* Where light-dark() is unsupported (older standalone browsers) the swatch is its dark half: the standalone page declares color-scheme dark. */
const LIGHT_DARK = typeof CSS !== "undefined" && typeof CSS.supports === "function" && CSS.supports("color", "light-dark(red, blue)");
const plain = (swatch) => (LIGHT_DARK ? swatch : /, (hsl\([^)]*\))\)$/.exec(swatch)[1]);
export const agentColour = (a) => plain(AGENT_SWATCHES[swatchOf(a)]);
const COL_BASE = {
  fin: "var(--p-fin)",
  cr: "var(--p-cr)",
  cw: "var(--p-cw)",
  out: "var(--p-out)",
};
export const COL = new Proxy(COL_BASE, {
  get: (t, k) => {
    if (typeof k !== "string" || Object.hasOwn(t, k)) {
      return t[k];
    }
    if (Object.hasOwn(COLOURS, k)) {
      return COLOURS[k];
    }
    return agentColour(k);
  },
});
export const PARTS = [
  ["fin", "Input mới"],
  ["cr", "Cache đọc"],
  ["cw", "Cache ghi"],
  ["out", "Output"],
];
export const GROUPS = {
  po: ["PO", "var(--sky)"],
  orch: ["Orchestrator", "var(--blue)"],
  plan: ["Plan", "var(--mauve)"],
  build: ["Build", "var(--green)"],
  verify: ["Verify", "var(--peach)"],
  delivery: ["Delivery", "var(--pink)"],
  direct: ["Chat trực tiếp", "var(--overlay0)"],
  other: ["Khác", "var(--overlay2)"],
};
export const ROLE_GROUP = {
  po: "po",
  orchestrator: "orch",
  designer: "plan",
  architect: "plan",
  "solution-architect": "plan",
  "tech-lead": "plan",
  researcher: "plan",
  support: "plan",
  "support-engineer": "plan",
  builder: "build",
  "senior-backend": "build",
  "senior-frontend": "build",
  "anti-ai": "verify",
  reviewer: "verify",
  qc: "verify",
  security: "verify",
  "perf-a11y": "verify",
  "doc-keeper": "delivery",
  "chat trực tiếp": "direct",
};
export const ROLE_SRC = {
  orca: "task Orca",
  "role-line": "dòng Role:",
  dispatch: "lệnh giao việc Orca",
  title: "title",
  skill: "skill",
  prompt: "yêu cầu đầu phiên (suy luận)",
  brief: "brief được giao (suy luận)",
};
export const groupOf = (r) => ROLE_GROUP[r] || "other";
export const roleCol = (r) => GROUPS[groupOf(r)][1];
export const GATE = {
  approve: ["Duyệt", "var(--green)"],
  changes: ["Yêu cầu sửa", "var(--yellow)"],
  other: ["Khác", "var(--blue)"],
  pending: ["Đang chờ", "var(--overlay2)"],
};
export const mixc = (c, p) => (p >= 100 ? c : `color-mix(in srgb, ${c} ${p}%, var(--mantle))`);
export let MIXCOL = {};
export function buildMixColours() {
  MIXCOL = {};
  state.data.sessions.forEach((s) => {
    Object.keys(s.mix).forEach((k) => {
      const [model, effort] = k.split("|"),
        tier = mixTier(model, s.routing),
        strength = { fast: 56, work: 76, top: 96 }[tier],
        adjustment = { minimal: -8, low: -4, medium: 0, high: 4, xhigh: 4, max: 4 }[effort] || 0;
      MIXCOL[s.agent + "|" + k] = mixc(COL[s.agent], strength ? strength + adjustment : 70);
    });
  });
}
export const mixCol = (k) => MIXCOL[k] || "var(--overlay0)";
export const mixName = (k) => {
  const [a, m, e] = k.split("|");
  return `${AG[a] || a}: ${m} / ${e}`;
};

/* ---------- formatting ---------- */
export function fmt(n) {
  if (n === null || n === undefined || Number.isNaN(Number(n))) {
    return "?";
  }
  const a = Math.abs(n);
  if (a >= 1e9) {
    return +(n / 1e9).toFixed(a >= 1e10 ? 0 : 1) + "B";
  }
  if (a >= 1e6) {
    return +(n / 1e6).toFixed(a >= 1e7 ? 0 : 1) + "M";
  }
  if (a >= 1e3) {
    return +(n / 1e3).toFixed(a >= 1e4 ? 0 : 1) + "K";
  }
  return String(Math.round(n));
}
export const pct = (a, b) => (b ? ((100 * a) / b).toFixed(1) + "%" : "0%");
export const pad = (n) => String(n).padStart(2, "0");
export const dt = (ts) => {
  if (!ts) {
    return "?";
  }
  const d = new Date(ts * 1000);
  return pad(d.getDate()) + "/" + pad(d.getMonth() + 1) + " " + pad(d.getHours()) + ":" + pad(d.getMinutes());
};
export const hm = (ts) => {
  const d = new Date(ts * 1000);
  return pad(d.getHours()) + ":" + pad(d.getMinutes());
};
export const dm = (ts) => {
  const d = new Date(ts * 1000);
  return pad(d.getDate()) + "/" + pad(d.getMonth() + 1);
};
export const dur = (s) => {
  if (!s || s < 0) {
    return "0 ph";
  }
  const m = Math.round(s / 60);
  return m < 60 ? m + " ph" : Math.floor(m / 60) + " g " + (m % 60) + " ph";
};
export const median = (a) => {
  if (!a.length) {
    return 0;
  }
  const b = [...a].sort((x, y) => x - y);
  const m = b.length >> 1;
  return b.length % 2 ? b[m] : Math.round((b[m - 1] + b[m]) / 2);
};
export const sum = (a, f) => a.reduce((t, x) => t + (f(x) || 0), 0);
export const sessionCount = (S) => new Set(S.map((s) => s.agent + ":" + (s.session_id || s.id))).size;
export const cut = (s, n) => {
  s = String(s || "");
  return s.length > n ? s.slice(0, Math.max(1, n - 1)) + "…" : s;
};
export const r1 = (n) => Math.round(n * 10) / 10;

/* ---------- data ---------- */
/* Split hint: a session should have been split when it burns many tokens or its context stays large. */
export const SPLIT_TOTAL = 20e6,
  SPLIT_CTX = 150e3;
export function splitWhy(s) {
  // An aggregate session stores one call, so ctx_* only counts when calls > 1
  const r = [];
  if (s.total >= SPLIT_TOTAL) {
    r.push(`Tốn ${+(s.total / 1e6).toFixed(1)}M token`);
  }
  if (s.calls > 1 && s.ctx_med >= SPLIT_CTX) {
    r.push(`Context trung vị ${Math.round(s.ctx_med / 1e3)}k`);
  }
  return r.join(", ");
}
export function sessionsF() {
  return state.data.sessions.filter(
    (s) =>
      (!state.repo || s.repo === state.repo) &&
      (!state.agent || s.agent === state.agent) &&
      (!state.role || s.role === state.role) &&
      (!state.wt || s.worktree === state.wt) &&
      (!state.runF || s.run_id === state.runF) &&
      (!state.taskF || s.task_id === state.taskF),
  );
}
export const agentsF = () => AGENTS.filter((a) => !state.agent || a === state.agent);
/* Buckets: hours for a 1 day range, days otherwise. Each value is [fin, cr, cw, out]. */
export function buckets() {
  const d = state.data;
  if (d.days === 1) {
    return Array.from({ length: 24 }, (_, h) => ({
      k: d.dates[0] + " " + pad(h),
      label: pad(h) + "h",
      long: d.dates[0].slice(8) + "/" + d.dates[0].slice(5, 7) + " " + pad(h) + ":00",
      src: "hours",
    }));
  }
  return d.dates.map((k) => ({ k, label: k.slice(8) + "/" + k.slice(5, 7), long: k.slice(8) + "/" + k.slice(5, 7) + "/" + k.slice(0, 4), src: "days" }));
}
export const bval = (s, b) => (s[b.src] && s[b.src][b.k]) || null;

/* ---------- SVG kit ---------- */
/* Interactive attributes: tooltip lines, cross filter, session, skill. */
export function A(o) {
  let s = "";
  if (o.tip) {
    s += ` data-tip="${esc(
      o.tip
        .filter((x) => x !== null && x !== undefined && x !== "")
        .map((x) => String(x).replace(/\s+/g, " "))
        .join("\n"),
    )}"`;
  }
  if (o.f) {
    s += ` data-f="${esc(o.f)}"`;
  }
  if (o.toggle) {
    s += ` data-toggle="${esc(o.toggle)}"`;
  }
  if (o.sid) {
    s += ` data-sid="${esc(o.sid)}"`;
  }
  if (o.skill) {
    s += ` data-skill="${esc(o.skill)}"`;
  }
  if (o.pressed !== null && o.pressed !== undefined) {
    s += ` aria-pressed="${o.pressed}"`;
  }
  if (o.f || o.toggle || o.sid || o.skill) {
    s += ` tabindex="0" role="button" aria-label="${esc((o.tip || [o.f || o.toggle || o.sid || o.skill]).join(", "))}"`;
  }
  return s;
}
let chartId = 0;
export const svg = (W, H, label, inner) => {
  const id = "token-" + ++chartId;
  const patterns = {
    cr: '<path d="M-2 2L2-2M0 6L6 0M4 8L8 4"/>',
    cw: '<path d="M2 0V6M5 0V6"/>',
    out: '<circle cx="3" cy="3" r="1" style="fill:var(--mantle);stroke:none"/>',
  };
  const used = Object.keys(patterns).filter((k) => inner.includes(`var(--p-${k})`));
  for (const k of used) {
    inner = inner.replaceAll(`var(--p-${k})`, `url(#${id}-${k})`);
  }
  const defs = used
    .map(
      (k) =>
        `<pattern id="${id}-${k}" width="6" height="6" patternUnits="userSpaceOnUse"><rect width="6" height="6" style="fill:var(--p-${k})"/><g style="stroke:var(--mantle);stroke-width:1;opacity:.4">${patterns[k]}</g></pattern>`,
    )
    .join("");
  return `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(label)}">${defs ? `<defs>${defs}</defs>` : ""}${inner}</svg>`;
};
export const swatch = (color) =>
  `<span class="swatch" style="--c:${color}">${color.startsWith("var(--p-") ? svg(12, 12, "", `<rect width="12" height="12" style="fill:${color}"/>`).replace('role="img"', 'aria-hidden="true"') : ""}</span>`;
export const fill = (c) => `style="fill:${c}"`;
export function widthOf(id) {
  const el = $(id);
  let padX = 48;
  try {
    const cs = getComputedStyle(el);
    padX = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight) + parseFloat(cs.borderLeftWidth) + parseFloat(cs.borderRightWidth);
  } catch {
    /* Storage or layout access is optional; keep the in-memory defaults. */
  }
  const w = el?.clientWidth ? el.clientWidth - padX : 900;
  return Math.max(280, Math.round(w));
}
/* Long lists show their top rows; the button under the chart opens and closes the rest. */
const TOP_ROWS = 10;
const openLists = new Set();
export function toggleList(id) {
  if (!openLists.delete(id)) {
    openLists.add(id);
  }
}
export function topRows(id, rows) {
  if (rows.length <= TOP_ROWS) {
    return { shown: rows, more: "" };
  }
  const open = openLists.has(id);
  return {
    shown: open ? rows : rows.slice(0, TOP_ROWS),
    more: `<button type="button" class="list-more" data-toggle="more:${id}" aria-expanded="${open}">${open ? "Thu gọn" : `Xem thêm (${rows.length - TOP_ROWS})`}</button>`,
  };
}
export function fig(id, o) {
  const el = $(id);
  if (!el) {
    return;
  }
  const legend = (o.legend || [])
    .map(
      (l) =>
        `<li${l.f || l.toggle ? A({ f: l.f, toggle: l.toggle, pressed: l.pressed ?? (l.f ? state[l.f.slice(0, l.f.indexOf(":"))] === l.f.slice(l.f.indexOf(":") + 1) : undefined), tip: [l.name, l.tip || (l.f ? filterHint : "Bấm để ẩn hoặc hiện")] }) : ""}>${swatch(l.color)}${esc(l.name)}</li>`,
    )
    .join("");
  const heading = `<h4>${esc(o.title)}</h4>`;
  const key = legend ? `<ul class="legend">${legend}</ul>` : "";
  const legendBlock = (o.legend || []).length > 6 ? `<details class="chart-key"><summary>Chú giải · ${o.legend.length} mục</summary>${key}</details>` : key;
  el.innerHTML = `${o.action ? `<div class="run-chart-toolbar">${heading}${o.action}</div>` : heading}${o.subtitle ? `<p class="chart-subtitle">${esc(o.subtitle)}</p>` : ""}${legendBlock}${o.body ? `<div class="chart-scroll">${o.body}</div>` : `<p class="empty">${esc(o.empty || "Không có dữ liệu trong khoảng này.")}</p>`}${o.more || ""}${o.caption ? `<figcaption>${o.caption}</figcaption>` : ""}`;
}
export const agentLegend = () => agentsF().map((a) => ({ name: AG[a], color: COL[a], f: "agent:" + a }));
export const partLegend = () => PARTS.map(([k, n]) => ({ name: n, color: COL[k] }));
export const groupLegend = (gs) => gs.map((g) => ({ name: GROUPS[g][0], color: GROUPS[g][1] }));
export function scale(max, n = 4) {
  if (!(max > 0)) {
    max = 1;
  }
  const raw = max / n,
    p = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * p).find((v) => v >= raw);
  const top = Math.ceil(max / step - 1e-9) * step,
    ticks = [];
  for (let v = 0; v <= top + step / 2; v += step) {
    ticks.push(v);
  }
  return { top, ticks };
}
/* Local time ticks aligned to round hours or midnight. */
export function timeTicks(t0, t1, maxN) {
  const steps = [60, 120, 300, 600, 900, 1800, 3600, 7200, 10800, 21600, 43200, 86400, 172800, 604800];
  const step = steps.find((s) => (t1 - t0) / s <= maxN) || 604800;
  const L = -new Date(t0 * 1000).getTimezoneOffset() * 60;
  const out = [];
  for (let t = Math.ceil((t0 + L) / step) * step - L; t <= t1; t += step) {
    const mid = new Date(t * 1000).getHours() === 0;
    out.push([t, step >= 86400 || (mid && step < 86400) ? dm(t) : hm(t)]);
  }
  return out;
}
export function yAxis(g, { L, R, T, ph, W, top, ticks, f, title }) {
  ticks.forEach((v) => {
    const y = r1(T + ph - (ph * v) / top);
    g.push(`<line class="gl" x1="${L}" x2="${W - R}" y1="${y}" y2="${y}"/><text x="${L - 8}" y="${y + 4}" text-anchor="end">${f(v)}</text>`);
  });
  if (title) {
    g.push(`<text x="12" y="${T + ph / 2}" text-anchor="middle" transform="rotate(-90 12 ${T + ph / 2})">${esc(title)}</text>`);
  }
}
/* Stacked vertical bars. o: { W, H, cats:[{label,long,run}], series:[{name,color,f}], get(ci,si), fv, yTitle, xTitle, aria } */
export function vBars(o) {
  const W = o.W,
    H = o.H || 260,
    L = 64,
    R = 8,
    T = 12,
    B = 44,
    pw = W - L - R,
    ph = H - T - B,
    g = [];
  const tots = o.cats.map((_c, i) => o.series.reduce((t, _s, j) => t + (o.get(i, j) || 0), 0));
  const sc = scale(Math.max(0, ...tots));
  yAxis(g, { L, R, T, ph, W, top: sc.top, ticks: sc.ticks, f: o.fy || fmt, title: o.yTitle });
  const bw = pw / o.cats.length,
    gap = Math.max(1, Math.min(10, bw * 0.25)),
    every = Math.ceil(o.cats.length / Math.max(2, Math.floor(pw / 44)));
  o.cats.forEach((c, i) => {
    let y = T + ph;
    const x = L + i * bw + gap / 2;
    o.series.forEach((s, j) => {
      const v = o.get(i, j);
      if (!(v > 0)) {
        return;
      }
      const h = Math.max(1, (ph * v) / sc.top);
      y -= h;
      g.push(
        `<rect x="${r1(x)}" y="${r1(y)}" width="${r1(bw - gap)}" height="${r1(h)}" rx="2" ${fill(s.color)}${A({ tip: [c.long || c.label, s.name + ": " + o.fv(v), o.series.length > 1 ? "Tổng: " + o.fv(tots[i]) : null, s.f ? filterHint + " " + s.name : null], f: s.f })}/>`,
      );
    });
    if (i % every === 0) {
      g.push(`<text x="${r1(x + (bw - gap) / 2)}" y="${T + ph + 18}" text-anchor="middle">${esc(c.label)}</text>`);
    }
  });
  g.push(`<line class="ax" x1="${L}" x2="${W - R}" y1="${T + ph}" y2="${T + ph}"/>`);
  if (o.xTitle) {
    g.push(`<text x="${L + pw / 2}" y="${H - 6}" text-anchor="middle">${esc(o.xTitle)}</text>`);
  }
  return svg(W, H, o.aria, g.join(""));
}
/* Horizontal stacked bars. rows: { label, f, sid, dot, segs:[{v,color,name,f}], tip:[], right:[{t,color}] } */
export function hBars(o) {
  const W = o.W,
    compact = W < 560,
    rowH = compact ? 52 : Math.max(32, o.rowH || 32),
    T = 8,
    B = 40;
  const right = (r) => r.right || [{ t: (o.fv || fmt)(sum(r.segs, (s) => s.v)) }];
  const valueWidth = Math.max(40, ...o.rows.map((r) => right(r).reduce((n, p) => n + String(p.t).length * 7 + 8, 0)));
  const LW = compact ? 0 : Math.min(o.LW || 220, Math.round(W * 0.36)),
    RW = Math.max(o.RW || 70, valueWidth),
    pw = Math.max(24, W - LW - RW - 12);
  const H = T + o.rows.length * rowH + B,
    g = [];
  const tots = o.rows.map((r) => sum(r.segs, (s) => s.v));
  const sc = scale(Math.max(0, ...tots));
  sc.ticks
    .filter((_v, i) => pw >= 200 || i % 2 === 0)
    .forEach((v) => {
      const x = r1(LW + (pw * v) / sc.top);
      g.push(
        `<line class="gl" x1="${x}" x2="${x}" y1="${T}" y2="${T + o.rows.length * rowH}"/><text x="${x}" y="${T + o.rows.length * rowH + 16}" text-anchor="${v === 0 ? "start" : "middle"}">${(o.fx || fmt)(v)}</text>`,
      );
    });
  if (o.xTitle) {
    g.push(`<text x="${LW + pw / 2}" y="${H - 4}" text-anchor="middle">${esc(o.xTitle)}</text>`);
  }
  const chars = Math.floor(((compact ? W : LW) - 16) / 6.6);
  o.rows.forEach((r, i) => {
    const y = T + i * rowH,
      cy = compact ? y + 10 : y + rowH / 2;
    let lx = 0;
    if (r.dot) {
      g.push(`<rect x="0" y="${cy - 5}" width="10" height="10" rx="2" ${fill(r.dot)}/>`);
      lx = 16;
    }
    const act = r.f || r.sid || r.skill;
    g.push(
      `<text x="${lx}" y="${cy + 4}"${act ? ' class="v"' : ""}${A({ f: r.f, sid: r.sid, skill: r.skill, tip: [r.full || r.label, rowAction(r)] })}>${esc(cut(r.label, chars - (r.dot ? 2 : 0)))}</text>`,
    );
    let x = LW;
    r.segs.forEach((s) => {
      if (!(s.v > 0)) {
        return;
      }
      const w = Math.max(1, (pw * s.v) / sc.top);
      g.push(
        `<rect x="${r1(x)}" y="${r1(compact ? y + 24 : y + 8)}" width="${r1(w)}" height="${compact ? 16 : rowH - 16}" rx="2" ${fill(s.color)}${A({ tip: [r.full || r.label, s.name + ": " + (o.fv || fmt)(s.v) + (tots[i] ? " (" + pct(s.v, tots[i]) + ")" : ""), r.segs.length > 1 ? "Tổng: " + (o.fv || fmt)(tots[i]) : null].concat(r.tip || [], barActions(s, r)), f: s.f, sid: s.f ? null : r.sid })}/>`,
      );
      x += w;
    });
    let rx = W;
    [...right(r)].reverse().forEach((p) => {
      g.push(`<text x="${rx}" y="${compact ? y + 36 : cy + 4}" text-anchor="end" ${p.color ? fill(p.color) : 'class="v"'}>${esc(p.t)}</text>`);
      rx -= String(p.t).length * 7 + 8;
    });
  });
  return svg(W, H, o.aria, g.join(""));
}
function barActions(s, r) {
  if (s.f) {
    return [filterHint + " " + s.name];
  }
  if (r.sid) {
    return ["Bấm để xem phiên"];
  }
  return [];
}

export function arcPath(cx, cy, r, ir, a0, a1) {
  const p = (rad, a) => [r1(cx + rad * Math.cos(a)), r1(cy + rad * Math.sin(a))];
  if (a1 - a0 >= Math.PI * 2 - 1e-6) {
    a1 = a0 + Math.PI * 2 - 1e-4;
  }
  const big = a1 - a0 > Math.PI ? 1 : 0,
    [x0, y0] = p(r, a0),
    [x1, y1] = p(r, a1),
    [x2, y2] = p(ir, a1),
    [x3, y3] = p(ir, a0);
  return `M${x0} ${y0}A${r} ${r} 0 ${big} 1 ${x1} ${y1}L${x2} ${y2}A${ir} ${ir} 0 ${big} 0 ${x3} ${y3}Z`;
}
/* Donut: parts [{name,v,color,f}] centred at cx, cy. */
export function donut(parts, cx, cy, r, title, sub) {
  const tot = sum(parts, (p) => p.v),
    g = [];
  let a = -Math.PI / 2;
  if (!tot) {
    g.push(`<circle cx="${cx}" cy="${cy}" r="${r - r * 0.19}" style="fill:none;stroke:var(--surface0);stroke-width:${r * 0.38}"/>`);
  }
  parts.forEach((p) => {
    if (!(p.v > 0)) {
      return;
    }
    const a1 = a + (Math.PI * 2 * p.v) / tot;
    g.push(
      `<path d="${arcPath(cx, cy, r, r * 0.62, a, a1)}" style="fill:${p.color};stroke:var(--mantle);stroke-width:1"${A({ tip: [title, p.name + ": " + fmt(p.v) + " (" + pct(p.v, tot) + ")", p.f ? filterHint : null], f: p.f })}/>`,
    );
    a = a1;
  });
  g.push(
    `<text x="${cx}" y="${cy - 2}" text-anchor="middle" class="v" style="font-weight:600;font-size:16px">${esc(fmt(tot))}</text><text x="${cx}" y="${cy + 16}" text-anchor="middle">${esc(sub || title)}</text>`,
  );
  return g.join("");
}
export function squarify(items, x, y, w, h) {
  const out = [],
    total = sum(items, (i) => i.v);
  if (!total || w <= 0 || h <= 0) {
    return out;
  }
  const k = (w * h) / total;
  let rest = items
    .filter((i) => i.v > 0)
    .sort((a, b) => b.v - a.v)
    .map((i) => ({ i, a: i.v * k }));
  const worst = (row, side) => {
    const s = sum(row, (r) => r.a);
    return Math.max(...row.map((r) => Math.max((side * side * r.a) / (s * s), (s * s) / (side * side * r.a))));
  };
  while (rest.length) {
    const side = Math.min(w, h);
    let row = [rest[0]],
      wv = worst(row, side),
      n = 1;
    while (n < rest.length) {
      const nr = row.concat(rest[n]),
        nw = worst(nr, side);
      if (nw > wv) {
        break;
      }
      row = nr;
      wv = nw;
      n++;
    }
    rest = rest.slice(n);
    const ra = sum(row, (r) => r.a);
    if (w >= h) {
      const cw = ra / h;
      let yy = y;
      row.forEach((r) => {
        const rh = r.a / cw;
        out.push({ item: r.i, x, y: yy, w: cw, h: rh });
        yy += rh;
      });
      x += cw;
      w -= cw;
    } else {
      const rh = ra / w;
      let xx = x;
      row.forEach((r) => {
        const rw = r.a / rh;
        out.push({ item: r.i, x: xx, y, w: rw, h: rh });
        xx += rw;
      });
      y += rh;
      h -= rh;
    }
  }
  return out;
}
export const spark = (vals, color) => {
  const n = vals.length,
    max = Math.max(1e-9, ...vals),
    W = 200,
    H = 40;
  if (n < 2) {
    return svg(W, H, "Sparkline", "");
  }
  const pts = vals.map((v, i) => r1((i * W) / (n - 1)) + "," + r1(H - 3 - ((H - 6) * v) / max)).join(" ");
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><polyline points="0,${H} ${pts} ${W},${H}" style="fill:${mixc(color, 25)};stroke:none"/><polyline points="${pts}" style="fill:none;stroke:${color};stroke-width:2" vector-effect="non-scaling-stroke"/></svg>`;
};

export const EVENT_NAMES = { dispatch: "Giao việc", gate_question: "Hỏi PO", gate_answer: "PO trả lời", peer: "Worker ↔ worker", message: "Inbox" };
export const eventColour = (kind) => {
  if (kind.startsWith("gate_")) {
    return GROUPS.po[1];
  }
  if (kind === "peer") {
    return GROUPS.verify[1];
  }
  return GROUPS.orch[1];
};

/* Run timeline as swimlanes: one lane per role (Orchestrator first, PO last), x is the time since the run's first mark.
   Inside a lane a task drops to a second row only when it overlaps another task of that lane.
   Clicking a block opens its details; the search box dims blocks whose name does not match. */
const LANE_ROW = 24,
  LANE_BAR = 20,
  LANE_PAD = 6,
  RUN_AXIS = 24,
  CHAR_W = 7;
const TIME_STEPS = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200, 10800, 21600, 43200, 86400, 172800, 604800];
const LANE_ORDER = ["orch", "plan", "build", "verify", "delivery", "direct", "other", "po"];
const DONE = new Set(["completed", "failed", "cancelled", "canceled"]);
const LASTS = "Thời lượng: ",
  RUNNING = "Đang chạy",
  NOT_STARTED = "Chưa chạy";
const TASK_STATUS = {
  completed: "Đã xong",
  in_progress: RUNNING,
  dispatched: RUNNING,
  running: RUNNING,
  blocked: "Bị chặn",
  failed: "Lỗi",
  pending: NOT_STARTED,
  ready: NOT_STARTED,
  queued: NOT_STARTED,
  cancelled: "Đã hủy",
  canceled: "Đã hủy",
};
/* Per chart id: search text, the drawn blocks and the run's events. Kept across redraws of the same figure. */
const runViews = new Map();
const runBound = new WeakSet();

/* Elapsed seconds as 45s, 2m 05s, 1h 05m. */
export function clock(s) {
  s = Math.max(0, Math.round(s || 0));
  if (s < 60) {
    return s + "s";
  }
  if (s < 3600) {
    return Math.floor(s / 60) + "m" + (s % 60 ? " " + pad(s % 60) + "s" : "");
  }
  const m = Math.round((s % 3600) / 60);
  return Math.floor(s / 3600) + "h" + (m ? " " + pad(m) + "m" : "");
}
function elapsedTicks(a, b, maxN) {
  const raw = (b - a) / Math.max(1, maxN),
    step = TIME_STEPS.find((s) => s >= raw) || TIME_STEPS.at(-1);
  const out = [];
  for (let k = Math.ceil(a / step - 1e-9); k * step <= b + 1e-9; k++) {
    out.push(k * step);
  }
  return out;
}
/* "builder: fix test" in the builder lane reads "fix test". */
function shortTitle(title, role) {
  const t = String(title || "");
  return role && t.toLowerCase().startsWith(role.toLowerCase() + ":") ? t.slice(role.length + 1).trim() || t : t;
}
function taskBlock(t, ttok, now, t0) {
  const s = t.started || t.created,
    done = DONE.has(t.status);
  const e = t.ended || t.completed || (t.started && !done ? now : null),
    timed = Number.isFinite(s) && Number.isFinite(e);
  return {
    lane: t.role || "khác",
    group: groupOf(t.role),
    a: s - t0,
    b: (timed ? Math.max(s, e) : s) - t0,
    label: shortTitle(t.title, t.role),
    time: timed ? e - s : null,
    running: !!t.started && !done && !["blocked", "pending", "queued"].includes(t.status),
    col: ["failed", "blocked"].includes(t.status) ? "var(--red)" : roleCol(t.role),
    tip: taskTip(t, s, e, ttok(t)),
    task: t,
  };
}
function taskTip(t, s, e, tokens) {
  return [
    t.title,
    TASK_STATUS[t.status] || t.status || "Chưa rõ",
    t.agent ? AG[t.agent] || t.agent : null,
    Number.isFinite(s) ? "Bắt đầu: " + dt(s) : null,
    Number.isFinite(e) ? "Kết thúc: " + dt(e) : null,
    LASTS + (Number.isFinite(s) && Number.isFinite(e) ? clock(e - s) : NOT_STARTED),
    "Token: " + fmt(tokens),
    t.measurement?.round ? "Sửa vòng " + t.measurement.round : null,
  ];
}
function orchBlocks(r, ags, t0) {
  return (r.orchestrator_activity || [])
    .filter((a) => ags.includes(a.agent) && Number.isFinite(a.start) && Number.isFinite(a.end))
    .map((a) => ({
      lane: "Orchestrator",
      group: "orch",
      a: a.start - t0,
      b: Math.max(a.start, a.end) - t0,
      label: AG[a.agent] || a.agent,
      time: a.end - a.start,
      col: GROUPS.orch[1],
      tip: ["Orchestrator · " + (AG[a.agent] || a.agent), "Bắt đầu: " + dt(a.start), "Kết thúc: " + dt(a.end), "Token: " + fmt(a.tokens)],
    }));
}
function gateBlocks(r, now, t0) {
  return r.gates
    .filter((g) => g.created)
    .map((g) => {
      const end = Math.max(g.created, g.resolved || now);
      return {
        lane: "PO",
        group: "po",
        a: g.created - t0,
        b: end - t0,
        label: "Chờ PO",
        time: end - g.created,
        running: !g.resolved,
        col: GROUPS.po[1],
        tip: ["Chờ PO", g.question, g.answer ? "Trả lời: " + g.answer : "Chưa trả lời", LASTS + clock(end - g.created)],
      };
    });
}
/* Rows inside one lane: each block takes the first row that is free from its start. Returns the row count. */
function pack(blocks, gap) {
  const ends = [];
  [...blocks]
    .sort((p, q) => p.a - q.a || q.b - p.b)
    .forEach((n) => {
      let d = ends.findIndex((end) => end <= n.a);
      if (d < 0) {
        d = ends.push(0) - 1;
      }
      ends[d] = Math.max(n.b, n.a + gap);
      n.row = d;
    });
  return Math.max(1, ends.length);
}
function runModel(i, ttok, role, now) {
  const r = i.r,
    ags = agentsF(),
    showOrch = !role || role === "orchestrator";
  const tasks = r.tasks.filter((t) => !role || t.role === role),
    events = showOrch ? (r.events || []).filter((e) => e.kind === "dispatch" && Number.isFinite(e.at)) : [];
  const times = [
    r.created,
    ...tasks.flatMap((t) => [t.started || t.created, t.ended || t.completed]),
    ...events.map((e) => e.at),
    ...(showOrch ? (r.orchestrator_activity || []).flatMap((a) => [a.start, a.end]) : []),
    ...(showOrch ? r.gates.flatMap((g) => [g.created, g.created && (g.resolved || now)]) : []),
  ].filter((t) => Number.isFinite(t) && t > 0);
  const t0 = Math.min(now, ...times),
    t1 = Math.max(t0 + 60, ...times);
  const blocks = [...tasks.filter((t) => Number.isFinite(t.started || t.created)).map((t) => taskBlock(t, ttok, now, t0))];
  if (showOrch) {
    blocks.unshift(...orchBlocks(r, ags, t0));
    blocks.push(...gateBlocks(r, now, t0));
  }
  const byLane = new Map();
  if (events.length) {
    byLane.set("Orchestrator", { title: "Orchestrator", group: "orch", blocks: [] });
  }
  blocks.forEach((b) => {
    if (!byLane.has(b.lane)) {
      byLane.set(b.lane, { title: b.lane, group: b.group, blocks: [] });
    }
    byLane.get(b.lane).blocks.push(b);
  });
  const first = (l) => Math.min(...l.blocks.map((b) => b.a));
  byLane.forEach((l) => l.blocks.sort((p, q) => p.a - q.a));
  const lanes = [...byLane.values()].sort((p, q) => LANE_ORDER.indexOf(p.group) - LANE_ORDER.indexOf(q.group) || first(p) - first(q));
  lanes.forEach((l) => (l.rows = pack(l.blocks, (t1 - t0) / 200)));
  const marks = events.map((e) => ({ at: e.at - t0, tip: [EVENT_NAMES.dispatch, dt(e.at), e.from + " → " + e.to] }));
  const total = (showOrch ? sum(ags, (a) => r.orchestrator_by_agent?.[a] || 0) : 0) + sum(tasks, ttok);
  const live = blocks.some((b) => b.running && b.group !== "po");
  return { lanes, marks, blocks: lanes.flatMap((l) => l.blocks), span: t1 - t0, total, live, nowAt: live ? now - t0 : null };
}
function laneBlock(n, k, X, y, query) {
  const left = X(n.a),
    x0 = Math.max(X.L, left),
    x1 = Math.min(X.R, Math.max(X(n.b), left + 3));
  if (x1 <= X.L || x0 >= X.R) {
    return "";
  }
  const w = r1(x1 - x0),
    name = String(n.label).toLowerCase(),
    value = n.time === null ? "" : clock(n.time);
  const chars = Math.floor((w - 12) / CHAR_W),
    label = chars >= 2 ? cut(n.label, chars) : "";
  const showValue = value && w - 24 > (label.length + value.length + 1) * CHAR_W;
  const cls = "flame-node" + (n.running ? " running" : "") + (query && !name.includes(query) ? " dim" : "");
  return `<g class="${cls}" data-block="${k}" data-name="${esc(name)}" tabindex="0" role="button" aria-label="${esc(n.label + ", bấm để xem chi tiết")}"${A({ tip: n.tip })}>
    <rect x="${r1(x0)}" y="${y}" width="${w}" height="${LANE_BAR}" rx="4" style="fill:${mixc(n.col, 30)};stroke:${mixc(n.col, 65)}"/>${
      label ? `<text x="${r1(x0 + 6)}" y="${y + 14}">${esc(label)}</text>` : ""
    }${showValue ? `<text class="flame-value" x="${r1(x1 - 6)}" y="${y + 14}" text-anchor="end">${esc(value)}</text>` : ""}</g>`;
}
function laneSvg(m, X, ticks, query) {
  const g = [];
  let y = 0,
    k = 0;
  m.lanes.forEach((l, n) => {
    const h = l.rows * LANE_ROW + LANE_PAD * 2,
      count = l.blocks.length;
    if (n) {
      g.push(`<line class="lane-sep" x1="0" x2="${X.R}" y1="${y}" y2="${y}"/>`);
    }
    g.push(
      `<text class="lane-name" x="0" y="${y + LANE_PAD + 14}"${A({ tip: [l.title, count + " khối"] })}>${esc(cut(l.title, Math.floor((X.L - 8) / CHAR_W)))}</text>`,
    );
    l.blocks.forEach((b) => g.push(laneBlock(b, k++, X, y + LANE_PAD + b.row * LANE_ROW, query)));
    if (l.group === "orch") {
      m.marks.forEach((e) => {
        const x = X(e.at),
          cy = y + LANE_PAD + LANE_BAR / 2;
        if (x >= X.L && x <= X.R) {
          g.push(`<polygon class="lane-mark" points="${x},${cy - 6} ${x + 6},${cy} ${x},${cy + 6} ${x - 6},${cy}"${A({ tip: e.tip })}/>`);
        }
      });
    }
    y += h;
  });
  const lines = ticks.map((v) => `<line class="gl" x1="${X(v)}" x2="${X(v)}" y1="0" y2="${y}"/>`).join("");
  const now =
    m.nowAt !== null && X(m.nowAt) >= X.L && X(m.nowAt) <= X.R
      ? `<line class="flame-now" x1="${X(m.nowAt)}" x2="${X(m.nowAt)}" y1="0" y2="${y}"/><circle class="flame-now" cx="${X(m.nowAt)}" cy="3" r="3"/>`
      : "";
  return { inner: lines + g.join("") + now, H: y + 2 };
}
function runAxis(X, ticks) {
  const marks = ticks
    .map((v) => {
      const x = X(v),
        end = x > X.R - 48;
      return `<line class="gl" x1="${x}" x2="${x}" y1="${RUN_AXIS - 8}" y2="${RUN_AXIS}"/><text x="${end ? x - 4 : x + 4}" y="14"${end ? ' text-anchor="end"' : ""}>${esc(v ? clock(v) : "0")}</text>`;
    })
    .join("");
  return svg(X.R, RUN_AXIS, "Trục thời gian", marks).replace("<svg ", '<svg class="flame-axis" ');
}
/* Dialog body for one block: its tooltip lines, the task's identity and every dispatch or message that names the task. */
function blockDetail(n, events) {
  const t = n.task,
    lines = n.tip.slice(1).filter((x) => x !== null && x !== undefined && x !== "");
  const ids = t
    ? [
        ["Mã task", t.id],
        ["Vai", t.role],
        ["Model", [t.model, t.effort].filter(Boolean).join(" / ")],
        ["Worktree", t.worktree],
      ].filter(([, v]) => v)
    : [];
  const related = t ? events.filter((e) => [e.to_task, e.from_task].includes(t.id)).sort((p, q) => p.at - q.at) : [];
  const log = related.length
    ? `<h4>Trao đổi · ${related.length}</h4><ul>${related
        .map(
          (e) =>
            `<li><strong>${esc(EVENT_NAMES[e.kind] || "Tin nhắn")}</strong> · ${esc(dt(e.at))} · ${esc(e.from)} → ${esc(e.to)}${e.text ? `<br>${esc(e.text)}` : ""}</li>`,
        )
        .join("")}</ul>`
    : "";
  return `<div class="run-block-detail"><ul>${lines.map((x) => `<li>${esc(x)}</li>`).join("")}${ids
    .map(([k, v]) => `<li>${esc(k)}: <code>${esc(v)}</code></li>`)
    .join("")}</ul>${log}</div>`;
}
function bindRunChart(el, id) {
  if (!el || runBound.has(el)) {
    return;
  }
  runBound.add(el);
  const open = (e) => {
    const view = runViews.get(id),
      hit = e.target.closest?.("[data-block]");
    if (!view || !hit || (e.type === "keydown" && !["Enter", " "].includes(e.key))) {
      return;
    }
    const n = view.blocks[Number(hit.dataset.block)];
    if (!n) {
      return;
    }
    e.preventDefault?.();
    $("#detail-title").textContent = n.tip[0];
    $("#detail-body").innerHTML = blockDetail(n, view.events);
    if (!$("#detail").open) {
      $("#detail").showModal();
    }
  };
  el.addEventListener("click", open);
  el.addEventListener("keydown", open);
  el.addEventListener("input", (e) => {
    const view = runViews.get(id);
    if (!view || !e.target.matches?.(".flame-search")) {
      return;
    }
    view.query = e.target.value.trim().toLowerCase();
    el.querySelectorAll("[data-name]").forEach((n) => n.classList.toggle("dim", !!view.query && !n.dataset.name.includes(view.query)));
  });
}

export function runChart(i, ttok, role = state.role, id = "#g-" + i.r.id) {
  const m = runModel(i, ttok, role, state.data.generated_at);
  const view = runViews.get(id) || { query: "" };
  Object.assign(view, { blocks: m.blocks, events: i.r.events || [] });
  runViews.set(id, view);
  const W = widthOf(id),
    L = W < 560 ? 84 : 128;
  const X = (v) => r1(L + ((W - L) * v) / m.span);
  Object.assign(X, { L, R: W });
  const ticks = elapsedTicks(0, m.span, Math.max(2, Math.floor((W - L) / 90)));
  const { inner, H } = laneSvg(m, X, ticks, view.query);
  const pill = i.st ? `<span class="run-pill ${esc(i.st[0])}">${m.live ? "● " : ""}${esc(i.st[1])}</span>` : "";
  const bar = `<div class="flame-bar"><span class="flame-hint">Bấm một khối để xem chi tiết</span><input type="search" class="flame-search" placeholder="Tìm task" aria-label="Tìm task trong biểu đồ" value="${esc(view.query)}"/></div>`;
  fig(id, {
    title: i.r.objective,
    action: pill,
    subtitle: clock(m.span) + " · " + fmt(m.total) + " token",
    body: m.lanes.length
      ? bar + runAxis(X, ticks) + svg(W, H, "Dòng thời gian run · " + i.r.objective, inner).replace("<svg ", '<svg class="flame-rows" ')
      : "",
  });
  bindRunChart($(id), id);
}
/* Tooltip: one fixed box; the first line of data-tip is the title, the others are bullets. It follows the pointer or the focused element. */
export const tipEl = $("#tip");
export function showTip(el, x, y) {
  const [title, ...items] = el.getAttribute("data-tip").split("\n");
  tipEl.innerHTML = `<strong>${esc(title)}</strong>${items.length ? `<ul>${items.map((item) => `<li>${esc(item)}</li>`).join("")}</ul>` : ""}`;
  tipEl.hidden = false;
  const w = tipEl.offsetWidth,
    h = tipEl.offsetHeight,
    vw = window.innerWidth,
    vh = window.innerHeight;
  let left = x + 14,
    top = y + 14;
  if (left + w > vw - 8) {
    left = Math.max(8, x - w - 14);
  }
  if (top + h > vh - 8) {
    top = Math.max(8, y - h - 14);
  }
  tipEl.style.left = left + "px";
  tipEl.style.top = top + "px";
}
export function hideTip() {
  tipEl.hidden = true;
}
document.addEventListener("pointerdown", (e) => {
  const el = e.target.closest?.(dataTip);
  if (el) {
    showTip(el, e.clientX, e.clientY);
  }
});
document.addEventListener("pointermove", (e) => {
  const el = e.target.closest?.(dataTip);
  if (el) {
    showTip(el, e.clientX, e.clientY);
  } else {
    hideTip();
  }
});
document.addEventListener("pointerleave", hideTip);
document.addEventListener("focusin", (e) => {
  const el = e.target.closest?.(dataTip);
  if (el) {
    const b = el.getBoundingClientRect();
    showTip(el, b.left + b.width / 2, b.bottom);
  }
});
document.addEventListener("focusout", hideTip);
window.addEventListener("scroll", hideTip, { passive: true });

function mixTier(model, routing) {
  const family = model.toLowerCase().split(/[-/._]/);
  if (family.some((x) => ["opus", "astra"].includes(x))) {
    return "top";
  }
  if (family.some((x) => ["sonnet", "sol", "terra"].includes(x))) {
    return "work";
  }
  if (family.some((x) => ["haiku", "luna", "mini", "nano"].includes(x))) {
    return "fast";
  }
  return routing?.model && model.toLowerCase().includes(routing.model.toLowerCase()) ? routing.tier : null;
}
function rowAction(r) {
  if (r.f) {
    return filterHint;
  }
  if (r.sid) {
    return "Bấm để xem phiên";
  }
  return r.skill ? "Bấm để đọc skill" : null;
}
