import { mountDateRange, recentRange } from './components/date-range.js';
import { mountLiveRuns } from './components/live-runs.js';
import { renderTreemap } from './components/treemap.js';

const treemap = document.querySelector('#treemap');
const status = document.querySelector('#status');
const scope = document.querySelector('#scope');
const allProjects = document.querySelector('#all-projects');
const activeProject = document.querySelector('#active-project');
const activeTask = document.querySelector('#active-task');
const taskDivider = document.querySelector('#task-divider');
const host = window.orca;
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
  scope.hidden = !selection;
  activeProject.textContent = project ?? '';
  if (project !== null && !task) {
    activeProject.setAttribute('aria-current', 'true');
  } else {
    activeProject.removeAttribute('aria-current');
  }
  activeTask.textContent = task?.title ?? '';
  activeTask.hidden = taskDivider.hidden = !task;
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
host?.plugin.on('telemetry.changed', () => {
  if (!document.hidden) {
    void refresh();
    void refreshLive();
  }
});
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) {
    void refresh();
    void refreshLive();
  }
});
window.setInterval(() => {
  if (!document.hidden) {
    void refresh();
  }
}, 30_000);
window.setInterval(() => {
  if (!document.hidden) {
    void refreshLive();
  }
}, 10_000);
void refreshLive();
void refresh();
