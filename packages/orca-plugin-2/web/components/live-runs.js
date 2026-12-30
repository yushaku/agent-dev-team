const projectName = (project) => project.split(/[\\/]/).filter(Boolean).at(-1) ?? project;
const runKey = ({ project, feature, runId }) => JSON.stringify([project, feature, runId]);
const runTitle = ({ objective, feature }) => objective || feature.replaceAll('-', ' ');
const working = 'Đang chạy';

function runOptions(runs) {
  const labels = runs.map((run) => `${runTitle(run)} · ${projectName(run.project)}`);
  const counts = new Map();
  for (const label of labels) {
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  return runs.map((run, index) => {
    const label = labels[index];
    const suffix = counts.get(label) > 1 ? ` · ${run.runId.slice(-8)}` : '';
    return new Option(label + suffix, runKey(run));
  });
}

function element(tag, className, text = '') {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

function time({ startMs, endMs }) {
  const minutes = Math.max(0, Math.floor((endMs - startMs) / 60_000));
  if (minutes === 0) {
    return '< 1 phút';
  }
  const hours = Math.floor(minutes / 60);
  return hours ? `${hours} giờ ${minutes % 60} phút` : `${minutes} phút`;
}

function card({ title, status, tone, meta, info, heading = 'h3' }) {
  const node = element('div', 'live-card');
  const top = element('div', 'live-card-top');
  top.append(element(heading, 'live-card-title', title));
  if (status) {
    const badge = element('span', `live-badge ${tone}`, status);
    top.append(badge);
  }
  node.append(top);
  for (const line of [meta, info].filter(Boolean)) {
    node.append(element('p', 'live-meta', line));
  }
  return node;
}

function workerCard(work) {
  const { role, kind, catalog, agent, model, running, verdict, round, attempt } = work;
  const status = running ? working : 'Đã báo cáo';
  const stage = { build: 'Build', review: 'Review', fix: 'Fix' }[kind];
  return card({
    title: role || stage,
    status,
    tone: running ? 'working' : 'reported',
    meta: [agent, model].filter(Boolean).join(' · ') || catalog,
    info: [stage, `Vòng ${round} · Lần ${attempt}`, time(work), verdict].filter(Boolean).join(' · '),
    heading: 'h5',
  });
}

function ticketBranch(ticket) {
  const branch = element('li', 'live-branch');
  const attempts = ticket.dispatches.length;
  const count = ticket.dispatches.filter((work) => work.running).length;
  const completed = attempts ? `${attempts} lượt đã báo cáo` : 'Chưa giao việc';
  branch.append(
    card({
      title: `Ticket ${ticket.ticket}`,
      meta: count ? `${count} lượt đang chạy` : completed,
      heading: 'h4',
    }),
  );
  if (ticket.dispatches.length) {
    const workers = element('ul', 'live-workers');
    for (const work of ticket.dispatches) {
      const item = element('li', 'live-worker');
      item.append(workerCard(work));
      workers.append(item);
    }
    branch.append(workers);
  }
  return branch;
}

function renderTree(container, { run, tickets, gates }) {
  const waiting = [...new Set(gates.filter((gate) => gate.running).map((gate) => gate.gate))];
  const count = tickets.reduce((total, ticket) => total + ticket.dispatches.filter((work) => work.running).length, 0);
  const root = card({
    title: runTitle(run),
    status: waiting.length ? 'Chờ duyệt' : working,
    tone: waiting.length ? 'waiting' : 'working',
    meta: projectName(run.project),
    info: [`${count} lượt đang chạy`, time(run), ...waiting].join(' · '),
  });
  root.title = run.runId;
  root.classList.add('live-root');
  container.replaceChildren(root);
  if (tickets.length) {
    const branches = element('ul', 'live-branches');
    branches.append(...tickets.map(ticketBranch));
    container.append(branches);
  }
}

export function mountLiveRuns(section, request) {
  const select = section.querySelector('select');
  const status = section.querySelector('.live-status');
  const tree = section.querySelector('.live-tree');
  let runs = [];
  let selected = '';
  let pending = false;
  let sequence = 0;

  function message(text) {
    status.textContent = text;
    status.hidden = !text;
  }

  async function load() {
    const id = ++sequence;
    const key = runs.find((run) => runKey(run) === selected);
    if (!key) {
      tree.replaceChildren();
      return;
    }
    try {
      const { project, feature, runId } = key;
      const detail = await request('telemetry.run', { project, feature, runId });
      if (id !== sequence) {
        return;
      }
      if (detail?.run.running) {
        message('');
        renderTree(tree, detail);
      } else {
        tree.replaceChildren();
        message('Run này đã rời danh sách đang chạy.');
      }
    } catch (error) {
      if (id === sequence) {
        message(`Không tải được Run. ${error.message}`);
      }
    }
  }

  function pick(value) {
    if (value !== selected) {
      selected = value;
      tree.replaceChildren();
      message('Đang tải Run…');
    }
  }
  select.addEventListener('change', () => {
    pick(select.value);
    void load();
  });

  return async function refresh() {
    if (pending) {
      return;
    }
    pending = true;
    try {
      const { runs: list, failed } = await request('telemetry.runs');
      runs = list.filter((run) => run.running);
      const first = runs[0];
      const fallback = first ? runKey(first) : '';
      pick(runs.some((run) => runKey(run) === selected) ? selected : fallback);
      select.replaceChildren(...runOptions(runs));
      select.value = selected;
      select.hidden = runs.length < 2;
      if (!runs.length) {
        message(failed?.length ? 'Không đọc được Run của một số project.' : 'Chưa có Run đang chạy.');
      }
      await load();
    } catch (error) {
      message(`Không tải được danh sách Run. ${error.message}`);
    } finally {
      pending = false;
    }
  };
}
