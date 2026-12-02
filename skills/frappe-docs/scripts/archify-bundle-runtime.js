(() => {
  let viewer;
  document.addEventListener('click', event => {
    const link = event.target.closest('a[href]');
    if (!link || event.defaultPrevented || event.button !== 0) return;
    const target = new URL(link.href, document.baseURI);
    if (target.searchParams.get('present') !== '1') return;
    const frame = [...document.querySelectorAll('iframe[data-archify-source]')].find(frame => {
      const source = new URL(frame.dataset.archifySource, document.baseURI);
      return source.origin === target.origin && source.pathname === target.pathname;
    });
    if (!frame) return;
    event.preventDefault();
    if (!viewer) {
      const style = document.createElement('style');
      style.textContent = `
        #archify-viewer { position: fixed; inset: 0; margin: 0; padding: 0;
          width: 100vw; max-width: none; height: 100dvh; max-height: none;
          border: 0; background: var(--base, #303446); color: var(--text, #c6d0f5); }
        #archify-viewer[open] { display: flex; flex-direction: column; }
        #archify-viewer button { align-self: flex-end; margin: 8px; padding: 8px 16px;
          font: inherit; color: inherit; background: var(--surface0, #414559);
          border: 0; border-radius: var(--r-2, 8px); cursor: pointer; }
        #archify-viewer iframe { flex: 1; min-height: 0; width: 100%; border: 0; }
      `;
      document.head.append(style);
      viewer = document.createElement('dialog');
      viewer.id = 'archify-viewer';
      const close = document.createElement('button');
      close.type = 'button';
      close.addEventListener('click', () => viewer.close());
      viewer.append(close);
      viewer.addEventListener('close', () => viewer.querySelector('iframe')?.remove());
      document.body.append(viewer);
    }
    const language = document.documentElement.lang.split('-')[0];
    viewer.querySelector('button').textContent = ({vi: 'Đóng', ja: '閉じる'})[language] || 'Close';
    viewer.setAttribute('aria-label', frame.title);
    const content = new DOMParser().parseFromString(frame.srcdoc, 'text/html');
    content.documentElement.removeAttribute('data-embed');
    content.documentElement.setAttribute('data-present', 'true');
    const fullscreen = document.createElement('iframe');
    fullscreen.title = frame.title;
    fullscreen.srcdoc = '<!doctype html>\n' + content.documentElement.outerHTML;
    viewer.querySelector('iframe')?.remove();
    viewer.append(fullscreen);
    viewer.showModal();
  });
})();
