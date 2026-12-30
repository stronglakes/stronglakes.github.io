/*
 * Live demos: each [data-hp-demo] supplies data-src, data-title and
 * data-name, an image and a fallback link. Moment buttons use data-phase,
 * data-image and data-caption; the caption uses [data-moment-caption].
 */
(function () {
  'use strict';

  var demos = Array.from(document.querySelectorAll('[data-hp-demo]'));
  var active = null;
  var mobile = window.matchMedia('(max-width: 767px)');

  function button(label, action) {
    var element = document.createElement('button');
    element.type = 'button';
    element.textContent = label;
    element.dataset.action = action;
    return element;
  }

  function message(demo, action) {
    if (demo.frame && demo.frame.contentWindow) {
      demo.frame.contentWindow.postMessage({ type: 'holiday-demo', action: action }, location.origin);
    }
  }

  function scrollControl(method) {
    if (typeof lenis !== 'undefined' && lenis && typeof lenis[method] === 'function') {
      lenis[method]();
    }
  }

  function restorePosition(demo) {
    if (demo.scrollY === undefined) return;
    demo.root.style.minHeight = demo.previousMinHeight;
    if (typeof lenis !== 'undefined' && lenis && typeof lenis.scrollTo === 'function') {
      lenis.scrollTo(demo.scrollY, { immediate: true, force: true });
    } else {
      window.scrollTo({ top: demo.scrollY, left: 0, behavior: 'instant' });
    }
    demo.scrollY = undefined;
  }

  function leaveModal(demo, deferRestore) {
    if (!demo.modal) return;
    demo.modal = false;
    demo.dialog.close();
    demo.dialog.setAttribute('open', '');
    demo.dialog.removeAttribute('aria-modal');
    demo.dialog.classList.remove('is-fullscreen');
    scrollControl('start');
    if (!deferRestore) restorePosition(demo);
  }

  function stop(demo, restoreFocus) {
    if (!demo) return;
    var wasModal = demo.modal;
    leaveModal(demo, true);
    if (demo.frame) {
      demo.frame.remove();
      demo.frame = null;
    }
    demo.loading.hidden = true;
    demo.rest.hidden = false;
    demo.controls.hidden = true;
    if (active === demo) active = null;
    restorePosition(demo);
    if (restoreFocus || wasModal) demo.start.focus({ preventScroll: true });
  }

  function holdPosition(demo) {
    demo.scrollY = window.scrollY;
    demo.previousMinHeight = demo.root.style.minHeight;
    demo.root.style.minHeight = demo.root.getBoundingClientRect().height + 'px';
  }

  function fullscreen(demo) {
    if (demo.modal) return;
    if (demo.scrollY === undefined) holdPosition(demo);
    demo.dialog.removeAttribute('open');
    demo.dialog.setAttribute('aria-modal', 'true');
    demo.dialog.showModal();
    demo.dialog.classList.add('is-fullscreen');
    demo.modal = true;
    scrollControl('stop');
    if (demo.frame) demo.frame.focus();
  }

  function start(demo) {
    if (mobile.matches) holdPosition(demo);
    if (active && active !== demo) stop(active, false);
    active = demo;
    demo.rest.hidden = true;
    demo.controls.hidden = mobile.matches;
    demo.loading.hidden = false;
    var frame = document.createElement('iframe');
    frame.title = demo.title;
    frame.src = demo.src;
    frame.addEventListener('load', function () {
      if (demo.frame === frame) demo.loading.hidden = true;
    });
    demo.frame = frame;
    demo.viewport.appendChild(frame);
    if (mobile.matches) fullscreen(demo);
    else frame.focus();
  }

  demos.forEach(function (root) {
    var image = root.querySelector('img');
    var fallback = root.querySelector('a[href]');
    if (!image || !root.dataset.src || !root.dataset.title) return;

    var demo = {
      root: root,
      src: root.dataset.src,
      title: root.dataset.title,
      name: root.dataset.name || root.dataset.title,
      frame: null,
      modal: false
    };
    var dialog = document.createElement('dialog');
    dialog.className = 'hp-demo__dialog';
    dialog.setAttribute('open', '');
    dialog.setAttribute('aria-label', demo.title);
    var bar = document.createElement('div');
    bar.className = 'hp-demo__bar';
    var name = document.createElement('strong');
    name.textContent = demo.name;
    var reset = button('Reiniciar', 'reset');
    reset.setAttribute('aria-label', 'Reiniciar demo');
    bar.append(name, reset, button('Cerrar', 'close'));
    var viewport = document.createElement('div');
    viewport.className = 'hp-demo__frame';
    viewport.appendChild(image);
    var rest = document.createElement('div');
    rest.className = 'hp-demo__rest';
    var badge = document.createElement('span');
    badge.className = 'hp-demo__badge';
    badge.textContent = 'Demo con datos ficticios';
    var launch = button('Probar en vivo', 'start');
    launch.className = 'btn btn-default hp-demo__start';
    var playIcon = document.createElement('i');
    playIcon.className = 'ph-fill ph-play';
    playIcon.setAttribute('aria-hidden', 'true');
    launch.prepend(playIcon);
    launch.setAttribute('aria-label', 'Probar en vivo: ' + demo.name);
    rest.append(launch);
    var loading = document.createElement('span');
    loading.className = 'hp-demo__loading';
    loading.setAttribute('role', 'status');
    loading.textContent = 'Cargando demo…';
    loading.hidden = true;
    viewport.append(rest, loading);
    var controls = document.createElement('div');
    controls.className = 'hp-demo__controls';
    controls.hidden = true;
    controls.append(button('Reiniciar demo', 'reset'), button('Pantalla completa', 'full'), button('Detener', 'stop'));
    dialog.prepend(bar);
    dialog.append(viewport, badge, controls);
    if (fallback) fallback.hidden = true;
    root.appendChild(dialog);
    Object.assign(demo, { dialog: dialog, viewport: viewport, rest: rest, loading: loading, controls: controls, start: launch });
    root._holidayDemo = demo;

    dialog.addEventListener('click', function (event) {
      var control = event.target.closest('button[data-action]');
      if (!control) return;
      switch (control.dataset.action) {
        case 'start': start(demo); break;
        case 'reset': message(demo, 'reset'); break;
        case 'full': fullscreen(demo); break;
        case 'stop': stop(demo, true); break;
        case 'close':
          if (mobile.matches) stop(demo, true);
          else { leaveModal(demo); demo.controls.querySelector('[data-action="full"]').focus({ preventScroll: true }); }
          break;
      }
    });
    dialog.addEventListener('cancel', function (event) {
      event.preventDefault();
      if (mobile.matches) stop(demo, true);
      else { leaveModal(demo); demo.controls.querySelector('[data-action="full"]').focus({ preventScroll: true }); }
    });
  });

  document.querySelectorAll('[data-phase]').forEach(function (control) {
    control.addEventListener('click', function () {
      var group = control.closest('[role="group"]');
      var section = control.closest('section') || document;
      var root = section.querySelector('[data-hp-demo]');
      var demo = root && root._holidayDemo;
      if (!demo) return;
      if (group) group.querySelectorAll('[data-phase]').forEach(function (item) {
        item.setAttribute('aria-pressed', String(item === control));
      });
      var url = new URL(demo.src, location.href);
      url.searchParams.set('phase', control.dataset.phase);
      demo.src = url.href;
      if (control.dataset.image) {
        var image = demo.viewport.querySelector('img');
        image.src = 'img/works/holiday/2026/' + control.dataset.image + '.webp';
        image.alt = 'Captura de la invitación: ' + control.querySelector('.hp-moment__name').textContent.trim();
      }
      var caption = section.querySelector('[data-moment-caption]');
      if (caption && control.dataset.caption) caption.textContent = control.dataset.caption;
      if (demo.frame) {
        demo.loading.hidden = false;
        demo.frame.src = demo.src;
      }
    });
  });

  if ('IntersectionObserver' in window) {
    var observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        var demo = entry.target._holidayDemo;
        if (demo && active === demo && !demo.modal && !entry.isIntersecting) stop(demo, false);
      });
    });
    demos.forEach(function (root) { if (root._holidayDemo) observer.observe(root); });
  }
  document.addEventListener('visibilitychange', function () {
    if (active) message(active, document.hidden ? 'pause' : 'play');
  });
  window.addEventListener('pagehide', function () { stop(active, false); });
}());

/* Rotate event photos only while visible and motion is allowed. */
(function () {
  'use strict';
  var carousel = document.querySelector('.hp-carousel');
  if (!carousel) return;
  var frames = Array.from(carousel.querySelectorAll('.hp-c-frame'));
  if (frames.length < 2) return;
  var motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  var visible = false;
  var timer = null;
  var index = 0;

  function updateTimer() {
    if (timer) { clearInterval(timer); timer = null; }
    if (!visible || motion.matches || document.hidden) return;
    timer = setInterval(function () {
      frames[index].classList.remove('hp-c-active');
      frames[index].setAttribute('aria-hidden', 'true');
      index = (index + 1) % frames.length;
      frames[index].classList.add('hp-c-active');
      frames[index].removeAttribute('aria-hidden');
    }, 4000);
  }

  frames.forEach(function (frame, i) { if (i) frame.setAttribute('aria-hidden', 'true'); });
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (entries) {
      visible = entries[0].isIntersecting;
      updateTimer();
    }).observe(carousel);
  } else {
    var checkVisibility = function () {
      var rect = carousel.getBoundingClientRect();
      visible = rect.bottom > 0 && rect.top < window.innerHeight;
      updateTimer();
    };
    window.addEventListener('scroll', checkVisibility, { passive: true });
    window.addEventListener('resize', checkVisibility);
    checkVisibility();
  }
  document.addEventListener('visibilitychange', updateTimer);
  if (motion.addEventListener) motion.addEventListener('change', updateTimer);
  else if (motion.addListener) motion.addListener(updateTimer);
}());
