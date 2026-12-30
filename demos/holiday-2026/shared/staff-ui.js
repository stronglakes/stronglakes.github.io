// T548 / ADR-19: shared behavior for the Holiday staff pages (/holiday/photos/ and /holiday/door/).
(function () {
  'use strict';
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const MARGIN = 16, GAP = 8, CLOSE_MS = 200;

  // Places the menu over its button ('over') or next to it ('beside'), always growing from the button.
  // 'beside' keeps a destructive option away from a double press on the button that opened it.
  function position(trigger, menu, options) {
    const rect = trigger.getBoundingClientRect(), beside = options.place === 'beside';
    const width = Math.min(innerWidth - MARGIN * 2, options.width);
    menu.style.width = width + 'px';
    menu.style.maxHeight = innerHeight - MARGIN * 2 + 'px';
    const centered = options.align === 'center', rightHalf = rect.left + rect.width / 2 > innerWidth / 2;
    const left = centered ? rect.left + (rect.width - width) / 2 : (beside || rightHalf ? rect.right - width : rect.left);
    const x = Math.max(MARGIN, Math.min(innerWidth - width - MARGIN, left));
    let y;
    if (beside) {
      const below = innerHeight - rect.bottom - MARGIN, above = rect.top - MARGIN;
      const goesAbove = below < Math.min(menu.scrollHeight, 360) && above > below;
      menu.style.maxHeight = Math.max(60, Math.min(360, goesAbove ? above : below)) + 'px';
      y = goesAbove ? rect.top - menu.offsetHeight - GAP : rect.bottom + GAP;
    } else {
      const top = centered ? rect.bottom - menu.offsetHeight : rect.top;
      y = Math.max(MARGIN, Math.min(top, innerHeight - MARGIN - menu.offsetHeight));
    }
    menu.style.left = x + 'px'; menu.style.top = y + 'px';
    menu.style.transformOrigin = (rect.left + rect.width / 2 - x) + 'px ' + (rect.top + rect.height / 2 - y) + 'px';
    menu.style.setProperty('--ui-from-x', rect.width / width);
    menu.style.setProperty('--ui-from-y', rect.height / menu.offsetHeight);
    menu.style.transition = 'none'; void getComputedStyle(menu).transform; menu.style.transition = ''; // Start from the button's size, also the first time.
  }

  // options: width, place ('over' | 'beside'), align ('edge' | 'center'), initialFocus(), locked(), onClose().
  function createMenu(menu, options) {
    let trigger = null, hidden = null, timer = 0, top = 0;
    const items = function () { return Array.from(menu.querySelectorAll('button')).filter(function (item) { return !item.hidden && !item.disabled; }); };
    const locked = function () { return !!options.locked && options.locked(); };
    function reveal() { clearTimeout(timer); if (hidden) hidden.classList.remove('is-menu-hidden'); hidden = null; }
    function open(button) {
      if (trigger) close(false);
      reveal(); trigger = button;
      menu.inert = false; menu.setAttribute('aria-hidden', 'false');
      position(button, menu, options);
      top = button.getBoundingClientRect().top;
      if (options.place !== 'beside') { hidden = button; button.classList.add('is-menu-hidden'); }
      menu.classList.add('is-open'); button.setAttribute('aria-expanded', 'true');
      const first = options.initialFocus ? options.initialFocus() : items()[0];
      if (first) first.focus({ preventScroll: true });
    }
    function close(restoreFocus) {
      if (!trigger) return;
      const button = trigger; trigger = null;
      menu.classList.remove('is-open'); menu.inert = true;
      menu.setAttribute('aria-hidden', 'true'); button.setAttribute('aria-expanded', 'false');
      const focus = function () { if (restoreFocus && button.isConnected && !trigger) button.focus({ preventScroll: true }); };
      if (hidden && !reducedMotion.matches) timer = setTimeout(function () { reveal(); focus(); }, CLOSE_MS);
      else { reveal(); focus(); }
      if (options.onClose) options.onClose();
    }
    menu.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' || event.key === 'Tab') { event.preventDefault(); event.stopPropagation(); if (!locked()) close(true); return; }
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
      event.preventDefault();
      const list = items(), index = list.indexOf(document.activeElement);
      if (list.length) list[(index + (event.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length].focus();
    });
    document.addEventListener('pointerdown', function (event) {
      if (trigger && !locked() && !trigger.contains(event.target) && !menu.contains(event.target)) close(false);
    });
    window.addEventListener('resize', function () { if (!locked()) close(false); });
    window.addEventListener('scroll', function (event) {
      if (!trigger || locked() || menu.contains(event.target)) return;
      if (Math.abs(trigger.getBoundingClientRect().top - top) > 4) close(false); // Its button moved away.
    }, true);
    return { open: open, close: close, isOpen: function () { return !!trigger; }, trigger: function () { return trigger; } };
  }

  // Floating buttons leave on scroll down and return on scroll up. keepVisible() pins the button.
  function hideOnScroll(button, keepVisible) {
    let last = Math.max(0, scrollY), direction = 0, distance = 0, frame = 0, resetting = false;
    function reset() {
      button.classList.remove('is-scroll-hidden');
      resetting = true; direction = 0; distance = 0;
      requestAnimationFrame(function () { requestAnimationFrame(function () { last = Math.max(0, scrollY); resetting = false; }); });
    }
    window.addEventListener('scroll', function () {
      if (frame) return;
      frame = requestAnimationFrame(function () {
        frame = 0;
        const max = Math.max(0, document.documentElement.scrollHeight - innerHeight);
        const current = Math.max(0, Math.min(max, scrollY)), delta = current - last;
        last = current;
        if (resetting || keepVisible() || current < 40 || !max) {
          button.classList.remove('is-scroll-hidden'); direction = 0; distance = 0; return;
        }
        const next = Math.sign(delta);
        if (!next) return;
        if (next !== direction) { direction = next; distance = 0; }
        distance += Math.abs(delta);
        if (distance > 10) { button.classList.toggle('is-scroll-hidden', next > 0); distance = 0; }
      });
    }, { passive: true });
    button.addEventListener('focus', reset);
    return reset;
  }

  window.StaffUI = { menu: createMenu, hideOnScroll: hideOnScroll };
})();
