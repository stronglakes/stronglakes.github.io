// T445: a bounded two-slide display with live updates for the venue.
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const slides = Array.from(document.querySelectorAll('.slide'));
  const sessionKey = 'holiday-wall-session';
  let role = null, paused = window.matchMedia('(prefers-reduced-motion: reduce)').matches, controlsTimer = null;
  let session = null, photos = [], revision = null, current = null, active = 0;
  let pending = [], timer = null, pollTimer = null, loading = false, polling = false, started = false, wake = null, generation = 0, preload = null;
  try { session = sessionStorage.getItem(sessionKey); role = sessionStorage.getItem(sessionKey + '-role'); } catch (error) {}
  const qr = qrcode(0, 'M'); qr.addData(location.origin + '/project-details-subin-holiday.html'); qr.make();
  document.querySelectorAll('.qr').forEach(element => { element.innerHTML = qr.createSvgTag({ cellSize: 5, margin: 20, scalable: true, alt: 'QR code to the Holiday Party invitation' }); });
  function save(value, userRole) { session = value; role = value ? userRole : null; try { if (value) { sessionStorage.setItem(sessionKey, value); sessionStorage.setItem(sessionKey + '-role', role); } else { sessionStorage.removeItem(sessionKey); sessionStorage.removeItem(sessionKey + '-role'); } } catch (error) {} }
  function showReady(ready) { $('login').hidden = ready; $('ready').hidden = !ready; $('wall').hidden = true; }
  async function request(url, body) {
    const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), cache: 'no-store' });
    let data = {}; try { data = await response.json(); } catch (error) {}
    return { response, data };
  }
  $('login-form').addEventListener('submit', async function (event) {
    event.preventDefault(); $('message').textContent = '';
    const button = this.querySelector('button'); button.disabled = true;
    try {
      const result = await request('../invitation/door.php', { action: 'login', pin: $('pin').value });
      $('pin').value = '';
      if (!result.response.ok || !['door', 'admin'].includes(result.data.role)) {
        if (result.data.session) request('../invitation/door.php', { action: 'logout', session: result.data.session }).catch(() => {});
        $('message').textContent = 'Enter a door or admin PIN to start the photo wall.'; return;
      }
      save(result.data.session, result.data.role); showReady(true);
    } catch (error) { $('message').textContent = 'Could not connect. Please try again.'; }
    finally { button.disabled = false; }
  });
  $('lock').addEventListener('click', function () {
    const old = session; save(null); showReady(false);
    if (old) request('../invitation/door.php', { action: 'logout', session: old }).catch(() => {});
  });
  async function keepAwake() {
    if (!started || document.hidden || !navigator.wakeLock || wake) return;
    try { const lock = await navigator.wakeLock.request('screen'); if (!started) { await lock.release(); return; } wake = lock; lock.addEventListener('release', () => { if (wake === lock) wake = null; }); } catch (error) {}
  }
  $('start').addEventListener('click', function () {
    started = true; $('ready').hidden = true; $('wall').hidden = false;
    // DEMO: start without fullscreen or wake lock.
    $('wall-controls').hidden = false; setPaused(paused); refresh();
    timer = setInterval(() => { if (!paused) advance(); }, 4000); pollTimer = setInterval(refresh, 10000);
  });
  function stop() {
    started = false; paused = false; $('toggle-pause').textContent = 'Pause'; clearTimeout(controlsTimer); $('wall-controls').hidden = true; generation++; clearInterval(timer); clearInterval(pollTimer); timer = pollTimer = null;
    if (wake) { wake.release().catch(() => {}); wake = null; }
    save(null); photos = []; pending = []; current = null; revision = null; preload = null;
    slides.forEach(slide => { slide.classList.remove('active'); slide.querySelectorAll('img').forEach(img => img.removeAttribute('src')); });
    $('empty').hidden = false; showReady(false);
    $('message').textContent = 'Session expired. Enter your PIN again.';
  }
  async function refresh() {
    if (!started || document.hidden || polling) return;
    polling = true; const epoch = generation;
    try {
      const result = await request('../invitation/photos.php', { action: 'list', session: session, rev: revision });
      if (epoch !== generation || !started) return;
      if ([401, 403, 404].includes(result.response.status)) { stop(); return; }
      if (!result.response.ok || !result.data.ok || result.data.same) return;
      const oldIds = new Set(photos.map(photo => photo.id));
      const next = Array.isArray(result.data.photos) ? result.data.photos.filter(photo => photo.official === true && !photo.hidden) : [];
      const newIds = next.filter(photo => !oldIds.has(photo.id)).map(photo => photo.id);
      const validIds = new Set(next.map(photo => photo.id));
      pending = newIds.concat(pending.filter(id => validIds.has(id) && !newIds.includes(id)));
      photos = next; revision = result.data.rev;
      if (!photos.length) {
        generation++; current = null; preload = null; $('empty').hidden = false;
        slides.forEach(slide => { slide.classList.remove('active'); slide.querySelectorAll('img').forEach(img => img.removeAttribute('src')); });
      } else if (!current) { advance(); } else { prepare(); }
    } catch (error) { /* Retry on the next poll. */ }
    finally { polling = false; }
  }
  function nextPhoto() {
    while (pending.length && !photos.some(photo => photo.id === pending[0])) pending.shift();
    if (pending.length) return photos.find(photo => photo.id === pending[0]);
    const index = photos.findIndex(photo => photo.id === current);
    return photos[(index + 1) % photos.length];
  }
  function prepare() {
    if (!photos.length) { preload = null; return; }
    const photo = nextPhoto(), url = photo.ai || photo.display || photo.full;
    if (preload && preload.id === photo.id && preload.url === url) return;
    const image = new Image(); image.src = url;
    preload = { id: photo.id, url: url, image: image };
  }
  async function advance() {
    if (!started || !photos.length || loading) return;
    prepare(); const candidate = preload, epoch = generation; loading = true;
    try {
      if (!candidate.image.complete) await new Promise((resolve, reject) => { candidate.image.onload = resolve; candidate.image.onerror = reject; });
      if (!candidate.image.naturalWidth) throw new Error('Image unavailable');
      if (epoch !== generation || !started || !photos.some(photo => photo.id === candidate.id && (photo.ai || photo.display || photo.full) === candidate.url)) return;
      const photo = photos.find(item => item.id === candidate.id);
      if (pending[0] === photo.id) pending.shift();
      const next = current === null ? active : 1 - active, slide = slides[next];
      slide.querySelector('.photo').src = candidate.url; slide.querySelector('.photo').alt = 'Event photo by ' + photo.by;
      slide.querySelector('.backdrop').src = candidate.url;
      slide.classList.add('active'); if (next !== active) slides[active].classList.remove('active');
      active = next; current = photo.id; $('empty').hidden = true;
      preload = null; prepare();
    } catch (error) { if (pending[0] === candidate.id) pending.shift(); preload = null; }
    finally { loading = false; if (started && current && photos.length && !photos.some(photo => photo.id === current)) advance(); }
  }
  // T455: controls disappear after inactivity.
  function showControls() {
    if (!started) return;
    $('wall-controls').hidden = false; clearTimeout(controlsTimer);
    // DEMO: controls remain visible.
  }
  function setPaused(value) { paused = value; $('toggle-pause').textContent = paused ? 'Play' : 'Pause'; }
  ['mousemove', 'touchstart', 'keydown'].forEach(type => document.addEventListener(type, showControls));
  $('toggle-pause').addEventListener('click', () => setPaused(!paused));
  document.addEventListener('keydown', function (event) {
    if (!started) return;
    if (event.code === 'Space') { event.preventDefault(); setPaused(!paused); }
  });
  document.addEventListener('visibilitychange', function () { if (!document.hidden && started) { refresh(); } });
  // DEMO: start with a read-only wall session.
  save('holiday-demo-wall', 'door');
  window.addEventListener('holiday-demo:pause', () => setPaused(true));
  window.addEventListener('holiday-demo:play', () => setPaused(false));
  $('start').click();
}());
