const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });
const exact = new Intl.NumberFormat('vi-VN');

// Split along the longer side, keeping the areas proportional to the token totals.
function layout(items, bounds, place) {
  if (items.length === 0) {
    return;
  }
  if (items.length === 1) {
    place(items[0], bounds);
    return;
  }
  const total = items.reduce((sum, item) => sum + item.tokens, 0);
  let split = 1;
  let weight = items[0].tokens;
  while (split < items.length - 1 && weight + items[split].tokens / 2 < total / 2) {
    weight += items[split++].tokens;
  }
  const { x, y, width, height } = bounds;
  const ratio = weight / total;
  if (width >= height) {
    const cut = width * ratio;
    layout(items.slice(0, split), { x, y, width: cut, height }, place);
    layout(items.slice(split), { x: x + cut, y, width: width - cut, height }, place);
  } else {
    const cut = height * ratio;
    layout(items.slice(0, split), { x, y, width, height: cut }, place);
    layout(items.slice(split), { x, y: y + cut, width, height: height - cut }, place);
  }
}

function position(element, { x, y, width, height }) {
  Object.assign(element.style, { left: `${x}px`, top: `${y}px`, width: `${width}px`, height: `${height}px` });
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) {
    node.textContent = text;
  }
  return node;
}

function tile(task, bounds, onSelect) {
  const node = element('button', 'tile');
  node.type = 'button';
  node.addEventListener('click', onSelect);
  node.title = `${task.title}\n${exact.format(task.tokens)} token · ${exact.format(task.sessions)} phiên`;
  node.ariaLabel = node.title;
  position(node, bounds);
  const copy = element('span', 'tile-copy');
  const tokens = element('span', 'tile-tokens', compact.format(task.tokens));
  tokens.append(element('span', 'tile-sessions', ` token · ${task.sessions} phiên`));
  copy.append(element('strong', 'tile-title', task.title), tokens);
  node.append(copy);
  return node;
}

export function renderTreemap(container, projects, onSelect) {
  const { width, height } = container.getBoundingClientRect();
  if (width < 1 || height < 1) {
    return;
  }
  const fragment = document.createDocumentFragment();
  layout(projects, { x: 0, y: 0, width, height }, (project, bounds) => {
    const node = element('section', 'project');
    const bodyWidth = Math.max(0, bounds.width - 4);
    const bodyHeight = Math.max(0, bounds.height - 4);
    position(node, { ...bounds, width: bodyWidth, height: bodyHeight });
    node.title = `${project.name} · ${exact.format(project.tokens)} token`;
    node.ariaLabel = node.title;
    const header = bodyWidth >= 52 && bodyHeight >= 44 ? 26 : 0;
    if (header) {
      const heading = element('h2', 'project-heading');
      const button = element('button', 'project-button');
      button.type = 'button';
      button.ariaLabel = node.title;
      button.addEventListener('click', () => onSelect(project.name));
      button.append(element('span', 'project-name', project.name), element('span', 'project-tokens', `· ${compact.format(project.tokens)}`));
      heading.append(button);
      node.append(heading);
    }
    layout(project.tasks, { x: 1, y: header, width: Math.max(0, bodyWidth - 2), height: bodyHeight - header }, (task, rect) => {
      node.append(tile(task, rect, () => onSelect(project.name, task)));
    });
    fragment.append(node);
  });
  container.replaceChildren(fragment);
}
