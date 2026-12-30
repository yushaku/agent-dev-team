import { mountDateRange, recentRange } from './components/date-range.js';
import { renderTreemap } from './components/treemap.js';

const treemap = document.querySelector('#treemap');
const status = document.querySelector('#status');
const host = window.orca;
let range = recentRange();
let sequence = 0;
let loading = false;
let projects = [];

function showStatus(message) {
  status.textContent = message;
  status.hidden = !message;
}

function draw() {
  if (!treemap.hidden) {
    renderTreemap(treemap, projects);
  }
}

async function refresh({ changed = false } = {}) {
  if (loading && !changed) {
    return;
  }
  const request = ++sequence;
  loading = true;
  if (changed) {
    treemap.hidden = true;
    showStatus('Đang tải dữ liệu…');
  }
  try {
    const reply = await host.plugin.request('telemetry.usage', range);
    if (request !== sequence) {
      return;
    }
    const data = reply.output ?? reply;
    projects = data.projects;
    treemap.hidden = projects.length === 0;
    let message = '';
    if (!data.available) {
      message = 'Chưa có dữ liệu token từ agent ledger.';
    } else if (treemap.hidden) {
      message = 'Không có token được ghi nhận trong khoảng ngày này.';
    }
    showStatus(message);
    draw();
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
host?.plugin.on('telemetry.changed', () => {
  if (!document.hidden) {
    void refresh();
  }
});
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) {
    void refresh();
  }
});
window.setInterval(() => {
  if (!document.hidden) {
    void refresh();
  }
}, 30_000);
void refresh();
