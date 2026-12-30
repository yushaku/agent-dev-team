const ARIA_LABEL = 'aria-label';
const ACTIVE_DAY = '[tabindex="0"]';
const dayName = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'full' });
const monthName = new Intl.DateTimeFormat('vi-VN', { month: 'long', year: 'numeric' });
const shortDate = new Intl.DateTimeFormat('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
const pad = (value) => String(value).padStart(2, '0');
const key = (day) => `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;
const fromKey = (value) => new Date(`${value}T00:00:00`);
const shifted = (day, offset) => new Date(day.getFullYear(), day.getMonth(), day.getDate() + offset);
const monthOf = (day, offset = 0) => new Date(day.getFullYear(), day.getMonth() + offset, 1);

export function recentRange() {
  const today = new Date();
  return { start: key(shifted(today, -6)), end: key(today) };
}

const template = document.createElement('template');
template.innerHTML = `
  <button type="button" class="range" aria-haspopup="dialog">
    <span class="calendar-icon" aria-hidden="true"></span>
    <span data-range-label></span>
    <span class="chevron" aria-hidden="true"></span>
  </button>
  <dialog class="range-calendar" aria-label="Chọn khoảng ngày">
    <h2>Chọn khoảng ngày</h2>
    <div class="month-nav">
      <button type="button" data-previous aria-label="Tháng trước">‹</button>
      <strong data-month aria-live="polite"></strong>
      <button type="button" data-next aria-label="Tháng sau">›</button>
    </div>
    <div class="weekdays" aria-hidden="true"><span>T2</span><span>T3</span><span>T4</span><span>T5</span><span>T6</span><span>T7</span><span>CN</span></div>
    <div class="day-grid" role="group"></div>
    <p class="calendar-hint" aria-live="polite"></p>
  </dialog>`;

export function mountDateRange(container, initial, onChange) {
  const content = template.content.cloneNode(true);
  const field = content.querySelector('.range');
  const label = content.querySelector('[data-range-label]');
  const dialog = content.querySelector('.range-calendar');
  const grid = content.querySelector('.day-grid');
  const hint = content.querySelector('.calendar-hint');
  const monthLabel = content.querySelector('[data-month]');
  const previous = content.querySelector('[data-previous]');
  const next = content.querySelector('[data-next]');
  container.append(content);
  let range = initial;
  let pending = '';
  let month = monthOf(fromKey(initial.end));

  function updateField() {
    label.textContent = `${shortDate.format(fromKey(range.start))} – ${shortDate.format(fromKey(range.end))}`;
    field.setAttribute(ARIA_LABEL, `Khoảng ngày ${label.textContent}`);
  }

  function draw(focus = '') {
    const today = key(new Date());
    const start = pending || range.start;
    const end = pending || range.end;
    monthLabel.textContent = monthName.format(month);
    grid.setAttribute(ARIA_LABEL, monthLabel.textContent);
    next.disabled = key(monthOf(month, 1)) > today;
    hint.textContent = pending ? `Bắt đầu ${shortDate.format(fromKey(pending))}. Chọn ngày còn lại.` : 'Chọn ngày bắt đầu.';
    const buttons = [];
    for (let i = 0; i < (month.getDay() + 6) % 7; i++) {
      buttons.push(document.createElement('span'));
    }
    const count = shifted(monthOf(month, 1), -1).getDate();
    const active = focus || (end.slice(0, 7) === key(month).slice(0, 7) ? end : key(month));
    for (let i = 1; i <= count; i++) {
      const day = shifted(month, i - 1);
      const value = key(day);
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = String(i);
      button.dataset.date = value;
      button.disabled = value > today;
      button.tabIndex = value === active ? 0 : -1;
      button.setAttribute(ARIA_LABEL, dayName.format(day));
      button.setAttribute('aria-pressed', String(value === start || value === end));
      if (value === today) {
        button.setAttribute('aria-current', 'date');
      }
      button.classList.toggle('in-range', start < value && value < end);
      buttons.push(button);
    }
    grid.replaceChildren(...buttons);
    if (focus) {
      grid.querySelector(ACTIVE_DAY)?.focus();
    }
  }

  field.addEventListener('click', () => {
    pending = '';
    month = monthOf(fromKey(range.end));
    draw();
    dialog.showModal();
    grid.querySelector(ACTIVE_DAY)?.focus();
  });
  dialog.addEventListener('close', () => field.focus());
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) {
      dialog.close();
    }
  });
  for (const [button, offset] of [
    [previous, -1],
    [next, 1],
  ]) {
    button.addEventListener('click', () => {
      month = monthOf(month, offset);
      draw();
      if (button.disabled) {
        grid.querySelector(ACTIVE_DAY)?.focus();
      }
    });
  }
  grid.addEventListener('click', (event) => {
    const value = event.target.dataset.date;
    if (!value) {
      return;
    }
    if (!pending) {
      pending = value;
      draw(value);
      return;
    }
    const [start, end] = [pending, value].sort();
    range = { start, end };
    updateField();
    dialog.close();
    onChange(range);
  });
  grid.addEventListener('keydown', (event) => {
    const offset = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
    const value = event.target.dataset.date;
    if (offset === undefined || !value) {
      return;
    }
    event.preventDefault();
    const target = shifted(fromKey(value), offset);
    if (key(target) <= key(new Date())) {
      month = monthOf(target);
      draw(key(target));
    }
  });
  updateField();
}
