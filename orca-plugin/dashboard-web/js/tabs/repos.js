import * as C from "../lib/charts.js";
import { esc, fmt, dt, sum, cut, r1, A, svg, widthOf, fig, squarify } from "../lib/charts.js";

const WORK_COLOURS = ["blue", "green", "peach", "sky"];
const workColour = (key) => {
  let hash = 0;
  for (const c of key) {
    hash = (Math.imul(hash, 31) + c.codePointAt(0)) >>> 0;
  }
  return `color-mix(in srgb, var(--${WORK_COLOURS[hash % WORK_COLOURS.length]}) 28%, var(--mantle))`;
};

/* Name of a group of sessions outside any Run, by the folder they ran in. */
function looseName(worktree) {
  if (worktree === "(main)") {
    return "Phiên lẻ ở thư mục gốc của repo";
  }
  return worktree === "?" ? "Phiên lẻ, không rõ thư mục" : "Phiên lẻ ở " + worktree;
}
/* Break text at spaces into at most `lines` lines of `width` characters; the last one is cut. */
function wrap(text, width, lines) {
  const out = [];
  let rest = text.trim();
  while (rest.length > width && out.length < lines - 1) {
    const space = rest.lastIndexOf(" ", width),
      at = space > 0 ? space : width;
    out.push(rest.slice(0, at));
    rest = rest.slice(at).trim();
  }
  return [...out, cut(rest, width)];
}
/* Tile text: the name on as many lines as fit, then tokens and sessions. */
function tileLabel(name, a, { x, y, w, h }) {
  const rows = Math.floor((h - 8) / 16),
    width = Math.floor((w - 12) / 7);
  if (w <= 56 || rows < 1) {
    return "";
  }
  const line = (text, n, weight) =>
    `<text x="${r1(x + 6)}" y="${r1(y + 16 * (n + 1))}" class="v" style="font-weight:${weight}" pointer-events="none">${esc(text)}</text>`;
  const names = wrap(name, width, Math.min(3, Math.max(1, rows - 1))),
    usage = `${fmt(a.t)} token · ${a.n} phiên`;
  return names.map((text, n) => line(text, n, 600)).join("") + (rows > names.length ? line(usage.length > width ? fmt(a.t) : usage, names.length, 400) : "");
}

export function repoTree(S) {
  const tree = {},
    runs = new Map((C.state.data.orca?.runs || []).map((r) => [r.id, r]));
  S.forEach((s) => {
    const run = runs.get(s.run_id),
      repo = run?.repo || s.repo;
    const key = s.run_id ? "run:" + s.run_id : "wt:" + s.worktree;
    const r = (tree[repo] = tree[repo] || {});
    const group = (r[key] = r[key] || {
      name: s.run_id ? run?.objective || "Run " + s.run_id : looseName(s.worktree),
      kind: s.run_id ? "Mã Run: " + s.run_id : "Không thuộc Run nào",
      filter: s.run_id ? "runF:" + s.run_id : "wt:" + repo + "/" + s.worktree,
      sessions: [],
    });
    group.sessions.push(s);
  });
  const agg = (X) => ({ t: sum(X, (s) => s.total), n: X.length, calls: sum(X, (s) => s.calls), last: Math.max(...X.map((s) => s.end || 0)) });
  return Object.entries(tree)
    .map(([repo, wts]) => {
      const all = Object.values(wts).flatMap((w) => w.sessions);
      return {
        repo,
        a: agg(all),
        wts: Object.values(wts)
          .map((w) => ({ name: w.name, kind: w.kind, filter: w.filter, a: agg(w.sessions) }))
          .sort((p, q) => q.a.t - p.a.t),
      };
    })
    .sort((p, q) => q.a.t - p.a.t);
}
export function renderRepos(S) {
  const R = repoTree(S);
  const W = widthOf("#c-tree");
  const H = Math.round(Math.min(280, Math.max(200, W * 0.36))),
    g = [];
  squarify(
    R.map((r) => ({ v: r.a.t, r })),
    0,
    0,
    W,
    H,
  ).forEach(({ item, x, y, w, h }) => {
    const r = item.r,
      name = r.repo === C.NO_REPO ? "Ngoài repo" : "Repo " + r.repo,
      head = h > 44 && w > 60 ? 22 : 0;
    g.push(
      `<rect x="${r1(x)}" y="${r1(y)}" width="${r1(w)}" height="${r1(h)}" style="fill:var(--surface0);stroke:var(--mantle);stroke-width:3"${A({ f: "repo:" + r.repo, tip: [name, fmt(r.a.t) + " token", r.wts.length + " công việc, " + r.a.n + " phiên", "Bấm để lọc"] })}/>`,
    );
    if (head) {
      g.push(
        `<text x="${r1(x + 8)}" y="${r1(y + 16)}" class="v" style="font-weight:600"${A({ f: "repo:" + r.repo, tip: [name, "Bấm để lọc"] })}>${esc(cut(name + " · " + fmt(r.a.t), Math.floor((w - 12) / 7)))}</text>`,
      );
    }
    squarify(
      r.wts.map((w2) => ({ v: w2.a.t, w: w2 })),
      x + 3,
      y + 3 + head,
      w - 6,
      h - 6 - head,
    ).forEach((t) => {
      const wt = t.item.w,
        a = wt.a;
      g.push(
        `<rect x="${r1(t.x)}" y="${r1(t.y)}" width="${r1(Math.max(0, t.w))}" height="${r1(Math.max(0, t.h))}" rx="3" style="fill:${workColour(wt.filter)};stroke:var(--mantle);stroke-width:2"${A({ f: wt.filter, tip: [wt.name, name, fmt(a.t) + " token (" + C.pct(a.t, r.a.t) + (r.repo === C.NO_REPO ? " phần ngoài repo)" : " của repo)"), a.n + " phiên, " + fmt(a.calls) + " lượt gọi", "Hoạt động cuối: " + dt(a.last), wt.kind, "Bấm để lọc công việc này"] })}/>`,
      );
      g.push(tileLabel(wt.name, a, t));
    });
  });
  fig("#c-tree", {
    title: "Token theo công việc",
    subtitle: "Mỗi ô là một công việc, ô càng lớn càng tốn token. Các phiên trong cùng một Run được gộp lại; phiên lẻ (không thuộc Run) gộp theo thư mục.",
    body: R.length ? svg(W, H, "Token theo từng công việc trong mỗi repo, diện tích theo token", g.join("")) : "",
  });
}
