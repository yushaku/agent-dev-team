const TRACK_TOP = 31;
const TRACK_HEIGHT = 23;
const COLORS = ['#79aaff', '#6acdb7', '#bd9aef', '#edaa73', '#e68fab'];

function layOutLanes(flow, roleName, preferredRoles) {
  const groups = new Map();
  for (const block of flow.blocks) {
    const role = roleName(block.role);
    if (!groups.has(role)) {
      groups.set(role, []);
    }
    groups.get(role).push(block);
  }
  for (const event of flow.events) {
    for (const role of [roleName(event.role), roleName(event.toRole)]) {
      if (role && !groups.has(role)) {
        groups.set(role, []);
      }
    }
  }
  const roles = [...preferredRoles.filter((role) => groups.has(role)), ...[...groups.keys()].filter((role) => !preferredRoles.includes(role))];
  let top = 0;
  return new Map(
    roles.map((role, index) => {
      const occupied = [];
      const blocks = groups.get(role).map((block) => {
        const open = occupied.findIndex((end) => end <= block.start);
        const track = open < 0 ? occupied.length : open;
        occupied[track] = Math.max(block.start, block.end ?? block.start);
        return { ...block, y: top + TRACK_TOP + track * TRACK_HEIGHT };
      });
      const height = TRACK_TOP + Math.max(1, occupied.length) * TRACK_HEIGHT;
      const lane = { top, height, blocks, color: COLORS[index % COLORS.length] };
      top += height;
      return [role, lane];
    }),
  );
}

// A message anchors to the named task when its recorded activity contains that timestamp.
function anchor(lane, task, at) {
  const block = lane.blocks.find(({ title, start, end }) => title === task && at >= start && at <= (end ?? start));
  return block?.y ?? lane.top + TRACK_TOP;
}

function timeScale({ start, blocks, events }) {
  const marks = [...new Set([start, ...events.map(({ at }) => at), ...blocks.flatMap((block) => [block.start, block.end ?? block.start])])].sort(
    (a, b) => a - b,
  );
  const gaps = [];
  let removed = 0;
  for (let i = 1; i < marks.length; i++) {
    const from = marks[i - 1];
    const to = marks[i];
    if (to - from > 300) {
      const saved = to - from - 75;
      gaps.push({ from, to, saved, removed });
      removed += saved;
    }
  }
  const last = marks.at(-1);
  const span = Math.max(1, last - start - removed);
  function offset(at) {
    const gap = gaps.findLast(({ from }) => at >= from);
    if (!gap) {
      return at - start;
    }
    const inside = Math.min(1, (at - gap.from) / (gap.to - gap.from));
    return at - start - gap.removed - inside * gap.saved;
  }
  const position = (at) => `${(offset(at) / span) * 100}%`;
  const width = (from, to) => `${(Math.max(0, offset(to) - offset(from)) / span) * 100}%`;
  const ticks = [];
  let previous = 0;
  for (const mark of marks) {
    const fraction = offset(mark) / span;
    if (fraction - previous >= 0.13 && fraction <= 0.87) {
      ticks.push(mark);
      previous = fraction;
    }
  }
  return { gaps, last, position, width, ticks };
}

function zoomControls(viewport, canvas, element) {
  const levels = [1, 2, 4, 8];
  let index = 1;
  const controls = element('div', 'handoff-zoom');
  const out = element('button', '', '−');
  const value = element('span', 'handoff-zoom-value');
  const up = element('button', '', '+');
  out.type = up.type = 'button';
  out.ariaLabel = 'Thu nhỏ timeline';
  up.ariaLabel = 'Phóng to timeline';
  value.setAttribute('role', 'status');
  controls.append(out, value, up);

  function apply() {
    canvas.style.setProperty('--handoff-zoom', levels[index]);
    value.textContent = `${levels[index]}×`;
    out.disabled = index === 0;
    up.disabled = index === levels.length - 1;
  }

  function change(step) {
    const center = viewport.clientWidth / 2;
    const fraction = (viewport.scrollLeft + center) / viewport.scrollWidth;
    index += step;
    apply();
    viewport.scrollLeft = fraction * viewport.scrollWidth - center;
  }

  out.addEventListener('click', () => change(-1));
  up.addEventListener('click', () => change(1));
  apply();
  return controls;
}

export function renderHandoffDiagram(flow, { element, roleName, preferredRoles, timestamp, elapsed, duration }) {
  const lanes = layOutLanes(flow, roleName, preferredRoles);
  if (!lanes.size) {
    return null;
  }
  const start = flow.start;
  const { last, gaps, position, width, ticks } = timeScale(flow);
  const diagram = element('div', 'handoff-diagram');
  const axis = element('div', 'handoff-diagram-axis');
  axis.append(element('span', '', timestamp(start)), element('span', '', timestamp(last)));
  for (const time of ticks) {
    const tick = element('span', 'handoff-axis-tick', timestamp(time));
    tick.style.left = position(time);
    axis.append(tick);
  }
  const plot = element('div', 'handoff-plot');
  const detail = element('p', 'handoff-diagram-detail', 'Chọn một thanh hoặc điểm nối để xem chi tiết.');
  detail.setAttribute('role', 'status');
  let selected;

  function inspect(control, text) {
    selected?.removeAttribute('aria-pressed');
    selected = control;
    control.setAttribute('aria-pressed', 'true');
    detail.textContent = text;
  }

  for (const { from, to } of gaps) {
    const gap = element('div', 'handoff-gap');
    gap.style.left = position(from);
    gap.style.width = width(from, to);
    gap.title = `Rút gọn ${elapsed(to - from)} không có mốc ghi nhận`;
    plot.append(gap);
  }

  for (const [role, lane] of lanes) {
    const row = element('div', 'handoff-diagram-lane');
    row.style.height = `${lane.height}px`;
    row.style.setProperty('--lane-color', lane.color);
    row.append(element('strong', 'handoff-diagram-role', role));
    for (const block of lane.blocks) {
      const description = `${block.title} · ${timestamp(block.start)} · ${duration(block)}`;
      const bar = element('button', 'handoff-diagram-bar', block.title);
      bar.type = 'button';
      bar.style.left = position(block.start);
      bar.style.width = width(block.start, block.end ?? block.start);
      bar.style.top = `${block.y - lane.top}px`;
      bar.title = description;
      bar.setAttribute('aria-label', description);
      bar.addEventListener('click', () => {
        inspect(bar, description);
      });
      row.append(bar);
    }
    plot.append(row);
  }

  for (const event of flow.events) {
    const from = lanes.get(roleName(event.role));
    const to = lanes.get(roleName(event.toRole));
    if (!from || !to) {
      continue;
    }
    const fromY = anchor(from, event.from, event.at);
    const toY = anchor(to, event.to, event.at);
    const direction = toY < fromY ? 'up' : 'down';
    const line = element('div', `handoff-connection ${direction}`);
    line.classList.toggle('handoff-same-lane', fromY === toY);
    line.style.left = position(event.at);
    line.style.top = `${Math.min(fromY, toY)}px`;
    line.style.height = `${Math.abs(fromY - toY)}px`;
    line.style.setProperty('--lane-color', from.color);
    const text = `${timestamp(event.at)} · ${event.from} → ${event.to} · ${event.text}`;
    const marker = element('button', 'handoff-connection-marker');
    marker.type = 'button';
    marker.title = text;
    marker.setAttribute('aria-label', text);
    marker.addEventListener('click', () => {
      inspect(marker, event.excerpt ? `${text}\n${event.excerpt}` : text);
    });
    line.append(marker);
    plot.append(line);
  }
  const viewport = element('div', 'handoff-diagram-scroll');
  viewport.tabIndex = 0;
  viewport.setAttribute('role', 'region');
  viewport.ariaLabel = 'Timeline bàn giao, có thể cuộn ngang';
  const canvas = element('div', 'handoff-diagram-canvas');
  canvas.append(axis, plot);
  viewport.append(canvas);
  const controls = zoomControls(viewport, canvas, element);
  if (gaps.length) {
    controls.prepend(element('span', 'handoff-gap-legend', 'Khoảng trống rút gọn'));
  }
  diagram.append(controls, detail, viewport);
  return diagram;
}
