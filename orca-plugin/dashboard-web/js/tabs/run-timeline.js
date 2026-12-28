import * as C from "../lib/charts.js";
import { $, esc, agentsF, sum, runChart, EVENT_NAMES, dt } from "../lib/charts.js";

/* Run timeline helpers shared with the Theo repo / task view (overall.js). */
export function runDetail(r) {
  const fixes = r.tasks.filter((t) => t.measurement?.kind === "fix").sort((a, b) => (a.started || a.created) - (b.started || b.created));
  const fix = fixes.length,
    rer = r.tasks.filter((t) => t.measurement?.kind === "re-review").length;
  const rounds =
    r.fix_rounds?.count ??
    new Set(r.tasks.filter((t) => ["fix", "re-review"].includes(t.measurement?.kind) && t.measurement.round).map((t) => t.measurement.round)).size;
  const unknownRounds = r.tasks.filter((t) => ["fix", "re-review"].includes(t.measurement?.kind) && !t.measurement.round).length;
  const estimated = r.tasks.filter((t) => t.measurement?.source !== "metadata").length;
  const cnt = (k) => r.gates.filter((g) => g.kind === k).length;
  const st = {
    failed: ["risk", "có Task lỗi"],
    blocked: ["risk", "bị chặn"],
    in_progress: ["warn", "đang làm"],
    awaiting_approval: ["warn", "chờ PO duyệt"],
    awaiting_delivery: ["warn", "chờ duyệt delivery"],
    delivered: ["ok", "đã giao"],
    merged: ["ok", "đã merge"],
    cancelled: ["neutral", "đã hủy"],
  }[r.stage] || ["neutral", "chưa rõ delivery"];
  return { r, fixes, fix, rer, rounds, unknownRounds, estimated, ap: cnt("approve"), ch: cnt("changes"), ot: cnt("other"), pe: cnt("pending"), st };
}
const MESSAGE_NAMES = { worker_done: "Báo kết quả", question: "Câu hỏi", escalation: "Báo vướng mắc", handoff: "Bàn giao", heartbeat: "Còn đang chạy" };
const eventName = (e) => (e.kind === "message" && (MESSAGE_NAMES[e.type] || "Tin nhắn")) || EVENT_NAMES[e.kind] || "Tin nhắn";
const eventActor = (e, side) => e[side + "_actor"] || e[side];
/* Wide layout: a time column, then one lane per participant. Compact layout: no time column and narrower lanes. */
const TIME_W = 104,
  LANE_W = 180,
  COMPACT_LANE_W = 66;

function participantsOf(events, tasks) {
  const participants = new Map();
  events.forEach((e) =>
    ["from", "to"].forEach((side) => {
      const key = eventActor(e, side),
        task = tasks.get(e[side + "_task"]);
      if (!participants.has(key)) {
        participants.set(key, { key, label: e[side], task });
      } else if (task && !participants.get(key).task) {
        participants.get(key).task = task;
      }
    }),
  );
  const rank = (p) => {
    if (p.key === "po" || p.label === "PO") {
      return 0;
    }
    return p.key === "coordinator" || p.label === "Orchestrator" ? 1 : 2;
  };
  return [...participants.values()].map((p) => ({ ...p, rank: rank(p) })).sort((a, b) => a.rank - b.rank);
}
/* Merge worker lanes that share a name: nameOf(participant). PO and Orchestrator keep their own lanes. */
function mergeLanes(participants, nameOf) {
  const lanes = new Map();
  participants.forEach((p) => {
    const name = p.rank < 2 ? p.label : nameOf(p);
    if (!lanes.has(name)) {
      lanes.set(name, { title: name, keys: [] });
    }
    lanes.get(name).keys.push(p.key);
  });
  return [...lanes.values()].map((l) => ({ ...l, note: l.keys.length > 1 ? l.keys.length + " agent" : "", tip: l.title }));
}
/* One lane per participant when they fit in `width`; otherwise one per role, and at the narrowest a single Worker lane. */
function diagramLanes(participants, width) {
  if (!width || TIME_W + participants.length * LANE_W <= width) {
    const lanes = participants.map((p) => {
      const agent = p.task?.agent ? C.AG[p.task.agent] || p.task.agent : "";
      return {
        title: p.task?.role || p.label,
        keys: [p.key],
        note: [agent, p.task ? "#" + p.key.slice(-6) : ""].filter(Boolean).join(" · "),
        tip: p.label + " · " + p.key,
      };
    });
    return { compact: false, lanes };
  }
  const byRole = mergeLanes(participants, (p) => p.task?.role || "worker");
  return { compact: true, lanes: byRole.length * COMPACT_LANE_W <= width ? byRole : mergeLanes(participants, () => "worker") };
}
/* What a compact row says under its name: the question for a gate, otherwise the worker's task. */
function eventSubject(e) {
  if (e.kind.startsWith("gate_")) {
    return e.text;
  }
  if (eventActor(e, "from") === "coordinator") {
    return e.to;
  }
  return eventActor(e, "to") === "coordinator" ? e.from : e.from + " → " + e.to;
}
/* Arrow between lanes a and b at height y; a lane that writes to itself gets a loop, turned inwards at the right edge. */
function arrowPath(a, b, y, W) {
  if (a !== b) {
    return `M ${a} ${y} H ${b}`;
  }
  const d = a + 42 > W ? -28 : 28;
  return `M ${a} ${y - 12} h ${d} v 16 h ${-d}`;
}
function compactRow(e, { a, b, y, W }) {
  const chars = Math.floor((W - 16) / 6.6);
  return `<text x="8" y="${y + 18}"><tspan class="event-name">${esc(eventName(e))}</tspan><tspan class="event-time" dx="6">${esc(dt(e.at))}</tspan></text>
      <text x="8" y="${y + 36}">${esc(C.cut(eventSubject(e), chars))}</text>
      ${a === b ? "" : `<circle cx="${a}" cy="${y + 56}" r="3" style="fill:${C.eventColour(e.kind)}"/>`}
      <path d="${arrowPath(a, b, y + 56, W)}"`;
}
function wideRow(e, { a, b, y, W }) {
  const self = a === b,
    name = eventName(e),
    label = e.text === name ? name : name + ": " + e.text,
    chars = self ? 18 : Math.max(18, Math.floor(Math.abs(b - a) / 7));
  return `<text class="event-time" x="8" y="${y + 40}">${esc(dt(e.at))}</text>
      <text x="${self ? a + 42 : (a + b) / 2}" y="${self ? y + 16 : y + 30}" text-anchor="${self ? "end" : "middle"}">${esc(C.cut(label, chars))}</text>
      <path d="${arrowPath(a, b, y + 40, W)}"`;
}
export function communicationDiagram(run, id, availableWidth = 0) {
  const events = [...(run.events || [])].sort((a, b) => a.at - b.at);
  if (!events.length) {
    return '<p class="muted">Chưa có sự kiện điều phối hoặc tin nhắn được ghi nhận.</p>';
  }
  const participants = participantsOf(events, new Map(run.tasks.map((t) => [t.id, t]))),
    { compact, lanes } = diagramLanes(participants, availableWidth);
  const L = compact ? 0 : TIME_W,
    laneW = Math.max(compact ? COMPACT_LANE_W : LANE_W, (availableWidth - L) / lanes.length),
    rowH = compact ? 76 : 64;
  const W = L + lanes.length * laneW,
    H = events.length * rowH + 16;
  const x = (key) => C.r1(L + lanes.findIndex((l) => l.keys.includes(key)) * laneW + laneW / 2);
  const arrow = id + "-arrow",
    row = compact ? compactRow : wideRow;
  const lines = lanes.map((l) => `<line x1="${x(l.keys[0])}" x2="${x(l.keys[0])}" y1="0" y2="${H}" class="lifeline"/>`).join("");
  const messages = events
    .map((e, index) => {
      const y = index * rowH,
        at = { a: x(eventActor(e, "from")), b: x(eventActor(e, "to")), y, W };
      const description = [eventName(e), dt(e.at), e.from + " → " + e.to, e.kind === "dispatch" ? "" : e.text].filter(Boolean);
      return `<g class="message-event" data-event="${index}" tabindex="0" role="button" aria-pressed="false" aria-label="${esc(description.join(" · "))}"${C.A({ tip: description })}>
      <rect class="event-hit" x="0" y="${y}" width="${W}" height="${rowH}"/>
      ${row(e, at)} style="stroke:${C.eventColour(e.kind)}" marker-end="url(#${esc(arrow)})"/>
    </g>`;
    })
    .join("");
  const columns = compact ? `repeat(${lanes.length}, minmax(0, 1fr))` : `${L}px repeat(${lanes.length}, ${laneW}px)`;
  return `<div class="communication-scroll" tabindex="0" role="region" aria-label="Sơ đồ trao đổi, cuộn để xem các agent và sự kiện">
    <div class="communication-diagram${compact ? " compact" : ""}" style="width:${compact ? "100%" : W + "px"}">
      <div class="participant-header" style="grid-template-columns:${columns}">${compact ? "" : "<span>Thời điểm ↓</span>"}${lanes
        .map(
          (l) =>
            `<div class="participant" title="${esc(l.tip)}"><strong>${esc(C.cut(l.title, 22))}</strong>${l.note ? `<span>${esc(l.note)}</span>` : ""}</div>`,
        )
        .join("")}</div>
      <svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="group" aria-label="Các mũi tên theo thứ tự thời gian">
        <defs><marker id="${esc(arrow)}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="var(--subtext0)"/></marker></defs>
        ${lines}${messages}
      </svg>
    </div></div>`;
}

export function renderRunTimeline(info, selectedId, role = C.state.role, container, prefix) {
  const i = info.find((x) => x.r.id === selectedId) || info.reduce((latest, x) => (!latest || x.r.created > latest.r.created ? x : latest), null);
  if (!i) {
    $(container).innerHTML = '<p class="muted">Không có run nào trong khoảng này.</p>';
    return;
  }
  const ags = agentsF(),
    ttok = (t) => sum(ags, (a) => t.tokens[a] || 0);
  const id = prefix + i.r.id;
  const events = [...(i.r.events || [])].sort((a, b) => a.at - b.at);
  const taskTypes = new Map();
  i.r.tasks.forEach((t) => {
    const m = t.measurement,
      kind = !m?.kind || m.kind === "unknown" ? "chưa rõ" : m.kind;
    const label = kind + (m?.source === "title" ? " (ước tính)" : "");
    taskTypes.set(label, (taskTypes.get(label) || 0) + 1);
  });
  const types = [...taskTypes].map(([kind, count]) => kind + " × " + count).join(" · ") || "Chưa có task";
  const mailNote = inboxNote(i);
  const chart = `<figure class="chart" id="${esc(id)}"></figure>`;
  $(container).innerHTML = chart; // drawn first: the diagram has the width inside a figure's padding
  const diagram = communicationDiagram(i.r, id + "-event", C.widthOf("#" + id));
  $(container).innerHTML = `${chart}
    <section class="run-events" id="${esc(id)}-events" aria-labelledby="${esc(id)}-events-title"><figure class="chart"><h4 id="${esc(id)}-events-title">Điều phối &amp; trao đổi · ${events.length} sự kiện</h4>
    <div class="communication-context chart-subtitle"><p><strong>Run:</strong> ${esc(i.r.objective)}</p><p>${esc([i.r.repo, i.r.id, i.st[1]].filter(Boolean).join(" · "))}</p><p><strong>Loại task:</strong> ${esc(types)}</p></div>
    ${mailNote ? `<p class="muted">${mailNote}</p>` : ""}
    ${diagram}</figure></section>`;
  const selectEvent = (e) => {
    const target = e.target.closest("[data-event]");
    if (!target || (e.type === "keydown" && !["Enter", " "].includes(e.key))) {
      return;
    }
    if (e.type === "keydown") {
      e.preventDefault();
    }
    const index = Number(target.dataset.event),
      event = events[index];
    if (!event) {
      return;
    }
    document.querySelectorAll("#" + id + "-events [data-event]").forEach((el) => el.setAttribute("aria-pressed", el === target));
    $("#detail-title").textContent = "Chi tiết trao đổi";
    $("#detail-body").innerHTML =
      `<div class="event-message"><p><strong>${esc(eventName(event))}</strong> · ${esc(dt(event.at))} · ${esc(event.from)} → ${esc(event.to)}</p><p>${esc(event.text)}</p>${event.body ? `<p>${esc(event.body)}</p>` : ""}${i.r.coordinator_handle && [event.from_actor, event.to_actor].includes("coordinator") ? `<p><strong>Địa chỉ Orchestrator:</strong> <code>${esc(i.r.coordinator_handle)}</code></p>` : ""}</div>`;
    if (!$("#detail").open) {
      $("#detail").showModal();
    }
  };
  $("#" + id + "-events").addEventListener("click", selectEvent);
  $("#" + id + "-events").addEventListener("keydown", selectEvent);
  runChart(i, ttok, role, "#" + id);
}

function inboxNote(i) {
  if (i.r.messages_available === false) {
    return "Không đọc được inbox; vẫn hiển thị các mốc giao việc và gate.";
  }
  if (i.r.messages_limited) {
    return "Inbox hiển thị tối đa 500 tin gần nhất.";
  }
  return "";
}
