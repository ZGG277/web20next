/** Select-only combobox. Focus stays on the trigger while arrows explore options. */
export function createWebsitePicker(root: HTMLElement, onChange: (value: string) => void) {
  const trigger = root.querySelector<HTMLButtonElement>('[role=combobox]')!;
  const list = root.querySelector<HTMLElement>('[role=listbox]')!;
  const options = [...list.querySelectorAll<HTMLElement>('[role=option]')];
  const label = trigger.querySelector<HTMLElement>('#graph-website-value')!;
  let selected = 0, active = 0, open = false, typed = '', lastTyped = 0;
  const reveal = () => {
    const option = options[active];
    const top = option.offsetTop, bottom = top + option.offsetHeight;
    if (top < list.scrollTop) list.scrollTop = top;
    else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight;
  };
  const highlight = (index: number) => {
    active = Math.max(0, Math.min(options.length - 1, index));
    options.forEach((option, i) => option.classList.toggle('is-active', i === active));
    trigger.setAttribute('aria-activedescendant', options[active].id);
    reveal();
  };
  const close = () => {
    open = false; list.hidden = true; trigger.setAttribute('aria-expanded', 'false');
    trigger.removeAttribute('aria-activedescendant'); typed = '';
  };
  const show = () => {
    open = true; list.hidden = false; trigger.setAttribute('aria-expanded', 'true');
    highlight(selected);
  };
  const setValue = (value: string) => {
    selected = Math.max(0, options.findIndex(option => option.dataset.value === value));
    label.textContent = options[selected].dataset.label!;
    trigger.dataset.value = options[selected].dataset.value!;
    options.forEach((option, i) => option.setAttribute('aria-selected', String(i === selected)));
    if (open) highlight(selected);
  };
  const commit = () => { const value = options[active].dataset.value!; close(); setValue(value); onChange(value); };
  trigger.addEventListener('click', () => { if (open) close(); else show(); });
  trigger.addEventListener('keydown', event => {
    if (event.isComposing || event.ctrlKey || event.metaKey) return;
    if (event.key === 'Tab') { if (open) commit(); return; }
    if (event.key === 'Escape') { if (open) { event.preventDefault(); close(); } return; }
    if (['Enter', ' '].includes(event.key)) { event.preventDefault(); if (open) commit(); else show(); return; }
    if (['ArrowDown', 'ArrowUp', 'Home', 'End', 'PageDown', 'PageUp'].includes(event.key)) {
      event.preventDefault();
      if (open && event.altKey && event.key === 'ArrowUp') { commit(); return; }
      const wasOpen = open; if (!open) show();
      if (event.key === 'Home') highlight(0);
      else if (event.key === 'End') highlight(options.length - 1);
      else if (event.key === 'PageDown') highlight(active + 10);
      else if (event.key === 'PageUp') highlight(active - 10);
      else if (wasOpen && !event.altKey) highlight(active + (event.key === 'ArrowDown' ? 1 : -1));
      else if (event.key === 'ArrowUp') highlight(0);
      return;
    }
    if (event.key.length === 1 && !event.altKey) {
      event.preventDefault(); if (!open) show();
      const now = performance.now(); typed = now - lastTyped < 700 ? typed + event.key : event.key; lastTyped = now;
      const repeating = [...typed].every(char => char === typed[0]);
      const query = (repeating ? typed[0] : typed).toLocaleLowerCase();
      const start = repeating ? active + 1 : active;
      for (let i = 0; i < options.length; i++) {
        const index = (start + i) % options.length;
        if (options[index].dataset.label!.toLocaleLowerCase().startsWith(query)) { highlight(index); break; }
      }
    }
  });
  trigger.addEventListener('keyup', event => { if (event.key === ' ') event.preventDefault(); });
  options.forEach((option, index) => {
    option.addEventListener('pointerdown', event => { if (event.pointerType === 'mouse') event.preventDefault(); });
    option.addEventListener('click', () => { active = index; commit(); trigger.focus({ preventScroll: true }); });
  });
  document.addEventListener('pointerdown', event => { if (open && event.target instanceof Node && !root.contains(event.target)) close(); });
  document.addEventListener('focusin', event => {
    if (open && event.target instanceof Element && event.target !== document.body && !root.contains(event.target)) close();
  });
  setValue('');
  return { setValue };
}
