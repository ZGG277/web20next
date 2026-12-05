import { createWebsitePicker } from './website-picker';
const root = document.querySelector<HTMLElement>('[data-connection-graph]');
if (root) {
  const svg = root.querySelector<SVGSVGElement>('.connection-graph')!;
  const nodes = [...root.querySelectorAll<SVGGElement>('[data-graph-node]')];
  const edges = [...root.querySelectorAll<SVGPathElement>('[data-source]')];
  const profiles = [...root.querySelectorAll<HTMLElement>('[data-graph-profile]')];
  const allLinks = root.querySelector<HTMLButtonElement>('[data-graph-all-links]');
  const width = Number(svg.dataset.width), height = Number(svg.dataset.height);
  let selected = '', zoom = 1, cx = width / 2, cy = height / 2;
  const render = () => {
    const w = svg.clientWidth / zoom, h = svg.clientHeight / zoom;
    cx = Math.max(0, Math.min(width, cx)); cy = Math.max(0, Math.min(height, cy));
    svg.setAttribute('viewBox', `${cx - w / 2} ${cy - h / 2} ${w} ${h}`);
  };
  const fit = (wholeMap = false) => {
    zoom = Math.min(svg.clientWidth / width, svg.clientHeight / height);
    if (!wholeMap) zoom = Math.max(.8, zoom);
    cx = width / 2; cy = height / 2; render();
  };
  const setMode = (mode: 'overview' | 'focused' | 'all') => {
    root.dataset.graphMode = mode;
    if (allLinks) {
      allLinks.hidden = mode === 'focused';
      allLinks.setAttribute('aria-pressed', String(mode === 'all'));
    }
  };
  allLinks?.addEventListener('click', () => setMode(root.dataset.graphMode === 'all' ? 'overview' : 'all'));
  const choose = (id: string, moveFocus = false) => {
    const node = nodes.find(node => node.dataset.graphNode === id);
    selected = node ? id : '';
    const neighbours = new Set([selected]);
    edges.forEach(edge => {
      const active = !!selected && (edge.dataset.source === selected || edge.dataset.target === selected);
      edge.classList.toggle('is-active', active);
      if (active) { neighbours.add(edge.dataset.source!); neighbours.add(edge.dataset.target!); }
    });
    nodes.forEach(item => {
      item.classList.toggle('is-muted', !!selected && !neighbours.has(item.dataset.graphNode!));
      item.querySelector('[data-node-id]')!.setAttribute('aria-pressed', String(item === node));
    });
    setMode(selected ? 'focused' : 'overview');
    picker.setValue(selected);
    profiles.forEach(profile => { profile.hidden = profile.dataset.graphProfile !== selected; });
    root.querySelector<HTMLElement>('[data-graph-intro]')!.hidden = !!selected;
    profiles.forEach(profile => { profile.querySelector<HTMLElement>('.graph-neighbours')!.scrollTop = 0; });
    const profile = profiles.find(profile => profile.dataset.graphProfile === selected);
    root.querySelector<HTMLElement>('[data-graph-status]')!.textContent = profile?.querySelector('h2')?.textContent ?? '';
    if (node) {
      // Keep labels readable on small screens; the selector provides access to every node.
      if (svg.clientWidth < 600) { zoom = Math.max(.85, zoom); cx = Number(node.dataset.x); cy = Number(node.dataset.y); render(); }
      if (moveFocus) profile?.querySelector('h2')?.focus({ preventScroll: true });
    }
    history.replaceState(null, '', selected ? `#${encodeURIComponent(selected)}` : location.pathname + location.search);
  };
  root.querySelectorAll<HTMLElement>('[data-graph-controls]').forEach(el => { el.hidden = false; });
  root.querySelectorAll<SVGGElement>('[data-node-id]').forEach(button => {
    button.setAttribute('tabindex', '0'); button.removeAttribute('aria-disabled');
    button.addEventListener('click', () => choose(button.dataset.nodeId!, true));
    button.addEventListener('keydown', event => {
      if (event.key === 'Enter') { event.preventDefault(); choose(button.dataset.nodeId!, true); }
      if (event.key === ' ') event.preventDefault();
    });
    button.addEventListener('keyup', event => {
      if (event.key === ' ') { event.preventDefault(); choose(button.dataset.nodeId!, true); }
    });
    const image = button.querySelector<SVGImageElement>('image');
    if (image) {
      const preload = new Image();
      preload.onload = () => button.classList.add('has-image');
      preload.onerror = () => button.classList.remove('has-image');
      preload.src = image.getAttribute('href')!;
    }
  });
  root.querySelectorAll<HTMLButtonElement>('[data-neighbour]').forEach(button => button.addEventListener('click', () => choose(button.dataset.neighbour!, true)));
  const picker = createWebsitePicker(root.querySelector<HTMLElement>('[data-website-picker]')!, id => { choose(id); if (!id) fit(); });
  root.querySelector('[data-graph-random]')!.addEventListener('click', () => {
    const candidates = nodes.filter(node => node.dataset.graphNode !== selected);
    if (candidates.length) choose(candidates[Math.floor(Math.random() * candidates.length)].dataset.graphNode!, true);
  });
  root.querySelector('[data-graph-default-scale]')!.addEventListener('click', () => {
    zoom = Math.max(.8, Math.min(svg.clientWidth / width, svg.clientHeight / height));
    render();
  });
  root.querySelector('[data-graph-reset]')!.addEventListener('click', () => { choose(''); fit(true); });
  root.querySelectorAll<HTMLButtonElement>('[data-zoom]').forEach(button => button.addEventListener('click', () => {
    zoom = Math.max(.25, Math.min(2.5, zoom * (button.dataset.zoom === 'in' ? 1.25 : .8))); render();
  }));
  let drag: { id: number; x: number; y: number; cx: number; cy: number } | null = null;
  svg.addEventListener('pointerdown', event => {
    if (event.button !== 0 || (event.target as Element).closest('[data-node-id]')) return;
    // Native vertical scrolling remains available to touch users; horizontal drag pans the map.
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, cx, cy };
    svg.setPointerCapture(event.pointerId); svg.classList.add('is-panning');
  });
  svg.addEventListener('pointermove', event => {
    if (!drag || event.pointerId !== drag.id) return;
    cx = drag.cx - (event.clientX - drag.x) / zoom;
    if (event.pointerType !== 'touch') cy = drag.cy - (event.clientY - drag.y) / zoom;
    render();
  });
  const endDrag = () => { drag = null; svg.classList.remove('is-panning'); };
  svg.addEventListener('pointerup', endDrag); svg.addEventListener('pointercancel', endDrag); svg.addEventListener('lostpointercapture', endDrag);
  // Tabbing to any offscreen node brings it into view without selecting it.
  nodes.forEach(node => node.addEventListener('focusin', () => {
    if (!node.querySelector('[data-node-id]')!.matches(':focus-visible')) return;
    cx = Number(node.dataset.x); cy = Number(node.dataset.y); zoom = Math.max(.85, zoom); render();
  }));
  new ResizeObserver(() => { if (!selected) fit(); else render(); }).observe(svg);
  fit();
  const restore = () => { const id = decodeURIComponent(location.hash.slice(1)); choose(id); };
  try { restore(); } catch { choose(''); }
  window.addEventListener('hashchange', () => { try { restore(); } catch { choose(''); } });
}
