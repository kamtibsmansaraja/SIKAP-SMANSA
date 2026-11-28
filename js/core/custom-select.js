document.addEventListener('DOMContentLoaded', () => {
  function createCustomSelect(select) {
    if (select.dataset.customized === 'true') return;
    select.style.display = 'none';
    select.dataset.customized = 'true';

    const wrapper = document.createElement('div');
    wrapper.className = 'custom-select-wrapper';

    const cs = document.createElement('div');
    cs.className = 'custom-select';
    cs.tabIndex = 0;

    const display = document.createElement('div');
    display.className = 'cs-display';
    display.setAttribute('role', 'button');

    const valueSpan = document.createElement('span');
    valueSpan.className = 'cs-value';

    const chevron = document.createElement('span');
    chevron.className = 'cs-chevron';
    chevron.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M6 9L12 15L18 9" stroke="%23999" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

    display.appendChild(valueSpan);
    display.appendChild(chevron);

    const optionsList = document.createElement('div');
    optionsList.className = 'cs-options';
    optionsList.setAttribute('role', 'listbox');

    // Build options (and provide a rebuild helper for dynamic updates)
    function rebuildOptions() {
      optionsList.innerHTML = '';
      Array.from(select.options).forEach((opt, idx) => {
        const item = document.createElement('div');
        item.className = 'cs-option';
        if (opt.value) item.classList.add(`cs-option-${opt.value}`);
        item.textContent = opt.textContent;
        item.dataset.value = opt.value;
        item.dataset.index = idx;
        if (opt.disabled) item.setAttribute('aria-disabled', 'true');
        optionsList.appendChild(item);

        item.addEventListener('click', (e) => {
          if (opt.disabled) return;
          select.selectedIndex = idx;
          select.dispatchEvent(new Event('change', { bubbles: true }));
          valueSpan.textContent = opt.textContent;
          closeOptions();
        });
      });
    }

    cs._rebuildOptions = rebuildOptions;

    // initial build
    rebuildOptions();
    // hide initially
    optionsList.style.display = 'none';

    // Set initial display
    const selected = select.selectedIndex >= 0 ? select.options[select.selectedIndex] : null;
    if (selected && selected.value !== '') {
      valueSpan.textContent = selected.textContent;
      valueSpan.classList.remove('cs-placeholder');
    } else {
      // find placeholder (empty value) or use first
      const placeholder = Array.from(select.options).find(o => o.value === '' ) || select.options[0];
      valueSpan.textContent = placeholder ? placeholder.textContent : '';
      valueSpan.classList.add('cs-placeholder');
    }

    function openOptions() {
      cs.classList.add('open');
      optionsList.style.position = '';
      optionsList.style.left = '';
      optionsList.style.right = '';
      optionsList.style.top = '';
      optionsList.style.width = '';
      optionsList.style.maxHeight = '';
      optionsList.style.display = 'block';
      // focus first non-disabled option
      const first = optionsList.querySelector('.cs-option:not([aria-disabled])');
      if (first) first.classList.add('active');
    }
    function closeOptions() {
      cs.classList.remove('open');
      optionsList.style.display = 'none';
      const active = optionsList.querySelector('.cs-option.active');
      if (active) active.classList.remove('active');
    }

    display.addEventListener('click', (e) => {
      if (cs.classList.contains('open')) closeOptions(); else openOptions();
    });

    cs.addEventListener('keydown', (e) => {
      const open = cs.classList.contains('open');
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        if (open) {
          const active = optionsList.querySelector('.cs-option.active');
          if (active) active.click();
        } else {
          openOptions();
        }
      } else if (e.key === 'Escape') {
        closeOptions();
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (!open) { openOptions(); return; }
        const items = Array.from(optionsList.querySelectorAll('.cs-option'));
        let idx = items.findIndex(i => i.classList.contains('active'));
        if (idx === -1) idx = 0;
        items[idx].classList.remove('active');
        if (e.key === 'ArrowDown') idx = Math.min(items.length - 1, idx + 1);
        else idx = Math.max(0, idx - 1);
        items[idx].classList.add('active');
        items[idx].scrollIntoView({ block: 'nearest' });
      }
    });

    // Sync changes from native select (if changed programmatically)
    select.addEventListener('change', () => {
      const s = select.options[select.selectedIndex];
      if (s) {
        valueSpan.textContent = s.textContent;
        valueSpan.classList.toggle('cs-placeholder', s.value === '');
      }
    });

    // Polling fallback: some scripts set select.value/selectedIndex without firing events.
    // Keep displayed value in sync by checking periodically.
    let lastIndex = select.selectedIndex;
    cs._syncInterval = setInterval(() => {
      if (!document.body.contains(select)) {
        clearInterval(cs._syncInterval);
        return;
      }
      if (select.selectedIndex !== lastIndex) {
        lastIndex = select.selectedIndex;
        const s = select.options[select.selectedIndex];
        if (s) {
          valueSpan.textContent = s.textContent;
          valueSpan.classList.toggle('cs-placeholder', s.value === '');
        }
      }
    }, 250);

    // Observe option changes (added/removed/text changes) so UI updates when scripts modify <select>
    try {
      const observer = new MutationObserver((mutations) => {
        let shouldRebuild = false;
        for (const m of mutations) {
          if (m.type === 'childList' || m.type === 'subtree' || m.type === 'characterData' || m.type === 'attributes') {
            shouldRebuild = true;
            break;
          }
        }
        if (shouldRebuild) {
          const prevSelected = select.selectedIndex;
          rebuildOptions();
          // update displayed value after rebuild
          const s = select.options[select.selectedIndex];
          if (s) {
            valueSpan.textContent = s.textContent;
            valueSpan.classList.toggle('cs-placeholder', s.value === '');
          }
          // preserve lastIndex for polling
          lastIndex = select.selectedIndex;
        }
      });
      observer.observe(select, { childList: true, subtree: true, characterData: true, attributes: true });
      cs._observer = observer;
    } catch (e) {
      // If MutationObserver unsupported, rely on polling only
    }

    // Close on outside click
    document.addEventListener('click', (e) => {
      if (!wrapper.contains(e.target)) closeOptions();
    });

    cs.appendChild(display);
    cs.appendChild(optionsList);
    wrapper.appendChild(cs);
    select.parentNode.insertBefore(wrapper, select);
    wrapper.appendChild(select);
  }

  // Initialize all selects
  const getCustomizableSelects = () => document.querySelectorAll('select.form-control');
  getCustomizableSelects().forEach(createCustomSelect);
  // Expose initializer so dynamically-inserted <select> can be initialized later
  window.initCustomSelects = function() {
    getCustomizableSelects().forEach(createCustomSelect);
  };
});
