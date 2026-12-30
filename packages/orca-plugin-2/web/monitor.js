import { mountDateRange, recentRange } from './components/date-range.js';
import { mountHandoffFlow } from './components/handoff-flow.js';
import { mountLiveRuns } from './components/live-runs.js';
import { renderTreemap } from './components/treemap.js';

const treemap = document.querySelector('#treemap');
const status = document.querySelector('#status');
const scope = document.querySelector('#scope');
const allProjects = document.querySelector('#all-projects');
const activeProject = document.querySelector('#active-project');
const activeTask = document.querySelector('#active-task');
const taskDivider = document.querySelector('#task-divider');
const handoffLink = document.querySelector('#handoff-link');
const host = window.orca;
const showHandoff = mountHandoffFlow(document.querySelector('#handoff-flow'), async (runId) => {
  const reply = await host.plugin.request('telemetry.handoffs', { runId });
  return reply && 'output' in reply ? reply.output : reply;
});
let range = recentRange();
let sequence = 0;
let loading = false;
let snapshot = null;
let selection = null;
let visibleProjects = [];

function showStatus(message) {
  status.textContent = message;
  status.hidden = !message;
}

function draw() {
  if (!treemap.hidden) {
    renderTreemap(treemap, visibleProjects, selectScope);
  }
}

function filterProjects(projects) {
  if (!selection) {
    return projects;
  }
  const project = projects.find(({ name }) => name === selection.project);
  if (!project) {
    return [];
  }
  if (!selection.task) {
    return [project];
  }
  const task = project.tasks.find(({ id }) => id === selection.task.id);
  return task ? [{ ...project, tokens: task.tokens, tasks: [task] }] : [];
}

function updateUsage() {
  if (!snapshot) {
    return;
  }
  visibleProjects = filterProjects(snapshot.projects);
  treemap.hidden = visibleProjects.length === 0;
  let message = '';
  if (!snapshot.available) {
    message = 'Chưa có dữ liệu token từ agent ledger.';
  } else if (treemap.hidden) {
    message = selection ? 'Bộ lọc này không có token trong khoảng ngày đang chọn.' : 'Không có token được ghi nhận trong khoảng ngày này.';
  }
  showStatus(message);
  draw();
}

function selectScope(project, task = null) {
  selection = project === null ? null : { project, task };
  void showHandoff(task);
  scope.hidden = !selection;
  activeProject.textContent = project ?? '';
  if (project !== null && !task) {
    activeProject.setAttribute('aria-current', 'true');
  } else {
    activeProject.removeAttribute('aria-current');
  }
  activeTask.textContent = task?.title ?? '';
  activeTask.hidden = taskDivider.hidden = handoffLink.hidden = !task;
  updateUsage();
  if (selection) {
    (task ? activeProject : allProjects).focus();
  } else {
    (treemap.querySelector('button') ?? document.querySelector('#filters button')).focus();
  }
}

allProjects.addEventListener('click', () => selectScope(null));
activeProject.addEventListener('click', () => selectScope(selection.project));

async function refresh({ changed = false } = {}) {
  if (loading && !changed) {
    return;
  }
  const request = ++sequence;
  loading = true;
  if (changed) {
    snapshot = null;
    treemap.hidden = true;
    showStatus('Đang tải dữ liệu…');
  }
  try {
    const reply = await host.plugin.request('telemetry.usage', range);
    if (request !== sequence) {
      return;
    }
    snapshot = reply.output ?? reply;
    updateUsage();
  } catch (error) {
    if (request === sequence) {
      showStatus(`Không tải được dữ liệu token. ${error.message}`);
    }
  } finally {
    if (request === sequence) {
      loading = false;
    }
  }
}

mountDateRange(document.querySelector('#filters'), range, (selected) => {
  range = selected;
  void refresh({ changed: true });
});
new ResizeObserver(draw).observe(treemap);
const refreshLive = mountLiveRuns(document.querySelector('#live-runs'), async (name, input) => {
  if (!host) {
    throw new Error('Orca chưa kết nối.');
  }
  const reply = await host.plugin.request(name, input);
  return reply?.output ?? reply;
});
const tabs = [...document.querySelectorAll('.monitor-tabs [role="tab"]')];
let activeTab = tabs[0];

function refreshVisible() {
  if (!document.hidden) {
    void (activeTab.id === 'live-tab' ? refreshLive() : refresh());
  }
}

function showTab(next) {
  if (next === activeTab) {
    return;
  }
  activeTab = next;
  for (const tab of tabs) {
    const active = tab === activeTab;
    tab.ariaSelected = String(active);
    tab.tabIndex = active ? 0 : -1;
    document.getElementById(tab.getAttribute('aria-controls')).hidden = !active;
  }
  refreshVisible();
}

for (const [index, tab] of tabs.entries()) {
  tab.addEventListener('click', () => showTab(tab));
  tab.addEventListener('keydown', (event) => {
    const nextIndex = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: tabs.length - 1 }[event.key];
    if (nextIndex === undefined) {
      return;
    }
    event.preventDefault();
    const next = tabs[(nextIndex + tabs.length) % tabs.length];
    next.focus();
    showTab(next);
  });
}

host?.plugin.on('telemetry.changed', refreshVisible);
document.addEventListener('visibilitychange', refreshVisible);
window.setInterval(() => {
  if (activeTab.id === 'usage-tab') {
    refreshVisible();
  }
}, 30_000);
window.setInterval(() => {
  if (activeTab.id === 'live-tab') {
    refreshVisible();
  }
}, 10_000);
refreshVisible();
