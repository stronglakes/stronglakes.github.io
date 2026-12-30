// Event date and time confirmed by Luis (2026-10-28).
const HOLIDAY_EVENT = {
  title: 'Subin Law Holiday Party 2026',
  start: '2026-12-18T19:00:00-05:00', // Confirmed by Luis (2026-10-28)
  end: '2026-12-18T23:00:00-05:00', // Confirmed by Luis (2026-10-28)
  venue: 'Centurion New York', // Confirmed by Luis (2026-10-14)
  address: 'One Vanderbilt, 55th floor, New York, NY 10017',
  mapUrl: 'https://maps.app.goo.gl/ZaZNssWdcsgTjzqz6', // Luis's exact Google Maps pin
  venueNote: 'High above Midtown Manhattan, next to Grand Central.',
  rsvpBy: ''
};

// Design previews on localhost (no PHP) fake the RSVP and send nothing. The local PHP test server
// (127.0.0.1, tools/holiday-local) and subin.com always use the real mail.php.
// DEMO: use the shared simulated backend.
const RSVP_SIMULATE = false;

(function () {
  'use strict';
  const root = document.documentElement;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const transparency = matchMedia('(prefers-reduced-transparency: reduce)');
  const animation = window.gsap;
  const mobile = matchMedia('(max-width: 767.98px)');
  // iPadOS can report itself as a Mac with touch.
  const appleMobile = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 0);
  function iosTick(host) {
    if (!appleMobile || typeof navigator.vibrate === 'function') return;
    const parent = host.parentElement;
    if (getComputedStyle(parent).position === 'static') parent.style.position = 'relative';
    const overlay = document.createElement('label');
    overlay.className = 'ios-tick';
    overlay.setAttribute('aria-hidden', 'true');
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.setAttribute('switch', '');
    input.tabIndex = -1;
    overlay.appendChild(input);
    host.after(overlay);
    function sync() {
      const hidden = host.disabled || Boolean(host.closest('[hidden], [inert]')) ||
        !host.getClientRects().length || getComputedStyle(host).visibility !== 'visible';
      if (overlay.hidden !== hidden) overlay.hidden = hidden;
      if (hidden) return;
      const box = { left: host.offsetLeft, top: host.offsetTop, width: host.offsetWidth, height: host.offsetHeight };
      Object.keys(box).forEach(function (key) {
        const value = box[key] + 'px';
        if (overlay.style[key] !== value) overlay.style[key] = value;
      });
    }
    // Only the input forwards activation: the label also receives its bubbled click.
    input.addEventListener('click', function () {
      sync();
      if (!overlay.hidden) host.click();
      sync();
    });
    let frame;
    function schedule() {
      if (frame) return;
      frame = requestAnimationFrame(function () { frame = 0; sync(); });
    }
    const resizeObserver = new ResizeObserver(schedule);
    resizeObserver.observe(host);
    resizeObserver.observe(parent);
    const observer = new MutationObserver(schedule);
    observer.observe(parent, { attributes: true, childList: true, characterData: true, subtree: true,
      attributeFilter: ['disabled', 'hidden', 'inert', 'class', 'style'] });
    for (let ancestor = parent.parentElement; ancestor; ancestor = ancestor.parentElement) {
      observer.observe(ancestor, { attributes: true, attributeFilter: ['hidden', 'inert', 'class', 'style'] });
    }
    window.addEventListener('resize', schedule);
    sync();
  }
  // Keep pulses at least 40 ms long: some motors (Infinix) cannot register shorter pulses.
  function haptic(pattern) {
    if (typeof navigator.vibrate !== 'function' || !matchMedia('(pointer: coarse)').matches) return;
    try { navigator.vibrate(pattern); } catch { }
  }
  function updateAnimationSpeed() {
    if (animation) animation.globalTimeline.timeScale(mobile.matches && !reduced.matches ? 1.6 : 1);
  }
  updateAnimationSpeed();
  mobile.addEventListener('change', updateAnimationSpeed);
  reduced.addEventListener('change', updateAnimationSpeed);
  function updateGlass() {
    root.classList.toggle('glass-lite', (typeof navigator.deviceMemory === 'number' &&
      ((navigator.hardwareConcurrency || 8) <= 4 || navigator.deviceMemory <= 4)) || transparency.matches ||
      !(CSS.supports('backdrop-filter', 'blur(1px)') || CSS.supports('-webkit-backdrop-filter', 'blur(1px)')));
  }
  updateGlass();
  transparency.addEventListener('change', updateGlass);
  const themeButton = document.querySelector('#holiday-theme');
  function showTheme() {
    const dark = root.getAttribute('color-scheme') === 'dark';
    themeButton.setAttribute('aria-checked', String(dark));
    themeButton.innerHTML = '<i class="ph-bold ' + (dark ? 'ph-sun-horizon' : 'ph-moon-stars') + '" aria-hidden="true"></i>';
  }
  showTheme();
  themeButton.addEventListener('click', function () {
    const theme = root.getAttribute('color-scheme') === 'dark' ? 'light' : 'dark';
    root.setAttribute('color-scheme', theme);
    // DEMO: keep the theme in memory only.
    showTheme();
  });
  // T340: the background video plays only while the page is visible, never with reduced motion or Save-Data.
  const pageVideo = document.querySelector('.page-bg-video');
  const saveData = !!(navigator.connection && navigator.connection.saveData);
  function updatePageVideo() {
    if (!pageVideo) return;
    if (document.hidden || reduced.matches || saveData) { pageVideo.pause(); return; }
    if (pageVideo.preload !== 'auto') { pageVideo.preload = 'auto'; pageVideo.load(); }
    // T341: it downloads during the S loader but only plays (from the start) once the loader is done.
    if (root.classList.contains('holiday-loading')) return;
    const playing = pageVideo.play();
    if (playing && playing.catch) playing.catch(function () {});
  }
  function visibility() { root.classList.toggle('is-background', document.hidden); updatePageVideo(); }
  document.addEventListener('visibilitychange', visibility);
  reduced.addEventListener('change', updatePageVideo);
  visibility();
  // T165: the glow travels at the same speed on every host, so each lap lasts perimeter / speed.
  const GLOW_SPEED = 110; // px per second (Luis)
  const glowStates = new WeakMap();
  function updateGlowDuration(host) {
    const perimeter = 2 * (host.offsetWidth + host.offsetHeight);
    const glow = host.querySelector('.card-glow');
    if (!perimeter || !glow) return;
    const duration = perimeter / GLOW_SPEED;
    const previous = parseFloat(glow.style.getPropertyValue('--glow-duration'));
    if (Math.abs(duration - previous) < .5) return;
    // Retiming an existing CSS animation also changes its phase. Start its new
    // timeline at the current angle, including when the resize has paused it.
    const lights = glow.querySelectorAll('.card-glow-light');
    const transform = lights.length ? getComputedStyle(lights[0]).transform : 'none';
    const matrix = new DOMMatrixReadOnly(transform === 'none' ? undefined : transform);
    const angle = (Math.atan2(matrix.b, matrix.a) * 180 / Math.PI + 360) % 360;
    // Set on the glow layer: the opening timeline clears the host's inline styles.
    glow.style.setProperty('--glow-duration', duration.toFixed(2) + 's');
    lights.forEach(function (light) {
      light.style.animationDelay = -(angle / 360) * duration + 's';
      light.getAnimations().forEach(function (effect) {
        if (effect.animationName === 'card-glow-turn') effect.currentTime = 0;
      });
    });
  }
  function finishGlowResize(host) {
    const state = glowStates.get(host);
    if (state.pending.size) return;
    clearTimeout(state.pauseTimer);
    clearTimeout(state.sizeTimer);
    updateGlowDuration(host);
    host.classList.remove('is-resizing', 'is-glow-paused');
  }
  function scheduleGlowDuration(host) {
    const state = glowStates.get(host);
    clearTimeout(state.sizeTimer);
    state.sizeTimer = setTimeout(function () { finishGlowResize(host); }, 250);
  }
  function beginGlowResize(element, instant) {
    const host = element.closest('.glow-host');
    if (!host) return;
    const state = glowStates.get(host);
    if (!host.classList.contains('is-resizing')) {
      host.classList.add('is-resizing');
      // The fade fits inside the conditional fields' existing .1s height delay.
      state.pauseTimer = setTimeout(function () { host.classList.add('is-glow-paused'); }, 80);
    }
    if (instant) host.classList.add('is-glow-paused');
    scheduleGlowDuration(host);
    return host;
  }
  function prepareGlowFields(element, visible, instant) {
    if (element.classList.contains('is-visible') === visible) return;
    const host = beginGlowResize(element, instant || reduced.matches);
    if (!host) return;
    const state = glowStates.get(host);
    if (state.pending.has(element)) state.pending.get(element)();
    function cleanup() {
      clearTimeout(fallback);
      element.removeEventListener('transitionend', onEnd);
      state.pending.delete(element);
    }
    function complete() {
      cleanup();
      // Keep the final height frame hidden before the normal fade returns.
      if (reduced.matches) finishGlowResize(host);
      else requestAnimationFrame(function () { finishGlowResize(host); });
    }
    function onEnd(event) {
      if (event.target === element && event.propertyName === 'grid-template-rows') complete();
    }
    const fallback = setTimeout(complete, reduced.matches ? 0 : 700);
    state.pending.set(element, cleanup);
    element.addEventListener('transitionend', onEnd);
  }
  const glowHosts = document.querySelectorAll('.glow-host');
  glowHosts.forEach(function (host) {
    glowStates.set(host, { pending: new Map(), sizeTimer: 0, pauseTimer: 0 });
    updateGlowDuration(host);
  });
  if ('ResizeObserver' in window) {
    const glowObserver = new ResizeObserver(function (entries) {
      entries.forEach(function (entry) { scheduleGlowDuration(entry.target); });
    });
    glowHosts.forEach(function (host) { glowObserver.observe(host); });
  }
  // Status and validation messages have no height delay: hide before their first
  // paint, but only when their content actually changes the rendered height.
  document.querySelectorAll('#form-status, #rsvp-form .field-error').forEach(function (element) {
    let height = element.offsetHeight;
    new MutationObserver(function () {
      const nextHeight = element.offsetHeight;
      if (nextHeight === height) return;
      height = nextHeight;
      const host = beginGlowResize(element, true);
      if (host && reduced.matches) finishGlowResize(host);
    }).observe(element, { childList: true, characterData: true, subtree: true });
  });

  const start = new Date(HOLIDAY_EVENT.start);
  const end = new Date(HOLIDAY_EVENT.end);
  // T203: compare calendar dates in the venue's time zone, not the device's.
  const eventDayFormat = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' });
  const eventDay = new URLSearchParams(location.search).get('eventday') === '1' || eventDayFormat.format(new Date()) === eventDayFormat.format(start);
  root.classList.toggle('is-event-day', eventDay);
  if (eventDay) {
    document.querySelector('.envelope-script').textContent = "Tonight's the night";
    document.querySelector('.scene-note').textContent = 'See you tonight at The Centurion.';
  }
  const dateFormat = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  const timeFormat = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' });
  const title = document.querySelector('#invitation-title');
  // T329: the title no longer shows the year, so the date line includes it again.
  document.querySelector('#event-date').textContent = dateFormat.format(start);
  const eventTime = document.querySelector('#event-time');
  eventTime.textContent = timeFormat.format(start) + ' – ' + timeFormat.format(end);
  const eventZone = document.createElement('span');
  eventZone.className = 'event-zone';
  eventZone.textContent = 'New York time';
  eventTime.append(eventZone);
  document.querySelector('#event-venue').textContent = HOLIDAY_EVENT.address;
  document.querySelector('#venue-note').textContent = HOLIDAY_EVENT.venueNote;
  const directions = document.querySelector('#venue-directions');
  directions.hidden = !HOLIDAY_EVENT.address;
  if (HOLIDAY_EVENT.address) directions.href = HOLIDAY_EVENT.mapUrl || 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(HOLIDAY_EVENT.venue + ', ' + HOLIDAY_EVENT.address);
  if (HOLIDAY_EVENT.rsvpBy) {
    const deadline = document.querySelector('#rsvp-by');
    deadline.textContent = 'Please RSVP by ' + HOLIDAY_EVENT.rsvpBy;
    deadline.hidden = false;
  }

  const content = document.querySelector('#invitation-content');
  const scene = document.querySelector('.envelope-scene');
  const envelope = document.querySelector('.envelope');
  const front = document.querySelector('#invitation-front');
  const back = document.querySelector('#rsvp');
  // The card the envelope turns into: the invitation, or the pass card in pass mode (T189).
  let card = front;
  function faceOf(element) {
    if (element === back) element = document.querySelector('#rsvp-success');
    const inner = element.querySelector(':scope > .deck-card-content');
    return Array.from((inner || element).children).filter(function (child) { return !child.hidden && !child.classList.contains('card-glow'); });
  }
  const rsvpTitle = document.querySelector('#rsvp-title');
  // Snapshot the final material so theme tokens and glass-lite keep their exact finish.
  const materialProps = 'backgroundColor,borderColor,boxShadow,backdropFilter,webkitBackdropFilter,--material-detail';
  function clearMaterial(element) {
    if (animation) animation.set(element, { clearProps: materialProps });
  }
  function prepareMaterial(element) {
    const style = getComputedStyle(element);
    const blur = style.backdropFilter || style.webkitBackdropFilter || 'none';
    const full = { backgroundColor: style.backgroundColor, borderColor: style.borderTopColor,
      boxShadow: style.boxShadow, backdropFilter: blur, webkitBackdropFilter: blur, '--material-detail': 1 };
    function transparent(color) {
      const channels = color.match(/[\d.]+/g);
      return 'rgba(' + channels.slice(0, 3).join(',') + ',0)';
    }
    const empty = { backgroundColor: transparent(full.backgroundColor), borderColor: transparent(full.borderColor),
      boxShadow: 'none', backdropFilter: blur === 'none' ? 'none' : 'blur(0px) saturate(1)',
      webkitBackdropFilter: blur === 'none' ? 'none' : 'blur(0px) saturate(1)', '--material-detail': 0 };
    animation.set(element, empty);
    return { full: full, empty: empty };
  }
  // T322: the SVG title draws itself once (stroke, then fill); reduced motion shows it complete.
  function drawTitle(svg, animate) {
    if (!svg) return;
    if (!animate || reduced.matches) { svg.classList.remove('is-drawing'); delete svg.dataset.drawn; return; }
    if (svg.dataset.drawn) return;
    svg.dataset.drawn = '1';
    svg.classList.remove('is-drawing');
    void svg.getBoundingClientRect();
    svg.classList.add('is-drawing');
  }
  function playCardTitle() {
    drawTitle(title.querySelector('.script-title'), true);
  }
  let opened = false;
  // One stacked deck for mouse and touch; without GSAP the cards remain in normal flow.
  const deck = document.querySelector('.deck');
  const track = deck.querySelector('.deck-track');
  const allCards = Array.from(track.querySelectorAll('.deck-card'));
  const addCard = document.querySelector('#card-add');
  const venueCard = document.querySelector('#card-venue');
  const invitationCards = allCards.filter(function (element) { return element !== addCard; });
  let cards = invitationCards;
  const dotsGroup = deck.querySelector('.deck-dots');
  const cardLabels = Array.from(dotsGroup.querySelectorAll('[data-go]')).map(function (dot) { return dot.getAttribute('aria-label'); });
  let dots = [];
  const prevButton = deck.querySelector('.deck-prev-button');
  const nextButton = deck.querySelector('.deck-next-button');
  let current = 0;
  // T189 pass mode: the deck holds only the pass card and the arrows, dots and swipe move between saved passes.
  let passMode = false;
  let passList = [];
  let passIndex = 0;
  // T195: the standalone lookup (T194) shows only the left arrow, which closes it.
  let findMode = false;
  function navIndex() { return passMode ? passIndex : current; }
  // In pass mode the last position is the closing "+" card (T191).
  function navCount() { return passMode ? passList.length + 1 : cards.length; }
  function renderDots(labels) {
    dotsGroup.replaceChildren();
    dots = labels.map(function (label, i) {
      const dot = document.createElement('button');
      dot.type = 'button';
      dot.setAttribute('aria-label', label);
      dot.addEventListener('click', function (event) { goTo(i, event.detail === 0); });
      dotsGroup.append(dot);
      return dot;
    });
    deck.querySelector('.deck-nav').hidden = labels.length < 2;
  }
  let formShownAt = null;
  const venueVideo = document.querySelector('.venue-video');
  let venueVideoLoaded = false;
  let venueVideoPreloadPending = false;
  function canPreloadVenueVideo() {
    const venueIndex = cards.indexOf(venueCard);
    return !venueVideoLoaded && opened && !content.hidden && !content.inert && !document.hidden &&
      !reduced.matches && !(navigator.connection && navigator.connection.saveData) &&
      venueIndex !== -1 && Math.abs(current - venueIndex) === 1 && cards[current].classList.contains('is-settled');
  }
  function preloadVenueVideo() {
    if (venueVideoPreloadPending || !canPreloadVenueVideo()) return;
    venueVideoPreloadPending = true;
    function loadWhenIdle() {
      venueVideoPreloadPending = false;
      // Recheck after idle: navigation or accessibility preferences may have changed.
      if (!canPreloadVenueVideo()) return;
      venueVideo.preload = 'auto';
      venueVideo.load();
      venueVideoLoaded = true;
    }
    if ('requestIdleCallback' in window) window.requestIdleCallback(loadWhenIdle);
    else setTimeout(loadWhenIdle, 300);
  }
  function updateVenueVideo() {
    if (!opened || content.hidden || content.inert || cards[current] !== venueCard || document.hidden || reduced.matches) {
      venueVideo.pause();
      // Restore the poster when reduced motion is enabled after playback.
      if (reduced.matches && venueVideoLoaded) {
        venueVideo.preload = 'none';
        venueVideo.load();
        venueVideoLoaded = false;
      }
      return;
    }
    if (!venueVideoLoaded) {
      venueVideo.load();
      venueVideoLoaded = true;
    }
    venueVideo.play().catch(function () {
      // Blocked playback leaves the decorative poster without interrupting the invitation.
    });
  }
  document.addEventListener('visibilitychange', updateVenueVideo);
  reduced.addEventListener('change', updateVenueVideo);
  if (!animation) deck.classList.add('deck-plain');
  function focusTarget(index) {
    if (passMode) return document.querySelector(cards[index] === addCard ? '#add-pass-title' : '#rsvp-success-title');
    if (index === 0) return title;
    if (index === cards.length - 1 && !document.querySelector('#find-ticket').hidden) return document.querySelector('#find-ticket-title');
    if (index === cards.length - 1) return rsvpTitle.hidden ? document.querySelector('#rsvp-success-title') : rsvpTitle;
    return cards[index].querySelector('.card-title');
  }
  function setCurrent(index) {
    current = index;
    if (cards[index] === back && formShownAt === null) formShownAt = performance.now();
    updateVenueVideo();
    cards.forEach(function (element, i) {
      element.classList.toggle('is-active', i === index);
      element.classList.toggle('is-settled', i === index);
      element.classList.toggle('is-next', i === index + 1);
      element.inert = i !== index && !deck.classList.contains('deck-plain');
    });
    preloadVenueVideo();
    updateControls(index);
  }
  function updateControls(index) {
    // Mobile keeps only this card in flow, including during a navigation tween.
    cards.forEach(function (element, i) { element.classList.toggle('is-mobile-current', i === index); });
    const position = navIndex();
    dots.forEach(function (dot, i) { dot.setAttribute('aria-current', i === position ? 'true' : 'false'); });
    // The first position offers the way back to the closed envelope (T199).
    prevButton.hidden = false;
    prevButton.setAttribute('aria-label', position === 0 ? 'Back to the invitation envelope' : 'Previous card');
    nextButton.hidden = position >= navCount() - 1;
  }
  let deckWidth = innerWidth;
  function updateStackHeight() {
    if (content.hidden) return;
    if (mobile.matches) {
      track.style.removeProperty('--deck-h');
      deckWidth = track.clientWidth;
      return;
    }
    // Measure natural border-box heights together, then apply the tallest to every card.
    track.style.setProperty('--deck-h', 'auto');
    // 10% taller than the tallest card (Luis); content stays vertically centred.
    const height = Math.ceil(1.1 * Math.max.apply(null, cards.map(function (element) { return element.offsetHeight; })));
    track.style.setProperty('--deck-h', height + 'px');
    deckWidth = track.clientWidth;
  }
  function stackState(offset) {
    if (offset < 0) return { x: '-118%', y: 0, scale: 1, opacity: 0 };
    if (offset === 0) return { x: 0, y: 0, scale: 1, opacity: 1 };
    const depth = Math.min(offset, 2);
    return { x: 0, y: depth * 14, scale: 1 - depth * .05, opacity: offset > 2 ? 0 : 1 };
  }
  function stackTargetOpacity(index) { return stackState(index - current).opacity; }
  function deckExtras() { return cards.slice(1).concat([deck.querySelector('.deck-arrows'), deck.querySelector('.deck-nav')]); }
  function layoutStack(animate) {
    if (!animation || deck.classList.contains('deck-plain')) return;
    cards.forEach(function (element, i) {
      const state = stackState(i - current);
      element.style.zIndex = String(cards.length - Math.abs(i - current));
      if (animate && !reduced.matches) animation.to(element, Object.assign({ duration: .2, ease: 'power2.out', overwrite: true }, state));
      else animation.set(element, state);
    });
  }
  let deckTimeline = null;
  let navigation = 0;
  let settlingFrame = 0;
  function goTo(index, focus, duration) {
    if (index < 0) { closeToEnvelope(); return; }
    if (findMode) return;
    if (passMode) goToPass(index, focus, duration);
    else moveDeck(index, focus, duration);
  }
  function moveDeck(index, focus, duration) {
    index = Math.max(0, Math.min(cards.length - 1, index));
    const previous = current;
    const version = ++navigation;
    if (deckTimeline) deckTimeline.kill();
    cancelAnimationFrame(settlingFrame);
    deckTimeline = null;
    current = index;
    updateControls(index);
    // Pause immediately on departure; loading the incoming video waits for settlement.
    if (cards[index] !== venueCard) venueVideo.pause();
    function settle() {
      if (version !== navigation) return;
      deckTimeline = null;
      cards.forEach(function (element) { element.style.removeProperty('will-change'); });
      setCurrent(index);
      if (focus) focusTarget(index).focus({ preventScroll: true });
      if (!deck.classList.contains('deck-plain')) {
        const top = deck.getBoundingClientRect().top;
        if (top < 0) window.scrollTo({ top: Math.max(0, window.scrollY + top - 24), behavior: 'instant' });
      }
    }
    if (!animation || reduced.matches || deck.classList.contains('deck-plain')) {
      layoutStack(false);
      settlingFrame = requestAnimationFrame(settle);
      return;
    }
    deckTimeline = animation.timeline({ paused: true, onComplete: settle });
    cards.forEach(function (element, i) {
      element.classList.remove('is-settled');
      const state = stackState(i - index);
      const before = stackState(i - previous);
      element.style.zIndex = String(cards.length - Math.abs(i - index));
      const moving = element.style.willChange === 'transform' ||
        Object.keys(state).some(function (key) { return state[key] !== before[key]; });
      if (!moving) return;
      element.style.willChange = 'transform';
      deckTimeline.to(element, Object.assign({ duration: duration || .2, ease: 'power2.out', overwrite: true }, state), 0);
    });
    // Render the first movement in the input frame, without measuring the deck.
    if (deckTimeline.duration()) deckTimeline.progress(.001).play();
    else { deckTimeline.kill(); deckTimeline = null; settlingFrame = requestAnimationFrame(settle); }
  }
  prevButton.addEventListener('click', function (event) { goTo(navIndex() - 1, event.detail === 0); });
  nextButton.addEventListener('click', function (event) { goTo(navIndex() + 1, event.detail === 0); });
  renderDots(cardLabels);
  deck.addEventListener('keydown', function (event) {
    if (event.target.closest('input, textarea, select, .mxd-select-glass')) return;
    if (event.key === 'ArrowRight') { event.preventDefault(); goTo(navIndex() + 1, true); }
    if (event.key === 'ArrowLeft') { event.preventDefault(); goTo(navIndex() - 1, true); }
  });
  // Drag only the active card; underlying cards are laid out once on release.
  track.addEventListener('dragstart', function (event) { event.preventDefault(); });
  let drag = null;
  track.addEventListener('pointerdown', function (event) {
    if (!animation || deckTimeline || event.button > 0 || event.target.closest('input, label, button, a, select, textarea')) return;
    const element = event.target.closest('.deck-card');
    if (element !== cards[current]) return;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, dx: 0, time: event.timeStamp,
      velocity: 0, active: false, card: element };
  });
  track.addEventListener('pointermove', function (event) {
    if (!drag || event.pointerId !== drag.id) return;
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
    if (!drag.active) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      if (Math.abs(dy) >= Math.abs(dx)) { drag = null; return; }
      drag.active = true;
      if (drag.card === venueCard) venueVideo.pause();
      animation.killTweensOf(drag.card);
      drag.card.setPointerCapture(event.pointerId);
      drag.card.classList.add('is-dragging');
      drag.card.classList.remove('is-settled');
      if (!reduced.matches) drag.card.style.willChange = 'transform';
      deck.classList.add('is-dragging');
    }
    drag.velocity = (dx - drag.dx) / Math.max(1, event.timeStamp - drag.time);
    drag.time = event.timeStamp;
    drag.dx = dx;
    if (!reduced.matches) animation.set(drag.card, { x: dx, overwrite: true });
  });
  function endDrag(event) {
    if (!drag || event.pointerId !== drag.id) return;
    // Touch initially captures the child; ignore its handoff to the card.
    if (event.type === 'lostpointercapture' && event.target !== drag.card) return;
    const ended = drag;
    drag = null;
    if (!ended.active) return;
    ended.card.classList.remove('is-dragging');
    deck.classList.remove('is-dragging');
    if (ended.card.hasPointerCapture(event.pointerId)) ended.card.releasePointerCapture(event.pointerId);
    const threshold = Math.min(60, innerWidth * .16);
    const velocity = event.timeStamp - ended.time <= 80 ? ended.velocity : 0;
    const committed = event.type === 'pointerup' && (Math.abs(ended.dx) >= threshold ||
      (Math.abs(velocity) > .45 && velocity * ended.dx > 0));
    const position = navIndex();
    const target = committed ? Math.max(0, Math.min(navCount() - 1, position + (ended.dx < 0 ? 1 : -1))) : position;
    const remaining = 1 - Math.min(1, Math.abs(ended.dx) / Math.max(1, deckWidth * 1.18));
    goTo(target, false, target === position ? .18 : Math.max(.12, .2 * remaining));
  }
  track.addEventListener('pointerup', endDrag);
  track.addEventListener('pointercancel', endDrag);
  track.addEventListener('lostpointercapture', endDrag);
  if ('ResizeObserver' in window) {
    const observer = new ResizeObserver(updateStackHeight);
    allCards.forEach(function (element) {
      observer.observe(element);
      Array.from(element.children).forEach(function (child) { observer.observe(child); });
    });
    // Flex can absorb a shorter form without resizing its outer box.
    deck.querySelectorAll('.guest-fields, .role-other-fields, .form-grid, .field-error, #form-status, #rsvp-success').forEach(function (element) { observer.observe(element); });
  }
  setCurrent(0);
  window.addEventListener('hashchange', function () {
    if (location.hash === '#rsvp' && opened && !content.inert && !passMode) goTo(cards.length - 1, true);
  });
  const sceneScript = document.querySelector('.scene-script');
  const loader = document.querySelector('.holiday-loader');
  const reveal = Array.from(document.querySelectorAll('.holiday-header, .scene-title, .scene-note, #open-invitation-link, #envelope-find-link, .envelope > :not(.envelope-seal):not(.card-glow)'));
  const introRegions = [document.querySelector('.holiday-header'), document.querySelector('main')];
  let introTimeline;
  let introFinished = false;
  function playSceneTitle() {
    drawTitle(sceneScript, true);
  }
  function cleanupIntro() {
    if (introFinished) return;
    introFinished = true;
    clearTimeout(window.holidayLoaderTimeout);
    root.classList.remove('holiday-loading');
    loader.hidden = true;
    updatePageVideo(); // T341
    clearMaterial(envelope);
    envelope.classList.remove('material-ready');
    envelope.classList.add('glow-ready');
    introRegions.forEach(function (element) { element.inert = false; });
    reveal.forEach(function (element) {
      element.style.removeProperty('opacity');
      element.style.removeProperty('transform');
    });
    document.removeEventListener('pointerdown', skipIntro, true);
    document.removeEventListener('keydown', skipIntro, true);
    playSceneTitle();
  }
  function finishIntro() {
    if (introTimeline) introTimeline.progress(1);
    cleanupIntro();
  }
  function skipIntro(event) {
    event.preventDefault();
    event.stopImmediatePropagation();
    finishIntro();
  }
  window.finishHolidayLoader = finishIntro;
  function startIntro() {
    if (!animation || !root.classList.contains('holiday-loading')) { cleanupIntro(); return; }
    introRegions.forEach(function (element) { element.inert = true; });
    const envelopeMaterial = prepareMaterial(envelope);
    envelope.classList.add('material-ready');
    let width = innerWidth, height = innerHeight;
    const linesSVG = loader.querySelector('.loader-lines');
    linesSVG.setAttribute('viewBox', '0 0 ' + width + ' ' + height);
    const lines = Array.from(linesSVG.querySelectorAll('path'));
    // Match the real seal exactly; the duplicate stays opaque until the handoff.
    const realSeal = document.querySelector('.envelope-seal:not(.loader-seal)');
    const loaderSeal = loader.querySelector('.loader-seal');
    const trace = { p: 0 };
    let sealRect;
    function updateLines() {
      lines.forEach(function (line) {
        const length = line.getTotalLength();
        line.style.strokeDasharray = length;
        line.style.strokeDashoffset = length * (1 - trace.p);
      });
    }
    function buildCurves(rect) {
      const targetX = rect.left + rect.width / 2;
      const targetY = rect.top + rect.height / 2;
      const center = targetY; // T247: start level with the S, not at mid-screen
      const bend = Math.min(height * .18, 120);
      const d = Math.max(rect.width * 3, width * .25);
      const curves = [
        'M 0 ' + center + ' C ' + width * .18 + ' ' + (center - bend) + ' ' + (targetX - d) + ' ' + targetY + ' ' + targetX + ' ' + targetY,
        'M ' + width + ' ' + center + ' C ' + width * .82 + ' ' + (center + bend) + ' ' + (targetX + d) + ' ' + targetY + ' ' + targetX + ' ' + targetY
      ];
      lines.forEach(function (line, index) { line.setAttribute('d', curves[index]); });
      updateLines();
    }
    // Keep the curves and their draw progress aligned with late layout or viewport changes.
    function placeLoaderSeal() {
      const rect = realSeal.getBoundingClientRect();
      Object.assign(loaderSeal.style, { left: rect.left + 'px', top: rect.top + 'px', width: rect.width + 'px', height: rect.height + 'px' });
      const resized = width !== innerWidth || height !== innerHeight;
      if (resized) {
        width = innerWidth;
        height = innerHeight;
        linesSVG.setAttribute('viewBox', '0 0 ' + width + ' ' + height);
      }
      if (resized || !sealRect || ['left', 'top', 'width', 'height'].some(function (key) { return Math.abs(rect[key] - sealRect[key]) > .5; })) {
        buildCurves(rect);
        sealRect = rect;
      }
    }
    placeLoaderSeal();
    if (document.fonts) document.fonts.ready.then(function () { if (!introFinished) placeLoaderSeal(); });
    const outline = loader.querySelector('path#loader-s-outline');
    const length = outline.getTotalLength();
    outline.style.strokeDasharray = length;
    animation.set(outline, { strokeDashoffset: length });
    document.addEventListener('pointerdown', skipIntro, true);
    document.addEventListener('keydown', skipIntro, true);
    // Keep the loader S glued to the envelope's S until the handoff, whatever moves the layout meanwhile
    // (late fonts or images, restored scroll, mobile browser bars).
    introTimeline = animation.timeline({ onComplete: cleanupIntro, onUpdate: function () {
      if (introTimeline && (introTimeline.time() < 2.2 || width !== innerWidth || height !== innerHeight)) placeLoaderSeal();
    } });
    introTimeline.to(trace, { p: 1, duration: 1, ease: 'power2.inOut', onUpdate: updateLines })
      .to(outline, { strokeDashoffset: 0, duration: .65, ease: 'power2.inOut' }, .95)
      .to('.loader-s-fill', { opacity: 1, duration: .25 }, 1.6)
      .to(linesSVG, { opacity: 0, duration: .25 }, 1.6)
      .call(playSceneTitle, [], 2.15)
      .call(function () { envelope.classList.add('glow-ready'); }, [], 2.15)
      .to(reveal, { opacity: 1, duration: .6 }, 2.15)
      .to(envelope, Object.assign({ duration: .6, ease: 'power1.out' }, envelopeMaterial.full), 2.15);
  }
  // T179/T189: declared before the intro so the envelope label and link are final before the seal is measured.
  const passesKey = 'holiday-2026-passes';
  updateEnvelopeLabel(storedPasses().length);
  startIntro();
  let openingTimeline;
  let settlingHover = false;
  function finishOpening() {
    cards.forEach(function (element) { element.classList.add('glow-ready'); });
    scene.hidden = true;
    content.hidden = false;
    content.inert = false;
    card.removeAttribute('style');
    content.style.removeProperty('perspective');
    if (animation) animation.set(faceOf(card), { clearProps: 'opacity,transform' });
    setCurrent(0);
    layoutStack(false);
    updateStackHeight();
    // The other cards and the deck controls arrive once the first card has landed.
    if (animation) {
      animation.to(deckExtras(), { opacity: function (index) { return index < cards.length - 1 ? stackTargetOpacity(index + 1) : 1; },
        duration: reduced.matches ? 0 : .25, ease: 'power1.out' });
    }
    if (!passMode) playCardTitle();
    else if (!openingTimeline) playPassTitle();
    if (passMode) focusTarget(0).focus({ preventScroll: true });
    else if (location.hash === '#rsvp') goTo(cards.length - 1, true);
    else title.focus({ preventScroll: true });
  }
  function openInvitation(direct) {
    if (opened || settlingHover) return;
    finishIntro();
    // Settle the preview before measuring the neutral envelope for the opening.
    if (!envelope.classList.contains('is-opening')) {
      const parts = [envelope, envelope.querySelector('.envelope-flap'), envelope.querySelector('.envelope-seal')];
      const transforms = parts.map(function (element) { return getComputedStyle(element).transform; });
      envelope.classList.add('is-opening');
      if (!direct && !reduced.matches && animation && transforms.some(function (value) { return value !== 'none'; })) {
        settlingHover = true;
        parts.forEach(function (element, index) { element.style.transform = transforms[index]; });
        animation.to(parts, { transform: 'none', duration: .2, ease: 'power2.out', onComplete: function () {
          animation.set(parts, { clearProps: 'transform' });
          settlingHover = false;
          openInvitation(direct);
        } });
        return;
      }
    }
    opened = true;
    envelope.disabled = true;
    // T201: the border glow waits for the card to land (finishOpening); it must not precede the card.
    allCards.forEach(function (element) { element.classList.remove('glow-ready'); });
    if (direct || reduced.matches || !animation) { finishOpening(); return; }
    // Measure the final card independently of the departing scene, without scaling it.
    content.style.perspective = 'none';
    content.hidden = false;
    content.inert = true;
    scene.hidden = true;
    setCurrent(0);
    layoutStack(false);
    updateStackHeight();
    const destination = card.getBoundingClientRect();
    scene.hidden = false;
    animation.set(card, { position: 'fixed', top: destination.top, left: destination.left,
      width: destination.width, zIndex: 2, y: 40 });
    const cardMaterial = prepareMaterial(card);
    const envelopeMaterial = prepareMaterial(envelope);
    animation.set(envelope, envelopeMaterial.full);
    animation.set(deckExtras(), { opacity: 0 });
    const faceContent = faceOf(card);
    animation.set(faceContent, { opacity: 0, y: 12 });
    document.querySelector('.holiday-footer').hidden = true;
    openingTimeline = animation.timeline({ onComplete: function () {
      document.querySelector('.holiday-footer').hidden = false;
      finishOpening();
    } });
    openingTimeline.to(envelope.querySelector('.envelope-seal'), { scale: 1.08, duration: .12 }, 0)
      .to(envelope.querySelector('.envelope-seal'), { scale: 0, opacity: 0, duration: .18 }, .12)
      .call(function () { haptic(50); }, null, .12)
      .to('.envelope-flap', { rotateX: 90, duration: .15, ease: 'power2.in' }, .25)
      .set('.envelope-flap', { zIndex: 0 }, .4)
      .to('.envelope-flap', { rotateX: 180, duration: .15, ease: 'power2.out' }, .4)
      .call(function () { haptic(40); }, null, .4)
      .to('.envelope-copy', { opacity: 0, duration: .2 }, .3)
      .to(scene, { y: 40, duration: .5, ease: 'power2.in' }, .45)
      .to(envelope, Object.assign({ duration: .5, ease: 'power2.out' }, envelopeMaterial.empty), .45)
      .to(reveal.filter(function (element) { return !element.classList.contains('holiday-header'); }),
        { opacity: 0, duration: .5, ease: 'power2.out' }, .45)
      // Retain the scene's layout until completion to avoid a mid-transition scroll jump.
      .set(scene, { visibility: 'hidden' }, .95)
      // T345: the card's glass crossfades with the envelope's (no bare-video gap over the background video).
      .to(card, Object.assign({ duration: .55, ease: 'power1.out' }, cardMaterial.full), .45)
      .to(card, { y: 0, duration: .7, ease: 'power2.out' }, .7)
      .call(function () { haptic(45); }, null, 1.4)
      .call(function () { if (passMode) playPassTitle(); else playCardTitle(); }, [], 1.15)
      .to(faceContent, { opacity: 1, y: 0, duration: .3, stagger: .06, ease: 'power2.out' }, 1.15);
  }
  // T189: with passes saved on this device the envelope opens them; the link below it opens the invitation.
  envelope.addEventListener('click', function () { if (storedPasses().length) openPasses(); else openInvitation(false); });
  document.querySelector('#open-invitation-link').addEventListener('click', function () { openInvitation(false); });
  // T193: without saved passes, the envelope offers the ticket lookup; the deck opens on the RSVP card in lookup view.
  document.querySelector('#envelope-find-link').addEventListener('click', openFind);
  // Complete safely if orientation or accessibility settings change mid-opening.
  function completeTransition() {
    finishIntro();
    if (reduced.matches) drawTitle(sceneScript, false);
    if (openingTimeline && openingTimeline.isActive()) openingTimeline.progress(1);
    if (opened) {
      if (deckTimeline) deckTimeline.progress(1);
      updateStackHeight();
      layoutStack(false);
    }
    if (reduced.matches) drawTitle(title.querySelector('.script-title'), false);
  }
  window.addEventListener('resize', completeTransition);
  reduced.addEventListener('change', completeTransition);
  if (new URLSearchParams(location.search).get('open') === '1' || location.hash === '#rsvp') openInvitation(true);

  const countdown = document.querySelector('.countdown');
  // T208: the preview deadline affects only this countdown, never the event details or passes.
  const countdownParam = new URLSearchParams(location.search).get('countdown');
  const countdownPreview = countdownParam !== null && countdownParam.trim() !== '' && Number.isFinite(Number(countdownParam));
  const previewSeconds = countdownPreview ? Number(countdownParam) : 0;
  let countdownStart = countdownPreview ? (previewSeconds > 0 ? null : Date.now() + previewSeconds * 1000) : start.getTime();
  const startedOnLoad = countdownStart !== null && countdownStart <= Date.now();
  const miniCountdown = startedOnLoad && (eventDay || countdownPreview);
  let miniCountdownStart = null;
  let celebrated = false;
  let fireworksRunning = false;
  function partyTime() {
    countdown.textContent = "It's party time!";
    countdown.classList.add('party-time');
    countdown.setAttribute('aria-label', "It's party time!");
  }
  function fireworks() {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) { partyTime(); return; }
    canvas.className = 'holiday-fireworks';
    canvas.setAttribute('aria-hidden', 'true');
    document.body.append(canvas);
    fireworksRunning = true;
    const particleCount = root.classList.contains('glass-lite') ? 40 : 80;
    const palettes = {
      dark: ['#E9C877', '#F6E3A1', '#FFFFFF', '#7FA6E8'],
      light: ['#B8892E', '#805b16', '#103464', '#2F5FB3']
    };
    // Paired launches build to a finale, leaving time for every spark to fade.
    const launches = [0, .4, .85, 1, 1.55, 2.05, 2.2];
    let width, height, frame, previous = null, elapsed = 0, burst = 0, explosions = 0;
    let particles = [], rockets = [];
    function resize() {
      width = innerWidth;
      height = innerHeight;
      const ratio = Math.min(devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    }
    function finish() {
      haptic(0);
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', pause);
      reduced.removeEventListener('change', motionChange);
      canvas.remove();
      fireworksRunning = false;
      partyTime();
    }
    function draw(now) {
      const delta = previous === null ? 0 : Math.min((now - previous) / 1000, .05);
      previous = now;
      elapsed += delta;
      if (elapsed >= 5) { finish(); return; }
      ctx.clearRect(0, 0, width, height);
      const dark = root.getAttribute('color-scheme') === 'dark';
      const colors = palettes[dark ? 'dark' : 'light'];
      ctx.globalCompositeOperation = dark ? 'lighter' : 'source-over';
      ctx.lineCap = 'round';
      const scale = Math.min(width / 390, 1.6);
      while (burst < launches.length && elapsed >= launches[burst]) {
        const targetX = width * (.22 + Math.random() * .56);
        rockets.push({ x: targetX + (Math.random() - .5) * width * .22, y: height + 12,
          targetX: targetX, targetY: height * (.2 + Math.random() * .27),
          age: 0, duration: .5 + Math.random() * .2, color: burst % colors.length });
        burst++;
      }
      rockets = rockets.filter(function (rocket) {
        rocket.age += delta;
        const progress = Math.min(1, rocket.age / rocket.duration);
        const eased = 1 - Math.pow(1 - progress, 1.35);
        const x = rocket.x + (rocket.targetX - rocket.x) * eased;
        const y = rocket.y + (rocket.targetY - rocket.y) * eased;
        const tailProgress = Math.max(0, progress - .07);
        const tailEase = 1 - Math.pow(1 - tailProgress, 1.35);
        ctx.globalAlpha = .9;
        ctx.strokeStyle = colors[rocket.color];
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(rocket.x + (rocket.targetX - rocket.x) * tailEase, rocket.y + (rocket.targetY - rocket.y) * tailEase);
        ctx.lineTo(x, y);
        ctx.stroke();
        if (progress < 1) return true;
        explosions++;
        haptic(explosions === launches.length ? [70, 40, 40, 30, 40] : [40, 30, 40]);
        for (let i = 0; i < particleCount; i++) {
          const angle = Math.PI * 2 * (i + Math.random() * .5) / particleCount;
          const speed = (140 + Math.random() * 140) * scale;
          particles.push({ x: x, y: y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
            age: 0, life: 1.5 + Math.random() * .5, color: i % colors.length, shimmer: Math.random() * Math.PI * 2 });
        }
        return false;
      });
      particles = particles.filter(function (p) { return p.age < p.life; });
      particles.forEach(function (p) {
        p.age += delta;
        p.x += p.vx * delta;
        p.y += p.vy * delta;
        const drag = Math.pow(.985, delta * 60);
        p.vx *= drag;
        p.vy = p.vy * drag + 65 * scale * delta;
        const fade = Math.max(0, 1 - p.age / p.life);
        const shimmer = p.age > p.life * .65 ? .75 + .25 * Math.sin(p.age * 24 + p.shimmer) : 1;
        ctx.globalAlpha = Math.pow(fade, .65) * shimmer;
        ctx.strokeStyle = colors[p.color];
        ctx.lineWidth = 2.5;
        // Short velocity-aligned trails remain visible without costly shadow blur.
        const trail = .055;
        ctx.beginPath();
        ctx.moveTo(p.x - p.vx * trail, p.y - p.vy * trail);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
      });
      frame = requestAnimationFrame(draw);
    }
    function pause() {
      cancelAnimationFrame(frame);
      previous = null;
      if (document.hidden) haptic(0);
      if (!document.hidden) frame = requestAnimationFrame(draw);
    }
    function motionChange() { if (reduced.matches) finish(); }
    resize();
    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', pause);
    reduced.addEventListener('change', motionChange);
    frame = requestAnimationFrame(draw);
  }
  let lastMinute;
  function tick() {
    const invitationVisible = opened && !content.hidden && !content.inert && !passMode && !findMode;
    // T209: freeze a positive preview until the invitation lands, then start it only once.
    if (countdownStart === null && invitationVisible) countdownStart = Date.now() + previewSeconds * 1000;
    // T210: start the one-second welcome once card 1 is visible, even after the event starts.
    if (miniCountdown && miniCountdownStart === null && invitationVisible && !document.hidden && cards[current] === front) {
      miniCountdownStart = Date.now() + 1000;
    }
    const deadline = miniCountdown ? miniCountdownStart : countdownStart;
    const remaining = deadline === null ? (miniCountdown ? 1 : Math.ceil(previewSeconds)) : Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
    if (!remaining) {
      countdown.querySelectorAll('[data-count]').forEach(function (element) { element.textContent = '00'; });
      const canCelebrate = !startedOnLoad || eventDay || countdownPreview;
      // An already-started party waits for card 1; a live countdown can finish anywhere in the invitation.
      if (!celebrated && canCelebrate && invitationVisible && !document.hidden &&
          (!startedOnLoad || cards[current] === front)) {
        celebrated = true;
        if (!reduced.matches) fireworks();
      }
      if (!fireworksRunning && (!miniCountdown || celebrated)) partyTime();
      return;
    }
    const values = [Math.floor(remaining / 86400), Math.floor(remaining / 3600) % 24, Math.floor(remaining / 60) % 60, remaining % 60];
    countdown.querySelectorAll('[data-count]').forEach(function (element, index) {
      const value = String(values[index]).padStart(2, '0');
      if (element.textContent === value) return;
      element.textContent = value;
      if (opened && !document.hidden && !reduced.matches && animation) animation.fromTo(element, { y: 8, opacity: 0 }, { y: 0, opacity: 1, duration: .25, overwrite: true });
    });
    const minute = Math.floor(remaining / 60);
    if (minute !== lastMinute) {
      countdown.setAttribute('aria-label', values[0] + ' days, ' + values[1] + ' hours, ' + values[2] + ' minutes until the holiday party');
      lastMinute = minute;
    }
  }
  tick();
  setInterval(tick, 1000);
  // Observe opening/navigation after initialization, including direct-open links.
  const countdownObserver = new MutationObserver(tick);
  countdownObserver.observe(content, { attributes: true, attributeFilter: ['hidden', 'inert'] });
  countdownObserver.observe(front, { attributes: true, attributeFilter: ['class'] });
  document.addEventListener('visibilitychange', tick);


  function calendarDate(date) { return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, ''); }
  const invitationUrl = location.origin + '/project-details-subin-holiday.html';
  const calendarDescription = 'Join us for the Subin Law Holiday Party 2026. Invitation: ' + invitationUrl;
  const calendarLocation = [HOLIDAY_EVENT.venue, HOLIDAY_EVENT.address].filter(Boolean).join(', ');
  const googleUrl = 'https://calendar.google.com/calendar/render?' + new URLSearchParams({
    action: 'TEMPLATE', text: HOLIDAY_EVENT.title, dates: calendarDate(start) + '/' + calendarDate(end),
    details: calendarDescription, location: calendarLocation
  });
  const outlookQuery = new URLSearchParams({ path: '/calendar/action/compose', rru: 'addevent',
    subject: HOLIDAY_EVENT.title, startdt: start.toISOString(), enddt: end.toISOString(),
    body: calendarDescription, location: calendarLocation });
  const providers = [
    { label: 'Apple Calendar', brand: 'apple', url: 'calendar.php' },
    { label: 'Google Calendar', brand: 'google-calendar', url: googleUrl },
    { label: 'Outlook.com', brand: 'outlook', url: 'https://outlook.live.com/calendar/0/deeplink/compose?' + outlookQuery },
    { label: 'Outlook / Office 365', brand: 'outlook', url: 'https://outlook.office.com/calendar/0/deeplink/compose?' + outlookQuery }
  ];
  if (/Android/i.test(navigator.userAgent)) providers.unshift(providers.splice(1, 1)[0]);
  const closeCalendars = [];
  document.querySelectorAll('.calendar-button').forEach(function (button, menuIndex) {
    const menu = document.createElement('ul');
    menu.id = 'calendar-menu-' + menuIndex;
    menu.className = 'calendar-menu mxd-select-glass__menu liquid-glass';
    menu.setAttribute('role', 'menu');
    menu.setAttribute('aria-label', 'Add to calendar');
    menu.setAttribute('aria-hidden', 'true');
    menu.inert = true;
    button.setAttribute('aria-haspopup', 'menu');
    button.setAttribute('aria-expanded', 'false');
    button.setAttribute('aria-controls', menu.id);
    const options = providers.map(function (provider) {
      const item = document.createElement('li');
      item.setAttribute('role', 'none');
      const link = document.createElement('a');
      link.href = provider.url;
      link.setAttribute('role', 'menuitem');
      link.tabIndex = -1;
      if (provider.url !== 'calendar.php') { link.target = '_blank'; link.rel = 'noopener noreferrer'; }
      // Brand artwork is local; Apple inherits the menu's theme color.
      let icon;
      if (provider.brand === 'apple') {
        icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        icon.setAttribute('viewBox', '0 0 24 24');
        icon.setAttribute('fill', 'currentColor');
        icon.setAttribute('aria-hidden', 'true');
        icon.setAttribute('focusable', 'false');
        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        path.setAttribute('d', 'M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701');
        icon.append(path);
      } else {
        icon = document.createElement('img');
        icon.src = 'assets/img/brands/' + provider.brand + '.svg';
        icon.alt = '';
      }
      icon.setAttribute('class', 'calendar-brand');
      icon.setAttribute('width', '24');
      icon.setAttribute('height', '24');
      link.append(icon, document.createTextNode(provider.label));
      item.append(link); menu.append(item);
      link.addEventListener('click', close);
      return link;
    });
    // Portal outside the transformed deck so no card can clip the menu.
    document.body.append(menu);
    function positionMenu() {
      const rect = button.getBoundingClientRect();
      const viewport = window.visualViewport;
      const left = viewport ? viewport.offsetLeft : 0;
      const top = viewport ? viewport.offsetTop : 0;
      const width = viewport ? viewport.width : innerWidth;
      const height = viewport ? viewport.height : innerHeight;
      menu.style.width = Math.min(280, width - 32) + 'px';
      const below = Math.max(0, top + height - rect.bottom - 16);
      const above = Math.max(0, rect.top - top - 16);
      const opensAbove = below < Math.min(menu.scrollHeight, 360) && above > below;
      menu.style.maxHeight = Math.min(360, opensAbove ? above : below) + 'px';
      menu.style.left = Math.max(left + 16, Math.min(rect.left, left + width - menu.offsetWidth - 16)) + 'px';
      menu.style.top = (opensAbove ? rect.top - menu.offsetHeight - 8 : rect.bottom + 8) + 'px';
      menu.style.transformOrigin = opensAbove ? '50% 100%' : '50% 0';
    }
    function close() {
      if (!menu.classList.contains('is-open')) return;
      button.focus({ preventScroll: true });
      menu.classList.remove('is-open'); menu.style.removeProperty('visibility'); menu.inert = true;
      menu.setAttribute('aria-hidden', 'true'); button.setAttribute('aria-expanded', 'false');
    }
    closeCalendars.push(close);
    function open(last) {
      menu.inert = false; menu.setAttribute('aria-hidden', 'false');
      positionMenu(); menu.style.visibility = 'visible'; menu.classList.add('is-open'); button.setAttribute('aria-expanded', 'true');
      // Focus after the opening transition has made the panel focusable.
      setTimeout(function () {
        if (menu.classList.contains('is-open')) options[last ? options.length - 1 : 0].focus({ preventScroll: true });
      }, reduced.matches ? 0 : 340);
    }
    button.addEventListener('click', function () { if (menu.classList.contains('is-open')) close(); else open(false); });
    button.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') { event.preventDefault(); close(); }
      if (event.key === 'Tab') close();
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault(); event.stopPropagation(); open(event.key === 'ArrowUp');
      }
    });
    menu.addEventListener('keydown', function (event) {
      const index = options.indexOf(document.activeElement);
      let next;
      if (event.key === 'ArrowDown' || event.key === 'ArrowRight') next = (index + 1) % options.length;
      if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') next = (index + options.length - 1) % options.length;
      if (event.key === 'Home') next = 0;
      if (event.key === 'End') next = options.length - 1;
      if (next !== undefined) { event.preventDefault(); options[next].focus(); }
      if (event.key === 'Escape') { event.preventDefault(); close(); }
      if (event.key === 'Tab') close();
      if (event.key === ' ') { event.preventDefault(); options[index].click(); }
    });
    document.addEventListener('click', function (event) {
      if (!button.contains(event.target) && !menu.contains(event.target)) close();
    });
    window.addEventListener('resize', close);
    window.addEventListener('scroll', function () { if (menu.classList.contains('is-open')) positionMenu(); }, { passive: true, capture: true });
    if (window.visualViewport) window.visualViewport.addEventListener('resize', close);
  });

  const form = document.querySelector('#rsvp-form');
  iosTick(envelope);
  iosTick(form.querySelector('button[type="submit"]'));
  // Hidden select values need explicit validation; keep native field validity checks.
  form.noValidate = true;
  const closeSelects = [];
  const resetSelects = [];
  const selectSetters = {};
  let settingSelect = false;
  form.querySelectorAll('.mxd-select-glass').forEach(function (wrap) {
    const trigger = wrap.querySelector('button');
    const input = wrap.querySelector('[data-select-input]');
    const value = wrap.querySelector('[data-select-value]');
    const menu = wrap.querySelector('[role="listbox"]');
    const options = Array.from(menu.querySelectorAll('[role="option"]'));
    const initialValue = input.value;
    let active = Math.max(0, options.findIndex(function (option) { return option.dataset.value === input.value; }));
    // Escape transformed cards so the panel can overlay the remaining fields.
    document.body.appendChild(menu);
    function positionMenu() {
      const rect = trigger.getBoundingClientRect();
      const spaceBelow = innerHeight - rect.bottom - 16;
      const spaceAbove = rect.top - 16;
      const above = spaceBelow < Math.min(menu.scrollHeight, 360) && spaceAbove > spaceBelow;
      menu.style.maxHeight = Math.max(60, Math.min(360, above ? spaceAbove : spaceBelow)) + 'px';
      menu.style.width = rect.width + 'px';
      menu.style.left = rect.left + 'px';
      menu.style.top = (above ? rect.top - menu.offsetHeight - 8 : rect.bottom + 8) + 'px';
      menu.style.transformOrigin = above ? '50% 100%' : '50% 0';
    }
    function highlight() {
      options.forEach(function (option, index) { option.classList.toggle('is-active', index === active); });
      trigger.setAttribute('aria-activedescendant', options[active].id);
      options[active].scrollIntoView({ block: 'nearest' });
    }
    function close() {
      wrap.classList.remove('is-open'); menu.classList.remove('is-open');
      trigger.setAttribute('aria-expanded', 'false'); trigger.removeAttribute('aria-activedescendant');
      menu.inert = true; menu.setAttribute('aria-hidden', 'true');
    }
    closeSelects.push(close);
    resetSelects.push(function () {
      close();
      input.value = initialValue;
      active = Math.max(0, options.findIndex(function (option) { return option.dataset.value === initialValue; }));
      value.textContent = options[active].textContent;
      trigger.dataset.empty = String(!initialValue);
      options.forEach(function (option, index) {
        option.setAttribute('aria-selected', String(index === active));
        option.classList.remove('is-active');
      });
    });
    function open() {
      closeSelects.forEach(function (closeOther) { closeOther(); });
      menu.classList.remove('is-choosing');
      active = Math.max(0, options.findIndex(function (option) { return option.dataset.value === input.value; }));
      menu.inert = false; menu.setAttribute('aria-hidden', 'false');
      positionMenu(); wrap.classList.add('is-open'); menu.classList.add('is-open');
      trigger.setAttribute('aria-expanded', 'true'); highlight();
    }
    selectSetters[wrap.dataset.select] = function (selected) {
      const index = options.findIndex(function (option) { return !option.hidden && option.dataset.value === selected; });
      if (index < 0) return false;
      settingSelect = true;
      try { choose(index, false); } finally { settingSelect = false; }
      return true;
    };
    function choose(index, focus) {
      if (options[index].hidden) return;
      input.value = options[index].dataset.value;
      value.textContent = options[index].textContent;
      trigger.dataset.empty = String(!input.value);
      options.forEach(function (option, i) { option.setAttribute('aria-selected', String(i === index)); });
      // Keep selection feedback brief; other dismissals retain the popover motion.
      if (menu.classList.contains('is-open')) menu.classList.add('is-choosing');
      close();
      if (focus !== false) trigger.focus({ preventScroll: true });
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }
    trigger.addEventListener('click', function () { if (wrap.classList.contains('is-open')) close(); else open(); });
    trigger.addEventListener('keydown', function (event) {
      const isOpen = wrap.classList.contains('is-open');
      if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
        event.preventDefault();
        if (!isOpen) open();
        else if (event.key === 'Home') active = 0;
        else if (event.key === 'End') active = options.length - 1;
        else {
          do { active = (active + (event.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length; } while (options[active].hidden);
        }
        while (options[active].hidden) active--;
        highlight();
      } else if (isOpen && (event.key === 'Enter' || event.key === ' ')) {
        event.preventDefault(); choose(active);
      } else if (event.key === 'Escape' && isOpen) { event.preventDefault(); close(); }
      else if (event.key === 'Tab') close();
    });
    options.forEach(function (option, index) { option.addEventListener('click', function () { choose(index); }); });
    document.addEventListener('pointerdown', function (event) { if (!wrap.contains(event.target) && !menu.contains(event.target)) close(); });
    trigger.addEventListener('blur', close);
    // Keep focus on the combobox while a pointer chooses an option.
    menu.addEventListener('mousedown', function (event) { event.preventDefault(); });
    window.addEventListener('resize', close);
    window.addEventListener('scroll', function () { if (wrap.classList.contains('is-open')) positionMenu(); }, { passive: true, capture: true });
  });
  const roleOther = document.querySelector('.role-other-fields');
  const roleOtherInput = form.elements.namedItem('Role Other');
  function toggleRoleOther(other, focus) {
    prepareGlowFields(roleOther, other);
    roleOther.classList.toggle('is-visible', other);
    roleOther.inert = !other;
    roleOther.setAttribute('aria-hidden', String(!other));
    roleOtherInput.disabled = !other;
    roleOtherInput.required = other;
    if (!other) { roleOtherInput.value = ''; validate(roleOtherInput); }
    else if (focus) roleOtherInput.focus({ preventScroll: true });
  }
  resetSelects.push(function () { toggleRoleOther(false); });
  const guest = document.querySelector('.guest-fields');
  const status = document.querySelector('#form-status');
  const requiredMessages = {
    'Role': 'Please select your role.',
    'Role Other': 'Please tell us your role.',
    'First Name': 'Please enter your first name.',
    'Last Name': 'Please enter your last name.',
    'E-mail': 'Please enter a valid email address.',
    'Phone Number': 'Please enter your phone number.',
      'Company': 'Please tell us where you work.',
    'Guest First Name': "Please enter your guest's first name.",
    'Guest Last Name': "Please enter your guest's last name."
  };
  function normalizeInstagram(value) {
    const trimmed = value.trim();
    const username = /^(?:https?:\/\/)?(?:www\.)?instagram\.com\//i.test(trimmed)
      ? trimmed.replace(/^(?:https?:\/\/)?(?:www\.)?instagram\.com\//i, '').replace(/[/?#].*$/, '') : trimmed;
    return username.replace(/^@/, '');
  }
  function validate(input) {
    const id = (input.getAttribute('aria-describedby') || '').split(/\s+/)[0];
    if (!id) return;
    // Clear the previous custom error before reading the native validity flags.
    input.setCustomValidity('');
    let message = '';
    if (!input.disabled && (input.name === 'Birth Month' || input.name === 'Birth Day')) {
      const month = form.elements.namedItem('Birth Month').value;
      const day = form.elements.namedItem('Birth Day').value;
      if (input.name === 'Birth Month' && day && !month) message = 'Please choose the month, too.';
      if (input.name === 'Birth Day' && month && !day) message = 'Please choose the day, too.';
      if (input.name === 'Birth Day' && day && Number(day) > birthdayMaxDay()) message = 'Please choose a valid day.';
    }
    else if (input.name === 'Role' && !input.value) message = requiredMessages.Role;
    else if (input.name === 'Role Other' && !input.disabled && !input.value.trim()) message = requiredMessages['Role Other'];
      else if (input.name === 'Company' && !input.disabled && !input.value.trim()) message = requiredMessages.Company;
    else if (input.name === 'Instagram' && !input.disabled && input.value.trim() && !/^[A-Za-z0-9._]{1,30}$/.test(normalizeInstagram(input.value))) message = "That doesn't look like an Instagram username.";
    else if (!input.disabled && !input.validity.valid) {
      if (input.validity.valueMissing) message = requiredMessages[input.name] || 'Please complete this field.';
      else if (input.type === 'email') message = 'Please enter a valid email address.';
      else if (input.validity.tooLong) message = 'Please use no more than ' + input.maxLength + ' characters.';
      else message = 'Please enter a valid value.';
    }
    input.setCustomValidity(message);
    document.getElementById(id).textContent = message;
    input.setAttribute('aria-invalid', String(Boolean(message)));
    if (input.matches('[data-select-input]')) input.closest('[data-select]').querySelector('button').setAttribute('aria-invalid', String(Boolean(message)));
  }
  form.addEventListener('invalid', function (event) { validate(event.target); }, true);
  form.addEventListener('input', function (event) { validate(event.target); });
  form.addEventListener('change', function (event) {
    if (event.target.name === 'Role') {
      validate(event.target);
      toggleRoleOther(event.target.value === 'Other', !settingSelect);
    }
    if (event.target.name !== 'Will you bring one guest?') return;
    const yes = event.target.value === 'Yes';
    prepareGlowFields(guest, yes);
    guest.classList.toggle('is-visible', yes);
    guest.inert = !yes;
    guest.setAttribute('aria-hidden', String(!yes));
    guest.querySelectorAll('input').forEach(function (input) {
      input.disabled = !yes;
      input.required = yes && input.name !== 'Guest Middle Initial';
      if (!yes) validate(input);
    });
  });
  // Reuse the invitation event data and formatters for both ticket states.
  const ticketEvent = {
    summary: new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short', month: 'short', day: 'numeric' }).format(start) + ' \u00b7 ' + timeFormat.format(start) + ' \u00b7 ' + HOLIDAY_EVENT.venue,
    title: HOLIDAY_EVENT.title.replace(/^Subin Law\s*/, ''),
    date: dateFormat.format(start),
    time: timeFormat.format(start) + ' – ' + timeFormat.format(end) + ' (New York time)',
    venue: [HOLIDAY_EVENT.venue, HOLIDAY_EVENT.address].filter(Boolean).join(', ')
  };
  document.querySelectorAll('[data-ticket-event]').forEach(function (element) {
    element.textContent = ticketEvent[element.dataset.ticketEvent];
  });
  function fullName(data, prefix) {
    const middle = String(data.get(prefix + 'Middle Initial') || '').trim().replace(/\.+$/, '');
    return [data.get(prefix + 'First Name'), middle ? middle + '.' : '', data.get(prefix + 'Last Name')]
      .map(function (value) { return String(value || '').trim(); }).filter(Boolean).join(' ');
  }
  function drawQR(target, payload, accessible) {
    if (typeof qrcode !== 'function') return;
    const qr = qrcode(0, 'M');
    qr.addData(payload);
    qr.make();
    // Parse only library-generated SVG; personal details always use textContent.
    target.innerHTML = qr.createSvgTag({ cellSize: 4, margin: 16, scalable: true });
    const svg = target.querySelector('svg');
    if (accessible) {
      svg.setAttribute('role', 'img');
      svg.setAttribute('aria-label', 'Your pass QR code');
    } else svg.setAttribute('aria-hidden', 'true');
  }
  const preview = document.querySelector('#ticket-preview');
  const ghostQR = document.querySelector('#ticket-ghost-qr');
  drawQR(ghostQR, 'Holiday Party 2026 preview', false);
  function resetPreviewQR() {
    preview.classList.remove('ticket-reveal');
    if (preview.dataset.realQr === 'true') drawQR(ghostQR, 'Holiday Party 2026 preview', false);
    preview.dataset.realQr = 'false';
    preview.querySelector('.ticket-number').textContent = 'N\u00ba HP26-\u00b7\u00b7\u00b7\u00b7\u00b7\u00b7';
  }
  function ticketRole(data) {
    const role = data.get('Role') || '';
    const other = String(data.get('Role Other') || '').trim();
    return role === 'Other' && other ? 'Other: ' + other : role;
  }
  function updatePreview() {
    const previousHeight = back.offsetHeight;
    resetPreviewQR();
    const data = new FormData(form);
    const bringsGuest = data.get('Will you bring one guest?') === 'Yes';
    document.querySelector('#ticket-name').textContent = fullName(data, '') || 'Your name';
    document.querySelector('#ticket-role').textContent = ticketRole(data);
    const guestLine = document.querySelector('#ticket-guest');
    guestLine.hidden = !bringsGuest;
    guestLine.textContent = '+ 1 guest: ' + (fullName(data, 'Guest ') || 'Guest name');
    document.querySelector('#ticket-admit').textContent = bringsGuest ? 'Admit two' : 'Admit one';
    const fields = ['Role', 'First Name', 'Last Name', 'E-mail', 'Phone Number'];
    if (returningMode) fields.push('Company');
    if (data.get('Role') === 'Other') fields.push('Role Other');
    if (bringsGuest) fields.push('Guest First Name', 'Guest Last Name');
    const completed = fields.filter(function (name) { return String(data.get(name) || '').trim(); }).length;
    const ghostImage = ghostQR.querySelector('svg');
    if (ghostImage) ghostImage.style.opacity = String(.15 + .85 * completed / fields.length);
    preview.querySelector('.ticket-ghost small').textContent = completed === fields.length
      ? 'Ready \u2014 send your RSVP to get your pass'
      : 'Complete your details to generate your pass';
    updateStackHeight();
    // The ticket preview can resize immediately, ahead of the fields' delay.
    if (back.classList.contains('is-resizing') && back.offsetHeight !== previousHeight) beginGlowResize(back, true);
  }
  // Returning guests complete only missing details; the server enforces the list values.
  const prefillEmail = form.elements.namedItem('E-mail');
  const prefillStatus = document.querySelector('#prefill-status');
  const returningFields = form.querySelector('.returning-fields');
  const returningHeading = document.querySelector('#returning-heading');
  const personalNames = ['E-mail', 'First Name', 'Middle Initial', 'Last Name', 'Role', 'Role Other', 'Phone Number'];
  function personalField(name) {
    const input = form.elements.namedItem(name);
    return name === 'Role Other' ? roleOther : input.closest('.form-field, [data-select]');
  }
  let returningMode = false;
  function leaveReturningMode() {
    prepareGlowFields(returningFields, false, true);
    returningMode = false;
    rsvpTitle.textContent = 'Celebrate with us';
    prefillStatus.textContent = '';
    personalNames.forEach(function (name) { personalField(name).classList.remove('returning-detail-hidden'); });
    returningHeading.hidden = true;
    document.querySelector('.returning-intro').hidden = true;
    document.querySelector('.form-intro').hidden = false;
    closeSelects.forEach(function (close) { close(); });
    returningFields.classList.remove('is-visible');
    returningFields.inert = true;
    returningFields.setAttribute('aria-hidden', 'true');
    returningFields.querySelectorAll('input, button').forEach(function (input) {
      input.disabled = true; input.required = false;
      if (input.tagName !== 'INPUT') return;
      input.value = input.type === 'checkbox' ? 'Yes' : '';
      input.checked = false;
      validate(input);
    });
    selectSetters['birth-month']('');
    selectSetters['birth-day']('');
    updateStackHeight();
  }
  function enterReturningMode(person) {
    prepareGlowFields(returningFields, true, true);
    returningMode = true;
    const data = new FormData(form);
    const greeting = document.createElement('span');
    greeting.className = 'returning-greeting';
    greeting.textContent = 'Welcome back,';
    const name = document.createElement('span');
    name.className = 'returning-name';
    name.textContent = [person.title, fullName(data, '')].filter(Boolean).join(' '); // honorific stays with the name
    rsvpTitle.replaceChildren(greeting, document.createTextNode(' '), name);
    prefillStatus.textContent = '';
    returningHeading.hidden = false;
    document.querySelector('.returning-intro').hidden = false;
    document.querySelector('.form-intro').hidden = true;
    closeSelects.forEach(function (close) { close(); });
    const keys = { 'First Name': 'first', 'Middle Initial': 'middle', 'Last Name': 'last', 'Role': 'role', 'Phone Number': 'phone' };
    personalNames.forEach(function (name) {
      const filled = name === 'E-mail' || name === 'Middle Initial' ||
        (name === 'Role Other' ? person.role.startsWith('Other: ') || person.role !== 'Other' : Boolean(person[keys[name]]));
      personalField(name).classList.toggle('returning-detail-hidden', filled);
    });
    returningFields.classList.add('is-visible');
    returningFields.inert = false;
    returningFields.setAttribute('aria-hidden', 'false');
    returningFields.querySelectorAll('input, button').forEach(function (input) {
      input.disabled = false; input.required = input.name === 'Company';
    });
    const missing = personalNames.map(function (name) { return form.elements.namedItem(name); }).find(function (input) {
      return !input.disabled && !personalField(input.name).classList.contains('returning-detail-hidden');
    });
    const focus = missing && missing.name === 'Role' ? document.querySelector('#role-trigger') : missing || form.elements.namedItem('Company');
    focus.focus({ preventScroll: true });
    updateStackHeight();
  }
  document.querySelector('#returning-not-you').addEventListener('click', function () {
    invalidatePassImage();
    prefillChanged();
    selectSetters.role('');
    personalNames.forEach(function (name) {
      const input = form.elements.namedItem(name);
      input.value = '';
      input.setCustomValidity('');
      input.removeAttribute('aria-invalid');
      document.getElementById(input.getAttribute('aria-describedby')).textContent = '';
    });
    document.querySelector('#role-trigger').removeAttribute('aria-invalid');
    prefillEmail.focus({ preventScroll: true });
    updatePreview();
  });
  function birthdayMaxDay() {
    const month = Number(form.elements.namedItem('Birth Month').value);
    return month ? [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1] : 31;
  }
  form.addEventListener('change', function (event) {
    if (!['Birth Month', 'Birth Day'].includes(event.target.name)) return;
    const max = birthdayMaxDay();
    document.querySelectorAll('#birth-day-menu [role="option"]').forEach(function (option) { option.hidden = Number(option.dataset.value) > max; });
    const day = form.elements.namedItem('Birth Day');
    if (Number(day.value) > max) selectSetters['birth-day']('');
    validate(form.elements.namedItem('Birth Month'));
    validate(day);
    updateStackHeight();
  });
  const instagramInput = form.elements.namedItem('Instagram');
  function formatInstagram() {
    if (instagramInput.disabled) return;
    const username = normalizeInstagram(instagramInput.value);
    if (/^[A-Za-z0-9._]{1,30}$/.test(username)) instagramInput.value = '@' + username;
    validate(instagramInput);
  }
  instagramInput.addEventListener('blur', formatInstagram);
  let prefillTimer;
  let lastPrefillEmail = '';
  let prefillVersion = 0;
  function normalizedEmail() { return prefillEmail.value.trim().toLowerCase(); }
  function prefillChanged() {
    ++prefillVersion;
    clearTimeout(prefillTimer);
    leaveReturningMode();
    lastPrefillEmail = '';
    updatePreview();
  }
  resetSelects.push(function () {
    prefillChanged();
    lastPrefillEmail = '';
  });
  async function lookupPrefill() {
    clearTimeout(prefillTimer);
    const email = normalizedEmail();
    if (!prefillEmail.checkValidity() || !email || email === lastPrefillEmail) return;
    lastPrefillEmail = email;
    const version = ++prefillVersion;
    try {
      let person;
      if (RSVP_SIMULATE) {
        person = email === 'guest2025@example.com'
          ? { ok: true, title: 'Mr.', first: 'Alex', middle: 'J', last: 'Example', role: 'Other: District Leader', phone: '(212) 555-0100' } : null;
      } else {
        const response = await fetch('prefill.php', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: email }) });
        if (!response.ok) return;
        person = await response.json();
      }
      if (version !== prefillVersion || email !== normalizedEmail() || !person || person.ok !== true ||
          !['first', 'middle', 'last', 'role'].every(function (key) { return typeof person[key] === 'string'; })) return;
      [['First Name', 'first'], ['Middle Initial', 'middle'], ['Last Name', 'last'], ['Phone Number', 'phone']].forEach(function (entry) {
        const input = form.elements.namedItem(entry[0]);
        if (person[entry[1]]) {
          input.value = person[entry[1]];
          validate(input);
        }
      });
      if (person.role) {
        const other = person.role.startsWith('Other: ');
        if (selectSetters.role(other ? 'Other' : person.role)) {
          if (other) roleOtherInput.value = person.role.slice(7);
          if (other || person.role === 'Other') validate(roleOtherInput);
        }
      }
      enterReturningMode(person);
      updatePreview();
    } catch (error) { /* An unavailable lookup never blocks registration. */ }
  }
  prefillEmail.addEventListener('input', function () {
    prefillChanged();
    prefillTimer = setTimeout(lookupPrefill, 600);
  });
  prefillEmail.addEventListener('change', function () {
    // A change may arrive without input (for example, browser autofill).
    if (normalizedEmail() !== lastPrefillEmail) prefillChanged();
    validate(prefillEmail);
    lookupPrefill();
  });
  form.addEventListener('input', updatePreview);
  form.addEventListener('change', updatePreview);
  updatePreview();
  // T179: storage is optional; malformed or unavailable storage never blocks the RSVP.
  const findView = document.querySelector('#find-ticket');
  const findForm = document.querySelector('#find-ticket-form');
  const findStatus = document.querySelector('#find-status');
  let activeToken = null;
  let passLoadVersion = 0;
  function storedPasses() {
    try {
      const values = JSON.parse(localStorage.getItem(passesKey) || '[]');
      const seen = new Set();
      return (Array.isArray(values) ? values : []).filter(function (item) {
        if (!item || typeof item.token !== 'string' || !/^[a-f0-9]{32}$/.test(item.token) || typeof item.name !== 'string' || seen.has(item.token)) return false;
        seen.add(item.token); return true;
      }).slice(0, 10).map(function (item) { return { token: item.token, name: item.name }; });
    } catch (error) { return []; }
  }
  function savePass(token, name) {
    try {
      localStorage.setItem(passesKey, JSON.stringify([{ token: token, name: name }].concat(storedPasses().filter(function (item) { return item.token !== token; })).slice(0, 10)));
    } catch (error) {}
  }
  function removePass(token) {
    try { localStorage.setItem(passesKey, JSON.stringify(storedPasses().filter(function (item) { return item.token !== token; }))); } catch (error) {}
  }
  // T189: the envelope offers the saved passes first; "Open invitation" below it keeps the normal path.
  function updateEnvelopeLabel(count) {
    const label = count > 1 ? 'View my passes' : count ? 'View my pass' : 'Open invitation';
    envelope.querySelector('.envelope-pill-label').textContent = label;
    document.querySelector('#open-invitation-link').hidden = !count;
    document.querySelector('#envelope-find-link').hidden = Boolean(count);
  }
  function updateOtherTickets() {
    const other = document.querySelector('#other-tickets');
    // In pass mode the arrows replace "My other tickets" (T189).
    other.hidden = passMode || !storedPasses().some(function (item) { return item.token !== activeToken; });
    const box = document.querySelector('#ticket-secondary-actions');
    box.hidden = Array.from(box.children).every(function (element) { return element.hidden; });
  }
  // T192: beside "Find my ticket", a link to the passes saved on this device ("My passes"), instead of listing them.
  function updateSavedLink() {
    const count = storedPasses().length;
    const link = document.querySelector('#saved-passes-link');
    link.hidden = !count;
    link.textContent = count > 1 ? 'View my passes' : 'View my pass';
  }
  function showRsvp() {
    ++passLoadVersion;
    closeCalendars.forEach(function (close) { close(); });
    findView.hidden = true;
    document.querySelector('#rsvp-success').hidden = true;
    form.hidden = false; form.style.removeProperty('opacity'); preview.hidden = false;
    document.querySelector('#ticket-perforation').hidden = false;
    rsvpTitle.hidden = false; document.querySelector('.form-intro').hidden = returningMode;
    document.querySelector('.returning-intro').hidden = !returningMode;
    back.setAttribute('aria-labelledby', 'rsvp-title');
    history.replaceState(null, '', location.pathname + location.search + '#rsvp');
    updatePreview(); rsvpTitle.focus({ preventScroll: true });
  }
  function showFindTickets() {
    ++passLoadVersion;
    closeCalendars.forEach(function (close) { close(); });
    closeSelects.forEach(function (close) { close(); });
    form.hidden = true; preview.hidden = false; rsvpTitle.hidden = true;
    document.querySelector('#ticket-perforation').hidden = false;
    document.querySelector('.form-intro').hidden = true;
    document.querySelector('.returning-intro').hidden = true;
    document.querySelector('#rsvp-success').hidden = true;
    findView.hidden = false; findStatus.textContent = '';
    updateFindPreview();
    updateSavedLink(); back.setAttribute('aria-labelledby', 'find-ticket-title');
    updateStackHeight(); document.querySelector('#find-ticket-title').focus({ preventScroll: true });
  }
  function openStoredPass(token) {
    history.replaceState(null, '', location.pathname + location.search + '#pass=' + token);
    loadPass();
  }
  // T194: other saved passes open "My passes"; the lookup is its own view, reached from the envelope.
  document.querySelector('#other-tickets').addEventListener('click', function () { showMyPasses(); });
  window.addEventListener('storage', function (event) {
    if (event.key !== passesKey && event.key !== null) return;
    updateSavedLink(); updateOtherTickets(); updateStackHeight();
  });
  function updateFindPreview() {
    resetPreviewQR();
    document.querySelector('#ticket-name').textContent = 'Your name';
    document.querySelector('#ticket-role').textContent = '';
    document.querySelector('#ticket-guest').hidden = true;
    document.querySelector('#ticket-admit').textContent = 'Admit one';
    const fields = Array.from(findForm.querySelectorAll('input'));
    const completed = fields.filter(function (input) { return input.value.trim(); }).length;
    const svg = ghostQR.querySelector('svg');
    if (svg) svg.style.opacity = String(.15 + .85 * completed / fields.length);
    preview.querySelector('.ticket-ghost small').textContent = 'Enter your email and phone to find your pass';
    updateStackHeight();
  }
  function fillFoundPreview(saved, token) {
    document.querySelector('#ticket-name').textContent = saved.name;
    document.querySelector('#ticket-role').textContent = saved.role;
    const guestLine = document.querySelector('#ticket-guest');
    guestLine.hidden = !saved.guestName;
    guestLine.textContent = '+ 1 guest: ' + (saved.guestName || '');
    document.querySelector('#ticket-admit').textContent = saved.guestName ? 'Admit two' : 'Admit one';
    preview.querySelector('.ticket-number').textContent = 'N\u00ba HP26-' + token.slice(0, 6).toUpperCase();
    preview.dataset.realQr = 'true';
    drawQR(ghostQR, location.origin + '/project-details-subin-holiday.html' /* DEMO: project URL */, true);
    const svg = ghostQR.querySelector('svg');
    if (svg) svg.style.opacity = '1';
    preview.querySelector('.ticket-ghost small').textContent = saved.status === 'Approved' ? 'Confirmed' : saved.status === 'Declined' ? 'Inactive' : 'Pending confirmation';
    preview.classList.add('ticket-reveal');
    updateStackHeight();
  }
  function validateFind(input) {
    validate(input);
    if (input.type === 'tel' && input.value && !/^[0-9]{7,20}$/.test(input.value.replace(/[ +().-]/g, ''))) {
      const message = 'Please enter a valid value.';
      input.setCustomValidity(message); input.setAttribute('aria-invalid', 'true');
      document.getElementById(input.getAttribute('aria-describedby')).textContent = message;
    }
  }
  findForm.addEventListener('input', function (event) { validateFind(event.target); if (!finding) updateFindPreview(); });
  let finding = false;
  findForm.addEventListener('submit', async function (event) {
    event.preventDefault();
    if (finding) return;
    findForm.querySelectorAll('input').forEach(validateFind);
    const invalid = findForm.querySelector('[aria-invalid="true"]');
    if (invalid) { invalid.focus(); updateStackHeight(); return; }
    finding = true;
    const version = passLoadVersion;
    const button = findForm.querySelector('[type="submit"]');
    button.disabled = true; findStatus.textContent = 'Finding your ticket...';
    const controller = new AbortController();
    const timeout = setTimeout(function () { controller.abort(); }, 20000);
    try {
      const response = RSVP_SIMULATE ? { status: 404 } : await fetch('find.php', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, cache: 'no-store', signal: controller.signal,
        body: JSON.stringify({ email: document.querySelector('#find-email').value.trim(), phone: document.querySelector('#find-phone').value })
      });
      if (version !== passLoadVersion) return;
      if (response.status === 200) {
        const result = await response.json();
        if (version !== passLoadVersion) return;
        if (!result.ok || typeof result.token !== 'string' || !/^[a-f0-9]{32}$/.test(result.token)) throw new Error('Invalid pass');
        const saved = await fetchPass(result.token, controller.signal);
        if (version !== passLoadVersion) return;
        fillFoundPreview(saved, result.token);
        findStatus.textContent = 'Ticket found';
        await new Promise(function (resolve) { setTimeout(resolve, reduced.matches ? 500 : 1200); });
        if (version !== passLoadVersion) return;
        // T194: the found pass is saved on this device and opens in "My passes", first.
        savePass(result.token, saved.name);
        showMyPasses(result.token);
      } else {
        findStatus.textContent = response.status === 404 ? "We couldn't find a ticket with those details. Check the email and phone you used to register."
          : response.status === 429 ? 'Too many attempts. Please try again in 15 minutes.' : 'Something went wrong. Please try again.';
      }
    } catch (error) {
      if (version === passLoadVersion) findStatus.textContent = 'Something went wrong. Please try again.';
    } finally {
      clearTimeout(timeout); finding = false; button.disabled = false; updateStackHeight();
    }
  });

  function preparePass(data, token, saved) {
    invalidatePassImage();
    if (saved && !navigator.onLine) saved = Object.assign({}, saved, { offline: true, wallet: false });
    const success = document.querySelector('#rsvp-success');
    document.querySelector('#register-another-action').hidden = Boolean(saved);
    const hasToken = (saved || typeof qrcode === 'function') && typeof token === 'string' && /^[a-f0-9]{32}$/i.test(token);
    document.querySelector('#ticket-pass').hidden = !hasToken;
    const firstName = saved ? String(saved.name || '').trim().split(/\s+/)[0] : String(data.get('First Name') || '').trim();
    document.querySelector('#rsvp-success-eyebrow').textContent = hasToken ? 'Your pass' : "You're on the list";
    document.querySelector('#rsvp-success-title').textContent = firstName ? 'Dear ' + firstName + ',' : 'Dear guest,';
    activeToken = hasToken ? token : null;
    if (typeof token === 'string' && /^[a-f0-9]{32}$/.test(token)) savePass(token, saved ? saved.name : fullName(data, ''));
    updateOtherTickets();
    if (!hasToken) return success;
    const bringsGuest = saved ? Boolean(saved.guestName) : data.get('Will you bring one guest?') === 'Yes';
    document.querySelector('#pass-name').textContent = saved ? saved.name : fullName(data, '');
    document.querySelector('#pass-role').textContent = saved ? saved.role : ticketRole(data);
    const guestLine = document.querySelector('#pass-guest');
    guestLine.hidden = !bringsGuest;
    guestLine.textContent = '+ 1 guest: ' + (saved ? saved.guestName : fullName(data, 'Guest '));
    document.querySelector('#pass-admit').textContent = bringsGuest ? 'Admit two' : 'Admit one';
    document.querySelector('#pass-number').textContent = 'Nº HP26-' + token.slice(0, 6).toUpperCase();
    const passStatus = saved ? saved.status : 'Pending';
    const statusChip = document.querySelector('#pass-status');
    statusChip.textContent = passStatus === 'Approved' ? 'Confirmed' : passStatus === 'Declined' ? 'Inactive' : 'Pending confirmation';
    statusChip.dataset.status = passStatus.toLowerCase(); // T195: one look per status
    document.querySelector('#pass-message').textContent = passStatus === 'Approved' ? 'Show this QR code at the door.' : passStatus === 'Declined' ? 'This pass is no longer active. If you think this is a mistake, please contact us.' : "We'll email your confirmed pass once it's approved.";
    if (eventDay && passStatus !== 'Declined') document.querySelector('#pass-message').textContent = 'See you tonight! Show this QR code at the door.';
    const passDirections = document.querySelector('#pass-directions');
    passDirections.hidden = !eventDay || directions.hidden;
    if (!passDirections.hidden) passDirections.href = directions.href;
    // T211: the offline notice (glass tag + line) lives in index.html; only its visibility changes here.
    document.querySelector('#pass-offline').hidden = !(saved && saved.offline);
    const qr = document.querySelector('#pass-qr');
    qr.replaceChildren();
    qr.hidden = passStatus === 'Declined' || typeof qrcode !== 'function';
    if (!qr.hidden) drawQR(qr, location.origin + '/project-details-subin-holiday.html' /* DEMO: project URL */, true);
    // T155/T187: pass.php offers Wallet for pending and approved passes with a working Wallet config; never on iPhone/iPad.
    document.querySelector('#wallet-action').hidden = true; // DEMO: Wallet is disabled.
    document.querySelector('#wallet-button').disabled = false;
    document.querySelector('#wallet-message').textContent = '';
    preparePassImage();
    return success;
  }
  // T260: cache the PNG before the tap, preserving iOS share-sheet user activation.
  const imageButton = document.querySelector('#save-pass-image');
  const coarsePointer = matchMedia('(pointer: coarse)');
  function imageButtonLabel() {
    const label = coarsePointer.matches ? 'Save to Photos' : 'Download pass';
    imageButton.setAttribute('aria-label', label);
    imageButton.setAttribute('title', label);
  }
  imageButtonLabel();
  coarsePointer.addEventListener('change', imageButtonLabel);
  let passImage = null;
  function invalidatePassImage() {
    passImage = null;
    imageButton.hidden = true;
    imageButton.disabled = false;
    imageButton.removeAttribute('aria-busy');
  }
  function imageSnapshot() {
    if (!activeToken || document.querySelector('#ticket-pass').hidden || document.querySelector('#pass-qr').hidden || !document.querySelector('#pass-qr svg')) return null;
    return {
      payload: location.origin + '/project-details-subin-holiday.html' /* DEMO: project URL */,
      name: document.querySelector('#pass-name').textContent,
      role: document.querySelector('#pass-role').textContent,
      guest: document.querySelector('#pass-guest').hidden ? '' : document.querySelector('#pass-guest').textContent,
      number: document.querySelector('#pass-number').textContent,
      filename: 'subin-holiday-2026-pass-' + document.querySelector('#pass-number').textContent.replace(/^.*?HP26-/, 'HP26-').replace(/[^a-z0-9-]/gi, '') + '.png'
    };
  }
  function preparePassImage() {
    const snapshot = imageSnapshot();
    if (!snapshot) return;
    const entry = passImage = { snapshot: snapshot, file: null, promise: null };
    imageButton.hidden = false;
    const generate = function () {
      if (passImage === entry) generatePassImage(entry).catch(function () { /* Retry on tap if idle preparation failed. */ });
    };
    if ('requestIdleCallback' in window) requestIdleCallback(generate, { timeout: 1200 });
    else setTimeout(generate, 0);
  }
  function generatePassImage(entry) {
    if (entry.file) return Promise.resolve(entry.file);
    if (entry.promise) return entry.promise;
    if (passImage === entry) { imageButton.disabled = true; imageButton.setAttribute('aria-busy', 'true'); }
    entry.promise = renderPassImage(entry.snapshot).then(function (blob) {
      entry.file = new File([blob], entry.snapshot.filename, { type: 'image/png' });
      return entry.file;
    }).finally(function () {
      entry.promise = null;
      if (passImage === entry) { imageButton.disabled = false; imageButton.removeAttribute('aria-busy'); }
    });
    return entry.promise;
  }
  async function renderPassImage(info) {
    function loadImage(src) {
      return new Promise(function (resolve, reject) {
        const img = new Image();
        img.onload = function () { resolve(img); };
        img.onerror = reject;
        img.src = src;
      });
    }
    const assets = await Promise.all([loadImage('img/holiday-party-title-pass.svg'), loadImage('img/subin-event-logo.webp'), document.fonts.ready]);
    const canvas = document.createElement('canvas');
    canvas.width = 1080; canvas.height = 1920;
    const ctx = canvas.getContext('2d');
    const pageStyle = getComputedStyle(document.body);
    const family = pageStyle.getPropertyValue('--_font-default');
    const accentFamily = pageStyle.getPropertyValue('--_font-accent');
    const gold = '#E9C877';
    const background = ctx.createLinearGradient(0, 0, 1080, 1920);
    background.addColorStop(0, '#103464'); background.addColorStop(.5, '#182848'); background.addColorStop(1, '#0E2143');
    ctx.fillStyle = background; ctx.fillRect(0, 0, 1080, 1920);
    ctx.strokeStyle = 'rgba(233,200,119,.45)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.roundRect(38, 38, 1004, 1860, 40); ctx.stroke();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    function image(img, y, width, height) {
      const scale = Math.min(width / img.naturalWidth, height / img.naturalHeight);
      const w = img.naturalWidth * scale, h = img.naturalHeight * scale;
      ctx.drawImage(img, (1080 - w) / 2, y + (height - h) / 2, w, h);
    }
    // Balance complete lines, keeping a venue's city, state and ZIP together.
    function text(value, y, size, color, weight, maxLines, options) {
      if (!value) return 0;
      options = options || {};
      value = String(value).trim().replace(/\s+/g, ' ');
      let lines;
      do {
        ctx.font = (options.italic ? 'italic ' : '') + (weight || 400) + ' ' + size + 'px ' + (options.family || family);
        lines = [value];
        if (ctx.measureText(value).width <= 880) break;
        if (maxLines !== 1) {
          const breaks = Array.from(value.matchAll(/ /g), function (match) { return match.index; });
          const city = options.address && /,\s*[^,]+,\s*[A-Z]{2}\s+\d{5}(?:-\d{4})?$/.exec(value);
          const candidates = breaks.map(function (index) {
            const pair = [value.slice(0, index), value.slice(index + 1)];
            const widths = pair.map(function (line) { return ctx.measureText(line).width; });
            return { lines: pair, fits: widths.every(function (width) { return width <= 880; }),
              city: city && index === city.index + 1, comma: value[index - 1] === ',', balance: Math.abs(widths[0] - widths[1]) };
          }).filter(function (candidate) { return candidate.fits; });
          candidates.sort(function (a, b) {
            return Number(Boolean(b.city)) - Number(Boolean(a.city)) ||
              (options.address ? Number(b.comma) - Number(a.comma) : 0) || a.balance - b.balance;
          });
          if (candidates.length) { lines = candidates[0].lines; break; }
        }
        size -= 1;
      } while (size > 1);
      const lineHeight = size * 1.2;
      const previousBaseline = ctx.textBaseline;
      if (options.top) ctx.textBaseline = 'alphabetic';
      const metrics = lines.map(function (line) { return ctx.measureText(line); });
      const ascent = Math.max.apply(null, metrics.map(function (metric) { return metric.actualBoundingBoxAscent; }));
      const descent = Math.max.apply(null, metrics.map(function (metric) { return metric.actualBoundingBoxDescent; }));
      const height = (lines.length - 1) * lineHeight + ascent + descent;
      if (!options.measureOnly) {
        ctx.fillStyle = color; ctx.strokeStyle = color; ctx.lineWidth = 1.6;
        lines.forEach(function (line, i) {
          // T327: options.outline draws only the glyph outlines (the 2026 under the title).
          ctx[options.outline ? 'strokeText' : 'fillText'](line, 540, options.top ? y + ascent + i * lineHeight : y + (i - (lines.length - 1) / 2) * lineHeight);
        });
      }
      ctx.textBaseline = previousBaseline;
      return height;
    }
    // Keep the brand above the invitation, with 70px above it and about 40px between headings.
    image(assets[1], 108, 260, 95);
    image(assets[0], 243, 870, 150); // T322: two-line Perpetua title (2.77:1)
    const qrSize = 720, qrY = 973;
    const details = [
      { value: info.name, size: 60, color: '#ffffff', weight: 700 },
      { value: info.role, size: 34, color: gold },
      { value: info.guest, size: 30, color: '#ffffff' },
      { value: ticketEvent.date, size: 34, color: '#ffffff', weight: 700 },
      { value: ticketEvent.time, size: 28, color: '#ffffff', lines: 1 },
      { value: ticketEvent.venue, size: 30, color: '#ffffff', address: true }
    ].filter(function (detail) { return Boolean(detail.value); });
    // Stack the actual ink bounds; reserve at least 48px above the QR, even for long details.
    const detailsTop = 448, // T329: no 2026 under the title
      gap = 28, availableHeight = qrY - 48 - detailsTop;
    let scale = 1, heights;
    do {
      heights = details.map(function (detail) {
        return text(detail.value, 0, Math.floor(detail.size * scale), detail.color, detail.weight, detail.lines,
          { top: true, measureOnly: true, address: detail.address });
      });
      if (heights.reduce(function (sum, height) { return sum + height; }, 0) + gap * (details.length - 1) <= availableHeight) break;
      scale -= .02;
    } while (scale > .25);
    // Centre shorter blocks (no guest, short name) so the slack is shared above and below.
    const detailsHeight = heights.reduce(function (sum, height) { return sum + height; }, 0) + gap * (details.length - 1);
    let detailsY = detailsTop + Math.max(0, Math.floor((availableHeight - detailsHeight) / 2));
    details.forEach(function (detail) {
      detailsY += text(detail.value, detailsY, Math.floor(detail.size * scale), detail.color, detail.weight, detail.lines,
        { top: true, address: detail.address }) + gap;
    });
    // Integer module coordinates keep edges crisp, with four quiet modules on every side.
    const qr = qrcode(0, 'M'); qr.addData(info.payload); qr.make();
    const count = qr.getModuleCount(), cell = Math.floor(qrSize / (count + 8));
    const offset = Math.floor((1080 - (count + 8) * cell) / 2);
    const top = qrY + Math.floor((qrSize - (count + 8) * cell) / 2);
    ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.roundRect((1080 - qrSize) / 2, qrY, qrSize, qrSize, 36); ctx.fill();
    ctx.fillStyle = '#0E2143';
    for (let row = 0; row < count; row++) for (let col = 0; col < count; col++) {
      if (qr.isDark(row, col)) ctx.fillRect(offset + (col + 4) * cell, top + (row + 4) * cell, cell, cell);
    }
    text(info.number, 1750, 28, gold, 400, 1);
    text('Show this QR at the entrance', 1810, 30, '#ffffff', 400, 1);
    return new Promise(function (resolve, reject) {
      canvas.toBlob(function (blob) { if (blob) resolve(blob); else reject(new Error('PNG unavailable')); }, 'image/png');
    });
  }
  function downloadPassImage(file) {
    const url = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.href = url; link.download = file.name;
    document.body.appendChild(link);
    try { link.click(); }
    finally { link.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 60000); }
  }
  imageButton.addEventListener('click', async function () {
    const entry = passImage;
    if (!entry) return;
    const message = document.querySelector('#wallet-message');
    message.textContent = '';
    try {
      const file = entry.file || await generatePassImage(entry);
      if (entry !== passImage) return;
      try {
        // Desktop Chrome on Windows can share files too, but "Download pass" should download.
        if (coarsePointer.matches && navigator.canShare && navigator.share && navigator.canShare({ files: [file] })) {
          await navigator.share({ files: [file], title: 'Holiday Party 2026 pass' });
          return;
        }
      } catch (error) { if (error.name === 'AbortError') return; }
      downloadPassImage(file);
    } catch (error) {
      if (entry === passImage) {
        message.textContent = 'Could not save the image. Take a screenshot instead.';
        updateStackHeight();
      }
    }
  });
  // Google Wallet does not exist on iOS.
  document.querySelector('#wallet-button').addEventListener('click', async function () {
    const button = this;
    const message = document.querySelector('#wallet-message');
    if (!activeToken) return;
    button.disabled = true;
    message.textContent = '';
    try {
      // DEMO: Wallet is unavailable.
      throw new Error('Wallet unavailable');
    } catch (error) {
      button.disabled = false;
      message.textContent = "Google Wallet isn't available right now. Please try again later.";
      updateStackHeight();
    }
  });
  // T186: the Wallet button takes the calendar button's height on every screen, never below Google's 48px minimum.
  const calendarButton = document.querySelector('#rsvp-success .calendar-button');
  const walletImage = document.querySelector('#wallet-button img');
  if ('ResizeObserver' in window) new ResizeObserver(function () {
    if (calendarButton.offsetHeight) walletImage.style.height = Math.max(48, calendarButton.offsetHeight) + 'px';
  }).observe(calendarButton);
  // Coming back from Google Wallet restores the page from the back/forward cache with the button still disabled.
  window.addEventListener('pageshow', function () { document.querySelector('#wallet-button').disabled = false; });
  function playPassTitle() {
    // T191: animated only for a fresh RSVP; "My passes" keeps the static title.
    drawTitle(document.querySelector('#ticket-pass .script-title'), !passMode);
  }
  reduced.addEventListener('change', function () {
    if (reduced.matches) drawTitle(document.querySelector('#ticket-pass .script-title'), false);
  });
  function showSuccess(success, quiet) {
    findView.hidden = true;
    form.hidden = true;
    preview.hidden = true;
    document.querySelector('#ticket-perforation').hidden = true;
    rsvpTitle.hidden = true;
    document.querySelector('.form-intro').hidden = true;
    document.querySelector('.returning-intro').hidden = true;
    success.hidden = false;
    if (!quiet) playPassTitle();
    back.setAttribute('aria-labelledby', 'rsvp-success-title');
    if (current === cards.length - 1) {
      document.querySelector('#rsvp-success-title').focus({ preventScroll: true });
    }
    updateStackHeight();
    if (animation && !reduced.matches && !quiet) animation.fromTo(success, { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: .2, clearProps: 'opacity,transform' });
  }

  document.querySelector('#register-another').addEventListener('click', resetRsvp);
  // Back to an empty RSVP form (T177); also used when leaving pass mode (T189).
  function resetRsvp() {
    closeCalendars.forEach(function (close) { close(); });
    showRsvp();
    activeToken = null;
    invalidatePassImage();
    form.reset();
    // Hidden inputs retain assigned values on native reset; restore their UI too.
    resetSelects.forEach(function (reset) { reset(); });
    form.elements.namedItem('website').value = '';
    prepareGlowFields(guest, false);
    guest.classList.remove('is-visible');
    guest.inert = true;
    guest.setAttribute('aria-hidden', 'true');
    guest.querySelectorAll('input').forEach(function (input) {
      input.disabled = true;
      input.required = false;
    });
    form.querySelectorAll('input').forEach(function (input) { input.setCustomValidity(''); });
    form.querySelectorAll('[aria-invalid]').forEach(function (element) { element.removeAttribute('aria-invalid'); });
    form.querySelectorAll('.field-error').forEach(function (element) { element.textContent = ''; });
    status.textContent = '';
    document.querySelector('#rsvp-success').hidden = true;
    document.querySelector('#register-another-action').hidden = true;
    document.querySelector('#ticket-pass').hidden = true;
    document.querySelector('#pass-qr').replaceChildren();
    document.querySelectorAll('#pass-name, #pass-role, #pass-guest, #pass-admit, #pass-number, #pass-status, #pass-message, #rsvp-success-title').forEach(function (element) { element.textContent = ''; });
    document.querySelector('#pass-guest').hidden = true;
    form.hidden = false;
    form.style.removeProperty('opacity');
    preview.hidden = false;
    document.querySelector('#ticket-perforation').hidden = false;
    rsvpTitle.hidden = false;
    document.querySelector('.form-intro').hidden = returningMode;
    document.querySelector('.returning-intro').hidden = !returningMode;
    back.setAttribute('aria-labelledby', 'rsvp-title');
    formShownAt = performance.now();
    updatePreview();
    rsvpTitle.focus({ preventScroll: true });
  }

  // T202: keep pass data separate from the device's list of pass names.
  function passCopies() {
    try {
      const data = JSON.parse(localStorage.getItem('holiday-2026-pass-data'));
      return data && typeof data === 'object' && !Array.isArray(data) ? data : {};
    } catch (error) { return {}; }
  }
  function savePassCopy(token, value) {
    const data = passCopies();
    if (value) data[token] = value; else delete data[token];
    try { localStorage.setItem('holiday-2026-pass-data', JSON.stringify(data)); } catch (error) {}
  }
  // DEMO: no service worker.

  // Share the request between direct links and lookup; reuse its result after the reveal.
  async function fetchPass(token, signal) {
    if (!/^[a-f0-9]{32}$/.test(token)) throw new Error('Invalid pass');
    let saved;
    if (RSVP_SIMULATE) {
      saved = { ok: true, name: 'Alex Example', role: 'Friend', guestName: '', status: 'Approved' };
    } else {
      let response;
      try {
        response = await fetch('pass.php', { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token: token }), cache: 'no-store', signal: signal });
      } catch (error) {
        // Only transport failures use the saved pass, never an HTTP rejection or cancellation.
        const cached = passCopies()[token];
        if (error.name !== 'AbortError' && cached && cached.ok === true && ['Pending', 'Approved', 'Declined'].includes(cached.status)) {
          return Object.assign({}, cached, { offline: true, wallet: false });
        }
        throw error;
      }
      if (response.status === 404) { removePass(token); savePassCopy(token, null); }
      saved = await response.json();
      if (!response.ok || !saved || saved.ok !== true) throw new Error('Pass unavailable');
    }
    if (!['Pending', 'Approved', 'Declined'].includes(saved.status)) throw new Error('Invalid status');
    savePassCopy(token, saved);
    return saved;
  }
  async function loadPass(cachedPass) {
    // Hashchange supplies an event, not pass data.
    if (!cachedPass || cachedPass.ok !== true) cachedPass = null;
    if (!location.hash.startsWith('#pass=')) return;
    const token = location.hash.slice(6);
    const version = ++passLoadVersion;
    openInvitation(true);
    goTo(cards.length - 1, false);
    status.textContent = 'Loading your pass...';
    findStatus.textContent = 'Loading your pass...';
    const controller = new AbortController();
    const timeout = setTimeout(function () { controller.abort(); }, 20000);
    try {
      const saved = cachedPass || await fetchPass(token, controller.signal);
      if (version !== passLoadVersion) return;
      status.textContent = '';
      showSuccess(preparePass(null, token, saved));
    } catch (error) {
      if (version !== passLoadVersion) return;
      if (!findView.hidden) {
        updateSavedLink(); findStatus.textContent = "We couldn't find this pass.";
        document.querySelector('#find-ticket-title').focus({ preventScroll: true });
        updateStackHeight(); return;
      }
      document.querySelector('#rsvp-success').hidden = true;
      form.hidden = false;
      form.style.removeProperty('opacity');
      preview.hidden = false;
      document.querySelector('#ticket-perforation').hidden = false;
      rsvpTitle.hidden = false;
      document.querySelector('.form-intro').hidden = returningMode;
      document.querySelector('.returning-intro').hidden = !returningMode;
      back.setAttribute('aria-labelledby', 'rsvp-title');
      status.textContent = "We couldn't find this pass.";
      rsvpTitle.focus({ preventScroll: true });
      updateStackHeight();
    } finally {
      clearTimeout(timeout);
    }
  }
  window.addEventListener('hashchange', loadPass);
  loadPass();

  // T189: the passes saved on this device open straight from the envelope, one pass card per saved pass.
  const passData = new Map();
  let passRequest = 0;
  function useCards(list, labels) {
    allCards.forEach(function (element) {
      element.hidden = list.indexOf(element) === -1;
      if (element.hidden) element.classList.remove('is-active', 'is-settled', 'is-next', 'is-mobile-current');
    });
    cards = list;
    deck.setAttribute('aria-label', passMode ? 'Your passes, ' + passList.length + (passList.length === 1 ? ' pass' : ' passes') : 'Your invitation, ' + labels.length + ' cards');
    renderDots(labels);
    current = 0;
    setCurrent(0);
    layoutStack(false);
    updateStackHeight();
  }
  // One dot per pass, plus the closing "+" card.
  function passLabels() {
    return passList.map(function (item, i) { return 'Pass ' + (i + 1) + ': ' + item.name; }).concat(['Register someone else']);
  }
  // Fresh status for each pass; a pass the server no longer knows is dropped (fetchPass also forgets it).
  async function passAt(index) {
    while (passList[index]) {
      const token = passList[index].token;
      if (passData.has(token)) return passData.get(token);
      try {
        const saved = await fetchPass(token);
        passData.set(token, saved);
        return saved;
      } catch (error) {
        passList.splice(index, 1);
      }
    }
    return null;
  }
  // quiet: the envelope opening reveals the pass itself, so skip the pass's own fade and title replay.
  function paintPass(index, saved, quiet) {
    passIndex = index;
    showSuccess(preparePass(null, passList[index].token, saved), quiet);
    updateOtherTickets();
  }
  // Check every saved pass while the intro plays (at most 10): the label counts only live passes,
  // the dots are right and the envelope opens without waiting.
  function checkPasses() {
    const stored = storedPasses();
    return Promise.all(stored.map(function (item) {
      return fetchPass(item.token).then(function (data) { passData.set(item.token, data); return true; }, function () { return false; });
    })).then(function (found) {
      const live = stored.filter(function (item, i) { return found[i]; });
      if (!opened) updateEnvelopeLabel(live.length);
      return live;
    });
  }
  let passesChecked = storedPasses().length ? checkPasses() : Promise.resolve([]);
  async function openPasses() {
    if (opened || passRequest) return;
    passRequest = 1;
    passList = await passesChecked;
    const saved = await passAt(0);
    passRequest = 0;
    // "Open invitation" may have been chosen while the passes were loading.
    if (opened) return;
    if (!saved) { passList = []; updateEnvelopeLabel(0); openInvitation(false); return; }
    passMode = true;
    card = back;
    useCards([back, addCard], passLabels());
    paintPass(0, saved, true);
    openInvitation(false);
  }
  let passSwitch = 0;
  // Positions 0..n-1 repaint the one pass card; position n slides to the "+" card like any deck move.
  function goToPass(index, focus, duration) {
    index = Math.max(0, Math.min(passList.length, index));
    if (index === passList.length) {
      ++passSwitch;
      closeCalendars.forEach(function (close) { close(); });
      passIndex = index;
      if (animation) animation.set(back, { opacity: 1 });
      moveDeck(1, focus, duration);
      return;
    }
    if (current !== 1) { showPassAt(index, focus); return; }
    // From the "+" card: repaint the pass card while it is still off to the side, then slide it back.
    const version = ++passSwitch;
    passAt(index).then(function (saved) {
      if (version !== passSwitch) return;
      if (!saved) {
        if (!passList.length) { leavePassMode(0); return; }
        renderDots(passLabels());
        goToPass(Math.min(index, passList.length - 1), focus, duration);
        return;
      }
      paintPass(index, saved);
      moveDeck(0, focus, duration);
    });
  }
  async function showPassAt(index, focus) {
    index = Math.max(0, Math.min(passList.length - 1, index));
    const tween = animation && !reduced.matches;
    if (index === passIndex) {
      if (animation) animation.to(back, { x: 0, opacity: 1, duration: tween ? .18 : 0, ease: 'power2.out', overwrite: true });
      setCurrent(current);
      return;
    }
    const direction = index > passIndex ? 1 : -1;
    const version = ++passSwitch;
    closeCalendars.forEach(function (close) { close(); });
    const leaving = tween ? animation.to(back, { x: -direction * 40, opacity: 0, duration: .15, ease: 'power2.in', overwrite: true }) : null;
    const target = passList[index].token;
    const results = await Promise.all([passAt(index), leaving]);
    if (version !== passSwitch) return;
    // A dropped pass shifts the list; land on the requested pass, or the nearest one left.
    let landing = passList.findIndex(function (item) { return item.token === target; });
    if (landing === -1) landing = Math.min(index, passList.length - 1);
    if (landing === -1) { leavePassMode(0); return; }
    const saved = landing === index ? results[0] : await passAt(landing);
    if (version !== passSwitch || !saved) return;
    if (dots.length !== passList.length + 1) renderDots(passLabels());
    paintPass(landing, saved);
    // Restores is-settled, which the glow needs (a swipe removes it).
    setCurrent(current);
    if (tween) animation.fromTo(back, { x: direction * 40, opacity: 0 }, { x: 0, opacity: 1, duration: .2, ease: 'power2.out', overwrite: true });
    else if (animation) animation.set(back, { x: 0, opacity: 1 });
    updateStackHeight();
    if (focus) focusTarget(0).focus({ preventScroll: true });
  }
  // Leaves pass mode for the normal invitation deck, with an empty RSVP form on its last card.
  // Also leaves the standalone lookup (T194): "Open invitation" lands on the normal deck.
  function leavePassMode(index) {
    passMode = false;
    ++passSwitch;
    card = front;
    playCardTitle();
    if (animation) animation.set(back, { clearProps: 'opacity' });
    resetRsvp();
    // resetRsvp marks the RSVP card in the URL; the invitation card should not reopen there.
    if (index === 0) history.replaceState(null, '', location.pathname + location.search);
    useCards(invitationCards, cardLabels);
    invitationCards.forEach(function (element) { element.classList.add('glow-ready'); });
    goTo(index, true);
  }
  // T192: "View my passes" beside "Find my ticket" switches the open deck to pass mode.
  let showingPasses = false;
  async function showMyPasses(startToken) {
    if (passMode || showingPasses) return;
    showingPasses = true;
    if (!findView.hidden) findStatus.textContent = 'Loading your passes...';
    passList = await checkPasses();
    const start = Math.max(0, passList.findIndex(function (item) { return item.token === startToken; }));
    const saved = passList.length ? await passAt(start) : null;
    showingPasses = false;
    if (!saved) {
      updateSavedLink();
      findStatus.textContent = 'There are no saved passes on this device.';
      return;
    }
    findStatus.textContent = '';
    findMode = false;
    passMode = true;
    card = back;
    useCards([back, addCard], passLabels());
    paintPass(start, saved);
    updateControls(0);
    [back, addCard].forEach(function (element) { element.classList.add('glow-ready'); });
    focusTarget(0).focus({ preventScroll: true });
  }
  document.querySelector('#saved-passes-link').addEventListener('click', function () { showMyPasses(); });
  // T194: the ticket lookup stands alone: the envelope fades away without opening, one card, no dots or arrows.
  function openFind() {
    if (opened || settlingHover) return;
    finishIntro();
    opened = true;
    envelope.disabled = true;
    showFindTickets();
    function reveal() {
      scene.hidden = true;
      content.hidden = false;
      content.inert = false;
      findMode = true;
      useCards([back], []);
      deck.setAttribute('aria-label', 'Find my ticket');
      back.classList.add('glow-ready');
      updateStackHeight();
      if (animation && !reduced.matches) animation.fromTo(back, { opacity: 0, y: 24 }, { opacity: 1, y: 0, duration: .35, ease: 'power2.out' });
      document.querySelector('#find-ticket-title').focus({ preventScroll: true });
    }
    if (animation && !reduced.matches) animation.to(scene, { opacity: 0, duration: .25, ease: 'power1.out', onComplete: reveal });
    else reveal();
  }
  // T195/T199: on the first card of any view (invitation, "My passes" or the lookup) the left arrow
  // fades the deck away and brings back the closed envelope, ready to open again.
  function closeToEnvelope() {
    if (!opened) return;
    closeCalendars.forEach(function (close) { close(); });
    closeSelects.forEach(function (close) { close(); });
    function restore() {
      findMode = false;
      passMode = false;
      ++passSwitch;
      card = front;
      content.hidden = true;
      showRsvp();
      history.replaceState(null, '', location.pathname + location.search);
      useCards(invitationCards, cardLabels);
      // Undo what the opening timeline left on the envelope scene.
      if (animation) {
        animation.set(content, { clearProps: 'opacity' });
        animation.set([envelope, envelope.querySelector('.envelope-flap'), envelope.querySelector('.envelope-seal'), envelope.querySelector('.envelope-copy'), scene].concat(reveal), { clearProps: 'all' });
      }
      envelope.classList.remove('is-opening');
      allCards.forEach(function (element) { element.classList.remove('glow-ready'); });
      document.querySelector('.holiday-footer').hidden = false;
      scene.hidden = false;
      opened = false;
      envelope.disabled = false;
      updateVenueVideo();
      // A pass registered or found meanwhile changes what the envelope offers.
      updateEnvelopeLabel(storedPasses().length);
      passesChecked = storedPasses().length ? checkPasses() : Promise.resolve([]);
      if (animation) animation.fromTo(scene, { opacity: 0 }, { opacity: 1, duration: reduced.matches ? 0 : .3, ease: 'power1.out', clearProps: 'opacity' });
      envelope.focus({ preventScroll: true });
    }
    if (animation && !reduced.matches) animation.to(content, { opacity: 0, duration: .25, ease: 'power2.in', onComplete: restore });
    else restore();
  }
  document.querySelector('#register-someone').addEventListener('click', function () { leavePassMode(invitationCards.indexOf(back)); });
  document.querySelector('#view-invitation').addEventListener('click', function () { leavePassMode(0); });
  let sending = false;
  form.addEventListener('submit', async function (event) {
    event.preventDefault();
    if (sending) return;
    formatInstagram();
    form.querySelectorAll('input[aria-describedby]').forEach(validate);
    const errors = Array.from(form.querySelectorAll('input[aria-invalid="true"]'));
    if (errors.length) {
      const invalid = errors.find(function (input) { return !input.closest('.returning-detail-hidden'); });
      const focus = invalid ? (invalid.matches('[data-select-input]') ? invalid.closest('[data-select]').querySelector('button') : invalid) : document.querySelector('#returning-not-you');
      focus.focus({ preventScroll: true });
      updateStackHeight();
      return;
    }
    if (!form.reportValidity()) return;
    closeSelects.forEach(function (close) { close(); });
    sending = true;
    const button = form.querySelector('[type="submit"]');
    const original = button.innerHTML;
    const data = new FormData(form);
    data.set('form_elapsed', String(formShownAt === null ? 0 : Math.floor(performance.now() - formShownAt)));
    button.disabled = true; button.textContent = 'Sending…'; status.textContent = 'Sending your RSVP…';
    const controller = new AbortController();
    const timeout = setTimeout(function () { controller.abort(); }, 20000);
    try {
      let token;
      if (RSVP_SIMULATE) {
        await new Promise(function (resolve) { setTimeout(resolve, 800); });
        // Browser tokens are for simulation only; production tokens come from PHP.
        token = Array.from(crypto.getRandomValues(new Uint8Array(16)), function (byte) {
          return byte.toString(16).padStart(2, '0');
        }).join('');
      } else {
        const response = await fetch('mail.php', { method: 'POST', body: data, signal: controller.signal });
        const json = await response.json();
        if (response.status === 429) {
          status.textContent = 'Too many attempts. Please try again later.';
          return;
        }
        if (response.status === 409 && json && json.duplicate === true) {
          status.textContent = "This email is already registered. We'll email your confirmed pass once it's approved.";
          return;
        }
        if (!response.ok || !json || json.ok !== true) throw new Error('RSVP request failed');
        token = json.token;
      }
      if (typeof token !== 'string' || !/^[a-f0-9]{32}$/i.test(token)) {
        status.textContent = 'Please take a moment to review your details, then send again.';
        return;
      }
      // DEMO: show the immediately approved simulated pass.
      const saved = await fetchPass(token, controller.signal);
      const success = preparePass(data, token, saved);
      if (animation && !reduced.matches) animation.to(form, { opacity: 0, duration: .2, onComplete: function () {
        haptic([50, 80, 60]);
        showSuccess(success);
      } });
      else {
        haptic([50, 80, 60]);
        showSuccess(success);
      }
    } catch (error) {
      status.textContent = 'We could not send your RSVP. Please try again.';
    } finally {
      clearTimeout(timeout); sending = false; button.disabled = false; button.innerHTML = original;
    }
  });
  // T203: hold the screen only while a usable pass is on the active card.
  // Observe view changes so direct links, registration and saved passes share the same lifecycle.
  if (eventDay && 'wakeLock' in navigator) {
    let screenLock = null;
    let requestingLock = false;
    let pageLeaving = false;
    function needsScreenLock() {
      return !pageLeaving && !document.hidden && !content.hidden && back.classList.contains('is-active') &&
        !document.querySelector('#rsvp-success').hidden && !document.querySelector('#ticket-pass').hidden &&
        !document.querySelector('#pass-qr').hidden && Boolean(document.querySelector('#pass-qr svg'));
    }
    async function updateScreenLock() {
      if (!needsScreenLock()) {
        if (screenLock) {
          const previous = screenLock;
          screenLock = null;
          try { await previous.release(); } catch (error) {}
        }
        return;
      }
      if (screenLock || requestingLock) return;
      requestingLock = true;
      try {
        const acquired = await navigator.wakeLock.request('screen');
        if (needsScreenLock()) {
          screenLock = acquired;
          acquired.addEventListener('release', function () { if (screenLock === acquired) screenLock = null; });
        } else await acquired.release();
      } catch (error) {
        // Unsupported policies or low battery must never interrupt the pass.
      } finally { requestingLock = false; }
    }
    const passViewObserver = new MutationObserver(updateScreenLock);
    [content, back, document.querySelector('#rsvp-success'), document.querySelector('#ticket-pass')].forEach(function (element) {
      passViewObserver.observe(element, { attributes: true, attributeFilter: ['hidden', 'class'] });
    });
    passViewObserver.observe(document.querySelector('#pass-qr'), { attributes: true, attributeFilter: ['hidden'], childList: true });
    document.addEventListener('visibilitychange', updateScreenLock);
    window.addEventListener('pagehide', function () { pageLeaving = true; updateScreenLock(); });
    window.addEventListener('pageshow', function () { pageLeaving = false; updateScreenLock(); });
    updateScreenLock();
  }
}());
