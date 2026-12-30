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
  const last = flow.blocks.reduce((end, block) => Math.max(end, block.start, block.end ?? 0), Math.max(start, flow.events.at(-1)?.at ?? 0));
  const span = Math.max(1, last - start);
  const position = (at) => `${((at - start) / span) * 100}%`;
  const diagram = element('div', 'handoff-diagram');
  const axis = element('div', 'handoff-diagram-axis');
  const middle = start + (last - start) / 2;
  const tick = element('span', '', `+${elapsed(middle - start)}`);
  tick.title = timestamp(middle);
  axis.append(element('span', '', timestamp(start)), tick, element('span', '', timestamp(last)));
  const plot = element('div', 'handoff-plot');
  const detail = element('p', 'handoff-diagram-detail');
  detail.setAttribute('role', 'status');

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
      bar.style.width = `${(Math.max(0, (block.end ?? block.start) - block.start) / span) * 100}%`;
      bar.style.top = `${block.y - lane.top}px`;
      bar.title = description;
      bar.setAttribute('aria-label', description);
      bar.addEventListener('click', () => {
        detail.textContent = description;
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
      detail.textContent = event.excerpt ? `${text}\n${event.excerpt}` : text;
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
  diagram.append(zoomControls(viewport, canvas, element), viewport, detail);
  return diagram;
}
