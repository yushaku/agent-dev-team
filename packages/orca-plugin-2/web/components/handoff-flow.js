const clock = new Intl.DateTimeFormat('vi-VN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const timestamp = (seconds) => clock.format(seconds * 1000);

function element(tag, className, text = '') {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

function timelineRow(label) {
  const row = element('div', 'handoff-row');
  const track = element('div', 'handoff-track');
  row.append(element('span', 'handoff-lane', label), track);
  return { row, track };
}

function elapsed(seconds) {
  if (seconds < 60) {
    return `${Math.round(seconds)} giây`;
  }
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) {
    return `${minutes} phút`;
  }
  return `${Math.floor(minutes / 60)} giờ ${minutes % 60} phút`;
}

function renderTimeline(flow) {
  const { start, blocks, events } = flow;
  const end = blocks.reduce((last, block) => Math.max(last, block.start, block.end ?? 0), Math.max(start + 1, events.at(-1)?.at ?? 0));
  const percent = (duration) => `${(duration / (end - start)) * 100}%`;
  const frame = element('div', 'handoff-frame');
  const chart = element('div', 'handoff-chart');
  const axis = timelineRow('Thời gian');
  axis.row.classList.add('handoff-overview');
  axis.track.classList.add('handoff-axis');
  axis.track.append(element('span', '', timestamp(start)), element('span', '', timestamp(end)));
  chart.append(axis.row);
  const detail = element('p', 'handoff-detail');
  detail.setAttribute('role', 'status');
  if (events.length) {
    const markers = timelineRow('Bàn giao');
    markers.row.classList.add('handoff-overview');
    for (const event of events) {
      const marker = element('span', 'handoff-marker');
      marker.style.left = percent(event.at - start);
      marker.title = `${timestamp(event.at)} · ${event.from} → ${event.to} · ${event.text}`;
      markers.track.append(marker);
    }
    chart.append(markers.row);
  }
  const colors = ['--tile-blue', '--tile-teal', '--tile-green'];
  const roles = [...new Set(blocks.filter((block) => block.kind === 'worker').map((block) => block.role))];
  for (const block of blocks) {
    const { row, track } = timelineRow(block.role);
    const duration = block.end === null ? 'Chưa có mốc kết thúc' : elapsed(Math.max(0, block.end - block.start));
    const description = `${block.title} · ${timestamp(block.start)} · ${duration}`;
    const bar = element('button', `handoff-bar ${block.kind}`, block.title);
    bar.type = 'button';
    if (block.kind === 'worker') {
      bar.style.backgroundColor = `var(${colors[roles.indexOf(block.role) % colors.length]})`;
    }
    bar.style.setProperty('--handoff-left', percent(block.start - start));
    bar.style.setProperty('--handoff-right', percent(end - Math.max(block.end ?? block.start, block.start)));
    bar.append(element('span', 'handoff-bar-time', `${timestamp(block.start)} · ${duration}`));
    bar.title = description;
    bar.setAttribute('aria-label', description);
    bar.addEventListener('click', () => {
      detail.textContent = description;
    });
    track.append(bar);
    chart.append(row);
  }
  frame.append(chart);
  return [frame, detail];
}

function renderEvents(events) {
  const details = element('details', 'handoff-events');
  const list = element('ol', 'handoff-log');
  for (const event of events) {
    const item = element('li', 'handoff-entry');
    const entry = element('div', 'handoff-entry-copy');
    entry.append(element('strong', '', `${event.from} → ${event.to}`), element('p', '', event.text));
    item.append(element('span', 'handoff-time', timestamp(event.at)), entry);
    list.append(item);
  }
  details.append(element('summary', '', `Nhật ký bàn giao (${events.length})`), list);
  return details;
}

export function mountHandoffFlow(section, request) {
  const status = section.querySelector('.handoff-status');
  const content = section.querySelector('.handoff-content');
  let sequence = 0;
  return async function show(task) {
    const id = ++sequence;
    section.hidden = !task;
    content.replaceChildren();
    if (!task) {
      return;
    }
    if (!task.id.startsWith('run:')) {
      status.textContent = 'Các phiên lẻ không có flow bàn giao theo Run.';
      return;
    }
    status.textContent = 'Đang tải flow bàn giao…';
    try {
      const flow = await request(task.id.slice(4));
      if (id !== sequence) {
        return;
      }
      if (!flow || (!flow.blocks.length && !flow.events.length)) {
        status.textContent = 'Run này chưa có dữ liệu bàn giao.';
        return;
      }
      status.textContent = flow.title || task.title;
      content.append(...renderTimeline(flow));
      if (flow.events.length) {
        content.append(renderEvents(flow.events));
      }
    } catch (error) {
      if (id === sequence) {
        status.textContent = `Không tải được flow bàn giao. ${error.message}`;
      }
    }
  };
}
