const HOLIDAY_EVENT = window.HOLIDAY_EVENT_DATA;

// DEMO: route RSVP requests through the shared simulated server.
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
    // DEMO: keep the theme choice in memory only.
    showTheme();
  });
  // T351: keep the venue preview separate so opening can play the main film in the same gesture.
  const film = document.querySelector('.holiday-film-video');
  // T388: the opening frames are white; every playback starts at the matching poster.
  const FILM_START = 0.05;
  const filmPreview = document.querySelector('.holiday-preview-video');
  const videoCard = document.querySelector('.film-card');
  const endTitle = document.createElement('div');
  endTitle.className = 'film-end-title';
  endTitle.setAttribute('aria-hidden', 'true');
  endTitle.appendChild(document.querySelector('.scene-title').cloneNode(true));
  endTitle.querySelector('.scene-lead').remove();
  videoCard.appendChild(endTitle);
  let previewPauseTimer;
  let mainPreloadReady = false;
  // T360: scene cuts in the full film, shared by playback and seek updates.
  const FILM_TITLE_OUT = 3.2;
  const FILM_TITLE_IN = 18.25;
  const sceneTitle = videoCard.querySelector('.video-scene .scene-title');
  function updateFilmTitle() {
    const hideSceneTitle = filmStacked.matches && !filmOpening && !film.paused && !reduced.matches &&
      film.currentTime >= FILM_TITLE_OUT && film.currentTime < FILM_TITLE_IN;
    const wasHidden = sceneTitle.classList.contains('is-film-hidden');
    sceneTitle.classList.toggle('is-film-hidden', hideSceneTitle);
    if (wasHidden && !hideSceneTitle && !filmOpening && film.currentTime >= FILM_TITLE_IN) {
      const svg = sceneTitle.querySelector('.scene-script');
      delete svg.dataset.drawn;
      drawTitle(svg, !film.paused);
    }
    const visible = filmStacked.matches && filmOpening && Number.isFinite(film.duration) && film.currentTime >= film.duration - 4;
    if (visible === endTitle.classList.contains('is-visible')) return;
    endTitle.classList.toggle('is-visible', visible);
    if (visible) {
      const svg = endTitle.querySelector('.scene-script');
      delete svg.dataset.drawn;
      drawTitle(svg, true);
    }
  }
  film.addEventListener('timeupdate', updateFilmTitle);
  film.addEventListener('seeked', updateFilmTitle);
  film.addEventListener('play', updateFilmTitle);
  film.addEventListener('pause', updateFilmTitle);
  const filmSound = document.querySelector('.holiday-film-sound');
  const filmStacked = matchMedia('(max-width: 1023.98px)');
  const connection = navigator.connection;
  let filmLoaded = false;
  let filmReady = false;
  let filmOpening = false;
  let filmVisible = true;
  let filmRequested = false;
  let filmManual = false;
  // T348: wait for a gesture only when the sound attempt was blocked.
  let filmSoundBlocked = false;
  let filmUserMuted = false;
  let filmSoundRevision = 0;
  function seekFilmStart() {
    if (film.readyState >= 1 && film.currentTime < FILM_START) film.currentTime = FILM_START;
  }
  function showFilmFrame() {
    if (film.readyState >= 2 && !film.seeking && film.currentTime >= FILM_START) {
      videoCard.classList.add('film-frame-ready');
    }
  }
  film.addEventListener('loadedmetadata', seekFilmStart);
  ['loadeddata', 'seeked', 'playing'].forEach(function (event) {
    film.addEventListener(event, showFilmFrame);
  });
  film.addEventListener('emptied', function () { videoCard.classList.remove('film-frame-ready'); });
  // Keep the last frame during the seek and preserve visibility, motion and sound policy.
  film.addEventListener('ended', function () {
    film.currentTime = FILM_START;
    updateFilm();
  });
  function showFilmSound() {
    filmSound.setAttribute('aria-pressed', String(!film.muted));
    filmSound.setAttribute('aria-label', film.muted ? 'Turn sound on' : 'Turn sound off');
  }
  function clearFilmGesture() {
    filmSoundBlocked = false;
    document.removeEventListener('pointerdown', enableFilmSound, true);
    document.removeEventListener('keydown', enableFilmSound, true);
  }
  function enableFilmSound(event) {
    if (!filmSoundBlocked || filmUserMuted) return;
    clearFilmGesture();
    // Let the button's click handle its own gesture, including keyboard activation.
    if (filmSound.contains(event.target)) return;
    filmSoundRevision++;
    film.muted = false;
    showFilmSound();
    if (!document.hidden && (!filmStacked.matches || filmVisible)) updateFilm();
  }
  function loadFilm() {
    if (filmLoaded) return;
    filmLoaded = true;
    film.preload = connection && connection.saveData ? 'metadata' : 'auto';
    film.load();
  }
  function playFilm(trySound) {
    seekFilmStart();
    const revision = filmSoundRevision;
    const playing = film.play();
    if (playing && playing.catch) playing.catch(function (error) {
      if (!trySound || error.name !== 'NotAllowedError' || revision !== filmSoundRevision || filmUserMuted) return;
      film.muted = true;
      showFilmSound();
      filmSoundBlocked = true;
      document.addEventListener('pointerdown', enableFilmSound, true);
      document.addEventListener('keydown', enableFilmSound, true);
      updateFilm();
    });
  }
  // DEMO: start the film muted until the sound button is used.
  function startFilm(explicit) {
    if (filmOpening) return;
    filmOpening = true;
    clearTimeout(previewPauseTimer);
    videoCard.classList.add('film-playing');
    previewPauseTimer = setTimeout(function () { filmPreview.pause(); previewPauseTimer = null; }, reduced.matches ? 0 : 600);
    filmReady = true;
    filmManual = explicit;
    filmRequested = explicit || !(reduced.matches || (connection && connection.saveData));
    clearFilmGesture();
    filmSoundRevision++;
    if (!filmRequested) return;
    loadFilm();
    // DEMO: opening the invitation never enables sound.
    filmUserMuted = true;
    film.muted = true;
    // T355: the stacked invitation continues its full-length preview.
    if (!filmStacked.matches) film.currentTime = FILM_START;
    updateFilmTitle();
    showFilmSound();
    playFilm(!film.muted);
  }
  function previewFilm() {
    filmOpening = false;
    clearTimeout(previewPauseTimer);
    videoCard.classList.toggle('film-playing', filmStacked.matches);
    updateFilmTitle();
    film.pause();
    clearFilmGesture();
    filmSoundRevision++;
    filmReady = true;
    filmManual = false;
    filmUserMuted = false;
    film.muted = true;
    filmRequested = filmStacked.matches && !(reduced.matches || (connection && connection.saveData));
    showFilmSound();
    updateFilm();
  }
  function hideFilm() {
    document.body.classList.remove('film-open');
    previewFilm();
  }
  // Warm the main film only after the loader and the first preview playback.
  function preloadMainFilm() {
    if (filmOpening || !filmReady || filmLoaded || document.hidden) return;
    if (connection && connection.saveData) { loadFilm(); return; }
    if (mainPreloadReady) loadFilm();
  }
  filmPreview.addEventListener('playing', function () { mainPreloadReady = true; preloadMainFilm(); });
  function updateFilmPreview() {
    // T355: never request the venue preview below the desktop breakpoint.
    if (filmStacked.matches) { filmPreview.pause(); return; }
    // Keep the outgoing preview moving until the crossfade completes.
    if (filmOpening) { if (document.hidden) filmPreview.pause(); return; }
    const allowed = filmReady && !filmOpening && !document.hidden &&
      !(reduced.matches || (connection && connection.saveData)) && (!filmStacked.matches || filmVisible);
    if (allowed) {
      const previewSources = filmPreview.querySelectorAll('source[data-src]');
      previewSources.forEach(function (source) {
        source.src = source.dataset.src;
        source.removeAttribute('data-src');
      });
      filmPreview.preload = 'auto';
      if (previewSources.length) filmPreview.load();
      filmPreview.play().catch(function () {});
    } else filmPreview.pause();
    preloadMainFilm();
  }
  function updateFilm() {
    updateFilmTitle();
    videoCard.classList.toggle('film-playing', filmOpening || filmStacked.matches);
    film.poster = mobile.matches ? 'img/holiday-main-poster-mobile.webp?v=2' : 'img/holiday-main-poster.webp?v=2';
    updateFilmPreview();
    if (!filmOpening) {
      film.muted = true;
      showFilmSound();
      if (filmStacked.matches && filmReady && !document.hidden && filmVisible &&
          !(reduced.matches || (connection && connection.saveData))) {
        loadFilm();
        playFilm(false);
      } else film.pause();
      return;
    }
    if (!filmManual && (reduced.matches || (connection && connection.saveData))) {
      filmRequested = false;
      film.pause();
      return;
    }
    if (!filmLoaded && !document.hidden) loadFilm();
    if (!filmReady || document.hidden || (filmStacked.matches && !filmVisible && film.muted)) {
      film.pause();
      return;
    }
    if (filmRequested) playFilm(false);
  }
  filmSound.addEventListener('click', function () {
    haptic(40); // T363
    clearFilmGesture();
    filmSoundRevision++;
    const paused = film.paused;
    film.muted = paused ? false : !film.muted;
    filmUserMuted = film.muted;
    showFilmSound();
    filmManual = true;
    filmRequested = true;
    loadFilm();
    updateFilm();
  });
  function visibility() {
    root.classList.toggle('is-background', document.hidden);
    if (document.hidden && filmOpening) filmRequested = !film.paused;
    updateFilm();
  }
  document.addEventListener('visibilitychange', visibility);
  reduced.addEventListener('change', updateFilm);
  filmStacked.addEventListener('change', updateFilm);
  if (connection && connection.addEventListener) connection.addEventListener('change', updateFilm);
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (entries) {
      filmVisible = entries[0].isIntersecting;
      updateFilm();
    }).observe(videoCard);
  }
  updateFilm();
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
  // T373: pause existing animation timelines while scrolling on phones.
  let scrollPauseTimer = 0;
  function finishScroll() {
    clearTimeout(scrollPauseTimer);
    root.classList.remove('is-scrolling');
  }
  window.addEventListener('scroll', function () {
    if (!mobile.matches) return;
    root.classList.add('is-scrolling');
    clearTimeout(scrollPauseTimer);
    scrollPauseTimer = setTimeout(finishScroll, 180);
  }, { passive: true });
  mobile.addEventListener('change', finishScroll);
  // deviceMemory is intentionally required: Safari/iPhone must keep all layers.
  root.classList.toggle('low-end', typeof navigator.deviceMemory === 'number' &&
    (navigator.deviceMemory <= 4 || navigator.hardwareConcurrency <= 4));
  if ('IntersectionObserver' in window) {
    const glowVisibility = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        entry.target.classList.toggle('is-glow-offscreen', !entry.isIntersecting);
      });
    }, { rootMargin: '25% 0px' });
    glowHosts.forEach(function (host) { glowVisibility.observe(host); });
  }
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
  // T432/T433: the venue links and directions button share the original map URL.
  const logoLink = document.querySelector('#venue-logo-link');
  const venueAddress = document.querySelector('#venue-address');
  const directions = document.querySelector('#venue-directions');
  directions.hidden = !HOLIDAY_EVENT.address;
  // T438: the address is plain text; only the logo and directions open the map.
  venueAddress.hidden = !HOLIDAY_EVENT.address;
  venueAddress.textContent = HOLIDAY_EVENT.address;
  if (HOLIDAY_EVENT.address) {
    const mapUrl = HOLIDAY_EVENT.mapUrl || 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(HOLIDAY_EVENT.venue + ', ' + HOLIDAY_EVENT.address);
    directions.href = logoLink.href = mapUrl;
  } else {
    logoLink.replaceWith(...logoLink.childNodes);
  }
  if (HOLIDAY_EVENT.rsvpBy) {
    const deadline = document.querySelector('#rsvp-by');
    deadline.textContent = 'Please RSVP by ' + HOLIDAY_EVENT.rsvpBy;
    deadline.hidden = false;
  }

  const content = document.querySelector('#invitation-content');
  const scene = document.querySelector('.video-scene');
  const filmCard = document.querySelector('.film-card');
  const main = document.querySelector('main');
  const videoOpen = document.querySelector('.video-open');
  const front = document.querySelector('#invitation-front');
  const back = document.querySelector('#rsvp');
  // The opening reveals either the invitation or the first saved pass.
  let card = front;
  function faceOf(element) {
    if (element === back) element = document.querySelector('#guest-editor').hidden ? document.querySelector('#rsvp-success') : document.querySelector('#guest-editor');
    const inner = element.querySelector(':scope > .deck-card-content');
    return Array.from((inner || element).children).filter(function (child) { return !child.hidden && !child.classList.contains('card-glow'); });
  }
  const rsvpTitle = document.querySelector('#rsvp-title');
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
  const invitationCards = allCards.filter(function (element) { return element !== addCard; });
  let cards = invitationCards;
  let registrationClosed = false;
  function eventFinished() {
    const phase = new URLSearchParams(location.search).get('phase');
    return ['before', 'during', 'after', 'closed'].includes(phase) ? phase === 'closed' : Date.now() >= new Date(HOLIDAY_EVENT.end).getTime();
  }
  function syncRegistration() {
    registrationClosed = eventFinished();
    document.querySelector('#venue-rsvp').hidden = registrationClosed;
    if (registrationClosed) document.querySelector('#rsvp-form').hidden = true;
    if (registrationClosed) document.querySelector('#register-another-action').hidden = true;
  }
  function invitationDeck() { return registrationClosed ? [front] : invitationCards; }
  function invitationLabels() { return registrationClosed ? cardLabels.slice(0, 1) : cardLabels; }
  function passDeck() { return registrationClosed ? [back] : [back, addCard]; }
  const deckNav = document.querySelector('.deck-nav');
  const dotsGroup = deckNav.querySelector('.deck-dots');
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
  function navCount() { return passMode ? passList.length + (registrationClosed ? 0 : 1) : cards.length; }
  function renderDots(labels) {
    dotsGroup.replaceChildren();
    dots = labels.map(function (label, i) {
      const dot = document.createElement('button');
      dot.type = 'button';
      dot.setAttribute('aria-label', label);
      dot.addEventListener('click', function (event) {
        if (opened && i !== navIndex()) haptic(40); // T363
        if (!opened) { startFilm(true); openInvitation(true); }
        goTo(i, event.detail === 0);
      });
      dotsGroup.append(dot);
      return dot;
    });
    deckNav.hidden = labels.length < 2;
  }
  let formShownAt = null;
  if (!animation) deck.classList.add('deck-plain');
  function focusTarget(index) {
    if (cards[index] === back && !document.querySelector('#guest-editor').hidden) return document.querySelector('#guest-editor-title');
    if (passMode) return document.querySelector(cards[index] === addCard ? '#add-pass-title' : '#rsvp-success-title');
    if (index === 0) return title;
    if (index === cards.length - 1 && !document.querySelector('#find-ticket').hidden) return document.querySelector('#find-ticket-title');
    if (index === cards.length - 1) return rsvpTitle.hidden ? document.querySelector('#rsvp-success-title') : rsvpTitle;
    return cards[index].querySelector('.card-title');
  }
  function setCurrent(index) {
    current = index;
    if (cards[index] === back && formShownAt === null) formShownAt = performance.now();
    cards.forEach(function (element, i) {
      element.classList.toggle('is-active', i === index);
      element.classList.toggle('is-settled', i === index);
      element.classList.toggle('is-next', i === index + 1);
      element.inert = i !== index && !deck.classList.contains('deck-plain');
    });
    updateControls(index);
    updateStackHeight();
  }
  function updateControls(index) {
    // Mobile keeps only this card in flow, including during a navigation tween.
    cards.forEach(function (element, i) { element.classList.toggle('is-mobile-current', i === index); });
    const position = navIndex();
    dots.forEach(function (dot, i) { dot.setAttribute('aria-current', i === position ? 'true' : 'false'); });
    // The first position offers a way back to the video preview.
    prevButton.hidden = false;
    prevButton.setAttribute('aria-label', position === 0 ? 'Back to the video' : 'Previous card');
    nextButton.hidden = position >= navCount() - 1;
  }
  let deckWidth = innerWidth;
  // T354: keep a form baseline even while the live RSVP card is showing a pass.
  const cardHeightTemplates = invitationCards.map(function (element) { return element.cloneNode(true); });
  let measuredCardWidth = 0;
  let measuredCardMode = '';
  let measuredCardViewport = 0;
  function measureInvitationHeight() {
    const width = track.clientWidth;
    // T361: desktop geometry depends on the baseline, never on the live form's extras.
    const mode = registrationClosed ? 'closed' : !filmStacked.matches ? 'desktop' : document.querySelector('.returning-fields').classList.contains('is-visible') ? 'returning' : 'new';
    if (width === measuredCardWidth && mode === measuredCardMode && innerHeight === measuredCardViewport) return;
    let height = 0;
    const samples = (registrationClosed ? cardHeightTemplates.slice(0, 1) : cardHeightTemplates).map(function (element) { return element.cloneNode(true); });
    // Returning guests can have missing personal details; measure their visible form too.
    if (filmStacked.matches && !document.querySelector('#rsvp-form').hidden) samples.push(back.cloneNode(true));
    samples.forEach(function (sample) {
      sample.classList.add('card-height-sample');
      sample.hidden = false;
      sample.removeAttribute('style');
      // T435/T439: measure the fully populated, expanded identity, never an animation frame.
      const samplePreview = sample.querySelector('#ticket-preview');
      if (samplePreview) samplePreview.classList.add('has-holder');
      const sampleName = sample.querySelector('#ticket-name');
      if (sampleName && !sampleName.textContent) sampleName.textContent = 'Guest name';
      const sampleAdmit = sample.querySelector('#ticket-admit');
      if (sampleAdmit) sampleAdmit.textContent = 'Admit two';
      const sampleRole = sample.querySelector('#ticket-role');
      if (sampleRole && !sampleRole.textContent) sampleRole.textContent = 'Other';
      const sampleGuest = sample.querySelector('#ticket-guest');
      if (sampleGuest) { sampleGuest.hidden = false; sampleGuest.textContent = '+ 1 guest'; }
      track.querySelector('.deck-cards').append(sample);
      height = Math.max(height, sample.getBoundingClientRect().height);
      sample.remove();
    });
    if (height) {
      // T356: reserve matching outer spacing and room for desktop pagination.
      if (!filmStacked.matches) {
        const spacing = parseFloat(getComputedStyle(document.querySelector('.film-stage')).paddingTop);
        height = Math.min(height, innerHeight - spacing * 2 - 24);
      }
      root.style.setProperty('--card-h', Math.ceil(height) + 'px');
      measuredCardWidth = width;
      measuredCardMode = mode;
      measuredCardViewport = innerHeight;
    }
  }
  // Measure the closed preview in the destination layout without painting it.
  function syncFilmCardHeight() {
    const measuring = !opened;
    const mainHidden = main.hidden;
    const contentHidden = content.hidden;
    if (measuring) {
      document.body.classList.add('film-measuring', 'film-open');
      main.hidden = false;
      content.hidden = false;
    }
    measureInvitationHeight();
    const active = measuring ? front : cards[current];
    // Passes and lookup are separate modes and may need more room than the invitation.
    const height = Math.max(parseFloat(root.style.getPropertyValue('--card-h')) || 0, active.offsetHeight);
    if (height) root.style.setProperty('--info-card-h', height + 'px');
    if (measuring) {
      main.hidden = mainHidden;
      content.hidden = contentHidden;
      document.body.classList.remove('film-measuring', 'film-open');
    }
  }
  function updateStackHeight() {
    // The common minimum lets exceptional pass content grow without internal scrolling.
    track.style.removeProperty('--deck-h');
    syncFilmCardHeight();
    if (content.hidden) return;
    deckWidth = track.clientWidth;
    // T357: short natural cards still need enough page space for T355's 16px anchor.
    if (filmStacked.matches) {
      const remaining = document.querySelector('.holiday-footer').getBoundingClientRect().bottom - deck.getBoundingClientRect().top;
      root.style.setProperty('--deck-scroll-space', Math.max(0, innerHeight - 16 - remaining) + 'px');
    } else root.style.removeProperty('--deck-scroll-space');
  }
  function stackState(offset) {
    // The joined desktop surface clips moving cards and has no exposed resting pile.
    if (opened && !filmStacked.matches) return { x: offset < 0 ? '-118%' : offset > 0 ? '118%' : 0,
      y: 0, scale: 1, opacity: offset === 0 ? 1 : 0 };
    if (offset < 0) return { x: '-118%', y: 0, scale: 1, opacity: 0 };
    if (offset === 0) return { x: 0, y: 0, scale: 1, opacity: 1 };
    const depth = Math.min(offset, 2);
    return { x: 0, y: depth * 14, scale: 1 - depth * .05, opacity: offset > 2 ? 0 : 1 };
  }
  function stackTargetOpacity(index) { return stackState(index - current).opacity; }
  function deckExtras() { return cards.slice(1).concat([deck.querySelector('.deck-arrows'), deckNav]); }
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
  // T363: a pulse whenever a tap changes the card or returns to the video.
  prevButton.addEventListener('click', function (event) { haptic(40); goTo(navIndex() - 1, event.detail === 0); });
  nextButton.addEventListener('click', function (event) {
    if (navIndex() < navCount() - 1) haptic(40);
    goTo(navIndex() + 1, event.detail === 0);
  });
  // T432: RSVP follows the next arrow, including keyboard focus and haptics.
  document.querySelector('#venue-rsvp').addEventListener('click', function (event) {
    haptic(40);
    goTo(navIndex() + 1, event.detail === 0);
  });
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
    if (findMode || !animation || deckTimeline || event.button > 0 || event.target.closest('input, label, button, a, select, textarea')) return;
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
    if (target !== position) haptic(40); // T363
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
    deck.querySelectorAll('.guest-fields, .role-other-fields, .form-grid, .field-error, #form-status, #rsvp-success, #guest-editor').forEach(function (element) { observer.observe(element); });
  }
  setCurrent(0);
  window.addEventListener('hashchange', function () {
    if (location.hash === '#rsvp' && opened && !content.inert && !passMode) goTo(cards.length - 1, true);
  });
  const sceneScript = document.querySelector('.scene-script');
  const loader = document.querySelector('.holiday-loader');
  const introRegions = [document.querySelector('.holiday-header'), document.querySelector('.film-stage'), document.querySelector('main')];
  let introTimeline;
  let introFinished = false;
  let introRevealed = false;
  let photoAccessActive = false;
  function playSceneTitle() {
    drawTitle(sceneScript, true);
  }
  function cleanupIntro() {
    if (introFinished) return;
    introFinished = true;
    clearTimeout(window.holidayLoaderTimeout);
    const revealScene = !introRevealed;
    introRevealed = true;
    root.classList.remove('holiday-loading');
    loader.hidden = true;
    filmCard.classList.add('glow-ready');
    introRegions.forEach(function (element) { element.inert = photoAccessActive; });
    if (revealScene) previewFilm();
    document.removeEventListener('pointerdown', skipIntro, true);
    document.removeEventListener('keydown', skipIntro, true);
    if (revealScene) playSceneTitle();
  }
  function finishIntro() {
    if (introTimeline) introTimeline.progress(1);
    cleanupIntro();
  }
  function skipIntro(event) {
    if (photoAccessActive && introRevealed) { finishIntro(); return; } // T542: the modal keeps its first press.
    event.preventDefault();
    event.stopImmediatePropagation();
    finishIntro();
  }
  window.finishHolidayLoader = finishIntro;
  function startIntro() {
    if (!animation || !root.classList.contains('holiday-loading')) { cleanupIntro(); return; }
    introRegions.forEach(function (element) { element.inert = true; });
    let width = innerWidth, height = innerHeight;
    const linesSVG = loader.querySelector('.loader-lines');
    const lines = Array.from(linesSVG.querySelectorAll('path'));
    const trace = { p: 0 };
    function updateLines() {
      lines.forEach(function (line) {
        const length = line.getTotalLength();
        line.style.strokeDasharray = length;
        line.style.strokeDashoffset = length * (1 - trace.p);
      });
    }
    function buildCurves() {
      width = innerWidth;
      height = innerHeight;
      linesSVG.setAttribute('viewBox', '0 0 ' + width + ' ' + height);
      const targetX = width / 2, targetY = height / 2;
      const bend = Math.min(height * .18, 120);
      const d = Math.max(50 * 3, width * .25);
      const curves = [
        'M 0 ' + targetY + ' C ' + width * .18 + ' ' + (targetY - bend) + ' ' + (targetX - d) + ' ' + targetY + ' ' + targetX + ' ' + targetY,
        'M ' + width + ' ' + targetY + ' C ' + width * .82 + ' ' + (targetY + bend) + ' ' + (targetX + d) + ' ' + targetY + ' ' + targetX + ' ' + targetY
      ];
      lines.forEach(function (line, index) { line.setAttribute('d', curves[index]); });
      updateLines();
    }
    buildCurves();
    const outline = loader.querySelector('path#loader-s-outline');
    const length = outline.getTotalLength();
    outline.style.strokeDasharray = length;
    animation.set(outline, { strokeDashoffset: length });
    document.addEventListener('pointerdown', skipIntro, true);
    document.addEventListener('keydown', skipIntro, true);
    // T358: preserve the original tracing and hand off to the film at 2.15 seconds.
    animation.set(loader, { display: 'block' });
    introTimeline = animation.timeline({ onComplete: cleanupIntro, onUpdate: function () {
      if (width !== innerWidth || height !== innerHeight) buildCurves();
    } });
    introTimeline.to(trace, { p: 1, duration: 1, ease: 'power2.inOut', onUpdate: updateLines })
      .to(outline, { strokeDashoffset: 0, duration: .65, ease: 'power2.inOut' }, .95)
      .to('.loader-s-fill', { opacity: 1, duration: .25 }, 1.6)
      .to(linesSVG, { opacity: 0, duration: .25 }, 1.6)
      .call(function () {
        introRevealed = true;
        root.classList.remove('holiday-loading');
        filmCard.classList.add('glow-ready');
        introRegions.forEach(function (element) { element.inert = photoAccessActive; });
        previewFilm();
        playSceneTitle();
      }, [], 2.15)
      .to(loader, { opacity: 0, duration: .6 }, 2.15);
  }
  // Set the saved-pass label before showing the preview.
  const passesKey = 'holiday-2026-passes';
  // T396: reuse the cover popover for the displayed pass.
  const coverOptions = document.querySelector('#cover-options');
  const coverVeil = document.querySelector('#cover-options-veil');
  const coverTriggers = Array.from(document.querySelectorAll('.cover-options-trigger'));
  function coverActions() { return Array.from(coverOptions.querySelectorAll('button')).filter(function (button) { return !button.hidden && !button.disabled; }); }
  let coverTrigger = null;
  let coverCloseTimer;
  let coverScroll = null;
  function positionCoverOptions() {
    if (!coverTrigger) return;
    const rect = coverTrigger.getBoundingClientRect();
    const width = coverOptions.offsetWidth;
    const left = Math.max(16, Math.min(rect.right - width, innerWidth - width - 16));
    // T386: open over the trigger, with the spring originating at its centre.
    const top = rect.top;
    coverOptions.style.left = left + 'px';
    coverOptions.style.top = top + 'px';
    coverOptions.style.setProperty('--cover-origin-x', (rect.left + rect.width / 2 - left) + 'px');
    coverOptions.style.setProperty('--cover-origin-y', (rect.top + rect.height / 2 - top) + 'px');
  }
  function closeCoverOptions(restoreFocus, immediate) {
    if (!coverTrigger) return;
    const trigger = coverTrigger;
    coverTrigger = null;
    clearTimeout(coverCloseTimer);
    coverOptions.classList.remove('is-open');
    coverVeil.classList.remove('is-open');
    coverTriggers.forEach(function (button) { button.setAttribute('aria-expanded', 'false'); });
    if (coverScroll) {
      document.body.style.position = coverScroll.position;
      document.body.style.top = coverScroll.top;
      document.body.style.width = coverScroll.width;
      document.documentElement.style.overflow = coverScroll.overflow;
      window.scrollTo({ top: coverScroll.y, behavior: 'instant' });
      coverScroll = null;
    }
    coverOptions.inert = true;
    if (restoreFocus && trigger.getClientRects().length) trigger.focus({ preventScroll: true });
    function hide() { coverOptions.hidden = true; coverVeil.hidden = true; }
    if (immediate) hide(); else coverCloseTimer = setTimeout(hide, 200);
  }
  coverTriggers.forEach(function (button) {
    button.addEventListener('click', function () {
      if (!activeToken) return;
      updateGuestOption();
      clearTimeout(coverCloseTimer);
      coverTrigger = button;
      const style = document.body.style;
      coverScroll = { y: window.scrollY, position: style.position, top: style.top, width: style.width, overflow: document.documentElement.style.overflow };
      style.position = 'fixed'; style.top = -coverScroll.y + 'px'; style.width = '100%';
      document.documentElement.style.overflow = 'hidden';
      coverOptions.hidden = false; coverOptions.inert = false; coverVeil.hidden = false;
      positionCoverOptions();
      // Commit the initial scale before starting the shared popover spring.
      void coverOptions.offsetWidth;
      coverOptions.classList.add('is-open'); coverVeil.classList.add('is-open');
      button.setAttribute('aria-expanded', 'true');
      coverActions()[0].focus({ preventScroll: true });
      haptic(40);
    });
  });
  coverVeil.addEventListener('click', function () { closeCoverOptions(true); });
  document.addEventListener('keydown', function (event) {
    if (!coverTrigger) return;
    if (event.key === 'Escape') { event.preventDefault(); event.stopImmediatePropagation(); closeCoverOptions(true); }
    if (event.key === 'Tab') {
      event.preventDefault();
      const actions = coverActions();
      const index = actions.indexOf(document.activeElement);
      actions[(index + (event.shiftKey ? actions.length - 1 : 1)) % actions.length].focus();
    }
  }, true);
  document.addEventListener('focusin', function (event) {
    if (coverTrigger && !coverOptions.contains(event.target)) coverActions()[0].focus({ preventScroll: true });
  });
  window.addEventListener('resize', function () { if (coverTrigger) positionCoverOptions(); });

  const COVER_AFTER_DELAY = 30 * 60 * 1000, COVER_CLOSED_DELAY = 24 * 60 * 60 * 1000;
  const coverPreview = new URLSearchParams(location.search).get('phase');
  let coverCheckedIn = false, coverPhaseTimer = null, coverAction = 'photos';
  function coverPhase() {
    if (['before', 'during', 'after', 'closed'].includes(coverPreview)) return coverPreview;
    const elapsed = Date.now() - new Date(HOLIDAY_EVENT.start).getTime();
    if (elapsed >= COVER_CLOSED_DELAY) return 'closed';
    if (elapsed >= COVER_AFTER_DELAY || coverCheckedIn) return 'after';
    return elapsed >= 0 ? 'during' : 'before';
  }
  function paintCover() {
    const phase = coverPhase(), count = storedPasses().length;
    coverAction = phase === 'before' ? (count ? 'pass' : 'invitation') : phase === 'during' ? (count ? 'pass' : 'find') : 'photos';
    videoOpen.querySelector('.video-pill-label').textContent = coverAction === 'pass' ? (count > 1 ? 'View my passes' : 'View my pass') : coverAction === 'invitation' ? 'Open invitation' : coverAction === 'find' ? 'Find my pass' : 'Event Photos';
    videoOpen.setAttribute('aria-controls', coverAction === 'photos' ? 'photo-access' : 'invitation-content');
    document.querySelector('.scene-lead').innerHTML = phase === 'closed' ? 'Relive the night' : 'Cordially invites you to our<br>second annual'; // T557
    videoOpen.querySelector('.cover-camera').toggleAttribute('hidden', coverAction !== 'photos');
    videoOpen.querySelector('.cover-qr').toggleAttribute('hidden', coverAction !== 'pass' && coverAction !== 'find');
    videoOpen.querySelector('.cover-arrow').toggleAttribute('hidden', coverAction !== 'invitation');
    document.querySelector('#photos-open').hidden = phase !== 'after' || !count;
    document.querySelector('#open-invitation-link').hidden = !(phase === 'during' || phase === 'closed' || (phase === 'before' && count));
    document.querySelector('#envelope-find-link').hidden = !(!count && (phase === 'before' || phase === 'after'));
    document.body.classList.toggle('has-cover-passes', Boolean(count));
    clearTimeout(coverPhaseTimer);
    if (!['before', 'during', 'after', 'closed'].includes(coverPreview)) {
      const now = Date.now(), startTime = new Date(HOLIDAY_EVENT.start).getTime();
      const next = [startTime, startTime + COVER_AFTER_DELAY, startTime + COVER_CLOSED_DELAY].find(function (boundary) { return boundary > now; });
      if (next) coverPhaseTimer = setTimeout(paintCover, Math.min(next - now, 2147483647));
    }
  }
  document.addEventListener('visibilitychange', function () { if (!document.hidden) paintCover(); });
  updateEnvelopeLabel(storedPasses().length);
  startIntro();
  let openingTimeline;
  // T363: a tapped, animated opening ends with a second pulse once the invitation has settled.
  let landingHaptic = false;
  function landInvitation(target) {
    if (!landingHaptic) return;
    landingHaptic = false;
    if (target === undefined || Math.abs(window.scrollY - target) < 2) { haptic(45); return; }
    let done = false;
    function land() {
      if (done) return;
      done = true;
      window.removeEventListener('scrollend', land);
      haptic(45);
    }
    window.addEventListener('scrollend', land);
    setTimeout(land, 1000);
  }
  function finishOpening() {
    document.body.classList.remove('film-opening');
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
    else playPassTitle();
    if (passMode) focusTarget(0).focus({ preventScroll: true });
    else if (location.hash === '#rsvp') goTo(cards.length - 1, true);
    else title.focus({ preventScroll: true });
    if (filmStacked.matches) {
      const target = Math.max(0, window.scrollY + deck.getBoundingClientRect().top - 16);
      window.scrollTo({ top: target, behavior: reduced.matches ? 'instant' : 'smooth' });
      landInvitation(target);
    } else landInvitation();
  }
  function openInvitation(direct) {
    if (opened) return;
    syncRegistration();
    if (!passMode && !findMode) useCards(invitationDeck(), invitationLabels());
    finishIntro();
    startFilm(false);
    const before = filmCard.getBoundingClientRect();
    document.body.classList.add('film-open', 'film-opening');
    main.hidden = false;
    opened = true;
    videoOpen.disabled = true;
    scene.inert = true;
    if (filmStacked.matches && !direct) window.scrollTo(0, 0);
    allCards.forEach(function (element) { element.classList.remove('glow-ready'); });
    content.hidden = false;
    content.inert = true;
    setCurrent(0);
    layoutStack(false);
    updateStackHeight();
    if (direct || reduced.matches || !animation) { finishOpening(); return; }
    const after = filmCard.getBoundingClientRect();
    animation.set(deckExtras(), { opacity: 0 });
    // The destination layout is already final; translate the video from its preview position.
    openingTimeline = animation.timeline({ onComplete: finishOpening });
    openingTimeline.fromTo(filmCard, { x: before.left - after.left, y: before.top - after.top, scale: before.width / after.width, transformOrigin: 'top left' },
      { x: 0, y: 0, scale: 1, duration: .95, ease: 'power2.inOut', clearProps: 'transform,transformOrigin' }, 0)
      .to(scene, { opacity: 0, duration: .3 }, 0)
      .fromTo(card, { opacity: 0, y: 30 }, { opacity: 1, y: 0, duration: .7, ease: 'power2.out' }, .2);
  }
  // T363: Android pulses on the tap itself; the landing pulse needs the animated path.
  function tapOpen() {
    haptic(50);
    landingHaptic = !reduced.matches && Boolean(animation);
  }
  function openCoverPass() {
    if (opened) return;
    tapOpen();
    startFilm(true);
    if (storedPasses().length) openPasses(); else openInvitation(false);
  }
  let coverPhotoOpening = false;
  videoOpen.addEventListener('click', async function () {
    if (opened || coverPhotoOpening) return;
    if (coverAction === 'pass') { openCoverPass(); return; }
    if (coverAction === 'invitation') { openInvitationFromCover(); return; }
    if (coverAction === 'find') { openFind(); return; }
    if (coverPhotoToken) { showPhotos(true); return; }
    if (!storedPasses().length && !photoAccessKey) { openPhotoAccess(); return; }
    coverPhotoOpening = true;
    try {
      await checkCoverAccess();
      if (opened) return;
      if (coverPhotoToken) showPhotos(true); else openPhotoAccess();
    } finally { coverPhotoOpening = false; }
  });
  function openInvitationFromCover() {
    if (opened) return;
    tapOpen();
    startFilm(true);
    openInvitation(false);
  }
  document.querySelectorAll('#open-invitation-link').forEach(function (button) {
    button.addEventListener('click', openInvitationFromCover);
  });
  // Keep ticket lookup available from the video preview.
  document.querySelector('#envelope-find-link').addEventListener('click', openFind);
  // Complete safely if orientation or accessibility settings change mid-opening.
  function completeTransition() {
    // A viewport change keeps the centered loader running; motion changes still finish it.
    if (introFinished || reduced.matches) finishIntro();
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
  // Fonts and responsive widths also affect the hidden invitation's natural height.
  window.addEventListener('resize', updateStackHeight);
  // T361: conditional fields, validation and pass messages grow the joined surface.
  // Observe natural card sizes rather than the track, whose height we set ourselves.
  if ('ResizeObserver' in window) new ResizeObserver(function () {
    if (!filmStacked.matches && opened) requestAnimationFrame(updateStackHeight);
  }).observe(back);
  if (document.fonts) document.fonts.ready.then(function () { measuredCardWidth = 0; updateStackHeight(); });
  // T364: desktop cards keep one height; their form, lookup and pass scroll inside, with edge fades instead of a scrollbar.
  const cardScrollers = ['#rsvp-form', '#find-ticket', '#rsvp-success', '#guest-editor'].map(function (selector) { return back.querySelector(selector); }).filter(Boolean);
  function updateCardScroll(element) {
    const scrollable = !filmStacked.matches && element.scrollHeight > element.clientHeight + 2;
    element.classList.toggle('has-more-above', scrollable && element.scrollTop > 2);
    element.classList.toggle('has-more-below', scrollable && element.scrollTop + element.clientHeight < element.scrollHeight - 2);
  }
  function updateCardScrolls() { cardScrollers.forEach(updateCardScroll); }
  cardScrollers.forEach(function (element) {
    element.addEventListener('scroll', function () { updateCardScroll(element); }, { passive: true });
    // Revealed fields animate their height; re-check once they settle.
    element.addEventListener('transitionend', function () { updateCardScroll(element); });
  });
  if ('ResizeObserver' in window) {
    const scrollObserver = new ResizeObserver(updateCardScrolls);
    cardScrollers.forEach(function (element) {
      scrollObserver.observe(element);
      Array.from(element.children).forEach(function (child) { scrollObserver.observe(child); });
    });
  }
  window.addEventListener('resize', updateCardScrolls);
  // Focus (Tab, or the first invalid field after "Send RSVP") always lands in view inside the card.
  cardScrollers.forEach(function (scroller) {
    scroller.addEventListener('focusin', function (event) {
      if (filmStacked.matches || scroller.scrollHeight <= scroller.clientHeight + 2) return;
      const box = event.target.getBoundingClientRect();
      const view = scroller.getBoundingClientRect();
      const margin = 32;
      let delta = 0;
      if (box.top < view.top + margin) delta = box.top - view.top - margin;
      else if (box.bottom > view.bottom - margin) delta = Math.min(box.bottom - view.bottom + margin, box.top - view.top - margin);
      if (delta) scroller.scrollBy({ top: delta, behavior: reduced.matches ? 'auto' : 'smooth' });
    });
  });
  // Bring newly revealed fields into view inside the card (desktop only; phones scroll the page).
  function revealInCard(element) {
    if (filmStacked.matches || !opened) return;
    setTimeout(function () {
      const scroller = element.closest('#rsvp-form, #find-ticket, #rsvp-success, #guest-editor');
      if (!scroller || scroller.scrollHeight <= scroller.clientHeight + 2) return;
      const box = element.getBoundingClientRect();
      const view = scroller.getBoundingClientRect();
      const below = box.bottom - (view.bottom - 32);
      const amount = Math.min(below, box.top - view.top - 32);
      if (amount > 0) scroller.scrollBy({ top: amount, behavior: reduced.matches ? 'auto' : 'smooth' });
    }, reduced.matches ? 0 : 420);
  }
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
    const message = !countdownPreview && eventFinished() ? 'Thank you for celebrating with us' : "It's party time!";
    countdown.textContent = message;
    countdown.classList.add('party-time');
    countdown.setAttribute('aria-label', message);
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
  let countdownInterval;
  function tick() {
    if (!countdownPreview && eventFinished()) {
      clearInterval(countdownInterval);
      if (!fireworksRunning) partyTime();
      return;
    }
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
  if (countdownPreview || !eventFinished()) countdownInterval = setInterval(tick, 1000);
  // Observe opening/navigation after initialization, including direct-open links.
  const countdownObserver = new MutationObserver(tick);
  countdownObserver.observe(content, { attributes: true, attributeFilter: ['hidden', 'inert'] });
  countdownObserver.observe(front, { attributes: true, attributeFilter: ['class'] });
  document.addEventListener('visibilitychange', tick);


  function calendarDate(date) { return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, ''); }
  // DEMO: calendar descriptions reference the portfolio project.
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
  iosTick(videoOpen);
  iosTick(form.querySelector('button[type="submit"]'));
  // T363: iPhone ticks on the new controls.
  iosTick(filmSound);
  iosTick(prevButton);
  iosTick(nextButton);
  // Hidden select values need explicit validation; keep native field validity checks.
  form.noValidate = true;
  const closeSelects = [];
  const resetSelects = [];
  const selectSetters = {};
  let settingSelect = false;
  // T375: build the adult birth years before the shared select captures its options.
  const birthYearMenu = document.querySelector('#birth-year-menu');
  for (let year = new Date().getFullYear() - 18; year >= 1925; year--) {
    const option = document.createElement('li');
    option.id = 'birth-year-option-' + year;
    option.setAttribute('role', 'option');
    option.setAttribute('aria-selected', 'false');
    option.dataset.value = String(year);
    option.textContent = String(year);
    birthYearMenu.append(option);
  }
  // T454: shared positioning for selector popovers.
  function positionSelectMenu(trigger, menu, minWidth) {
      const rect = trigger.getBoundingClientRect();
      const spaceBelow = innerHeight - rect.bottom - 16;
      const spaceAbove = rect.top - 16;
      const above = spaceBelow < Math.min(menu.scrollHeight, 360) && spaceAbove > spaceBelow;
      menu.style.maxHeight = Math.max(60, Math.min(360, above ? spaceAbove : spaceBelow)) + 'px';
      menu.style.width = Math.min(innerWidth - 32, Math.max(rect.width, minWidth || 0)) + 'px';
      menu.style.left = Math.max(16, Math.min(innerWidth - menu.offsetWidth - 16, rect.left)) + 'px';
      menu.style.top = (above ? rect.top - menu.offsetHeight - 8 : rect.bottom + 8) + 'px';
      menu.style.transformOrigin = above ? '50% 100%' : '50% 0';
    }
  Array.from(form.querySelectorAll('.mxd-select-glass')).concat(Array.from(document.querySelectorAll('#guest-edit-form .mxd-select-glass'))).forEach(function (wrap) {
    const trigger = wrap.querySelector('button');
    const input = wrap.querySelector('[data-select-input]');
    const value = wrap.querySelector('[data-select-value]');
    const menu = wrap.querySelector('[role="listbox"]');
    const options = Array.from(menu.querySelectorAll('[role="option"]'));
    const initialValue = input.value;
    let active = Math.max(0, options.findIndex(function (option) { return option.dataset.value === input.value; }));
    // Escape transformed cards so the panel can overlay the remaining fields.
    document.body.appendChild(menu);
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
      positionSelectMenu(trigger, menu); wrap.classList.add('is-open'); menu.classList.add('is-open');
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
    window.addEventListener('scroll', function () { if (wrap.classList.contains('is-open')) positionSelectMenu(trigger, menu); }, { passive: true, capture: true });
  });
  const roleOther = document.querySelector('.role-other-fields');
  const roleOtherInput = form.elements.namedItem('Role Other');
  function toggleRoleOther(other, focus) {
    prepareGlowFields(roleOther, other);
    roleOther.classList.toggle('is-visible', other);
    if (other) revealInCard(roleOther); // T364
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
    if (!input.disabled && ['Birth Month', 'Birth Day', 'Birth Year'].includes(input.name)) {
      const month = form.elements.namedItem('Birth Month').value;
      const day = form.elements.namedItem('Birth Day').value;
      const year = form.elements.namedItem('Birth Year').value;
      if (input.name === 'Birth Month' && (day || year) && !month) message = 'Please choose the month, too.';
      if (input.name === 'Birth Day' && (month || year) && !day) message = 'Please choose the day, too.';
      if (input.name === 'Birth Year' && (month || day) && !year) message = 'Please choose the year, too.';
      if (input.name === 'Birth Day' && day && Number(day) > birthdayMaxDay()) message = 'Please choose a valid day.';
    }
    else if (input.name === 'Role' && !input.value) message = requiredMessages.Role;
    else if (input.name === 'Role Other' && !input.disabled && !input.value.trim()) message = requiredMessages['Role Other'];
      else if (input.name === 'Company' && !input.disabled && !input.value.trim()) message = requiredMessages.Company;
    else if (input.name === 'Host' && !input.disabled) {
      const host = input.value.trim().replace(/\s+/gu, ' ');
      if (/http|www\.|[<>]/i.test(host)) message = "Please don't include links or < >.";
      else if (Array.from(host).length > 100) message = 'Please use no more than 100 characters.';
    }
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
    if (yes) revealInCard(guest); // T364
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
    preview.querySelector('.ticket-number').textContent = ''; // T435: only found passes show a real number.
  }
  function displayRole(role) {
    return String(role || '').replace(/^Other: /, '');
  }
  function ticketRole(data) {
    const role = data.get('Role') || '';
    const other = String(data.get('Role Other') || '').trim();
    return role === 'Other' && other ? displayRole('Other: ' + other) : role;
  }
  function updatePreview() {
    const previousHeight = back.offsetHeight;
    resetPreviewQR();
    const data = new FormData(form);
    const bringsGuest = data.get('Will you bring one guest?') === 'Yes';
    // T435: reveal the live identity only once the guest starts entering a name.
    const name = fullName(data, '');
    preview.classList.toggle('has-holder', Boolean(name)); // T439: reveal or collapse the live identity.
    // T439: retain the outgoing content until its collapse finishes.
    clearTimeout(preview.holderClearTimer);
    function renderHolder() {
      document.querySelector('#ticket-name').textContent = name;
      document.querySelector('#ticket-role').textContent = name ? ticketRole(data) : '';
      const guestLine = document.querySelector('#ticket-guest');
      guestLine.hidden = !name || !bringsGuest;
      guestLine.textContent = '+ 1 guest: ' + (fullName(data, 'Guest ') || 'Guest name');
      document.querySelector('#ticket-admit').textContent = name ? (bringsGuest ? 'Admit two' : 'Admit one') : '';
    }
    if (!name && document.querySelector('#ticket-name').textContent && !reduced.matches) {
      preview.holderClearTimer = setTimeout(function () {
        if (!preview.classList.contains('has-holder')) renderHolder();
      }, 250);
    } else renderHolder();
    const fields = ['Role', 'First Name', 'Last Name', 'E-mail'];
    if (!form.elements.namedItem('Phone Number').disabled) fields.push('Phone Number');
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
    const phone = form.elements.namedItem('Phone Number');
    if (phone.disabled) phone.value = '';
    phone.disabled = false;
    phone.required = true;
    rsvpTitle.textContent = 'Celebrate with us';
    rsvpTitle.classList.add('visually-hidden'); // T434: retain the accessible heading without a visual gap.
    prefillStatus.textContent = '';
    personalNames.forEach(function (name) { personalField(name).classList.remove('returning-detail-hidden'); });
    returningHeading.hidden = true;
    document.querySelector('.returning-intro').hidden = true;
    document.querySelector('#venue-note').hidden = false;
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
    selectSetters['birth-year']('');
    updateStackHeight();
  }
  function enterReturningMode(person) {
    prepareGlowFields(returningFields, true, true);
    returningMode = true;
    const phone = form.elements.namedItem('Phone Number');
    phone.value = '';
    phone.disabled = person.hasPhone === true;
    phone.required = !phone.disabled;
    validate(phone);
    const data = new FormData(form);
    const greeting = document.createElement('span');
    greeting.className = 'returning-greeting';
    greeting.textContent = 'Welcome back,';
    const name = document.createElement('span');
    name.className = 'returning-name';
    name.textContent = [person.title, fullName(data, '')].filter(Boolean).join(' '); // honorific stays with the name
    rsvpTitle.classList.remove('visually-hidden'); // T434: returning guests keep their visible greeting.
    rsvpTitle.replaceChildren(greeting, document.createTextNode(' '), name);
    prefillStatus.textContent = '';
    returningHeading.hidden = false;
    document.querySelector('.returning-intro').hidden = false;
    document.querySelector('#venue-note').hidden = false; // T438: the request accompanies returning RSVPs too.
    closeSelects.forEach(function (close) { close(); });
    const keys = { 'First Name': 'first', 'Middle Initial': 'middle', 'Last Name': 'last', 'Role': 'role' };
    personalNames.forEach(function (name) {
      const filled = name === 'E-mail' || name === 'Middle Initial' ||
        (name === 'Phone Number' ? person.hasPhone === true : name === 'Role Other' ? person.role.startsWith('Other: ') || person.role !== 'Other' : Boolean(person[keys[name]]));
      personalField(name).classList.toggle('returning-detail-hidden', filled);
    });
    returningFields.classList.add('is-visible');
    revealInCard(returningFields); // T364
    returningFields.inert = false;
    returningFields.setAttribute('aria-hidden', 'false');
    returningFields.querySelectorAll('input, button').forEach(function (input) {
        // T376: keep retired questions disabled until their HTML markers are removed.
        if (input.closest('[data-retired]')) return;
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
    const year = Number(form.elements.namedItem('Birth Year').value);
    const leap = !year || (year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0));
    return month ? [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1] : 31;
  }
  form.addEventListener('change', function (event) {
    if (!['Birth Month', 'Birth Day', 'Birth Year'].includes(event.target.name)) return;
    const max = birthdayMaxDay();
    document.querySelectorAll('#birth-day-menu [role="option"]').forEach(function (option) { option.hidden = Number(option.dataset.value) > max; });
    const day = form.elements.namedItem('Birth Day');
    validate(form.elements.namedItem('Birth Month'));
    validate(day);
    validate(form.elements.namedItem('Birth Year'));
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
          ? { ok: true, title: 'Mr.', first: 'Alex', middle: 'J', last: 'Example', role: 'Other: District Leader', hasPhone: true } : null;
      } else {
        const response = await fetch('prefill.php', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: email }) });
        if (!response.ok) return;
        person = await response.json();
      }
      if (version !== prefillVersion || email !== normalizedEmail() || !person || person.ok !== true ||
          !['first', 'middle', 'last', 'role'].every(function (key) { return typeof person[key] === 'string'; })) return;
      [['First Name', 'first'], ['Middle Initial', 'middle'], ['Last Name', 'last']].forEach(function (entry) {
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
  let currentPass = null;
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
  // Keep the original helper name for the saved-pass and registration flows.
  function updateEnvelopeLabel(count) {
    paintCover();
  }
  function updateOtherTickets() {
    const other = document.querySelector('#other-tickets');
    // In pass mode the arrows replace "My other passes" (T189).
    other.hidden = passMode || !storedPasses().some(function (item) { return item.token !== activeToken; });
    const box = document.querySelector('#ticket-secondary-actions');
    box.hidden = Array.from(box.children).every(function (element) { return element.hidden; });
  }
  // T192: beside "Find my pass", a link to the passes saved on this device ("My passes"), instead of listing them.
  function updateSavedLink() {
    const count = storedPasses().length;
    const link = document.querySelector('#saved-passes-link');
    link.hidden = !count;
    link.textContent = count > 1 ? 'View my passes' : 'View my pass';
  }
  function showRsvp() {
    closeGuestEditor(false);
    guestEditStatus.textContent = '';
    ++passLoadVersion;
    closeCalendars.forEach(function (close) { close(); });
    findView.hidden = true;
    document.querySelector('#rsvp-success').hidden = true;
    form.hidden = false; form.style.removeProperty('opacity'); preview.hidden = false;
    document.querySelector('#ticket-perforation').hidden = false;
    rsvpTitle.hidden = false; document.querySelector('#venue-note').hidden = false;
    document.querySelector('.returning-intro').hidden = !returningMode;
    back.setAttribute('aria-labelledby', 'rsvp-title');
    history.replaceState(null, '', location.pathname + location.search + '#rsvp');
    updatePreview(); rsvpTitle.focus({ preventScroll: true });
  }
  function showFindTickets() {
    closeGuestEditor(false);
    guestEditStatus.textContent = '';
    ++passLoadVersion;
    // T382: the standalone lookup must never retain a horizontal drag offset.
    if (animation) animation.set(back, { x: 0 });
    closeCalendars.forEach(function (close) { close(); });
    closeSelects.forEach(function (close) { close(); });
    form.hidden = true; preview.hidden = false; rsvpTitle.hidden = true;
    document.querySelector('#ticket-perforation').hidden = false;
    document.querySelector('#venue-note').hidden = true;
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
  // Saved passes share the same deck.
  document.querySelector('#other-tickets').addEventListener('click', function () { showMyPasses(); });
  window.addEventListener('storage', function (event) {
    if (event.key !== passesKey && event.key !== null) return;
    updateSavedLink(); updateOtherTickets(); updateStackHeight();
  });
  function updateFindPreview() {
    clearTimeout(preview.holderClearTimer);
    resetPreviewQR();
    preview.classList.remove('has-holder'); // T439: lookup starts with the compact preview.
    document.querySelector('#ticket-name').textContent = ''; // T435: lookup starts without a sample identity.
    document.querySelector('#venue-note').hidden = true;
    document.querySelector('#ticket-role').textContent = '';
    document.querySelector('#ticket-guest').hidden = true;
    document.querySelector('#ticket-admit').textContent = '';
    const fields = Array.from(findForm.querySelectorAll('input'));
    const completed = fields.filter(function (input) { return input.value.trim(); }).length;
    const svg = ghostQR.querySelector('svg');
    if (svg) svg.style.opacity = String(.15 + .85 * completed / fields.length);
    preview.querySelector('.ticket-ghost small').textContent = 'Enter your email and phone to find your pass';
    updateStackHeight();
  }
  function fillFoundPreview(saved, token) {
    clearTimeout(preview.holderClearTimer);
    preview.classList.add('has-holder'); // T439: a found pass reveals its identity.
    document.querySelector('#venue-note').hidden = true; // T435: found passes retain only their real details.
    document.querySelector('#ticket-name').textContent = saved.name;
    document.querySelector('#ticket-role').textContent = displayRole(saved.role);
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
    if (input.type === 'tel' && input.value && !/^[0-9]{7,20}$/.test(input.value.replace(/[\p{Z}\s\p{Pd}().+]/gu, ''))) {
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
    button.disabled = true; findStatus.textContent = 'Finding your pass...';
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
        findStatus.textContent = 'Pass found';
        await new Promise(function (resolve) { setTimeout(resolve, reduced.matches ? 500 : 1200); });
        if (version !== passLoadVersion) return;
        // T194: the found pass is saved on this device and opens in "My passes", first.
        savePass(result.token, saved.name);
        showMyPasses(result.token);
      } else {
        findStatus.textContent = response.status === 404 ? "We couldn't find a pass with those details. Check the email and phone you used to register."
          : response.status === 429 ? 'Too many attempts. Please try again in 15 minutes.' : 'Something went wrong. Please try again.';
      }
    } catch (error) {
      if (version === passLoadVersion) findStatus.textContent = 'Something went wrong. Please try again.';
    } finally {
      clearTimeout(timeout); finding = false; button.disabled = false; updateStackHeight();
    }
  });

  function preparePass(data, token, saved) {
    closeCoverOptions(false, true);
    closeGuestEditor(false);
    guestEditStatus.textContent = '';
    invalidatePassImage();
    if (saved && !navigator.onLine) saved = Object.assign({}, saved, { offline: true, wallet: false });
    const success = document.querySelector('#rsvp-success');
    document.querySelector('#register-another-action').hidden = Boolean(saved) || registrationClosed;
    const hasToken = (saved || typeof qrcode === 'function') && typeof token === 'string' && /^[a-f0-9]{32}$/i.test(token);
    document.querySelector('#ticket-pass').hidden = !hasToken;
    const firstName = saved ? String(saved.name || '').trim().split(/\s+/)[0] : String(data.get('First Name') || '').trim();
    document.querySelector('#rsvp-success-eyebrow').textContent = hasToken ? 'Your pass' : "You're on the list";
    // T430/T431: judges are greeted "Hon. <surname>,", with the full name as an offline fallback.
    const isJudge = (saved ? saved.role : data.get('Role')) === 'Judge';
    const judgeLastName = String(saved ? saved.lastName || '' : data.get('Last Name') || '').trim();
    const greetingName = isJudge ? judgeLastName || String(saved ? saved.name || '' : fullName(data, '')).trim() : firstName;
    document.querySelector('#rsvp-success-title').textContent = greetingName ? (isJudge ? 'Hon. ' : 'Dear ') + greetingName + ',' : 'Dear guest,';
    // T430: reset the message whenever the shared card displays another pass.
    document.querySelector('#rsvp-thanks').textContent = isJudge ? 'We would be honored to celebrate the season with you.' : 'It would be our pleasure to celebrate the season with you.';
    activeToken = hasToken ? token : null;
    currentPass = saved || null;
    document.querySelector('#pass-options-trigger').hidden = !hasToken;
    updateGuestOption();
    if (hasToken && !saved) fetchPass(token).then(function (value) {
      if (activeToken === token) { currentPass = value; updateGuestOption(); }
    }).catch(function () {});
    if (typeof token === 'string' && /^[a-f0-9]{32}$/.test(token)) savePass(token, saved ? saved.name : fullName(data, ''));
    updateOtherTickets();
    if (!hasToken) return success;
    const bringsGuest = saved ? Boolean(saved.guestName) : data.get('Will you bring one guest?') === 'Yes';
    // T430: the honorific is display-only; savePass keeps the unprefixed name.
    document.querySelector('#pass-name').textContent = (isJudge ? 'Hon. ' : '') + (saved ? saved.name : fullName(data, ''));
    document.querySelector('#pass-role').textContent = saved ? displayRole(saved.role) : ticketRole(data);
    const guestLine = document.querySelector('#pass-guest');
    guestLine.hidden = !bringsGuest;
    guestLine.textContent = '+ 1 guest: ' + (saved ? saved.guestName : fullName(data, 'Guest '));
    document.querySelector('#pass-admit').textContent = bringsGuest ? 'Admit two' : 'Admit one';
    document.querySelector('#pass-number').textContent = 'Nº HP26-' + token.slice(0, 6).toUpperCase();
    const passStatus = saved ? saved.status : 'Pending';
    const statusChip = document.querySelector('#pass-status');
    statusChip.textContent = passStatus === 'Approved' ? 'Confirmed' : passStatus === 'Declined' ? 'Inactive' : 'Pending confirmation';
    statusChip.dataset.status = passStatus.toLowerCase(); // T195: one look per status
    // T428: only confirmed attendance gets QR instructions, including on event day.
    document.querySelector('#pass-message').textContent = passStatus === 'Approved' ? 'Show this QR code at the door.' : passStatus === 'Declined' ? 'This pass is no longer active. If you think this is a mistake, please contact us.' : "We'll email you as soon as your attendance is confirmed.";
    if (eventDay && passStatus === 'Approved') document.querySelector('#pass-message').textContent = 'See you tonight! Show this QR code at the door.';
    const passDirections = document.querySelector('#pass-directions');
    passDirections.hidden = !eventDay || directions.hidden;
    if (!passDirections.hidden) passDirections.href = directions.href;
    // T211: the offline notice (glass tag + line) lives in index.html; only its visibility changes here.
    document.querySelector('#pass-offline').hidden = !(saved && saved.offline);
    // T428: Pending keeps the QR footprint without generating a code (also offline).
    const qr = document.querySelector('#pass-qr');
    qr.replaceChildren();
    document.querySelector('#pass-qr-pending').hidden = passStatus !== 'Pending';
    qr.hidden = passStatus !== 'Approved' || typeof qrcode !== 'function';
    if (!qr.hidden) drawQR(qr, location.origin + '/project-details-subin-holiday.html' /* DEMO: project URL */, true);
    // T428 (T155/T187): Wallet is offered only for approved passes with a working config; never on iPhone/iPad.
    document.querySelector('#wallet-action').hidden = !(saved && saved.wallet === true && passStatus === 'Approved' && !appleMobile);
    document.querySelector('#wallet-button').disabled = false;
    document.querySelector('#wallet-message').textContent = '';
    preparePassImage();
    return success;
  }
  // T396: the editor always snapshots the currently displayed token.
  const guestEditor = document.querySelector('#guest-editor');
  const guestEditForm = document.querySelector('#guest-edit-form');
  const guestEditFields = Array.from(guestEditForm.querySelectorAll('[data-guest-field]'));
  const guestEditError = document.querySelector('#guest-edit-error');
  const guestEditStatus = document.querySelector('#guest-edit-status');
  const editOption = document.querySelector('#cover-options-edit');
  let editingToken = null;
  let originalGuest = null;
  let guestSaving = false;
  function updateGuestOption() {
    if (!editOption) return;
    editOption.hidden = !(currentPass && currentPass.canEditGuest === true);
    editOption.disabled = !navigator.onLine || Boolean(currentPass && currentPass.offline);
    editOption.querySelector('span').textContent = currentPass && currentPass.guestName ? 'Change guest' : 'Add a guest';
  }
  window.addEventListener('online', updateGuestOption);
  window.addEventListener('offline', updateGuestOption);
  function guestEditValue() {
    const yes = guestEditForm.elements.namedItem('bringsGuest').value === 'Yes';
    const value = { bringsGuest: yes ? 'Yes' : 'No' };
    guestEditFields.forEach(function (input) { value[input.dataset.guestField] = yes ? input.value.trim().replace(/\s+/g, ' ') : ''; });
    return value;
  }
  function toggleGuestEditFields() {
    const yes = guestEditForm.elements.namedItem('bringsGuest').value === 'Yes';
    document.querySelector('#guest-edit-fields').hidden = !yes;
    guestEditFields.forEach(function (input) { input.disabled = !yes; input.required = yes && input.dataset.guestField !== 'guestMiddleInitial'; });
    updateStackHeight();
  }
  function closeGuestEditor(focus) {
    if (!guestEditor || guestEditor.hidden) return;
    closeSelects.forEach(function (close) { close(); });
    guestEditor.hidden = true; editingToken = null;
    back.setAttribute('aria-labelledby', 'rsvp-success-title');
    document.querySelector('#rsvp-success').hidden = false;
    if (focus) document.querySelector('#pass-options-trigger').focus({ preventScroll: true });
    updateStackHeight();
  }
  editOption.addEventListener('click', function () {
    if (!currentPass || !currentPass.canEditGuest || !navigator.onLine || guestSaving) return;
    closeCoverOptions(false, true);
    editingToken = activeToken;
    guestEditError.textContent = ''; guestEditStatus.textContent = '';
    guestEditFields.forEach(function (input) {
      input.value = currentPass[input.dataset.guestField] || '';
      input.setCustomValidity(''); input.removeAttribute('aria-invalid');
      document.getElementById(input.getAttribute('aria-describedby')).textContent = '';
    });
    selectSetters['edit-guest'](currentPass.guestName ? 'Yes' : 'No');
    originalGuest = guestEditValue();
    guestEditor.hidden = false;
    document.querySelector('#rsvp-success').hidden = true;
    back.setAttribute('aria-labelledby', 'guest-editor-title');
    toggleGuestEditFields();
    document.querySelector('#guest-editor-title').focus({ preventScroll: true });
  });
  guestEditForm.addEventListener('change', toggleGuestEditFields);
  guestEditForm.addEventListener('input', function (event) { if (event.target.matches('input:not([type="hidden"])')) validate(event.target); });
  document.querySelector('#guest-edit-cancel').addEventListener('click', function () { closeGuestEditor(true); });
  guestEditor.addEventListener('keydown', function (event) {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    event.preventDefault(); event.stopPropagation();
    closeGuestEditor(true);
  });
  guestEditForm.addEventListener('submit', async function (event) {
    event.preventDefault();
    if (guestSaving || !editingToken) return;
    const value = guestEditValue();
    // Ignore casing and the optional period after the middle initial when comparing.
    function canonical(data) { return JSON.stringify([data.bringsGuest, data.guestFirstName.toLocaleLowerCase(), data.guestMiddleInitial.replace(/\.$/, '').toLocaleUpperCase(), data.guestLastName.toLocaleLowerCase()]); }
    if (canonical(value) === canonical(originalGuest)) { closeGuestEditor(true); return; }
    guestEditFields.forEach(validate);
    const invalid = guestEditForm.querySelector('[aria-invalid="true"]');
    if (invalid) { invalid.focus(); updateStackHeight(); return; }
    const token = editingToken;
    const previous = Object.assign({}, currentPass);
    guestSaving = true;
    const submit = guestEditForm.querySelector('[type="submit"]');
    submit.disabled = true; guestEditError.textContent = 'Saving your guest...';
    const controller = new AbortController();
    const timeout = setTimeout(function () { controller.abort(); }, 20000);
    try {
      const response = await fetch('guest.php', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        cache: 'no-store', signal: controller.signal, body: JSON.stringify(Object.assign({ token: token }, value)) });
      const result = await response.json();
      if (response.ok && result.ok) {
        const saved = Object.assign({}, previous, result, { offline: false });
        savePassCopy(token, saved); passData.set(token, saved);
        if (activeToken === token && (editingToken === token || !document.querySelector('#rsvp-success').hidden)) {
          closeGuestEditor(false);
          preparePass(null, token, saved);
          back.setAttribute('aria-labelledby', 'rsvp-success-title');
          // DEMO: guest edits stay approved in the simulation.
          guestEditStatus.textContent = 'Your guest was updated. Your pass remains confirmed.';
          document.querySelector('#pass-options-trigger').focus({ preventScroll: true });
        }
      } else if (editingToken === token) {
        // T426: approval also closes an editor opened while the pass was pending.
        if (response.status === 403 || (response.status === 409 && ['used', 'declined', 'approved'].includes(result.reason))) {
          currentPass.canEditGuest = false; passData.set(token, currentPass); savePassCopy(token, currentPass);
          updateGuestOption(); closeGuestEditor(true);
          guestEditStatus.textContent = result.reason === 'used' ? 'This pass has already been used. Your guest cannot be changed.'
            : result.reason === 'declined' ? 'This pass is inactive. Your guest cannot be changed.'
            : result.reason === 'approved' ? 'Your pass is already confirmed. Your guest can no longer be changed.' : 'Changes to your guest are closed.';
        } else if (response.status === 422) {
          guestEditError.textContent = 'Please check your guest details.';
          guestEditFields.forEach(function (input) {
            const message = (result.errors || {})[input.dataset.guestField] || '';
            input.setCustomValidity(message); input.setAttribute('aria-invalid', String(Boolean(message)));
            document.getElementById(input.getAttribute('aria-describedby')).textContent = message;
          });
          const first = guestEditForm.querySelector('[aria-invalid="true"]'); if (first) first.focus();
        } else guestEditError.textContent = response.status === 429 ? 'Too many changes. Try again later.' : "Couldn't save. Check your connection.";
      }
    } catch (error) { if (editingToken === token) guestEditError.textContent = "Couldn't save. Check your connection."; }
    finally { clearTimeout(timeout); guestSaving = false; submit.disabled = false; updateStackHeight(); }
  });

  // T260: cache the PNG before the tap, preserving iOS share-sheet user activation.
  const imageButton = document.querySelector('#save-pass-image');
  const coarsePointer = matchMedia('(pointer: coarse)');
  function imageButtonLabel() {
    const label = coarsePointer.matches ? 'Save to Photos' : 'Download pass';
    imageButton.setAttribute('aria-label', label);
    imageButton.setAttribute('title', label);
    imageButton.querySelector('span').textContent = label;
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
    closeCoverOptions(true, true);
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
      // DEMO: Wallet is unavailable in the simulated backend.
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
    document.querySelector('#venue-note').hidden = true;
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
    document.querySelector('#venue-note').hidden = false;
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
  // DEMO: no service worker is registered.


  // T443: the gallery is scoped to the displayed pass and only polls while visible.
  const photosOpen = document.querySelector('#photos-open'), photoDialog = document.querySelector('#photos-dialog');
  const photoGrid = document.querySelector('#photos-grid'), photoStatus = document.querySelector('#photos-status');
  const photoViewer = document.querySelector('#photos-viewer'), photoInput = document.querySelector('#photos-input');
  let photoToken = null, photoRev = null, photoList = [], photoServerOrder = [], photoId = null, photoOriginal = false;
  let photoTimer = null, photoRequest = null, photoUpload = null, photoHistory = false, photoProcessing = false;
  let photoViewerClosedAt = 0, photoClosingGallery = false;
  const photoQueue = [];
  // T453: generated files live only while the gallery is open.
  const photoExports = new Map();
  const photoShare = document.querySelector('#photos-share'), photoDownload = document.querySelector('#photos-download');
  const photoExportStatus = document.querySelector('#photos-export-status');
  let photoExportGeneration = 0, photoExportFile = null;
  function canSharePhoto(file) {
    try { return !!(navigator.share && navigator.canShare && navigator.canShare({ files: [file] })); }
    catch (error) { return false; }
  }
  // T449: reuse saved-pass checks and poll while an approved pass awaits check-in.
  let coverPhotoToken = null, coverPhotoTimer = null, coverCheck = null;
  const photoAccessStorage = 'holiday-2026-photo-access';
  let photoAccessKey = null;
  try { photoAccessKey = localStorage.getItem(photoAccessStorage); } catch (error) {}
  function storePhotoAccess(key) {
    photoAccessKey = key;
    try { if (key) localStorage.setItem(photoAccessStorage, key); else localStorage.removeItem(photoAccessStorage); } catch (error) {}
  }
  function setCoverPhotoAccess(token, uploadOpen) {
    coverPhotoToken = navigator.onLine ? token : null;
    document.querySelector('#photos-add').hidden = !uploadOpen;
    document.querySelector('#photos-closed').hidden = uploadOpen;
    if (!uploadOpen) closePhotoSource();
    if (!photoDialog.hidden) document.querySelector('#photos-empty-message').textContent = uploadOpen ? 'Be the first to share a moment from tonight.' : 'No photos were shared.';
    updateCoverPhotoAction();
  }
  function updateCoverPhotoAction() {
    updateEnvelopeLabel(storedPasses().length);
  }
  function checkCoverAccess() {
    clearTimeout(coverPhotoTimer); coverPhotoTimer = null;
    if (!navigator.onLine || document.hidden) { if (!navigator.onLine) { coverPhotoToken = null; updateCoverPhotoAction(); } return Promise.resolve([]); }
    if (coverCheck) return coverCheck;
    const stored = storedPasses();
    coverCheck = Promise.all(stored.map(function (item) { return fetchPass(item.token).catch(function () { return null; }); })).then(async function (results) {
      const eligible = stored.find(function (item, i) { return results[i] && results[i].photos === true && !results[i].offline; });
      let token = eligible ? eligible.token : null;
      let uploadOpen = Boolean(eligible && results[stored.indexOf(eligible)].photosUpload);
      if (!token && photoAccessKey) {
        const key = photoAccessKey;
        try {
          const response = await fetch('photo-access.php', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: key }), cache: 'no-store' });
          if (response.status === 404 && photoAccessKey === key) storePhotoAccess(null);
          else if (response.ok) { const result = await response.json(); if (result.ok && photoAccessKey === key) { token = key; uploadOpen = Boolean(result.upload); } }
        } catch (error) {}
      }
      coverCheckedIn = results.some(function (data, i) { return data && data.checkedIn && storedPasses().some(function (item) { return item.token === stored[i].token; }); });
      setCoverPhotoAccess(token, uploadOpen);
      if (navigator.onLine && !document.hidden && results.some(function (data) { return data && !data.offline && data.status === 'Approved'; })) coverPhotoTimer = setTimeout(checkCoverAccess, 60000);
      return results;
    }).finally(function () { coverCheck = null; });
    return coverCheck;
  }
  window.addEventListener('offline', function () { clearTimeout(coverPhotoTimer); coverPhotoToken = null; updateCoverPhotoAction(); });
  window.addEventListener('online', checkCoverAccess);
  document.addEventListener('visibilitychange', function () { if (document.hidden) { clearTimeout(coverPhotoTimer); coverPhotoTimer = null; } else checkCoverAccess(); });
  function photoAvailable() { return !photoDialog.hidden && !document.hidden && !!photoToken; }
  async function photoApi(data, signal) {
    const response = await fetch('photos.php', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.assign({token: photoToken}, data)), signal: signal, cache: 'no-store' });
    const result = await response.json(); if (!response.ok || !result.ok) throw new Error('Photo request failed'); return result;
  }
  // T476: mouse scrolling and dragging on the persistent official collection.
  const officialScroll = document.querySelector('#photos-official');
  const officialFinePointer = matchMedia('(hover: hover) and (pointer: fine)');
  let officialDrag = null, officialSuppressClick = false;
  officialScroll.addEventListener('wheel', function (event) {
    if (!officialFinePointer.matches || Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
    const max = officialScroll.scrollWidth - officialScroll.clientWidth;
    if ((event.deltaY < 0 && officialScroll.scrollLeft > 0) ||
        (event.deltaY > 0 && officialScroll.scrollLeft < max - 1)) {
      event.preventDefault();
      officialScroll.scrollBy({left: event.deltaY, behavior: 'smooth'});
    }
  }, {passive: false});
  officialScroll.addEventListener('pointerdown', function (event) {
    if (!officialFinePointer.matches || event.pointerType !== 'mouse' || event.button !== 0 || officialScroll.scrollWidth <= officialScroll.clientWidth) return;
    officialSuppressClick = false;
    officialDrag = {id: event.pointerId, x: event.clientX, left: officialScroll.scrollLeft, moved: false};
  });
  window.addEventListener('pointermove', function (event) {
    if (!officialDrag || event.pointerId !== officialDrag.id) return;
    const distance = event.clientX - officialDrag.x;
    if (!officialDrag.moved && Math.abs(distance) > 5) {
      officialDrag.moved = true;
      officialScroll.classList.add('is-dragging');
      officialScroll.setPointerCapture(event.pointerId);
    }
    if (officialDrag.moved) officialScroll.scrollLeft = officialDrag.left - distance;
  });
  function finishOfficialDrag(event) {
    if (!officialDrag || event.pointerId !== officialDrag.id) return;
    officialSuppressClick = officialDrag.moved && event.type === 'pointerup';
    officialScroll.classList.remove('is-dragging');
    if (officialScroll.hasPointerCapture(event.pointerId)) officialScroll.releasePointerCapture(event.pointerId);
    officialDrag = null;
  }
  window.addEventListener('pointerup', finishOfficialDrag);
  window.addEventListener('pointercancel', finishOfficialDrag);
  officialScroll.addEventListener('click', function (event) {
    if (officialSuppressClick) { event.preventDefault(); event.stopImmediatePropagation(); officialSuppressClick = false; }
  }, true);
  officialScroll.addEventListener('dragstart', function (event) { if (officialFinePointer.matches) event.preventDefault(); });
  // Keep featured photos in server order when there are no official photos.
  let heroIndex = 0, heroTimer = null, heroPhotos = [];
  const hero = document.querySelector('#photos-hero'), heroButton = document.querySelector('#photos-hero-image');
  function photoDisplay(photo, original) { return (!original && photo.ai) || photo.display || photo.full; }
  let photoOrigin = null;
  let photoStripJump = false; // T478: on open, jump the filmstrip instead of scrolling past (and loading) every thumbnail.
  function openPhoto(photo, groupKey) {
    photoOrigin = document.activeElement;
    viewerGroup = groupKey;
    viewerList = photoGroupItems(viewerGroup); viewerIndex = Math.max(0, viewerList.findIndex(function (item) { return item.id === photo.id; }));
    photoId = photo.id; viewerUnfavorited = false; photoOriginal = false; photoStripJump = true;
    history.scrollRestoration = 'manual';
    if (!photoHistory) {
      history.replaceState(null, '', location.pathname + location.search);
      history.pushState({holidayPhotos: true}, '', '#photos'); photoHistory = true;
      if (activePhotoGroup) history.pushState({holidayPhotoSection:activePhotoGroup}, '', '#photos');
    }
    history.pushState(Object.assign({}, history.state, {holidayPhotoViewer:true}), '', '#photos'); viewerHistory = true;
    renderPhotoViewer(); photoViewer.hidden = false; document.querySelector('#photos-viewer-close').focus({preventScroll:true});
  }
  function showHero() {
    if (!heroPhotos.length) return;
    heroIndex = (heroIndex + heroPhotos.length) % heroPhotos.length;
    const photo = heroPhotos[heroIndex], img = heroButton.querySelector('img');
    const src = photoDisplay(photo, false);
    if (img.dataset.photoId !== photo.id || img.dataset.src !== src) { img.dataset.photoId = photo.id; img.dataset.src = src; img.classList.remove('is-changing'); void img.offsetWidth; img.classList.add('is-changing'); img.src = src; } img.alt = 'Event photo by ' + photo.by;
    document.querySelectorAll('#photos-dots button').forEach(function (dot, i) { dot.setAttribute('aria-current', i === heroIndex ? 'true' : 'false'); });
  }
  // T532: previews share the page; each collection can also be opened alone.
  const photoGroups = [
    {key:'official', id:'photos-official-section', grid:'photos-official', label:'Subin Photos'},
    {key:'guests', id:'photos-guests-section', grid:'photos-grid', label:'Guest Photos'},
    {key:'favorites', id:'photos-favorites-section', grid:'photos-favorites', label:'Favorites'},
    {key:'mine', id:'photos-mine-section', grid:'photos-mine', label:'Your Photos'}
  ];
  let activePhotoGroup = null, viewerGroup = null, viewerList = [], viewerIndex = 0, viewerHistory = false, viewerUnfavorited = false;
  let photoOverviewScroll = 0, photoSectionClosing = false, photoLoaded = false;
  const photoSelected = new Set();
  const photoSelect = document.querySelector('#photos-select');
  const photoScrollButton = document.querySelector('#photos-add');
  let photoScrollLast = 0, photoScrollDirection = 0, photoScrollDistance = 0, photoScrollFrame = 0, photoScrollResetting = false;
  function resetPhotoScrollButton() {
    photoScrollButton.classList.remove('is-scroll-hidden');
    photoScrollResetting = true; photoScrollDirection = 0; photoScrollDistance = 0;
    requestAnimationFrame(function () { requestAnimationFrame(function () { photoScrollLast = Math.max(0, window.scrollY); photoScrollResetting = false; }); });
  }
  window.addEventListener('scroll', function () {
    if (photoScrollFrame) return;
    photoScrollFrame = requestAnimationFrame(function () {
      photoScrollFrame = 0;
      const max = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      const current = Math.max(0, Math.min(max, window.scrollY)), delta = current - photoScrollLast;
      photoScrollLast = current;
      if (photoDialog.hidden || photoScrollResetting || !document.querySelector('#photos-source').inert || current < 40 || !max) {
        photoScrollButton.classList.remove('is-scroll-hidden'); photoScrollDirection = 0; photoScrollDistance = 0; return;
      }
      const direction = Math.sign(delta);
      if (!direction) return;
      if (direction !== photoScrollDirection) { photoScrollDirection = direction; photoScrollDistance = 0; }
      photoScrollDistance += Math.abs(delta);
      if (photoScrollDistance > 10) { photoScrollButton.classList.toggle('is-scroll-hidden', direction > 0); photoScrollDistance = 0; }
    });
  }, {passive:true});
  photoScrollButton.addEventListener('focus', resetPhotoScrollButton);
  const photoSelectionBar = document.querySelector('#photos-selection-bar'), photoSelectionCount = document.querySelector('#photos-selection-count');
  const photoSelectionDownload = document.querySelector('#photos-selection-download'), photoSelectionSave = document.querySelector('#photos-selection-save');
  const photoSelectionDelete = document.querySelector('#photos-selection-delete'), photoSelectionCancel = document.querySelector('#photos-selection-cancel');
  const photoSelectionDeleteMenu = document.querySelector('#photos-selection-delete-menu'), photoSelectionDeleteConfirm = document.querySelector('#photos-selection-delete-confirm');
  let photoSelecting = false, photoSelectionBusy = false, photoSelectionDeleting = false, photoSelectionGeneration = 0, photoSelectionNotice = '', photoSelectionFiles = [];
  document.querySelector('#photos-count').before(photoSelect);
  function updatePhotoSelection() {
    photoDialog.classList.toggle('is-selecting', photoSelecting);
    photoSelect.hidden = photoSelecting || !photoList.length;
    photoSelect.disabled = photoSelectionDeleting;
    photoSelectionBar.classList.toggle('is-open', photoSelecting);
    photoSelectionBar.inert = !photoSelecting; photoSelectionBar.setAttribute('aria-hidden', String(!photoSelecting));
    photoSelectionCount.textContent = photoSelectionNotice || photoSelected.size + ' selected';
    photoSelectionDownload.disabled = photoSelectionBusy || !photoSelected.size;
    photoSelectionSave.disabled = photoSelectionBusy;
    photoSelectionDelete.disabled = photoSelectionBusy || !photoList.some(function (p) { return p.mine && photoSelected.has(p.id); });
    photoSelectionCancel.disabled = false;
    photoGroups.forEach(function (group) {
      const button = document.getElementById(group.id).querySelector('.photos-select-all');
      const items = photoGroupItems(group.key);
      button.hidden = !photoSelecting || !items.length;
      button.textContent = items.length && items.every(function (p) { return photoSelected.has(p.id); }) ? 'Deselect all' : 'Select all';
      button.disabled = photoSelectionBusy;
    });
    photoDialog.querySelectorAll('.photos-tile[data-id]').forEach(function (tile) {
      const selected = photoSelecting && photoSelected.has(tile.dataset.id);
      tile.classList.toggle('is-selected', selected);
      if (tile.classList.contains('is-more')) {
        const group = photoGroups.find(function (item) { return item.key === tile.closest('.photos-collection').dataset.group; });
        const photo = photoList.find(function (item) { return item.id === tile.dataset.id; });
        tile.setAttribute('aria-label', photoSelecting && photo ? 'View photo by ' + photo.by : 'See all ' + group.label);
      }
      if (photoSelecting) tile.setAttribute('aria-pressed', String(selected)); else tile.removeAttribute('aria-pressed');
    });
  }
  function closeSelectionDelete() {
    photoSelectionDeleteMenu.classList.remove('is-open'); photoSelectionDeleteMenu.inert = true;
    photoSelectionDeleteMenu.setAttribute('aria-hidden', 'true'); photoSelectionDelete.setAttribute('aria-expanded', 'false');
  }
  function clearPhotoSelection() {
    photoSelectionGeneration++; photoSelectionBusy = false; photoSelectionFiles = []; photoSelectionSharePhotos = []; photoSelectionSave.hidden = true;
    photoSelecting = false; photoSelected.clear(); photoSelectionNotice = ''; closeSelectionDelete(); updatePhotoSelection(); resetPhotoScrollButton();
  }
  function endPhotoSelection() {
    if (!photoSelecting) return;
    clearPhotoSelection();
    if (history.state && history.state.holidayPhotoSelecting) history.back();
  }
  function startPhotoSelection() {
    if (!photoList.length || photoSelecting || photoSelectionDeleting) return;
    if (!photoHistory) { history.replaceState(null, '', location.pathname + location.search); history.pushState({holidayPhotos:true}, '', '#photos'); photoHistory = true; if (activePhotoGroup) history.pushState({holidayPhotoSection:activePhotoGroup}, '', '#photos'); }
    history.scrollRestoration = 'manual'; history.pushState(Object.assign({}, history.state, {holidayPhotoSelecting:true}), '', '#photos');
    photoSelecting = true; photoSelectionNotice = ''; updatePhotoSelection();
  }
  photoSelect.addEventListener('click', startPhotoSelection);
  // A completed hold consumes only its own subsequent click.
  let photoHold = null, photoHoldClick = false, photoHoldReset = null, photoTouchMenu = false;
  function cancelPhotoHold() { if (photoHold) clearTimeout(photoHold.timer); photoHold = null; }
  document.addEventListener('pointerdown', function (event) {
    clearTimeout(photoHoldReset); photoHoldClick = false;
    if (photoHold) { cancelPhotoHold(); return; }
    const tile = event.target.closest('.photos-tile[data-id]');
    if (tile && event.pointerType === 'mouse') photoTouchMenu = false;
    if (!tile || !photoDialog.contains(tile) || photoSelecting || event.button !== 0 || !event.isPrimary) return;
    photoTouchMenu = event.pointerType !== 'mouse';
    const hold = photoHold = { id: event.pointerId, tile: tile, x: event.clientX, y: event.clientY };
    hold.timer = setTimeout(function () {
      if (photoHold !== hold || !tile.isConnected || !tile.getClientRects().length || !photoDialog.contains(tile) || photoSelecting || !photoList.some(function (p) { return p.id === tile.dataset.id; })) return;
      startPhotoSelection();
      if (photoSelecting) { togglePhotoSelection(tile.dataset.id); photoHoldClick = true; haptic(40); }
    }, 450);
  }, true);
  document.addEventListener('pointermove', function (event) { if (photoHold && event.pointerId === photoHold.id && (Math.hypot(event.clientX - photoHold.x, event.clientY - photoHold.y) > 10 || !photoHold.tile.contains(document.elementFromPoint(event.clientX, event.clientY)))) cancelPhotoHold(); }, true);
  document.addEventListener('pointerup', function (event) { if (photoHold && event.pointerId === photoHold.id) cancelPhotoHold(); if (photoHoldClick) photoHoldReset = setTimeout(function () { photoHoldClick = false; }, 400); }, true);
  document.addEventListener('pointercancel', function () { cancelPhotoHold(); if (photoHoldClick) photoHoldReset = setTimeout(function () { photoHoldClick = false; }, 400); }, true);
  document.addEventListener('click', function (event) { if (photoHoldClick) { photoHoldClick = false; clearTimeout(photoHoldReset); event.preventDefault(); event.stopImmediatePropagation(); } }, true);
  photoDialog.addEventListener('contextmenu', function (event) { if (event.target.closest('.photos-tile[data-id]') && photoTouchMenu) event.preventDefault(); });
  photoSelectionCancel.addEventListener('click', endPhotoSelection);
  function selectAllPhotos(key) {
    if (photoSelectionBusy) return;
    photoSelectionFiles = []; photoSelectionSave.hidden = true;
    const items = photoGroupItems(key), deselect = items.length && items.every(function (p) { return photoSelected.has(p.id); });
    photoSelectionNotice = '';
    items.forEach(function (p) { if (deselect) photoSelected.delete(p.id); else photoSelected.add(p.id); });
    updatePhotoSelection();
  }
  function togglePhotoSelection(id) {
    if (photoSelectionBusy) return;
    photoSelectionFiles = []; photoSelectionSave.hidden = true;
    photoSelectionNotice = '';
    if (photoSelected.has(id)) photoSelected.delete(id);
    else photoSelected.add(id);
    updatePhotoSelection();
  }
  photoSelectionDelete.addEventListener('click', function () {
    if (photoSelectionBusy) return;
    if (photoSelectionDeleteMenu.classList.contains('is-open')) { closeSelectionDelete(); return; }
    const own = photoList.filter(function (p) { return p.mine && photoSelected.has(p.id); });
    if (!own.length) return;
    document.querySelector('#photos-selection-delete-description').textContent = 'Delete ' + own.length + ' of your photos? This can\'t be undone.' + (own.length < photoSelected.size ? " Photos from others won't be deleted." : '');
    photoSelectionDeleteMenu.inert = false; photoSelectionDeleteMenu.setAttribute('aria-hidden', 'false');
    positionSelectMenu(photoSelectionDelete, photoSelectionDeleteMenu, 280); photoSelectionDeleteMenu.style.transformOrigin = '100% 100%';
    photoSelectionDeleteMenu.classList.add('is-open'); photoSelectionDelete.setAttribute('aria-expanded', 'true'); photoSelectionDeleteConfirm.focus({preventScroll:true});
  });
  document.addEventListener('pointerdown', function (event) { if (!photoSelectionDelete.contains(event.target) && !photoSelectionDeleteMenu.contains(event.target)) closeSelectionDelete(); });
  photoSelectionDeleteMenu.addEventListener('keydown', function (event) { if (event.key === 'Tab') closeSelectionDelete(); });
  window.addEventListener('resize', closeSelectionDelete);
  photoSelectionDeleteConfirm.addEventListener('click', async function () {
    if (photoSelectionBusy || !photoAvailable()) return;
    closeSelectionDelete(); photoSelectionFiles = []; photoSelectionSave.hidden = true; photoSelectionBusy = true; photoSelectionDeleting = true; photoSelectionNotice = '';
    if (photoRequest) { photoRequest.abort(); photoRequest = null; }
    updatePhotoSelection();
    const generation = photoSelectionGeneration, own = photoList.filter(function (p) { return p.mine && photoSelected.has(p.id); });
    let failed = 0;
    for (let i = 0; i < own.length && generation === photoSelectionGeneration; i += 3) {
      const results = await Promise.all(own.slice(i, i + 3).map(function (p) { return photoApi({action:'delete', id:p.id}).then(function () { return {id:p.id}; }, function () { return {id:p.id, failed:true}; }); }));
      if (generation !== photoSelectionGeneration) break;
      results.forEach(function (result) { if (result.failed) failed++; else { photoSelected.delete(result.id); photoList = photoList.filter(function (p) { return p.id !== result.id; }); } });
      photoRev = null; renderPhotos();
    }
    photoSelectionDeleting = false;
    if (generation !== photoSelectionGeneration) { photoRev = null; updatePhotoSelection(); if (photoAvailable()) refreshPhotos(); return; }
    photoSelectionBusy = false;
    if (failed) photoSelectionNotice = "Couldn't delete " + failed + (failed === 1 ? ' photo. Try again.' : ' photos. Try again.');
    updatePhotoSelection();
  });
  // ZIP STORE keeps the JPEG blobs intact and reads only one chunk at a time for CRC.
  const photoCrcTable = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let crc = i;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    photoCrcTable[i] = crc >>> 0;
  }
  async function photoFileCrc(file, generation) {
    let crc = 0xffffffff;
    for (let offset = 0; offset < file.size; offset += 1024 * 1024) {
      const bytes = new Uint8Array(await file.slice(offset, offset + 1024 * 1024).arrayBuffer());
      if (generation !== photoSelectionGeneration) return 0;
      for (let i = 0; i < bytes.length; i++) crc = (crc >>> 8) ^ photoCrcTable[(crc ^ bytes[i]) & 255];
    }
    return (crc ^ 0xffffffff) >>> 0;
  }
  function photoZipHeader(length, signature) {
    const bytes = new Uint8Array(length), view = new DataView(bytes.buffer); view.setUint32(0, signature, true); return {bytes:bytes, view:view};
  }
  function buildPhotoZip(entries) {
    const parts = [], central = []; let offset = 0, centralSize = 0;
    entries.forEach(function (entry) {
      const name = new TextEncoder().encode(entry.name), local = photoZipHeader(30, 0x04034b50), directory = photoZipHeader(46, 0x02014b50);
      local.view.setUint16(4, 20, true); local.view.setUint16(6, 0x800, true); local.view.setUint32(14, entry.crc, true); local.view.setUint32(18, entry.file.size, true); local.view.setUint32(22, entry.file.size, true); local.view.setUint16(26, name.length, true);
      directory.view.setUint16(4, 20, true); directory.view.setUint16(6, 20, true); directory.view.setUint16(8, 0x800, true); directory.view.setUint32(16, entry.crc, true); directory.view.setUint32(20, entry.file.size, true); directory.view.setUint32(24, entry.file.size, true); directory.view.setUint16(28, name.length, true); directory.view.setUint32(42, offset, true);
      parts.push(local.bytes, name, entry.file); central.push(directory.bytes, name); offset += local.bytes.length + name.length + entry.file.size; centralSize += directory.bytes.length + name.length;
    });
    const end = photoZipHeader(22, 0x06054b50); end.view.setUint16(8, entries.length, true); end.view.setUint16(10, entries.length, true); end.view.setUint32(12, centralSize, true); end.view.setUint32(16, offset, true);
    return new Blob(parts.concat(central, [end.bytes]), {type:'application/zip'});
  }
  function saveSelectionFile(file, name) {
    const url = URL.createObjectURL(file), link = document.createElement('a'); link.href = url; link.download = name; document.body.appendChild(link); link.click(); link.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }
  function updateSelectionSaveLabel() {
    const count = photoSelectionSaveTotal, start = photoSelectionSaveOffset + 1, end = Math.min(photoSelectionSaveOffset + 10, count);
    photoSelectionSave.textContent = count <= 10 ? 'Save ' + count + ' photos' : 'Save ' + start + '\u2013' + end + ' of ' + count;
  }
  let photoSelectionSaveOffset = 0, photoSelectionSaveTotal = 0, photoSelectionSharePhotos = [], photoSelectionShareIndex = 0, photoSelectionShareFailed = 0;
  async function prepareSelectionShare(generation) {
    photoSelectionBusy = true; photoSelectionSave.hidden = true; photoSelectionFiles = []; updatePhotoSelection();
    while (photoSelectionShareIndex < photoSelectionSharePhotos.length && photoSelectionFiles.length < 10 && generation === photoSelectionGeneration) {
      const index = photoSelectionShareIndex++, photo = photoSelectionSharePhotos[index];
      photoSelectionCount.textContent = 'Preparing ' + (index + 1) + ' of ' + photoSelectionSaveTotal + '\u2026';
      try { const file = await photoExport(photo, photo.ai || photo.full); if (generation === photoSelectionGeneration) photoSelectionFiles.push(file); }
      catch (error) { if (error.name !== 'AbortError') photoSelectionShareFailed++; }
    }
    if (generation !== photoSelectionGeneration) return;
    photoSelectionBusy = false;
    if (photoSelectionFiles.length) { updateSelectionSaveLabel(); photoSelectionSave.hidden = false; }
    else if (photoSelectionShareFailed) photoSelectionNotice = 'Downloaded ' + photoSelectionSaveOffset + ' of ' + photoSelectionSaveTotal + ' photos.';
    updatePhotoSelection();
  }
  photoSelectionDownload.addEventListener('click', async function () {
    if (photoSelectionBusy || !photoSelected.size) return;
    const photos = photoList.filter(function (p) { return photoSelected.has(p.id); });
    if (!photos.length) return;
    const android = /Android/i.test(navigator.userAgent), ios = /iPad|iPhone|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const share = ios && photos.length > 1 && canSharePhoto(new File([''], 'photo.jpg', {type:'image/jpeg'}));
    const generation = ++photoSelectionGeneration, entries = [], names = new Set(); let prepared = 0, failed = 0;
    if (share) { photoSelectionSaveOffset = 0; photoSelectionSaveTotal = photos.length; photoSelectionSharePhotos = photos; photoSelectionShareIndex = 0; photoSelectionShareFailed = 0; photoSelectionNotice = ''; await prepareSelectionShare(generation); return; }
    photoSelectionBusy = true; photoSelectionFiles = []; photoSelectionSave.hidden = true; photoSelectionNotice = ''; updatePhotoSelection();
    for (let i = 0; i < photos.length && generation === photoSelectionGeneration; i++) {
      photoSelectionCount.textContent = 'Preparing ' + (i + 1) + ' of ' + photos.length + '\u2026';
      try {
        const photo = photos[i], file = await photoExport(photo, photo.ai || photo.full);
        if (generation !== photoSelectionGeneration) break;
        if (android || photos.length === 1) {
          saveSelectionFile(file, file.name); prepared++;
          if (android && i < photos.length - 1) await new Promise(function (resolve) { setTimeout(resolve, 400); });
        } else {
          let name = file.name, suffix = 2; while (names.has(name)) name = file.name.replace(/\.jpg$/i, '') + '-' + suffix++ + '.jpg';
          const crc = await photoFileCrc(file, generation); if (generation !== photoSelectionGeneration) break;
          names.add(name); entries.push({file:file, name:name, crc:crc}); prepared++;
        }
      } catch (error) { if (error.name !== 'AbortError') failed++; }
      if (generation !== photoSelectionGeneration) break;
      if (entries.length && ((i + 1) % 100 === 0 || i === photos.length - 1)) {
        const parts = Math.ceil(photos.length / 100), part = Math.floor(i / 100) + 1;
        saveSelectionFile(buildPhotoZip(entries), 'subin-holiday-party-photos' + (parts > 1 ? '-' + part + '-of-' + parts : '') + '.zip');
        entries.length = 0;
      }
    }
    if (generation !== photoSelectionGeneration) return;
    photoSelectionBusy = false; photoSelectionNotice = failed ? 'Downloaded ' + prepared + ' of ' + photos.length + ' photos.' : '';
    updatePhotoSelection();
  });
  photoSelectionSave.addEventListener('click', function () {
    if (!photoSelectionFiles.length || photoSelectionBusy) return;
    const generation = photoSelectionGeneration, files = photoSelectionFiles.slice(0, 10);
    photoSelectionBusy = true; updatePhotoSelection();
    navigator.share({files:files, title:'Subin Holiday Party'}).then(async function () {
      if (generation !== photoSelectionGeneration) return;
      photoSelectionSaveOffset += files.length; photoSelectionFiles = [];
      if (photoSelectionShareIndex < photoSelectionSharePhotos.length) await prepareSelectionShare(generation);
      else { photoSelectionSave.hidden = true; photoSelectionSharePhotos = []; if (photoSelectionShareFailed) photoSelectionNotice = 'Downloaded ' + photoSelectionSaveOffset + ' of ' + photoSelectionSaveTotal + ' photos.'; }
    }).catch(function (error) { if (generation === photoSelectionGeneration && error.name !== 'AbortError') photoSelectionNotice = 'Downloaded ' + photoSelectionSaveOffset + ' of ' + photoSelectionSaveTotal + ' photos.'; }).finally(function () { if (generation === photoSelectionGeneration) { photoSelectionBusy = false; updatePhotoSelection(); } });
  });
  photoGroups.forEach(function (group) {
    const section = document.getElementById(group.id), heading = section.querySelector('h3'), row = document.createElement('div'), button = document.createElement('button');
    section.dataset.group = group.key; row.className = 'photos-collection-heading'; heading.before(row); row.appendChild(heading);
    button.type = 'button'; button.className = 'photos-select-all'; button.hidden = true;
    button.addEventListener('click', function () { selectAllPhotos(group.key); }); row.appendChild(button);
  });
  function photoGroupItems(key) {
    if (key === 'official') { const list = photoList.filter(function (p) { return p.official; }); return list.every(function (p) { return Number.isFinite(p.seq); }) ? list.sort(function (a,b) { return a.seq - b.seq; }) : list; }
    if (key === 'guests') return photoList.filter(function (p) { return !p.official && !p.mine; });
    if (key === 'mine') return photoList.filter(function (p) { return !p.official && p.mine; });
    return photoList.filter(photoLiked);
  }
  function selectPhotoGroup(key, replace) {
    if (activePhotoGroup === key) return;
    if (photoSelecting) { clearPhotoSelection(); if (history.state && history.state.holidayPhotoSelecting) { const state = Object.assign({}, history.state); delete state.holidayPhotoSelecting; history.replaceState(state, '', '#photos'); } }
    if (!activePhotoGroup) photoOverviewScroll = window.scrollY;
    if (!photoHistory) { history.replaceState(null, '', location.pathname + location.search); history.pushState({holidayPhotos:true}, '', '#photos'); photoHistory = true; }
    activePhotoGroup = key; photoBatches.forEach(function (batch) { batch.limit = 60; });
    history.scrollRestoration = 'manual';
    if (replace) history.replaceState({holidayPhotoSection:key}, '', '#photos'); else history.pushState({holidayPhotoSection:key}, '', '#photos');
    renderPhotos(); window.scrollTo(0, 0); resetPhotoScrollButton();
  }
  function showPhotoOverview() {
    photoViewerClosedAt = Date.now();
    activePhotoGroup = null; renderPhotos();
    requestAnimationFrame(function () { window.scrollTo(0, photoOverviewScroll); resetPhotoScrollButton(); });
  }
  matchMedia('(min-width: 768px)').addEventListener('change', function () { if (!photoDialog.hidden && !activePhotoGroup) renderPhotos(); });
  // Keep a separate visible count for each grid.
  // T516: official photos use the same vertical grid and batches as guest photos.
  const photoBatches = ['photos-official', 'photos-grid', 'photos-mine', 'photos-favorites'].map(function (id) {
    const container = document.getElementById(id), sentinel = document.createElement('div');
    sentinel.setAttribute('aria-hidden', 'true');
    container.after(sentinel);
    return { container: container, sentinel: sentinel, limit: 60, total: 0 };
  });
  const photoBatchObserver = 'IntersectionObserver' in window ? new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      const batch = photoBatches.find(function (item) { return item.sentinel === entry.target; });
      if (!activePhotoGroup || !entry.isIntersecting || !batch || batch.limit >= batch.total || photoDialog.hidden || batch.container.closest('section').hidden) return;
      batch.limit += 60;
      renderPhotos();
    });
  }, { rootMargin: '800px' }) : null;
  function renderPhotos() {
    const official = photoGroupItems('official'), guests = photoGroupItems('guests'), mine = photoGroupItems('mine');
    const queued = photoQueue.filter(function (item) { return item.token === photoToken; });
    const officialContainer = document.querySelector('#photos-official');
    const favorites = photoList.filter(photoLiked), favoritesContainer = document.querySelector('#photos-favorites');
    function reconcile(container, photos, uploads) {
      const existing = new Map(Array.from(container.querySelectorAll('.photos-tile[data-id]')).map(function (button) { return [button.dataset.id, button]; }));
      const ids = new Set(photos.map(function (photo) { return photo.id; }));
      existing.forEach(function (button, id) { if (!ids.has(id)) button.remove(); });
      if (uploads) {
        const uploadElements = new Set(uploads.map(function (item) { return item.element; }));
        Array.from(container.querySelectorAll('.photos-upload')).forEach(function (element) { if (!uploadElements.has(element)) element.remove(); });
      }
      let cursor = container.firstElementChild;
      function place(element) {
        if (element !== cursor) container.insertBefore(element, cursor);
        else cursor = cursor.nextElementSibling;
      }
      if (uploads) uploads.forEach(function (item) { place(item.element); });
      photos.forEach(function (photo) {
        let button = existing.get(photo.id);
        if (!button) {
          button = document.createElement('button'); button.type = 'button'; button.className = 'photos-tile photos-new'; button.dataset.id = photo.id;
          button.addEventListener('animationend', function (event) { if (event.target === button && event.animationName === 'photos-fade') button.classList.remove('photos-new'); });
          setTimeout(function () { button.classList.remove('photos-new'); }, 1000);
          const img = document.createElement('img'); img.draggable = false; img.loading = 'lazy'; img.decoding = 'async'; img.onload = function () { img.classList.add('is-loaded'); }; button.appendChild(img);
          button.addEventListener('click', function () { const current = photoList.find(function (item) { return item.id === button.dataset.id; }); if (current) { if (photoSelecting) togglePhotoSelection(current.id); else if (button.classList.contains('is-more')) selectPhotoGroup(container.closest('.photos-collection').dataset.group, false); else openPhoto(current, container.closest('.photos-collection').dataset.group); } });
        }
        button.setAttribute('aria-label', 'View photo by ' + photo.by);
        const img = button.querySelector('img'); img.alt = 'Event photo by ' + photo.by;
        if (img.dataset.src !== photo.thumb) { img.dataset.src = photo.thumb; img.classList.remove('is-loaded'); img.src = photo.thumb; }
        // T497: official tiles show only the photo (no "Official" label).
        const badge = button.querySelector('.photos-official-badge'); if (badge) badge.remove();
        let heart = button.querySelector('.photos-heart-badge');
        if (photoLiked(photo) && !heart) { heart = document.createElement('span'); heart.className = 'photos-heart-badge'; heart.innerHTML = PHOTO_HEART_FILL; button.appendChild(heart); }
        if (!photoLiked(photo) && heart) heart.remove();
        place(button);
      });
    }
    const pass = storedPasses().find(function (item) { return item.token === photoToken; });
    const firstName = pass && typeof pass.name === 'string' ? pass.name.trim().split(/\s+/)[0] : '';
    photoGroups[3].label = firstName ? firstName.charAt(0).toLocaleUpperCase() + firstName.slice(1).toLocaleLowerCase() + "'s Photos" : 'Your Photos';
    const counts = {official:official.length, guests:guests.length, favorites:favorites.length, mine:mine.length + queued.length};
    if (photoLoaded && activePhotoGroup && !counts[activePhotoGroup]) {
      if (photoSelecting) clearPhotoSelection();
      activePhotoGroup = null;
      if (history.state && history.state.holidayPhotoSection && !history.state.holidayPhotoViewer) history.replaceState({holidayPhotos:true}, '', '#photos');
      requestAnimationFrame(function () { window.scrollTo(0, photoOverviewScroll); resetPhotoScrollButton(); });
    }
    if (activePhotoGroup) photoDialog.dataset.photoSection = activePhotoGroup; else delete photoDialog.dataset.photoSection;
    document.querySelector('#photos-close').setAttribute('aria-label', activePhotoGroup ? 'Back to all photos' : 'Back');
    photoGroups.forEach(function (group) {
      const section = document.getElementById(group.id);
      section.hidden = !counts[group.key] || (!!activePhotoGroup && group.key !== activePhotoGroup);
      section.querySelector('h3').textContent = group.label;
    });
    [[officialContainer, official, null, 'official'], [photoGrid, guests, null, 'guests'], [favoritesContainer, favorites, null, 'favorites'], [document.querySelector('#photos-mine'), mine, queued, 'mine']].forEach(function (group) {
      const batch = photoBatches.find(function (item) { return item.container === group[0]; });
      const section = group[0].closest('section');
      const preview = matchMedia('(min-width: 768px)').matches ? (group[3] === 'mine' || group[3] === 'favorites' ? 10 : 15) : (group[3] === 'mine' || group[3] === 'favorites' ? 6 : 12);
      batch.total = group[1].length;
      if (photoBatchObserver) photoBatchObserver.unobserve(batch.sentinel);
      if (section.hidden) { group[0].replaceChildren(); return; }
      const limit = activePhotoGroup ? (photoBatchObserver ? batch.limit : batch.total) : preview;
      reconcile(group[0], group[1].slice(0, limit), group[2]);
      const tiles = group[0].querySelectorAll('.photos-tile[data-id]');
      tiles.forEach(function (tile, index) {
        const more = !activePhotoGroup && group[1].length > preview && index === tiles.length - 1;
        tile.classList.toggle('is-more', more);
        if (more) tile.setAttribute('aria-label', 'See all ' + photoGroups.find(function (item) { return item.key === group[3]; }).label);
      });
      if (activePhotoGroup && photoBatchObserver && batch.limit < batch.total) photoBatchObserver.observe(batch.sentinel);
    });
    const empty = !photoList.length && !queued.length;
    document.querySelector('#photos-empty').hidden = !empty;
    document.querySelector('#photos-empty-message').textContent = document.querySelector('#photos-add').hidden ? 'No photos were shared.' : 'Be the first to share a moment from tonight.';
    document.querySelector('#photos-count').textContent = photoList.length + (photoList.length === 1 ? ' photo' : ' photos');
    photoSelected.forEach(function (id) { if (!photoList.some(function (p) { return p.id === id; })) photoSelected.delete(id); });
    updatePhotoSelection();
    const previous = heroPhotos[heroIndex] && heroPhotos[heroIndex].id;
    heroPhotos = official.length ? photoList.filter(function (photo) { return photo.official; }).slice(0, 3) : photoServerOrder.filter(function (photo) { return photoList.some(function (item) { return item.id === photo.id; }); }).slice(0, 3);
    heroIndex = Math.max(0, heroPhotos.findIndex(function (photo) { return photo.id === previous; }));
    hero.hidden = !heroPhotos.length; document.querySelector('.photos-heading').classList.toggle('has-hero', !!heroPhotos.length);
    const dots = document.querySelector('#photos-dots'); dots.replaceChildren();
    if (heroPhotos.length >= 2) heroPhotos.forEach(function (photo, i) { const dot = document.createElement('button'); dot.type = 'button'; dot.setAttribute('aria-label', 'Show featured photo ' + (i + 1)); dot.addEventListener('click', function () { heroIndex = i; showHero(); }); dots.appendChild(dot); });
    showHero(); clearInterval(heroTimer); if (heroPhotos.length >= 2 && !matchMedia('(prefers-reduced-motion: reduce)').matches && !photoDialog.hidden) heroTimer = setInterval(function () { heroIndex++; showHero(); }, 6000);
  }
  let heroTouch = null; heroButton.addEventListener('touchstart', function (event) { heroTouch = event.changedTouches[0].clientX; }, {passive:true}); heroButton.addEventListener('touchend', function (event) { if (heroTouch === null) return; const d = event.changedTouches[0].clientX - heroTouch; if (Math.abs(d) > 50) { heroIndex += d > 0 ? -1 : 1; showHero(); } heroTouch = null; }, {passive:true});
  const photoStrip = document.querySelector('#photos-filmstrip');
  const photoStripObserver = 'IntersectionObserver' in window ? new IntersectionObserver(function (entries, observer) {
    entries.forEach(function (entry) {
      if (!entry.isIntersecting || !photoStrip.contains(entry.target)) return;
      const thumb = entry.target; thumb.src = thumb.dataset.src; observer.unobserve(thumb);
    });
  }, {root: photoStrip, rootMargin: '0px 200px'}) : null;
  // T492: position the stamp inside the actual object-fit: contain rectangle.
  const stampImage = document.querySelector('#photos-full'), stampFrame = document.querySelector('#photos-stamp');
  let stampOfficial = false;
  function positionPhotoStamp() {
    stampFrame.classList.remove('is-visible');
    if (!stampOfficial || !stampImage.classList.contains('is-loaded') || !stampImage.naturalWidth || !stampImage.clientWidth || !stampImage.clientHeight) return;
    const scale = Math.min(stampImage.clientWidth / stampImage.naturalWidth, stampImage.clientHeight / stampImage.naturalHeight);
    const w = stampImage.naturalWidth * scale, h = stampImage.naturalHeight * scale;
    const width = Math.max(141.3, Math.min(stampImage.naturalWidth, stampImage.naturalHeight) * .157) * scale;
    const shortSide = Math.min(w, h);
    stampFrame.style.left = ((stampImage.clientWidth - w) / 2) + 'px';
    stampFrame.style.top = ((stampImage.clientHeight - h) / 2) + 'px';
    stampFrame.style.width = w + 'px'; stampFrame.style.height = h + 'px';
    stampFrame.style.setProperty('--stamp-width', width + 'px'); stampFrame.style.setProperty('--stamp-right', shortSide * .042 + 'px'); stampFrame.style.setProperty('--stamp-bottom', shortSide * .048 + 'px');
    stampFrame.classList.add('is-visible');
  }
  window.addEventListener('resize', positionPhotoStamp);
  if ('ResizeObserver' in window) new ResizeObserver(positionPhotoStamp).observe(stampImage);
  function renderPhotoViewer(refresh) {
    const photo = viewerList.find(function (item) { return item.id === photoId; });
    if (!photo) { photoZoom.reset(); closePhotoDelete(); closePhotoMore(); photoViewer.hidden = true; photoId = null; photoExportGeneration++; photoExportFile = null; photoDownloadPending = false; document.querySelector('#photos-more').removeAttribute('aria-busy'); return; }
    if (!refresh) { closePhotoDelete(); closePhotoMore(); }
    const image = document.querySelector('#photos-full'), preview = document.querySelector('#photos-preview'), src = photoDisplay(photo, photoOriginal);
    if (image.dataset.photoId !== photo.id) photoZoom.reset();
    stampOfficial = !!photo.official;
    if (!stampOfficial) stampFrame.classList.remove('is-visible');
    if (image.dataset.src !== src || image.dataset.photoId !== photo.id) {
      image.dataset.src = src; image.dataset.photoId = photo.id;
      stampFrame.classList.remove('is-visible');
      preview.src = photo.thumb; preview.classList.remove('is-hidden'); image.classList.remove('is-loaded');
      image.onload = function () { image.classList.add('is-loaded'); preview.classList.add('is-hidden'); positionPhotoStamp(); }; image.src = src;
      if (image.complete && image.naturalWidth) { image.classList.add('is-loaded'); preview.classList.add('is-hidden'); }
      photoExportGeneration++; photoExportFile = null; photoDownloadPending = false; document.querySelector('#photos-more').removeAttribute('aria-busy');
      if (refresh && document.querySelector('#photos-more-menu').classList.contains('is-open')) preparePhotoExport(photo);
    }
    requestAnimationFrame(positionPhotoStamp);
    image.alt = 'Event photo by ' + photo.by;
    viewerIndex = viewerList.findIndex(function (item) { return item.id === photo.id; });
    document.querySelector('#photos-position').textContent = (viewerIndex + 1) + ' of ' + viewerList.length;
    document.querySelector('#photos-prev').disabled = viewerIndex === 0; document.querySelector('#photos-next').disabled = viewerIndex === viewerList.length - 1;
    document.querySelector('#photos-author').textContent = photo.by;
    const stamp = String(photo.takenAt || photo.createdAt || ''); const date = new Date(/^\d{4}-\d\d-\d\d \d\d:/.test(stamp) ? stamp.replace(' ', 'T') + 'Z' : stamp); document.querySelector('#photos-time').textContent = isNaN(date) ? '' : new Intl.DateTimeFormat('en-US', {timeZone:'America/New_York', hour:'numeric', minute:'2-digit'}).format(date);
    const original = document.querySelector('#photos-original'); original.hidden = true; // T514: guests only see the edited version. original.setAttribute('aria-pressed', String(photoOriginal)); original.setAttribute('aria-label', photoOriginal ? 'Show edited' : 'Show original'); original.querySelector('span').textContent = photoOriginal ? 'Show edited' : 'Show original';
    document.querySelector('#photos-delete').hidden = !photo.mine;
    renderPhotoLike(photo);
    const strip = photoStrip;
    const existing = new Map(Array.from(strip.children).map(function (button) { return [button.dataset.id, button]; }));
    const ids = new Set(viewerList.map(function (item) { return item.id; }));
    existing.forEach(function (button, id) { if (!ids.has(id)) { if (photoStripObserver) photoStripObserver.unobserve(button.querySelector('img')); button.remove(); } });
    let cursor = strip.firstElementChild;
    viewerList.forEach(function (item) {
      let button = existing.get(item.id);
      if (!button) {
        button = document.createElement('button'); button.type = 'button'; button.dataset.id = item.id;
        const thumb = document.createElement('img'); thumb.loading = 'lazy'; thumb.decoding = 'async'; thumb.alt = ''; button.appendChild(thumb);
        button.addEventListener('click', function () { photoId = button.dataset.id; viewerUnfavorited = false; photoOriginal = false; syncViewerList(); renderPhotoViewer(); });
      }
      button.setAttribute('aria-label', 'View photo by ' + item.by);
      const thumb = button.querySelector('img');
      if (thumb.dataset.src !== item.thumb) {
        thumb.dataset.src = item.thumb; thumb.removeAttribute('src');
        if (photoStripObserver) photoStripObserver.observe(thumb); else thumb.src = item.thumb;
      }
      button.classList.toggle('is-current', item.id === photo.id); if (item.id === photo.id) button.setAttribute('aria-current', 'true'); else button.removeAttribute('aria-current');
      if (button !== cursor) strip.insertBefore(button, cursor); else cursor = cursor.nextElementSibling;
    });
    if (!refresh) {
      requestAnimationFrame(function () { const current = strip.querySelector('.is-current'); const jump = photoStripJump; photoStripJump = false; if (current) current.scrollIntoView({inline: 'center', block: 'nearest', behavior: jump || matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'}); });
      const index = viewerList.indexOf(photo);
      [-1, 1].forEach(function (delta) { const neighbor = viewerList[index + delta]; if (neighbor) { const preload = new Image(); preload.src = photoDisplay(neighbor, false); } });
    }
  }
  // T453: draw the seal only on exported copies, preserving the photo dimensions.
  function photoExport(photo, src) {
    const key = photo.id + '|' + src;
    if (photoExports.has(key)) { const cached = photoExports.get(key); photoExports.delete(key); photoExports.set(key, cached); return cached; }
    function loadImage(url) {
      return new Promise(function (resolve, reject) {
        const image = new Image();
        image.onload = function () { resolve(image); };
        image.onerror = reject;
        image.src = url;
      });
    }
    const promise = !photo.official ? fetch(src).then(function (response) {
      if (!response.ok) throw new Error('Photo export failed');
      return response.blob();
    }).then(function (blob) {
      return new File([blob], 'subin-holiday-party-' + photo.id.slice(0, 8) + '.jpg', { type: 'image/jpeg' });
    }) : Promise.all([loadImage(src), loadImage('img/photo-stamp-2026.webp')]).then(function (images) {
      const image = images[0], stamp = images[1];
      const canvas = document.createElement('canvas');
      canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
      const ctx = canvas.getContext('2d'); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(image, 0, 0);
      const shortSide = Math.min(canvas.width, canvas.height);
      const width = Math.max(141.3, shortSide * .157);
      const height = width * stamp.naturalHeight / stamp.naturalWidth;
      const x = canvas.width - shortSide * .042 - width, y = canvas.height - shortSide * .048 - height;
      const gradientX = x + width / 2, gradientY = y + height / 2, radius = width * 1.35;
      const gradient = ctx.createRadialGradient(gradientX, gradientY, 0, gradientX, gradientY, radius);
      gradient.addColorStop(0, 'rgba(0,0,0,.55)');
      gradient.addColorStop(.55, 'rgba(0,0,0,.25)');
      gradient.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = gradient;
      ctx.fillRect(gradientX - radius, gradientY - radius, radius * 2, radius * 2);
      ctx.shadowColor = 'rgba(0,0,0,.55)'; ctx.shadowBlur = width * .02;
      let reduced = stamp, reducedWidth = stamp.naturalWidth, reducedHeight = stamp.naturalHeight;
      while (reducedWidth > 2 * width) {
        const next = document.createElement('canvas'); next.width = Math.round(reducedWidth / 2); next.height = Math.round(reducedHeight / 2);
        const nextCtx = next.getContext('2d'); nextCtx.imageSmoothingEnabled = true; nextCtx.imageSmoothingQuality = 'high'; nextCtx.drawImage(reduced, 0, 0, next.width, next.height);
        if (reduced !== stamp) reduced.width = reduced.height = 0;
        reduced = next; reducedWidth = next.width; reducedHeight = next.height;
      }
      ctx.drawImage(reduced, x, y, width, height);
      if (reduced !== stamp) reduced.width = reduced.height = 0;
      return new Promise(function (resolve, reject) {
        canvas.toBlob(function (blob) { canvas.width = canvas.height = 0; // T471: release iOS canvas memory
          if (blob) resolve(new File([blob], 'subin-holiday-party-' + photo.id.slice(0, 8) + '.jpg', { type: 'image/jpeg' }));
          else reject(new Error('Photo export failed'));
        }, 'image/jpeg', .97);
      });
    });
    photoExports.set(key, promise);
    while (photoExports.size > 2) photoExports.delete(photoExports.keys().next().value);
    promise.catch(function () { if (photoExports.get(key) === promise) photoExports.delete(key); });
    return promise;
  }
  function preparePhotoExport(photo) {
    const generation = ++photoExportGeneration;
    photoExportFile = null; photoExportStatus.textContent = '';
    photoShare.hidden = !canSharePhoto(new File([''], 'photo.jpg', {type: 'image/jpeg'})); photoShare.disabled = true; photoShare.setAttribute('aria-busy', 'true');
    photoExport(photo, photo.ai && !photoOriginal ? photo.ai : photo.full).then(function (file) {
      if (generation !== photoExportGeneration) return;
      photoExportFile = file; photoShare.hidden = !canSharePhoto(file); photoShare.disabled = false; photoShare.removeAttribute('aria-busy');
      if (photoDownloadPending) { photoDownloadPending = false; document.querySelector('#photos-more').removeAttribute('aria-busy'); savePhotoExport(); }
    }).catch(function () {
      if (generation !== photoExportGeneration) return;
      photoDownloadPending = false; document.querySelector('#photos-more').removeAttribute('aria-busy');
      photoShare.removeAttribute('aria-busy'); photoExportStatus.textContent = "Couldn't prepare this photo.";
    });
  }
  let photoDownloadPending = false;
  photoDownload.addEventListener('click', function () {
    closePhotoMore();
    if (!photoExportFile) { photoDownloadPending = true; document.querySelector('#photos-more').setAttribute('aria-busy', 'true'); const photo = photoList.find(function (item) { return item.id === photoId; }); if (photo) preparePhotoExport(photo); return; }
    savePhotoExport();
  });
  function savePhotoExport() {
    const url = URL.createObjectURL(photoExportFile), link = document.createElement('a');
    link.href = url; link.download = photoExportFile.name; document.body.appendChild(link); link.click(); link.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }
  photoShare.addEventListener('click', function () {
    closePhotoMore();
    if (!photoExportFile || !canSharePhoto(photoExportFile)) return;
    navigator.share({ files: [photoExportFile], title: 'Subin Holiday Party' }).catch(function (error) {
      if (error.name !== 'AbortError') photoExportStatus.textContent = "Couldn't share this photo.";
    });
  });
  function syncViewerList() {
    const fresh = photoGroupItems(viewerGroup), oldIndex = viewerList.findIndex(function (item) { return item.id === photoId; });
    if (viewerUnfavorited && viewerGroup === 'favorites' && !fresh.some(function (item) { return item.id === photoId; })) { const current = photoList.find(function (item) { return item.id === photoId; }); if (current) fresh.splice(Math.max(0, Math.min(oldIndex, fresh.length)), 0, current); }
    const index = fresh.findIndex(function (item) { return item.id === photoId; });
    viewerList = fresh; if (!fresh.length) { closePhotoViewer(); return; }
    viewerIndex = index < 0 ? Math.min(Math.max(0, oldIndex), fresh.length - 1) : index; photoId = fresh[viewerIndex].id;
  }
  function movePhoto(delta) { viewerUnfavorited = false; const next = viewerList.findIndex(function (item) { return item.id === photoId; }) + delta; if (next < 0 || next >= viewerList.length) return; photoId = viewerList[next].id; photoOriginal = false; syncViewerList(); if (!photoViewer.hidden) renderPhotoViewer(); }
  const PHOTO_LOAD_ERROR = "Couldn't load photos. Please try again.";
  async function refreshPhotos() {
    if (!photoAvailable() || photoRequest || photoSelectionDeleting) return; const controller = new AbortController(); photoRequest = controller;
    try { const result = await photoApi({action: 'list', rev: photoRev}, controller.signal); if (!photoAvailable() || photoRequest !== controller) return; if (photoStatus.textContent === PHOTO_LOAD_ERROR) photoStatus.textContent = ''; if (!result.same) { photoRev = result.rev; // T458: the API already returns newest first; preserve that order within each group.
        photoLoaded = true; photoServerOrder = result.photos; photoList = result.photos.filter(function (photo) { return photo.official; }).concat(result.photos.filter(function (photo) { return !photo.official && !photo.mine; }), result.photos.filter(function (photo) { return !photo.official && photo.mine; })); renderPhotos(); if (!photoViewer.hidden) { syncViewerList(); if (!photoViewer.hidden) renderPhotoViewer(true); } } }
    catch (error) { if (error.name !== 'AbortError' && photoAvailable()) photoStatus.textContent = PHOTO_LOAD_ERROR; }
    finally { if (photoRequest === controller) photoRequest = null; }
  }
  function stopPhotos() { closePhotoDelete(); closePhotoMore(); clearInterval(heroTimer); clearInterval(photoTimer); photoTimer = null; if (photoRequest) { photoRequest.abort(); photoRequest = null; } if (photoUpload) photoUpload.abort(); }
  function startPhotos() { if (!photoAvailable()) return; refreshPhotos(); if (!photoTimer) photoTimer = setInterval(refreshPhotos, 10000); processPhotos(); }
  // T454: keep the cover state while showing the gallery view.
  function showPhotos(push) {
    if (!coverPhotoToken || !navigator.onLine) return;
    photoBatches.forEach(function (batch) { batch.limit = 60; }); activePhotoGroup = history.state && photoGroups.some(function (group) { return group.key === history.state.holidayPhotoSection; }) ? history.state.holidayPhotoSection : null; photoLoaded = false; photoOverviewScroll = 0; history.scrollRestoration = 'manual';
    photoToken = coverPhotoToken; photoRev = null; photoList = []; photoServerOrder = []; photoViewer.hidden = true;
    photoDialog.hidden = false; renderPhotos(); document.body.classList.add('photos-view'); resetPhotoScrollButton();
    if (push) { photoHistory = true; history.scrollRestoration = 'manual'; history.pushState({holidayPhotos: true}, '', '#photos'); } // T530: the cover entry must not restore its own scroll.
    document.querySelector('#photos-close').focus(); startPhotos();
  }
  function hidePhotos() {
    if (photoDialog.hidden) return;
    if (photoSelecting) clearPhotoSelection();
    history.scrollRestoration = 'auto';
    photoZoom.reset(); photoDialog.hidden = true; document.body.classList.remove('photos-view'); photoViewer.hidden = true;
    window.scrollTo({ top: 0, behavior: 'instant' });
    photoExportGeneration++; photoExportFile = null; photoExports.clear(); stopPhotos(); photoToken = null;
    closePhotoSource(); videoOpen.focus();
  }
  photosOpen.addEventListener('click', openCoverPass);
  function closePhotos() { if (photoSelecting && history.state && history.state.holidayPhotoSelecting) { clearPhotoSelection(); if (activePhotoGroup) photoSectionClosing = true; else { photoHistory = false; photoClosingGallery = true; } history.go(-2); return; } if (photoSelecting) clearPhotoSelection(); if (activePhotoGroup) { photoSectionClosing = true; if (history.state && history.state.holidayPhotoSection && photoHistory) history.back(); else { photoSectionClosing = false; history.replaceState({holidayPhotos:true}, '', '#photos'); showPhotoOverview(); } return; } if (photoHistory) { photoHistory = false; photoClosingGallery = true; history.back(); } else { history.replaceState(history.state, '', location.pathname + location.search); hidePhotos(); } }
  document.querySelector('#photos-close').addEventListener('click', closePhotos);
  // T535: a double press on Back must not act on the view underneath.
  photoDialog.addEventListener('click', function (event) { const since = Date.now() - photoViewerClosedAt; if (since < 400 || (since < 1000 && event.detail > 1)) { event.preventDefault(); event.stopPropagation(); } }, true);
  window.addEventListener('popstate', function () {
    const state = history.state || {};
    if (photoSelecting && !state.holidayPhotoSelecting) { clearPhotoSelection(); if (location.hash === '#photos' && (state.holidayPhotoSection || null) === activePhotoGroup) return; }
    if (!photoSelecting && state.holidayPhotoSelecting) { const clean = Object.assign({}, state); delete clean.holidayPhotoSelecting; history.replaceState(clean, '', location.href); }
    if (location.hash === '#photos') {
      if (photoDialog.hidden) { checkCoverAccess().then(function () { if (location.hash === '#photos' && coverPhotoToken) showPhotos(false); }); return; }
      if (!photoViewer.hidden && !state.holidayPhotoViewer) {
        const skippedSection = (state.holidayPhotoSection || null) !== activePhotoGroup;
        viewerHistory = false; closePhotoViewer(true); if (skippedSection) history.forward(); return;
      }
      if (photoViewer.hidden && state.holidayPhotoViewer) { history.back(); return; }
      const key = state.holidayPhotoSection || null;
      if (key && photoLoaded && !photoGroupItems(key).length && !(key === 'mine' && photoQueue.some(function (item) { return item.token === photoToken; }))) { history.replaceState({holidayPhotos:true}, '', '#photos'); showPhotoOverview(); return; }
      if (key !== activePhotoGroup) {
        if (!photoSectionClosing && Date.now() - photoViewerClosedAt < 1000) { history.forward(); return; }
        photoSectionClosing = false;
        if (key) { activePhotoGroup = key; renderPhotos(); window.scrollTo(0, 0); resetPhotoScrollButton(); } else showPhotoOverview();
      }
    } else {
      const wasOpen = !photoViewer.hidden;
      if (!photoClosingGallery && !photoDialog.hidden && (wasOpen || Date.now() - photoViewerClosedAt < 1000)) { if (wasOpen) { viewerHistory = false; closePhotoViewer(true); } history.forward(); return; }
      photoClosingGallery = false; viewerHistory = false; photoHistory = false; hidePhotos();
    }
  });
  document.addEventListener('visibilitychange', function () { if (photoDialog.hidden) return; if (document.hidden) stopPhotos(); else startPhotos(); });
  if (history.state && history.state.holidayPhotoViewer) { const state = Object.assign({}, history.state); delete state.holidayPhotoViewer; history.replaceState(state, '', location.href); }
  if (location.hash === '#photos') checkCoverAccess().then(function () { if (location.hash !== '#photos') return; if (coverPhotoToken) showPhotos(false); else history.replaceState(history.state, '', location.pathname + location.search); });
  // T517: #photos=TOKEN (email link) saves an approved pass on this browser and shows the cover with "Event Photos".
  function loadPhotosLink() {
    if (!location.hash.startsWith('#photos=')) return;
    const token = location.hash.slice(8).toLowerCase();
    history.replaceState(history.state, '', location.pathname + location.search);
    if (!/^[a-f0-9]{32}$/.test(token)) return;
    fetchPass(token).then(function (data) {
      if (!data || data.offline || data.status !== 'Approved' || typeof data.name !== 'string') return;
      savePass(token, data.name); updateEnvelopeLabel(storedPasses().length);
      return (coverCheck || Promise.resolve()).then(checkCoverAccess);
    }).catch(function () {});
  }
  window.addEventListener('hashchange', loadPhotosLink);
  loadPhotosLink();
  function closePhotoViewer(fromHistory) {
    if (photoViewer.hidden) return;
    photoViewerClosedAt = Date.now();
    if (!fromHistory && viewerHistory && history.state && history.state.holidayPhotoViewer) { viewerHistory = false; history.back(); }
    photoZoom.reset(); closePhotoDelete(); closePhotoMore(); photoViewer.classList.remove('is-immersive'); photoViewer.hidden = true;
    const id = photoId, group = photoGroups.find(function (item) { return item.key === viewerGroup; });
    if (group) {
      const items = photoGroupItems(viewerGroup), index = items.findIndex(function (item) { return item.id === id; });
      const batch = photoBatches.find(function (item) { return item.container.id === group.grid; }); if (activePhotoGroup && index >= 0) batch.limit = Math.max(batch.limit, Math.ceil((index + 1) / 60) * 60); renderPhotos();
    }
    if (fromHistory && !activePhotoGroup && history.state && history.state.holidayPhotoSection) history.replaceState({holidayPhotos:true}, '', '#photos');
    const tile = group && document.getElementById(group.grid).querySelector('.photos-tile[data-id="' + id + '"]'); photoId = null;
    if (tile) { tile.focus({preventScroll:true}); if (activePhotoGroup) { const rect = tile.getBoundingClientRect(); if (rect.top < 0 || rect.bottom > window.innerHeight) tile.scrollIntoView({block:'center'}); } }
    else if (group) { const button = document.getElementById(group.id).querySelector('.photos-tile.is-more'); if (button) button.focus({preventScroll:true}); }
    resetPhotoScrollButton();
  }
  document.querySelector('#photos-viewer-close').addEventListener('click', function () { closePhotoViewer(false); });
  document.addEventListener('keydown', function (event) {
    if (!photoSelecting || event.key !== 'Escape') return;
    event.preventDefault(); event.stopPropagation();
    if (photoSelectionDeleteMenu.classList.contains('is-open')) { closeSelectionDelete(); photoSelectionDelete.focus({preventScroll:true}); }
    else endPhotoSelection();
  });
  document.querySelector('#photos-prev').addEventListener('click', function () { movePhoto(-1); }); document.querySelector('#photos-next').addEventListener('click', function () { movePhoto(1); });
  document.querySelector('#photos-original').addEventListener('click', function () { closePhotoMore(); photoOriginal = !photoOriginal; renderPhotoViewer(); });
  photoDialog.addEventListener('keydown', function (event) { if (!photoViewer.hidden && !photoDeleteMenu.classList.contains('is-open') && !document.querySelector('#photos-more-menu').classList.contains('is-open') && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) { event.preventDefault(); movePhoto(event.key === 'ArrowLeft' ? -1 : 1); } });
  // Shared gestures keep taps, swipes and zoom mutually exclusive.
  const photoStage = document.querySelector('.photos-viewer-image');
  const photoZoom = window.PhotoZoom.attach(photoStage, photoStage.querySelector('.photo-zoom-layer'), {
    active: function () { return !photoViewer.hidden && !photoDeleteMenu.classList.contains('is-open') && !document.querySelector('#photos-more-menu').classList.contains('is-open'); },
    onTap: function () { closePhotoDelete(); closePhotoMore(); photoViewer.classList.toggle('is-immersive'); },
    onSwipe: movePhoto, onClose: function () { document.querySelector('#photos-viewer-close').click(); }
  });
  photoDialog.addEventListener('keydown', function (event) { if (!photoViewer.hidden && event.key === 'Escape') { event.stopPropagation(); if (photoDeleteMenu.classList.contains('is-open')) { event.preventDefault(); closePhotoDelete(); photoDelete.focus(); } else if (document.querySelector('#photos-more-menu').classList.contains('is-open')) { event.preventDefault(); closePhotoMore(); document.querySelector('#photos-more').focus(); } else document.querySelector('#photos-viewer-close').click(); } });
  // T469: options menu (share, download, original) in the shared glass selector.
  const PHOTO_HEART_FILL = '<svg viewBox="0 0 256 256" fill="currentColor" aria-hidden="true"><path d="M128 224S24 160 24 92a56 56 0 0 1 104-29A56 56 0 0 1 232 92c0 68-104 132-104 132Z"/></svg>';
  const photoMorphTimers = new WeakMap();
  function positionPhotoMorph(button, menu, maxWidth, above) {
    const rect = button.getBoundingClientRect(), width = Math.min(maxWidth, innerWidth - 32);
    menu.style.width = width + 'px'; menu.style.maxHeight = Math.max(0, innerHeight - 32) + 'px';
    const x = Math.max(16, Math.min(innerWidth - width - Math.min(16, innerWidth - rect.right), rect.left + (rect.width - width) / 2));
    const y = Math.max(16, Math.min(innerHeight - 16 - menu.offsetHeight, above ? rect.bottom - menu.offsetHeight : rect.top));
    menu.style.left = x + 'px'; menu.style.top = y + 'px';
    menu.style.transformOrigin = (rect.left + rect.width / 2 - x) + 'px ' + (rect.top + rect.height / 2 - y) + 'px';
    menu.style.setProperty('--photo-menu-scale-x', rect.width / width);
    menu.style.setProperty('--photo-menu-scale-y', rect.height / menu.offsetHeight);
    menu.style.transition = 'none'; void getComputedStyle(menu).transform; menu.style.transition = '';
  }
  function openPhotoMorph(button, menu, width, above) {
    clearTimeout(photoMorphTimers.get(button));
    menu.inert = false; menu.setAttribute('aria-hidden', 'false');
    positionPhotoMorph(button, menu, width, above);
    button.classList.add('is-photo-menu-hidden'); menu.classList.add('is-photo-morph', 'is-open');
    button.setAttribute('aria-expanded', 'true');
  }
  function closePhotoMorph(button, menu) {
    if (!menu.classList.contains('is-open')) return;
    menu.classList.remove('is-open'); menu.inert = true; menu.setAttribute('aria-hidden', 'true'); button.setAttribute('aria-expanded', 'false');
    clearTimeout(photoMorphTimers.get(button));
    const reveal = function () { button.classList.remove('is-photo-menu-hidden'); };
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) reveal(); else photoMorphTimers.set(button, setTimeout(reveal, 200));
  }
  function closePhotoMore() { closePhotoMorph(document.querySelector('#photos-more'), document.querySelector('#photos-more-menu')); }
  (function () {
    const more = document.querySelector('#photos-more'), menu = document.querySelector('#photos-more-menu');
    const items = function () { return Array.from(menu.querySelectorAll('button')).filter(function (item) { return !item.hidden && !item.disabled; }); };
    more.addEventListener('click', function () {
      if (menu.classList.contains('is-open')) { closePhotoMore(); return; }
      closePhotoDelete(); const photo = photoList.find(function (item) { return item.id === photoId; }); if (photo) preparePhotoExport(photo);
      menu.classList.add('is-photo-morph'); openPhotoMorph(more, menu, 200, false); const first = items()[0]; if (first) first.focus({preventScroll:true});
    });
    menu.addEventListener('keydown', function (event) {
      if (event.key === 'Tab') { closePhotoMore(); return; }
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
      event.preventDefault(); const list = items(), i = list.indexOf(document.activeElement);
      const next = list[(i + (event.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length]; if (next) next.focus();
    });
    document.addEventListener('pointerdown', function (event) { if (!more.contains(event.target) && !menu.contains(event.target)) closePhotoMore(); });
    window.addEventListener('resize', closePhotoMore);
  })();
  // T472: favorites live on this device only (decision 2026-12-09), shared by every pass stored here.
  const PHOTO_LIKES_KEY = 'holiday-2026-photo-likes';
  const photoLikes = new Set((function () { try { const ids = JSON.parse(localStorage.getItem(PHOTO_LIKES_KEY) || '[]'); return Array.isArray(ids) ? ids.filter(function (id) { return typeof id === 'string'; }) : []; } catch (error) { return []; } })());
  function photoLiked(photo) { return photoLikes.has(photo.id); }
  function savePhotoLikes() { try { localStorage.setItem(PHOTO_LIKES_KEY, JSON.stringify(Array.from(photoLikes).slice(-500))); } catch (error) { /* Private mode: keep favorites for this visit. */ } }
  const photoLike = document.querySelector('#photos-like');
  function renderPhotoLike(photo) {
    photoLike.hidden = photo.mine || !photoToken;
    const liked = photoLiked(photo); photoLike.setAttribute('aria-pressed', String(liked)); photoLike.setAttribute('aria-label', liked ? 'Unfavorite' : 'Favorite');
  }
  photoLike.addEventListener('click', async function () {
    const photo = photoList.find(function (item) { return item.id === photoId; }); if (!photo || photo.mine || !photoAvailable()) return;
    const liked = !photoLiked(photo); if (viewerGroup === 'favorites') viewerUnfavorited = !liked; if (liked) photoLikes.add(photo.id); else photoLikes.delete(photo.id); savePhotoLikes(); renderPhotoLike(photo); renderPhotos();
    photoLike.classList.remove('is-pop'); void photoLike.offsetWidth; if (liked) photoLike.classList.add('is-pop');
  });
  // T468: use the shared glass selector for destructive confirmation.
  const photoDelete = document.querySelector('#photos-delete'), photoDeleteMenu = document.querySelector('#photos-delete-menu'), photoDeleteConfirm = document.querySelector('#photos-delete-confirm');
  function closePhotoDelete() { photoDeleteMenu.classList.remove('is-open'); photoDeleteMenu.inert = true; photoDeleteMenu.setAttribute('aria-hidden', 'true'); photoDelete.setAttribute('aria-expanded', 'false'); }
  photoDelete.addEventListener('click', function () {
    if (photoDeleteMenu.classList.contains('is-open')) { closePhotoDelete(); return; }
    if (!photoAvailable() || !photoId) return;
    photoDeleteMenu.inert = false; photoDeleteMenu.setAttribute('aria-hidden', 'false'); positionSelectMenu(photoDelete, photoDeleteMenu, 240); photoDeleteMenu.style.transformOrigin = '100% 100%'; photoDeleteMenu.classList.add('is-open'); photoDelete.setAttribute('aria-expanded', 'true'); photoDeleteConfirm.focus();
  });
  document.addEventListener('pointerdown', function (event) { if (!photoDelete.contains(event.target) && !photoDeleteMenu.contains(event.target)) closePhotoDelete(); });
  photoDeleteMenu.addEventListener('keydown', function (event) { if (event.key === 'Tab') closePhotoDelete(); });
  window.addEventListener('resize', closePhotoDelete);
  photoDeleteConfirm.addEventListener('click', async function () { closePhotoDelete(); if (!photoAvailable() || !photoId) return; const id = photoId, controller = new AbortController(); if (photoRequest) photoRequest.abort(); photoRequest = controller; photoDelete.disabled = true; try { await photoApi({action: 'delete', id: id}, controller.signal); if (!photoAvailable()) return; photoList = photoList.filter(function (item) { return item.id !== id; }); photoRev = null; renderPhotos(); syncViewerList(); if (!photoViewer.hidden) renderPhotoViewer(); } catch (error) { if (error.name !== 'AbortError') photoStatus.textContent = "Couldn't delete this photo."; } finally { photoDelete.disabled = false; if (photoRequest === controller) photoRequest = null; } });
  // T454: both sources use the shared selector animation and positioning.
  const photoSource = document.querySelector('#photos-source'), photoCamera = document.querySelector('#photos-camera'), photoAdd = document.querySelector('#photos-add');
  function closePhotoSource() { closePhotoMorph(photoAdd, photoSource); }
  photoAdd.addEventListener('click', function () {
    if (!matchMedia('(pointer: coarse)').matches) { photoInput.click(); return; }
    if (photoSource.classList.contains('is-open')) { closePhotoSource(); return; }
    photoSource.classList.add('is-photo-morph'); openPhotoMorph(photoAdd, photoSource, 280, true); document.querySelector('#photos-take').focus({preventScroll:true});
  });
  document.querySelector('#photos-take').addEventListener('click', function () { closePhotoSource(); photoCamera.click(); });
  document.querySelector('#photos-library').addEventListener('click', function () { closePhotoSource(); photoInput.click(); });
  document.addEventListener('pointerdown', function (event) { if (!photoAdd.contains(event.target) && !photoSource.contains(event.target)) closePhotoSource(); });
  document.addEventListener('keydown', function (event) { if (photoSource.classList.contains('is-open') && (event.key === 'Escape' || event.key === 'Tab')) { closePhotoSource(); if (event.key === 'Escape') { event.preventDefault(); photoAdd.focus(); } } });
  window.addEventListener('resize', closePhotoSource);
  // T456: local previews and an accessible circular upload indicator.
  const uploadStatus = document.querySelector('#photos-upload-status'), uploadStatusButton = uploadStatus.querySelector('button');
  let uploadTotal = 0, uploadDone = 0, uploadTimer = null;
  function updateUploadStatus() {
    if (!uploadTotal) return;
    clearTimeout(uploadTimer); const pending = photoQueue.filter(function (item) { return item.token === photoToken; });
    const errors = pending.filter(function (item) { return item.state === 'error'; }).length;
    uploadStatus.hidden = false; uploadStatus.classList.remove('is-fading');
    if (pending.some(function (item) { return item.state !== 'error'; })) uploadStatusButton.textContent = 'Uploading ' + Math.min(uploadDone + 1, uploadTotal) + ' of ' + uploadTotal + '\u2026';
    else if (errors) uploadStatusButton.textContent = errors + (errors === 1 ? " photo couldn't be uploaded" : " photos couldn't be uploaded");
    else { uploadStatusButton.textContent = uploadDone + (uploadDone === 1 ? ' photo added' : ' photos added'); uploadTotal = 0; uploadDone = 0; uploadTimer = setTimeout(function () { uploadStatus.classList.add('is-fading'); uploadTimer = setTimeout(function () { uploadStatus.hidden = true; }, 300); }, 4000); }
  }
  uploadStatusButton.addEventListener('click', function () { if (activePhotoGroup && activePhotoGroup !== 'mine') selectPhotoGroup('mine', true); else if (!activePhotoGroup) document.querySelector('#photos-mine-section').scrollIntoView({block:'start'}); });
  function photoProgress(item, value) { value = Math.max(0, Math.min(100, Math.round(value))); uploadStatus.style.setProperty('--upload-progress', ((uploadDone + value / 100) / Math.max(1, uploadTotal) * 100) + '%'); item.ring.style.strokeDashoffset = String(100 - value); item.percent.textContent = value + '%'; }
  function removePhotoQueueItem(item) { const i = photoQueue.indexOf(item); if (i !== -1) photoQueue.splice(i, 1); URL.revokeObjectURL(item.url); item.element.remove(); }
  [photoInput, photoCamera].forEach(function (input) { input.addEventListener('change', function () {
    // T474: copy the picked files into memory before clearing the input; Chrome on Android drops gallery files once input.value is reset.
    const tooMany = input.files.length > 20, picked = Array.prototype.slice.call(input.files, 0, 20); if (!picked.length) return;
    Promise.all(picked.map(function (file) { return file.arrayBuffer().then(function (bytes) { return new File([bytes], file.name, {type: file.type, lastModified: file.lastModified}); }, function () { return file; }); })).then(function (files) {
    if (!photoQueue.length) { uploadTotal = 0; uploadDone = 0; } uploadTotal += files.length;
    files.forEach(function (file) {
      const element = document.createElement('div'), img = document.createElement('img'), overlay = document.createElement('button'), url = URL.createObjectURL(file);
      element.className = 'photos-upload'; img.src = url; img.alt = 'Photo waiting to upload'; overlay.type = 'button'; overlay.className = 'photos-upload-overlay'; overlay.disabled = true;
      overlay.innerHTML = '<span class="photos-upload-indicator"><svg viewBox="0 0 40 40" aria-hidden="true"><circle class="photos-ring-track" cx="20" cy="20" r="16" pathLength="100"/><circle class="photos-ring" cx="20" cy="20" r="16" pathLength="100"/></svg><span class="photos-upload-icon" aria-hidden="true"></span></span><span class="photos-upload-percent">0%</span><span class="photos-upload-message"></span>';
      const item = {file: file, element: element, overlay: overlay, ring: overlay.querySelector('.photos-ring'), percent: overlay.querySelector('.photos-upload-percent'), message: overlay.querySelector('.photos-upload-message'), url: url, state: 'queued', token: photoToken};
      overlay.addEventListener('click', function () { if (item.invalid) { removePhotoQueueItem(item); uploadTotal--; if (!uploadTotal) uploadStatus.hidden = true; else updateUploadStatus(); renderPhotos(); } else { item.state = 'queued'; updateUploadStatus(); item.element.classList.remove('is-error'); item.overlay.disabled = true; photoProgress(item, 0); processPhotos(); } });
      element.append(img, overlay); photoQueue.push(item);
    }); input.value = ''; selectPhotoGroup('mine', true); updateUploadStatus(); if (tooMany) { const note = 'You can add up to 20 photos at a time.'; photoStatus.textContent = note; setTimeout(function () { if (photoStatus.textContent === note) photoStatus.textContent = ''; }, 6000); } processPhotos();
    });
  }); });
  // T464: inspect JPEG headers and collect metadata segments without decoding pixels.
  async function photoDimensions(file) {
    const bytes = new DataView(await file.slice(0, Math.min(file.size, 256 * 1024)).arrayBuffer());
    if (bytes.byteLength < 4 || bytes.getUint16(0) !== 0xffd8) return null;
    let offset = 2, orientation = 1, width = 0, height = 0, ranges = [], complete = false, takenAt = null;
    while (offset + 4 <= bytes.byteLength && bytes.getUint8(offset) === 0xff) {
      const marker = bytes.getUint8(offset + 1); if (marker === 0xda || marker === 0xd9) { complete = true; break; }
      const length = bytes.getUint16(offset + 2); if (length < 2 || offset + 2 + length > bytes.byteLength) break;
      if (marker === 0xe1 || marker === 0xed || marker === 0xfe) ranges.push([offset, offset + 2 + length]);
      if (marker === 0xe1 && length >= 16 && bytes.getUint32(offset + 4) === 0x45786966) {
        const t = offset + 10, little = bytes.getUint16(t) === 0x4949;
        try {
          const end = offset + 2 + length;
          function entries(dir) { if (dir < t || dir + 2 > end) return []; const n = Math.min(bytes.getUint16(dir, little), 512), out = []; for (let i = 0; i < n; i++) { const e = dir + 2 + i * 12; if (e + 12 > end) break; out.push(e); } return out; }
          function ascii(e) { const n = bytes.getUint32(e + 4, little); if (!n || n > 64) return ''; const p = n <= 4 ? e + 8 : t + bytes.getUint32(e + 8, little); if (p < t || p + n > end) return ''; let value = ''; for (let i = 0; i < n && bytes.getUint8(p + i); i++) value += String.fromCharCode(bytes.getUint8(p + i)); return value; }
          const root = t + bytes.getUint32(t + 4, little), pointer = entries(root).find(function (e) { return bytes.getUint16(e, little) === 0x8769; });
          const exif = pointer ? entries(t + bytes.getUint32(pointer + 8, little)) : [];
          const dateEntry = exif.find(function (e) { return bytes.getUint16(e, little) === 0x9003; });
          const zoneEntry = exif.find(function (e) { return bytes.getUint16(e, little) === 0x9011; });
          const match = dateEntry && /^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)$/.exec(ascii(dateEntry));
          if (match) {
            const iso = match[1] + '-' + match[2] + '-' + match[3] + 'T' + match[4] + ':' + match[5] + ':' + match[6];
            const zone = zoneEntry && ascii(zoneEntry); let time;
            if (zone && /^[+-](?:0\d|1[0-4]):[0-5]\d$/.test(zone)) time = Date.parse(iso + zone);
            else { const naive = Date.parse(iso + 'Z'); const fmt = new Intl.DateTimeFormat('en-US', {timeZone:'America/New_York', year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', second:'2-digit', hourCycle:'h23'}); let guess = naive + 5 * 3600000; for (let i = 0; i < 2; i++) { const parts = Object.fromEntries(fmt.formatToParts(new Date(guess)).map(function (p) { return [p.type,p.value]; })); const local = Date.UTC(+parts.year,+parts.month-1,+parts.day,+parts.hour,+parts.minute,+parts.second); guess += naive - local; } time = guess; }
            if (Number.isFinite(time)) takenAt = new Date(time).toISOString().replace('.000Z','Z');
          }
        } catch (error) { /* Ignore malformed EXIF metadata. */ }
        if (bytes.getUint16(t + 2, little) === 42) { const dir = t + bytes.getUint32(t + 4, little);
          if (dir + 2 <= offset + 2 + length) for (let i = 0, n = bytes.getUint16(dir, little); i < n; i++) { const e = dir + 2 + i * 12; if (e + 12 > offset + 2 + length) break; if (bytes.getUint16(e, little) === 0x0112) { orientation = bytes.getUint16(e + 8, little); break; } }
        }
      }
      if ((marker >= 0xc0 && marker <= 0xc3) || (marker >= 0xc5 && marker <= 0xc7) || (marker >= 0xc9 && marker <= 0xcb) || (marker >= 0xcd && marker <= 0xcf)) { height = bytes.getUint16(offset + 5); width = bytes.getUint16(offset + 7); }
      offset += 2 + length;
    }
    if (!width || !height) return null; return {width: orientation >= 5 && orientation <= 8 ? height : width, height: orientation >= 5 && orientation <= 8 ? width : height, orientation: orientation, ranges: ranges, complete: complete, takenAt: takenAt};
  }
  function photoSize(width, height, limit) { const scale = Math.min(1, limit / Math.max(width, height)); return {width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale))}; }
  async function decodePhoto(item, dimensions) {
    if (dimensions && typeof createImageBitmap === 'function') { const size = photoSize(dimensions.width, dimensions.height, 4096);
      try { const bitmap = await createImageBitmap(item.file, {imageOrientation: 'from-image', resizeWidth: size.width, resizeHeight: size.height, resizeQuality: 'high'}); if (bitmap.width === size.width && bitmap.height === size.height) return bitmap; bitmap.close(); } catch (error) { /* Use the browser image decoder instead. */ }
    }
    const image = new Image(); image.src = item.url;
    if (image.decode) await image.decode(); else await new Promise(function (resolve, reject) { image.onload = resolve; image.onerror = reject; });
    if (!image.naturalWidth || !image.naturalHeight) throw new Error('Invalid image'); return image;
  }
  function photoJpeg(image, limit, quality, maxBytes) {
    const size = photoSize(image.width || image.naturalWidth, image.height || image.naturalHeight, limit), canvas = document.createElement('canvas'); canvas.width = size.width; canvas.height = size.height; canvas.getContext('2d').drawImage(image, 0, 0, size.width, size.height);
    // T471: free the canvas right away; iOS Safari caps total canvas memory and toBlob then returns null.
    function done(fn, value) { canvas.width = canvas.height = 0; fn(value); }
    return new Promise(function (resolve, reject) { function encode(q) { canvas.toBlob(function (blob) { if (!blob) return done(reject, new Error('Encoding failed')); if (blob.size > maxBytes && q > .05) return encode(Math.max(.05, Math.round((q - .03) * 100) / 100)); if (blob.size > maxBytes) return done(reject, new Error('Image too large')); done(resolve, blob); }, 'image/jpeg', q); } encode(quality); });
  }
  function uploadPhoto(item, full, thumb, display) { return new Promise(function (resolve, reject) {
    const form = new FormData(), xhr = new XMLHttpRequest(); form.append('action', 'upload'); form.append('token', item.token); form.append('name', item.file.name); if (item.takenAt) form.append('takenAt', item.takenAt); form.append('full', full, 'photo.jpg'); form.append('thumb', thumb, 'thumb.jpg'); form.append('display', display, 'display.jpg'); photoUpload = xhr; xhr.open('POST', 'photos.php');
    xhr.upload.onprogress = function (event) { if (event.lengthComputable) photoProgress(item, event.loaded / event.total * 100); };
    xhr.onload = function () { photoUpload = null; if (xhr.status >= 200 && xhr.status < 300) resolve(); else { const error = new Error('Upload failed'); error.status = xhr.status; error.limit = xhr.status === 429; try { error.closed = JSON.parse(xhr.responseText).reason === 'closed'; } catch (ignored) {} error.retryable = xhr.status >= 500; reject(error); } };
    xhr.onerror = function () { photoUpload = null; const error = new Error('Network failed'); error.status = 0; error.retryable = true; reject(error); };
    xhr.onabort = function () { photoUpload = null; const error = new Error('Aborted'); error.name = 'AbortError'; reject(error); }; xhr.send(form);
  }); }
  async function processPhotos() {
    if (!photoAvailable() || photoProcessing) return; const item = photoQueue.find(function (entry) { return entry.state === 'queued' && entry.token === photoToken; }); if (!item) return;
    photoProcessing = true; item.state = 'processing'; photoProgress(item, 0); let stage = 'decode';
    try { const dimensions = await photoDimensions(item.file).catch(function () { return null; });
      item.takenAt = dimensions && dimensions.takenAt;
      const lossless = dimensions && dimensions.complete && dimensions.orientation === 1 && Math.max(dimensions.width, dimensions.height) <= 4096 && item.file.size <= 8 * 1024 * 1024;
      console.warn('T464 ' + (lossless ? 'lossless' : 'reencode'));
      const image = await decodePhoto(item, dimensions); let full, thumb, display; try { stage = 'encode';
        if (lossless) { // T471: copy the bytes into memory; WebKit truncates FormData uploads built from File slices.
          const bytes = new Uint8Array(await item.file.arrayBuffer()), parts = []; let start = 0; dimensions.ranges.forEach(function (range) { parts.push(bytes.subarray(start, range[0])); start = range[1]; }); parts.push(bytes.subarray(start)); full = new Blob(parts, {type: 'image/jpeg'}); }
        else full = await photoJpeg(image, 4096, .95, 8 * 1024 * 1024);
        thumb = await photoJpeg(image, 640, .82, 300 * 1024); display = await photoJpeg(image, 2048, .85, 1024 * 1024); } finally { if (image.close) image.close(); }
      if (!photoAvailable() || item.token !== photoToken) { item.state = 'queued'; return; } stage = 'upload';
      try { await uploadPhoto(item, full, thumb, display); } catch (error) { if (!error.retryable) throw error; console.warn('T456 upload', error.status, error); await new Promise(function (resolve) { setTimeout(resolve, 2000); }); if (!photoAvailable() || item.token !== photoToken) { item.state = 'queued'; return; } photoProgress(item, 0); await uploadPhoto(item, full, thumb, display); }
      photoProgress(item, 100); uploadDone++; removePhotoQueueItem(item); updateUploadStatus(); photoRev = null; renderPhotos(); refreshPhotos();
    } catch (error) { if (error.name === 'AbortError') item.state = 'queued'; else { console.warn('T456 ' + stage, error.status == null ? 'n/a' : error.status, error); item.state = 'error'; item.invalid = stage !== 'upload' || error.closed; if (error.closed) { document.querySelector('#photos-add').hidden = true; document.querySelector('#photos-closed').hidden = false; closePhotoSource(); } item.element.classList.add('is-error'); item.overlay.disabled = false; item.overlay.querySelector('.photos-upload-icon').innerHTML = item.invalid ? '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6L6 18"/></svg>' : '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M20 7v5h-5M20 12a8 8 0 1 0-2.3 5.7"/></svg>'; item.message.textContent = error.closed ? "Photo uploads are closed." : item.invalid ? "This photo can't be uploaded." : error.limit ? "You've reached the photo limit for now." : "Couldn't upload. Tap to retry."; item.overlay.setAttribute('aria-label', item.invalid ? 'Remove photo' : item.message.textContent); } }
    finally { photoProcessing = false; updateUploadStatus(); if (photoAvailable()) processPhotos(); }
  }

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
      document.querySelector('#venue-note').hidden = false;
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

  // Saved passes reuse their checked data when the preview opens.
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
    return passList.map(function (item, i) { return 'Pass ' + (i + 1) + ': ' + item.name; }).concat(registrationClosed ? [] : ['Register someone else']);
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
  // Quiet mode lets the opening animation reveal the pass.
  function paintPass(index, saved, quiet) {
    passIndex = index;
    showSuccess(preparePass(null, passList[index].token, saved), quiet);
    updateOtherTickets();
  }
  // Check every saved pass while the intro plays (at most 10): the label counts only live passes,
  // Reuse the result when opening, without delaying explicit video playback.
  function checkPasses() {
    const stored = storedPasses();
    return (navigator.onLine && !document.hidden ? checkCoverAccess() : Promise.all(stored.map(function (item) { return fetchPass(item.token).catch(function () { return null; }); }))).then(function (results) {
      results.forEach(function (data, i) { if (data && stored[i]) passData.set(stored[i].token, data); });
      const live = stored.filter(function (item, i) { return results[i]; });
      if (!opened) updateEnvelopeLabel(stored.length);
      return live;
    });
  }
  let passesChecked = storedPasses().length || photoAccessKey ? checkPasses() : Promise.resolve([]);
  async function openPasses() {
    if (opened || passRequest) return;
    startFilm(true);
    passRequest = 1;
    passList = await passesChecked;
    const saved = await passAt(0);
    passRequest = 0;
    // "Open invitation" may have been chosen while the passes were loading.
    if (opened) return;
    if (!saved) { passList = []; updateEnvelopeLabel(0); openInvitation(false); return; }
    syncRegistration();
    passMode = true;
    card = back;
    useCards(passDeck(), passLabels());
    paintPass(0, saved, true);
    openInvitation(false);
  }
  let passSwitch = 0;
  // Positions 0..n-1 repaint the one pass card; position n slides to the "+" card like any deck move.
  function goToPass(index, focus, duration) {
    index = Math.max(0, Math.min(passList.length - (registrationClosed ? 1 : 0), index));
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
    closeGuestEditor(false);
    closeCoverOptions(false, true);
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
    if (dots.length !== navCount()) renderDots(passLabels());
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
    syncRegistration();
    useCards(invitationDeck(), invitationLabels());
    invitationCards.forEach(function (element) { element.classList.add('glow-ready'); });
    goTo(index, true);
  }
  // T192: "View my passes" beside "Find my pass" switches the open deck to pass mode.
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
    if (findMode && animation) animation.set(back, { x: 0 });
    findMode = false;
    syncRegistration();
    passMode = true;
    card = back;
    useCards(passDeck(), passLabels());
    paintPass(start, saved);
    updateControls(0);
    [back, addCard].forEach(function (element) { element.classList.add('glow-ready'); });
    focusTarget(0).focus({ preventScroll: true });
  }
  document.querySelector('#saved-passes-link').addEventListener('click', function () { showMyPasses(); });
  // The lookup uses the same open layout and keeps its dedicated RSVP view.
  function openFind() {
    // T397: lookup is also reachable from the closing card of an open pass deck.
    if (!opened) openInvitation(true);
    closeCoverOptions(false, true);
    passMode = false;
    ++passSwitch;
    card = back;
    activeToken = null;
    invalidatePassImage();
    if (animation) animation.set(back, { clearProps: 'opacity' });
    history.replaceState(null, '', location.pathname + location.search);
    showFindTickets();
    findMode = true;
    useCards([back], []);
    deck.setAttribute('aria-label', 'Find my pass');
    back.classList.add('glow-ready');
    updateStackHeight();
    document.querySelector('#find-ticket-title').focus({ preventScroll: true });
    if (filmStacked.matches) main.scrollIntoView({ block: 'start', behavior: 'instant' });
  }

  // T195/T199: on the first card of any view (invitation, "My passes" or the lookup) the left arrow
  // returns to the centered, muted video preview.
  function closeToEnvelope() {
    if (!opened) return;
    closeCalendars.forEach(function (close) { close(); });
    closeSelects.forEach(function (close) { close(); });
    function restore() {
      hideFilm();
      if (findMode && animation) animation.set(back, { x: 0 });
      findMode = false;
      passMode = false;
      ++passSwitch;
      card = front;
      content.hidden = true;
      showRsvp();
      history.replaceState(null, '', location.pathname + location.search);
      syncRegistration();
      useCards(invitationDeck(), invitationLabels());
      // Clear the preview overlay fade before restoring its controls.
      if (animation) {
        animation.set(content, { clearProps: 'opacity' });
        animation.set(scene, { clearProps: 'all' });
        animation.set(deckNav, { clearProps: 'opacity' });
      }
      scene.inert = false;
      main.hidden = true;
      window.scrollTo({ top: 0, behavior: filmStacked.matches && !reduced.matches ? 'smooth' : 'instant' });
      allCards.forEach(function (element) { element.classList.remove('glow-ready'); });
      document.querySelector('.holiday-footer').hidden = false;
      scene.hidden = false;
      opened = false;
      updateStackHeight();
      videoOpen.disabled = false;
      // Registration or lookup may have changed the saved-pass label.
      updateEnvelopeLabel(storedPasses().length);
      passesChecked = storedPasses().length ? checkPasses() : Promise.resolve([]);
      if (animation) animation.fromTo(scene, { opacity: 0 }, { opacity: 1, duration: reduced.matches ? 0 : .3, ease: 'power1.out', clearProps: 'opacity' });
      videoOpen.focus({ preventScroll: true });
    }
    if (animation && !reduced.matches) animation.to(content, { opacity: 0, duration: .25, ease: 'power2.in', onComplete: restore });
    else restore();
  }
  const photoAccess = document.querySelector('#photo-access');
  const photoAccessForm = document.querySelector('#photo-access-form');
  const photoAccessStatus = document.querySelector('#photo-access-status');
  const photoAccessInput = document.querySelector('#photo-access-contact');
  let photoAccessInert = [], photoAccessOverflow = '', photoAccessRequest = null, photoAccessGeneration = 0;
  function closePhotoAccess(success) {
    if (photoAccess.hidden) return;
    ++photoAccessGeneration;
    if (photoAccessRequest) photoAccessRequest.abort();
    photoAccessActive = false;
    photoAccessInert.forEach(function (entry) { entry[0].inert = introRegions.includes(entry[0]) && introRevealed ? false : entry[1]; });
    photoAccessInert = [];
    document.documentElement.style.overflow = photoAccessOverflow;
    if (success) {
      photoAccess.classList.add('is-closing');
      setTimeout(function () { if (photoAccess.classList.contains('is-closing')) { photoAccess.hidden = true; photoAccess.classList.remove('is-closing'); } }, reduced.matches ? 0 : 350);
    } else { photoAccess.hidden = true; videoOpen.focus({ preventScroll: true }); }
  }
  function openPhotoAccess() {
    if (!photoAccess.hidden) return;
    ++photoAccessGeneration;
    photoAccessActive = true;
    photoAccess.classList.remove('is-closing'); photoAccess.hidden = false;
    photoAccessStatus.textContent = ''; photoAccessInput.value = ''; photoAccessInput.removeAttribute('aria-invalid'); photoAccessInput.removeAttribute('aria-describedby');
    photoAccessInert = Array.from(document.body.children).filter(function (element) { return element !== photoAccess; }).map(function (element) { const previous = element.inert; element.inert = true; return [element, previous]; });
    photoAccessOverflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    document.querySelector('#photo-access-title').focus({ preventScroll: true });
    const placeholderGrid = photoAccess.querySelector('.photo-access-grid');
    placeholderGrid.replaceChildren();
    photoAccess.querySelector('.photo-access-hero').style.backgroundImage = '';
    for (let i = 0; i < 40; i++) placeholderGrid.appendChild(document.createElement('div'));
    fetch('photo-access.php', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'backdrop' }), cache: 'no-store' }).then(function (response) { return response.ok ? response.json() : null; }).then(function (result) {
      if (photoAccess.hidden || !result || !Array.isArray(result.photos)) return;
      const photos = result.photos.filter(function (item) { return item && typeof item.src === 'string' && /^data:image\/jpeg;base64,[a-z0-9+/=]+$/i.test(item.src); });
      const hero = photoAccess.querySelector('.photo-access-hero'), grid = photoAccess.querySelector('.photo-access-grid');
      hero.style.backgroundImage = photos.length ? 'url("' + photos[0].src + '")' : '';
      grid.replaceChildren();
      for (let i = 0; i < 40; i++) { const tile = document.createElement('div'); if (photos.length) tile.style.backgroundImage = 'url("' + photos[i % photos.length].src + '")'; grid.appendChild(tile); }
    }).catch(function () {});
  }
  document.querySelector('#photo-access-close').addEventListener('click', function () { closePhotoAccess(false); });
  document.addEventListener('keydown', function (event) {
    if (!photoAccessActive) return;
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closePhotoAccess(false); return; }
    if (event.key !== 'Tab') return;
    const focusable = Array.from(photoAccess.querySelectorAll('button:not([disabled]), input:not([disabled]), a[href]'));
    if (!focusable.length) { event.preventDefault(); return; }
    const first = focusable[0], last = focusable[focusable.length - 1];
    if (event.shiftKey && (document.activeElement === first || !focusable.includes(document.activeElement))) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && (document.activeElement === last || !focusable.includes(document.activeElement))) { event.preventDefault(); first.focus(); }
  });
  function photoAccessError(message) {
    photoAccessStatus.textContent = message;
    photoAccessInput.setAttribute('aria-invalid', 'true');
    photoAccessInput.setAttribute('aria-describedby', 'photo-access-status');
  }
  photoAccessInput.addEventListener('input', function () {
    photoAccessStatus.textContent = '';
    photoAccessInput.removeAttribute('aria-invalid');
    photoAccessInput.removeAttribute('aria-describedby');
  });
  photoAccessForm.addEventListener('submit', async function (event) {
    event.preventDefault();
    if (photoAccessRequest) return;
    const value = photoAccessInput.value.trim();
    const valid = value.includes('@') ? /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) : /^[0-9]{7,20}$/.test(value.replace(/[\p{Z}\s\p{Pd}().+]/gu, ''));
    if (!valid) { photoAccessError('Please enter a valid email or phone.'); photoAccessInput.focus(); return; }
    const generation = photoAccessGeneration, button = photoAccessForm.querySelector('[type="submit"]'), caption = button.querySelector('.btn-caption');
    const controller = new AbortController(); photoAccessRequest = controller;
    button.disabled = true; caption.textContent = 'Checking...'; photoAccessStatus.textContent = '';
    const timeout = setTimeout(function () { controller.abort(); }, 20000);
    try {
      const response = await fetch('photo-access.php', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ contact: value }), signal: controller.signal, cache: 'no-store' });
      if (generation !== photoAccessGeneration) return;
      if (response.ok) {
        const result = await response.json();
        if (generation !== photoAccessGeneration) return;
        if (!result.ok || typeof result.key !== 'string' || !/^[a-f0-9]{32}$/.test(result.key)) throw new Error('Invalid photo access');
        storePhotoAccess(result.key);
        setCoverPhotoAccess(result.key, Boolean(result.upload));
        closePhotoAccess(true); showPhotos(true);
      } else photoAccessError(response.status === 404 ? "We couldn't find a confirmed guest with that email or phone. Try the one you used to register." : response.status === 429 ? 'Too many attempts. Please try again in 15 minutes.' : response.status === 422 ? 'Please enter a valid email or phone.' : 'Something went wrong. Please try again.');
    } catch (error) { if (generation === photoAccessGeneration) photoAccessError('Something went wrong. Please try again.'); }
    finally { clearTimeout(timeout); if (photoAccessRequest === controller) photoAccessRequest = null; button.disabled = false; caption.textContent = 'See the photos'; }
  });
  function loadEventPhotosLink() {
    const match = /^#event-photos(?:=([a-f0-9]{32}))?$/i.exec(location.hash);
    if (!match) return;
    const linkKey = match[1] ? match[1].toLowerCase() : null;
    history.replaceState(history.state, '', location.pathname + location.search);
    if (!navigator.onLine && !linkKey) return;
    async function check() {
      if (document.hidden) { document.addEventListener('visibilitychange', visible); return; }
      const results = await checkCoverAccess();
      const passAccess = results.some(function (data) { return data && data.photos === true && !data.offline; });
      if (linkKey && !passAccess && navigator.onLine) {
        try {
          const response = await fetch('photo-access.php', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: linkKey }), cache: 'no-store' });
          if (response.ok) {
            const result = await response.json();
            if (result.ok) {
              const laterResults = coverCheck ? await coverCheck : [];
              if (!laterResults.some(function (data) { return data && data.photos === true && !data.offline; })) {
                storePhotoAccess(linkKey); setCoverPhotoAccess(linkKey, Boolean(result.upload));
              }
            }
          }
        } catch (error) {}
      }
      if (coverPhotoToken) { closePhotoAccess(true); showPhotos(true); } else openPhotoAccess();
    }
    function visible() { if (!document.hidden) { document.removeEventListener('visibilitychange', visible); check(); } }
    check();
  }
  window.addEventListener('hashchange', loadEventPhotosLink);
  loadEventPhotosLink();
  document.querySelector('#register-someone').addEventListener('click', function () { leavePassMode(invitationCards.indexOf(back)); });
  document.querySelector('#view-invitation').addEventListener('click', openFind);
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
        if (response.status === 403 && json && json.reason === 'closed') {
          status.textContent = 'Registration is now closed.';
          return;
        }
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
      // DEMO: show the immediately approved simulated pass on first registration.
      const saved = await fetchPass(token, controller.signal);
      const success = preparePass(data, token, saved);
      // T428 (T187): a fresh registration offers Wallet only after confirmed approval.
      if (!RSVP_SIMULATE) fetchPass(token).then(function (saved) {
        if (activeToken === token && saved.status === 'Approved' && saved.wallet === true && !appleMobile && !saved.offline) { document.querySelector('#wallet-action').hidden = false; updateStackHeight(); }
      }).catch(function () {});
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
