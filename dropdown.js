// Reusable custom dropdown (listbox pattern). Used by the catalogue Sort By control;
// intended for future Category / Brand dropdowns.
//
//   Single select:  ETRDropdown.create(container, { prefix, options: [{ value, label }], value, onChange });
//   Multi select:   ETRDropdown.create(container, { label, multiple: true, align: 'start', options, values: [], onChange });
//                   onChange receives the toggled value; the panel stays open.
//   .update({ prefix, label, options, value, values })   // e.g. after a language or filter change
(() => {
    'use strict';

    let uid = 0;
    const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

    const create = (root, config) => {
        const id = `etr-dropdown-${++uid}`;
        const { multiple = false, align = 'end' } = config;
        let { prefix = '', label = '', options = [], value = options[0]?.value, values = [], onChange = () => {} } = config;
        let activeIndex = -1;

        root.classList.add('dropdown');
        if (align === 'start') root.classList.add('align-start');
        if (multiple) root.classList.add('is-multiple');
        root.innerHTML = `<button type="button" class="dropdown-trigger fr jsb" aria-haspopup="listbox" aria-expanded="false" aria-controls="${id}"><span class="dropdown-value"></span><svg class="dropdown-chevron" viewBox="0 0 5 8" fill="currentColor" aria-hidden="true"><use href="#chevron-right"></use></svg></button><ul class="dropdown-panel fc" id="${id}" role="listbox" tabindex="-1"${multiple ? ' aria-multiselectable="true"' : ''}></ul>`;
        const trigger = root.querySelector('.dropdown-trigger'), panel = root.querySelector('.dropdown-panel');
        const items = () => [...panel.querySelectorAll('[role="option"]')];
        const isOpen = () => root.classList.contains('open');

        const isSelected = option => (multiple ? values.includes(option.value) : option.value === value);
        const paint = () => {
            if (multiple) {
                trigger.querySelector('.dropdown-value').textContent = label;
                trigger.setAttribute('aria-label', label);
                panel.setAttribute('aria-label', label);
            } else {
                const selected = options.find(option => option.value === value) || options[0];
                trigger.querySelector('.dropdown-value').innerHTML = `${prefix ? `<span class="dropdown-prefix">${escape(prefix)}</span> ` : ''}${escape(selected?.label)}`;
                trigger.setAttribute('aria-label', `${prefix} ${selected?.label || ''}`.trim());
                panel.setAttribute('aria-label', prefix.replace(/:\s*$/, ''));
            }
            root.classList.toggle('has-value', multiple && options.some(isSelected));
            const check = '<svg viewBox="0 0 7 6" fill="currentColor" aria-hidden="true"><use href="#check"></use></svg>';
            // Multi select: checkbox on the left (shared drawer checkbox). Single select: text only.
            panel.innerHTML = options.map((option, index) => `<li role="option" id="${id}-${index}" class="dropdown-option fr g10" data-value="${escape(option.value)}" aria-selected="${isSelected(option)}">${multiple ? `<span class="fr checkbox">${check}</span>` : ''}<span class="dropdown-label">${escape(option.label)}</span></li>`).join('');
            if (isOpen() && activeIndex >= 0 && options.length) highlight(Math.min(activeIndex, options.length - 1));
        };

        const highlight = index => {
            const list = items(); if (!list.length) return;
            activeIndex = (index + list.length) % list.length;
            list.forEach((item, i) => item.classList.toggle('is-active', i === activeIndex));
            panel.setAttribute('aria-activedescendant', list[activeIndex].id);
            list[activeIndex].scrollIntoView({ block: 'nearest' });
        };

        // Keep the panel inside the viewport: use the preferred edge, flipping if it would clip.
        const position = () => {
            root.classList.toggle('align-start', align === 'start');
            const rect = panel.getBoundingClientRect();
            if (align === 'end' && rect.left < 8) root.classList.add('align-start');
            if (align === 'start' && rect.right > document.documentElement.clientWidth - 8) root.classList.remove('align-start');
        };

        const open = () => {
            if (isOpen()) return;
            root.classList.add('open'); trigger.setAttribute('aria-expanded', 'true');
            position();
            highlight(Math.max(0, options.findIndex(isSelected)));
            panel.focus({ preventScroll: true });
        };
        const close = (focusTrigger = true) => {
            if (!isOpen()) return;
            root.classList.remove('open'); trigger.setAttribute('aria-expanded', 'false');
            panel.removeAttribute('aria-activedescendant'); activeIndex = -1;
            if (focusTrigger) trigger.focus({ preventScroll: true });
        };
        const choose = index => {
            const option = options[index];
            if (multiple) { if (option) onChange(option.value); return; }
            close();
            if (!option || option.value === value) return;
            value = option.value; paint(); onChange(value);
        };

        trigger.addEventListener('click', () => (isOpen() ? close() : open()));
        trigger.addEventListener('keydown', event => {
            if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(event.key)) { event.preventDefault(); open(); if (event.key === 'ArrowUp') highlight(options.length - 1); }
        });
        panel.addEventListener('keydown', event => {
            const keys = {
                ArrowDown: () => highlight(activeIndex + 1), ArrowUp: () => highlight(activeIndex - 1),
                Home: () => highlight(0), End: () => highlight(options.length - 1),
                Enter: () => choose(activeIndex), ' ': () => choose(activeIndex),
                Escape: () => close(), Tab: () => close(false)
            };
            if (!keys[event.key]) return;
            if (event.key !== 'Tab') event.preventDefault();
            if (event.key === 'Escape') event.stopPropagation();
            keys[event.key]();
        });
        panel.addEventListener('mousemove', event => { const item = event.target.closest('[role="option"]'); if (item) highlight(items().indexOf(item)); });
        panel.addEventListener('click', event => { const item = event.target.closest('[role="option"]'); if (item) choose(items().indexOf(item)); });
        document.addEventListener('pointerdown', event => { if (!root.contains(event.target)) close(false); });
        window.addEventListener('resize', () => close(false));

        paint();
        return {
            get value() { return value; },
            update(next = {}) { ({ prefix = prefix, label = label, options = options, value = value, values = values } = next); paint(); },
            close
        };
    };

    window.ETRDropdown = { create };
})();
