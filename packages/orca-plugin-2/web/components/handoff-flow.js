import { renderHandoffDiagram } from './handoff-diagram.js';

const clock = new Intl.DateTimeFormat('vi-VN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
const timestamp = (seconds) => clock.format(seconds * 1000);
const TEAM_ROLES = ['Orchestrator', 'Builder', 'Reviewer', 'QA', 'SA'];
const ROLE_NAMES = new Map(TEAM_ROLES.map((name) => [name.toLowerCase(), name]));
ROLE_NAMES.set('solution-architect', 'SA');
ROLE_NAMES.set('architect', 'SA');
const roleName = (role) => role && (ROLE_NAMES.get(role.toLowerCase()) ?? role);

function element(tag, className, text = '') {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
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

const duration = (block) => (block.end === null ? 'Chưa có mốc kết thúc' : elapsed(Math.max(0, block.end - block.start)));

function participantName(label) {
  const handle = /^(structworker_|orca_session_id:|dispatch:)([\da-z-]+)$/i.exec(label);
  if (!handle) {
    return label;
  }
  const type = { structworker_: 'Worker', 'orca_session_id:': 'Phiên Orca', 'dispatch:': 'Lượt giao việc' }[handle[1].toLowerCase()];
  return `${type} · ${handle[2].slice(-6)}`;
}

function historyOf({ events, blocks }) {
  const unmatched = new Set(blocks);
  const history = events.map((event) => {
    const fromRole = roleName(event.role);
    const toRole = roleName(event.toRole);
    const block = event.kind === 'dispatch' && [...unmatched].find((item) => item.start === event.at && item.title === event.to);
    if (block) {
      unmatched.delete(block);
    }
    const sameRole = fromRole && fromRole === toRole;
    const sender = participantName(event.from);
    const receiver = participantName(event.to);
    const from = sameRole ? sender : fromRole || sender;
    const to = sameRole ? receiver : toRole || receiver;
    const summary = block ? `${event.text} · ${block.title}` : event.text;
    return {
      at: event.at,
      heading: `${from} → ${to}`,
      participants: block ? '' : `${sender} → ${receiver}`,
      rawParticipants: `${event.from} → ${event.to}`,
      excerpt: event.excerpt,
      summary,
      duration: block ? duration(block) : '',
      roles: [fromRole, toRole].filter(Boolean),
    };
  });
  for (const block of unmatched) {
    const role = roleName(block.role);
    history.push({ at: block.start, heading: role, participants: '', excerpt: '', summary: block.title, duration: duration(block), roles: [role] });
  }
  return history.sort((a, b) => a.at - b.at);
}

function renderHistory(flow) {
  const history = historyOf(flow);
  const roles = [...new Set(history.flatMap((entry) => entry.roles))];
  const root = element('div', 'handoff-history');
  const filters = element('div', 'handoff-filters');
  filters.setAttribute('role', 'group');
  filters.setAttribute('aria-label', 'Lọc lịch sử theo vai trò');
  const list = element('ol', 'handoff-log');
  const buttons = ['Tất cả', ...TEAM_ROLES.filter((role) => roles.includes(role)), ...roles.filter((role) => !TEAM_ROLES.includes(role))].map(
    (label, index) => {
      const button = element('button', '', label);
      button.type = 'button';
      button.addEventListener('click', () => show(index === 0 ? null : label));
      filters.append(button);
      return button;
    },
  );

  function show(role) {
    for (const [index, button] of buttons.entries()) {
      button.setAttribute('aria-pressed', String(role === (index === 0 ? null : button.textContent)));
    }
    const entries = history.filter((entry) => role === null || entry.roles.includes(role));
    list.replaceChildren(
      ...entries.map((entry) => {
        const item = element('li', 'handoff-entry');
        const card = element('div', 'handoff-entry-copy');
        const heading = element('strong', '', entry.heading);
        heading.title = entry.rawParticipants ?? '';
        const meta = [timestamp(entry.at), entry.duration].filter(Boolean).join(' · ');
        card.append(heading);
        if (entry.participants && entry.participants !== entry.heading) {
          card.append(element('p', 'handoff-time', entry.participants));
        }
        card.append(element('p', '', entry.summary), element('p', 'handoff-time', meta));
        if (entry.excerpt) {
          const details = element('details', '');
          details.append(element('summary', '', 'Xem trích đoạn tin nhắn'), element('p', '', entry.excerpt));
          card.append(details);
        }
        item.append(card);
        return item;
      }),
    );
  }
  show(null);
  root.append(filters, list);
  return root;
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
    status.hidden = false;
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
      status.textContent = flow.title || '';
      status.hidden = !flow.title || flow.title === task.title;
      const diagram = renderHandoffDiagram(flow, { element, roleName, preferredRoles: TEAM_ROLES, timestamp, elapsed, duration });
      if (diagram) {
        content.append(diagram);
      }
      content.append(renderHistory(flow));
    } catch (error) {
      if (id === sequence) {
        status.textContent = `Không tải được flow bàn giao. ${error.message}`;
      }
    }
  };
}
