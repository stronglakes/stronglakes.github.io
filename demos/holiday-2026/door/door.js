// T140: door check-in. Staff unlock with the PIN, scan a pass QR (or type its number) and admit approved guests once.
(function () {
  'use strict';
  // DEMO: use the simulated backend.
  const API = '../door.php';
  const KEY = 'holiday-door-session', ROLE_KEY = 'holiday-door-role';
  let sessionRole = 'door';
  function isAdmin() { return sessionRole === 'admin'; }
  function tabOrder() { return isAdmin() ? ['list', 'scan'] : ['scan', 'list']; }
  const $ = function (id) { return document.getElementById(id); };
  // T398: add the admin column here without changing the shared door markup.
  const hostHeading = document.createElement('th');
  hostHeading.textContent = 'Host';
  hostHeading.scope = 'col';
  hostHeading.dataset.admin = '';
  hostHeading.hidden = true;
  document.querySelector('.guest-table thead th:nth-child(4)').after(hostHeading);
  const views = { login: $('door-login'), scan: $('door-scan'), list: $('door-list'), whatsapp: $('door-whatsapp'), result: $('door-result') };
  const timeFormat = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' });
  let session = null, stream = null, scanTimer = null, busy = false, currentToken = null;
  let activeTab = 'scan', guests = [], visibleGuests = [], listRequest = 0, cameraRequest = 0;
  let selected = new Set(), deleting = false, deleteTokens = [];
  let currentPass = null;
  const deleteUi = StaffUI.menu($('delete-dialog'), { width: 260, place: 'beside', locked: function () { return deleting; } });
  const PAGE_SIZE = 50;
  let shownLimit = PAGE_SIZE, renderedCount = 0;
  const rowObserver = 'IntersectionObserver' in window ? new IntersectionObserver(function (entries) {
    if (entries.some(function (entry) { return entry.isIntersecting; }) && !views.list.hidden) showMoreGuests();
  }, { rootMargin: '200px' }) : null;
  function resetGuestRows() { shownLimit = PAGE_SIZE; renderGuests(); }
  function updatePagination() {
    $('guest-showing').textContent = 'Showing ' + renderedCount + ' of ' + visibleGuests.length;
    $('guest-more').hidden = !!rowObserver || renderedCount >= visibleGuests.length;
    if (rowObserver) {
      rowObserver.disconnect();
      if (renderedCount < visibleGuests.length && !views.list.hidden) rowObserver.observe($('guest-sentinel'));
    }
  }
  function showMoreGuests() {
    shownLimit += PAGE_SIZE;
    appendGuestRows();
  }
  $('guest-more').addEventListener('click', showMoreGuests);

  const linkToken = /^#t=([a-f0-9]{32})$/i.exec(location.hash);
  let pendingCode = linkToken ? 'HP26:' + linkToken[1] : null;
  if (linkToken) history.replaceState(history.state, '', location.pathname + location.search);
  $('door-guest-notice').hidden = !linkToken;

  try { session = localStorage.getItem(KEY); sessionRole = localStorage.getItem(ROLE_KEY) === 'admin' ? 'admin' : 'door'; } catch (error) {}

  function displayRole(role) {
    return String(role || '').replace(/^Other: /, '');
  }

  // T390 review: display local registration times and the client's US phone format.
  const registeredFormat = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  function registeredTime(value) {
    if (!value) return '';
    const date = new Date(value);
    return isNaN(date) ? value : registeredFormat.format(date);
  }
  function displayPhone(value) {
    const original = String(value || '');
    let digits = original.replace(/\D/g, '');
    if (digits.length === 11 && digits[0] === '1') digits = digits.slice(1);
    return digits.length === 10 ? '(' + digits.slice(0, 3) + ') ' + digits.slice(3, 6) + '-' + digits.slice(6) : original;
  }

  // T393: export event timestamps in New York, independently of the device zone.
  const exportDateFormat = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York', month: '2-digit', day: '2-digit', year: 'numeric',
    hour: 'numeric', minute: '2-digit', hour12: true
  });
  function exportDate(value) {
    if (!value) return '';
    const date = new Date(value);
    if (isNaN(date)) return '';
    const parts = {};
    exportDateFormat.formatToParts(date).forEach(function (part) { parts[part.type] = part.value; });
    return parts.month + '/' + parts.day + '/' + parts.year + ' ' + parts.hour + ':' + parts.minute + ' ' + parts.dayPeriod;
  }

  function saveSession(value, role) {
    session = value;
    sessionRole = value && role === 'admin' ? 'admin' : 'door';
    try { value ? localStorage.setItem(ROLE_KEY, sessionRole) : localStorage.removeItem(ROLE_KEY); } catch (error) {}
    try { value ? localStorage.setItem(KEY, value) : localStorage.removeItem(KEY); } catch (error) {}
  }

  function show(name) {
    Object.keys(views).forEach(function (key) { views[key].hidden = key !== name; });
    const locked = name === 'login';
    document.querySelector('.door-header').classList.toggle('ui-login-header', locked);
    $('door-title').classList.toggle('ui-title', !locked);
    $('door-auth').hidden = locked; $('door-eyebrow').hidden = !locked; $('door-subtitle').hidden = locked;
    $('door-login-title').hidden = name !== 'login';
    $('door-active-title').hidden = name === 'login';
    $('door-lock').hidden = name === 'login';
    $('door-role').hidden = name === 'login';
    $('door-role').textContent = isAdmin() ? 'Admin' : 'Door';
    $('door-tabs').hidden = name === 'login';
    tabOrder().forEach(function (key) { $('door-tabs').append($('tab-' + key)); });
    document.querySelector('.door').classList.toggle('has-session', name !== 'login');
    document.querySelector('.door').classList.toggle('is-admin', isAdmin());
    document.body.classList.toggle('showing-whatsapp', name === 'whatsapp');
    showWaNext();
    if (name === 'login') {
      listRequest++;
      waRequest++; waGuests = []; waPending.clear(); waBusy.clear();
      guests = []; selected.clear(); shownLimit = PAGE_SIZE; renderGuests();
      deleteUi.close(false);
    }
    if (name === 'scan') startCamera(); else stopCamera();
  }

  // T202: persist only the fields needed at the door; never store emails.
  const CACHE_KEY = 'holiday-door-cache', QUEUE_KEY = 'holiday-door-queue';
  let offline = !navigator.onLine, syncing = false, syncIssue = '';
  const connection = document.createElement('p');
  connection.id = 'door-connection';
  connection.className = 'ui-message';
  connection.setAttribute('role', 'status');
  document.querySelector('.door-header').append(connection);

  // T547: keep the native selects as the existing filter state and events.
  function installFilter(id, defaultValue) {
    const select = $(id), container = select.parentNode;
    const button = document.createElement('button'), menu = document.createElement('div');
    const active = document.createElement('span'), clear = document.createElement('button');
    button.type = 'button'; button.id = id + '-filter'; button.className = 'ui-glass ui-icon-button';
    button.setAttribute('aria-label', 'Filter'); button.setAttribute('aria-haspopup', 'menu');
    button.setAttribute('aria-expanded', 'false');
    button.innerHTML = '<svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 6h18M6 12h12M9 18h6"/></svg>';
    menu.className = 'ui-menu'; menu.setAttribute('role', 'menu');
    menu.id = id + '-menu'; button.setAttribute('aria-controls', menu.id);
    menu.inert = true; menu.setAttribute('aria-hidden', 'true');
    active.className = 'ui-active-filter'; clear.type = 'button'; clear.setAttribute('aria-label', 'Clear filter'); clear.textContent = '×';
    const label = document.createElement('span'); active.append(label, clear);
    const icons = {
      all: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
      Pending: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
      Approved: '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
      Declined: '<circle cx="12" cy="12" r="9"/><path d="m9 9 6 6m0-6-6 6"/>',
      checked: '<path d="M10 4H4v16h6M13 8l4 4-4 4M7 12h10"/>',
      pending: '<path d="m3 11 18-8-7 18-3-7-8-3Zm8 3L21 3"/>',
      sent: '<path d="m2 12 4 4 7-8m-3 8 3 0 9-9"/>'
    };
    Array.from(select.options).forEach(function (option) {
      const item = document.createElement('button'); item.type = 'button'; item.className = 'ui-menu-item'; item.setAttribute('role', 'menuitemradio');
      item.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + icons[option.value] + '</svg><span></span>';
      item.lastChild.textContent = option.textContent;
      item.addEventListener('click', function () { select.value = option.value; select.dispatchEvent(new Event('change', { bubbles: true })); select.dispatchEvent(new Event('input', { bubbles: true })); ui.close(true); });
      menu.append(item);
    });
    function sync() {
      label.textContent = select.selectedOptions[0].textContent; active.hidden = select.value === defaultValue; button.classList.toggle('is-active', !active.hidden);
      Array.from(menu.children).forEach(function (item, index) { item.setAttribute('aria-checked', String(select.options[index].value === select.value)); });
    }
    const ui = StaffUI.menu(menu, { width: 230, place: 'over', initialFocus: function () { return menu.querySelector('[aria-checked="true"]'); } });
    button.addEventListener('click', function () { if (ui.isOpen()) ui.close(true); else ui.open(button); });
    clear.addEventListener('click', function () { select.value = defaultValue; select.dispatchEvent(new Event('change', { bubbles: true })); select.dispatchEvent(new Event('input', { bubbles: true })); button.focus(); });
    select.addEventListener('change', sync); select.addEventListener('input', sync);
    select.hidden = true; container.insertBefore(button, select.nextSibling); container.insertBefore(active, button.nextSibling); document.body.append(menu); sync();
    return sync;
  }
  const syncGuestFilter = installFilter('guest-status', 'all');
  installFilter('wa-filter', 'pending');
  const waFloat = document.createElement('div'); waFloat.className = 'ui-float-dock';
  $('wa-next').before(waFloat); waFloat.append($('wa-next'));
  const waNextLabel = document.createElement('span'); waNextLabel.id = 'wa-next-label';
  $('wa-next').replaceChildren(waNextLabel, $('wa-next-detail'));
  const waHeading = document.createElement('div'); waHeading.className = 'ui-section-head';
  $('whatsapp-title').before(waHeading); waHeading.append($('whatsapp-title'), $('wa-progress'));
  const showWaNext = StaffUI.hideOnScroll($('wa-next'), function () { return views.whatsapp.hidden; });

  function readRows(key) {
    try { const rows = JSON.parse(localStorage.getItem(key)); return Array.isArray(rows) ? rows : []; }
    catch (error) { return []; }
  }
  function writeRows(key, rows) { localStorage.setItem(key, JSON.stringify(rows)); }
  function connectionStatus() {
    const count = readRows(QUEUE_KEY).length;
    connection.textContent = (offline ? 'Offline · ' : '') + (offline || count ? count + ' to sync' : '') + (syncIssue ? ' · ' + syncIssue : '');
    connection.hidden = !connection.textContent;
    $('result-edit').disabled = offline;
    $('result-edit').title = offline ? 'Available online only' : '';
    $('result-add-guest').disabled = offline;
    $('result-add-guest').title = offline ? 'Available online only' : '';
  }
  function cacheGuests(rows) {
    const clean = rows.map(function (row) {
      return { token: row.token, name: row.name, guestName: row.guestName, role: row.role,
        status: row.status, checkedInAt: row.checkedInAt, passNo: row.passNo };
    });
    try { writeRows(CACHE_KEY, clean); } catch (error) {}
  }
  function savedGuests() {
    const queue = readRows(QUEUE_KEY);
    return readRows(CACHE_KEY).map(function (row) {
      const pending = queue.find(function (item) { return item.token === row.token; });
      return pending ? Object.assign({}, row, { checkedInAt: pending.at }) : row;
    });
  }
  function offlineCall(body) {
    if (!session || body.session !== session) throw new Error('No session');
    const rows = savedGuests();
    if (body.action === 'list') return { status: 200, json: { guests: rows }, offline: true };
    if (body.action === 'lookup') {
      const code = body.code.toUpperCase();
      const matches = rows.filter(function (row) {
        return code === 'HP26:' + row.token.toUpperCase() || code.replace(/^HP26-/, '') === row.passNo.replace(/^HP26-/i, '').toUpperCase();
      });
      return { status: matches.length === 1 ? 200 : matches.length ? 409 : 404,
        json: matches.length === 1 ? matches[0] : { reason: matches.length ? 'ambiguous' : 'missing' }, offline: true };
    }
    if (body.action === 'checkin') {
      const pass = rows.find(function (row) { return row.token === body.token; });
      if (!pass) return { status: 404, json: {}, offline: true };
      if (pass.checkedInAt) return { status: 409, json: { reason: 'used', checkedInAt: pass.checkedInAt }, offline: true };
      if (pass.status !== 'Approved') return { status: 409, json: { reason: 'status' }, offline: true };
      const queue = readRows(QUEUE_KEY), at = new Date().toISOString();
      queue.push({ token: body.token, at: at });
      // A storage failure must never be presented as a successful admission.
      writeRows(QUEUE_KEY, queue);
      connectionStatus();
      return { status: 200, json: { checkedInAt: at }, offline: true };
    }
    throw new Error('This action needs a connection');
  }
  async function request(body, keepalive) {
    const response = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), keepalive: !!keepalive });
    let json = {};
    try { json = await response.json(); } catch (error) {}
    return { status: response.status, json: json };
  }
  async function call(body) {
    let result;
    try { result = await request(body); }
    catch (error) {
      offline = true;
      if (session) { guests = savedGuests(); renderGuests(); $('list-message').textContent = 'Offline · from the saved list'; }
      connectionStatus(); return offlineCall(body);
    }
    offline = false;
    if (result.status === 200 && body.action === 'list') cacheGuests(result.json.guests || []);
    if (result.status === 200 && body.action === 'lookup') {
      const rows = readRows(CACHE_KEY).filter(function (row) { return row.token !== result.json.token; });
      rows.push(result.json); cacheGuests(rows);
    }
    if ((result.status === 200 || (result.status === 409 && result.json.reason === 'used')) && body.action === 'checkin') {
      const rows = readRows(CACHE_KEY);
      rows.forEach(function (row) { if (row.token === body.token) row.checkedInAt = result.json.checkedInAt; });
      cacheGuests(rows);
    }
    connectionStatus();
    if (result.status === 200 && body.action !== 'logout') void syncQueue();
    return result;
  }
  async function syncQueue() {
    if (syncing || !session || offline) return;
    syncing = true;
    syncIssue = '';
    const auth = session;
    try {
      for (const entry of readRows(QUEUE_KEY)) {
        if (auth !== session) break;
        const result = await request({ action: 'checkin', session: auth, token: entry.token });
        if (auth !== session) break;
        if (handleAuth(result.status)) break;
        if (result.status === 200 || (result.status === 409 && result.json.reason === 'used')) {
          const rows = readRows(CACHE_KEY);
          rows.forEach(function (row) { if (row.token === entry.token) row.checkedInAt = result.json.checkedInAt; });
          cacheGuests(rows);
          writeRows(QUEUE_KEY, readRows(QUEUE_KEY).filter(function (item) { return item.token !== entry.token; }));
        } else {
          // Keep rejected entries visible for staff review; never silently lose an admission.
          syncIssue = 'Could not sync an admission. Check the list.';
          break;
        }
      }
    } catch (error) { offline = true; }
    finally { syncing = false; connectionStatus(); }
  }
  window.addEventListener('offline', function () { offline = true; if (session) { guests = savedGuests(); renderGuests(); $('list-message').textContent = 'Offline · from the saved list'; } connectionStatus(); renderWhatsApp(); });
  window.addEventListener('online', function () { offline = false; connectionStatus(); if (!views.whatsapp.hidden) void refreshWhatsApp(); void syncQueue().then(function () { if (session) void refreshGuests(); }); });
  // DEMO: no service worker.
  connectionStatus();

  // Login.
  $('login-form').addEventListener('submit', async function (event) {
    event.preventDefault();
    const message = $('login-message');
    const pin = $('door-pin').value.trim();
    if (!pin) { message.textContent = 'Enter the PIN.'; return; }
    message.textContent = 'Checking…';
    try {
      const result = await call({ action: 'login', pin: pin });
      if (result.status === 200 && result.json.session) {
        saveSession(result.json.session, result.json.role);
        void refreshGuests();
        void syncQueue();
        $('door-pin').value = '';
        message.textContent = '';
        if (pendingCode) lookup(pendingCode); else switchTab(tabOrder()[0]);
      } else if (result.status === 429) message.textContent = 'Too many attempts. Wait 15 minutes.';
      else if (result.status === 401) message.textContent = 'Wrong PIN.';
      else message.textContent = 'Check-in is not available. Use the list.';
    } catch (error) {
      message.textContent = 'No connection. Use the list.';
    }
  });

  $('door-lock').addEventListener('click', function () {
    if (session) call({ action: 'logout', session: session }).catch(function () {});
    saveSession(null);
    pendingCode = null;
    show('login');
    $('login-title').focus();
  });

  // DEMO: camera access is disabled.
  function startCamera() {}
  function stopCamera() {}

  // Normalize both printed legacy passes and links opened by a native camera.
  function scannedCode(value) {
    const code = value.trim();
    if (/^HP26:[a-f0-9]{32}$/i.test(code)) return code;
    try {
      const url = new URL(code);
      const token = /^#t=([a-f0-9]{32})$/i.exec(url.hash);
      if (/^https?:$/.test(url.protocol) && url.pathname === '/holiday/door/' && !url.search && token) {
        return 'HP26:' + token[1];
      }
    } catch (error) {}
    return null;
  }

  $('manual-form').addEventListener('submit', function (event) {
    event.preventDefault();
    const code = $('manual-code').value.trim();
    if (!/^(HP26-)?[a-f0-9]{6}$/i.test(code)) { $('camera-message').textContent = 'Pass numbers look like HP26-A1B2C3.'; return; }
    lookup(code);
  });

  // Result.
  let photosLinkTimer = null, photosLinkGeneration = 0;
  function render(kind, icon, title, pass, meta) {
    ++photosLinkGeneration;
    clearTimeout(photosLinkTimer);
    $('result-photos-link').textContent = 'Copy photos link';
    $('result-photos-link').hidden = !isAdmin() || !pass || !pass.photosKey;
    $('result-photos-url').hidden = true;
    $('result-photos-url').value = '';
    currentPass = pass || null;
    $('result-edit').hidden = !isAdmin() || !pass;
    $('result-add-guest').hidden = !isAdmin() || !pass || !!pass.guestName;
    $('result-edit-message').textContent = '';
    const box = views.result;
    box.className = 'door-result ui-card' + (kind ? ' is-' + kind : '');
    $('result-icon').textContent = icon;
    $('result-title').textContent = title;
    $('result-name').textContent = pass ? pass.name : '';
    const guest = $('result-guest');
    guest.hidden = !(pass && pass.guestName);
    guest.textContent = pass && pass.guestName ? '+ 1 guest: ' + pass.guestName : '';
    $('result-meta').textContent = meta || (pass ? [displayRole(pass.role), pass.passNo].filter(Boolean).join(' · ') : '');
    $('result-admit').hidden = true;
    show('result');
    $('result-title').focus();
    if (navigator.vibrate) navigator.vibrate(kind === 'ok' ? 60 : [80, 60, 80]);
  }

  $('result-photos-link').addEventListener('click', async function () {
    if (!isAdmin() || !currentPass || !/^[a-f0-9]{32}$/i.test(currentPass.photosKey || '')) return;
    const generation = photosLinkGeneration;
    const url = location.origin + '/HolidayParty2026/#' + currentPass.photosKey;
    const field = $('result-photos-url');
    let copied = false;
    try { if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(url); copied = true; } } catch (error) {}
    if (generation !== photosLinkGeneration) return;
    if (!copied) {
      field.hidden = false; field.value = url; field.select();
      try { copied = document.execCommand('copy'); } catch (error) {}
    }
    if (copied) {
      field.hidden = true;
      $('result-edit-message').textContent = 'Photos link copied. Send it only to this guest.';
      $('result-photos-link').textContent = 'Link copied';
      clearTimeout(photosLinkTimer);
      photosLinkTimer = setTimeout(function () { $('result-photos-link').textContent = 'Copy photos link'; }, 2000);
    } else { field.hidden = false; field.value = url; field.focus(); field.select(); }
  });

  function checkedTime(value) {
    const date = new Date(value);
    return isNaN(date) ? '' : timeFormat.format(date);
  }

  function handleAuth(status) {
    if (status !== 401) return false;
    saveSession(null);
    show('login');
    $('login-message').textContent = 'Session expired. Enter the PIN again.';
    return true;
  }

  async function lookup(code) {
    if (busy) return;
    busy = true;
    stopCamera();
    try {
      const result = await call({ action: 'lookup', session: session, code: code });
      if (result.status === 401) pendingCode = code;
      if (handleAuth(result.status)) return;
      pendingCode = null;
      const pass = result.json;
      if (result.status === 200) {
        currentToken = pass.token;
        if (pass.checkedInAt) render('bad', '!', 'Already checked in at ' + checkedTime(pass.checkedInAt), pass);
        else if (pass.status === 'Approved') {
          render('ok', '✓', 'Confirmed', pass);
          $('result-admit').hidden = false;
          $('result-admit').disabled = false;
        } else if (pass.status === 'Pending') render('warn', '?', 'Not confirmed yet. Check the list.', pass);
        else render('bad', '✕', 'Pass inactive.', pass);
      } else if (result.status === 409 && pass.reason === 'ambiguous') render('warn', '?', 'More than one pass matches. Scan the QR code or check the list.');
      else if (result.status === 404 || result.status === 422) render('bad', '✕', 'Pass not found.');
      else render('warn', '!', 'Check-in is not available. Use the list.');
      if (result.offline) $('result-meta').textContent += ' · Offline · from the saved list';
    } catch (error) {
      render('warn', '!', 'No connection. Use the list.');
    } finally {
      busy = false;
    }
  }

  $('result-admit').addEventListener('click', async function () {
    const button = this;
    button.disabled = true;
    try {
      const result = await call({ action: 'checkin', session: session, token: currentToken });
      if (handleAuth(result.status)) return;
      if (result.status === 200) {
        button.hidden = true;
        $('result-title').textContent = result.offline ? 'Checked in offline · waiting to sync' : 'Checked in · ' + checkedTime(result.json.checkedInAt);
        $('result-icon').textContent = '✓';
      } else if (result.status === 409 && result.json.reason === 'used') {
        render('bad', '!', 'Already checked in at ' + checkedTime(result.json.checkedInAt));
      } else if (result.status === 409) render('warn', '?', 'Not confirmed. Check the list.');
      else { button.disabled = false; $('result-meta').textContent = 'Could not check in. Try again or use the list.'; }
    } catch (error) {
      button.disabled = false;
      $('result-meta').textContent = 'Could not save admission. Try again or use the list.';
    }
  });

  $('result-next').addEventListener('click', function () {
    currentToken = null;
    $('manual-code').value = '';
    $('camera-message').textContent = 'Camera scanning is disabled in this demo. Enter a pass number.';
    // DEMO: refresh the list after returning from a pass.
    switchTab('list');
    $(activeTab === 'list' ? 'list-title' : 'scan-title').focus();
  });

  // Guest management uses the same authenticated session as scanning.
  function switchTab(name) {
    if (busy || deleting) return;
    activeTab = name;
    ['scan', 'list', 'whatsapp'].forEach(function (key) {
      $('tab-' + key).setAttribute('aria-selected', String(key === name));
      $('tab-' + key).tabIndex = key === name ? 0 : -1;
    });
    show(name);
    if (name === 'list') refreshGuests();
    if (name === 'whatsapp') refreshWhatsApp();
  }

  ['scan', 'list', 'whatsapp'].forEach(function (name) {
    $('tab-' + name).addEventListener('click', function () { switchTab(name); });
    $('tab-' + name).addEventListener('keydown', function (event) {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const order = tabOrder();
      const next = event.key === 'Home' ? order[0] : event.key === 'End' ? order[order.length - 1] : order[(order.indexOf(name) + (event.key === 'ArrowRight' ? 1 : order.length - 1)) % order.length];
      switchTab(next);
      $('tab-' + activeTab).focus();
    });
  });

  function normalized(value) {
    return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  }

  function updateSelection() {
    const deleteLabel = selected.size ? 'Delete ' + selected.size + ' selected' : 'Select guests to delete';
    $('guest-delete').setAttribute('aria-label', deleteLabel);
    $('guest-delete').title = deleteLabel;
    $('guest-delete').disabled = !isAdmin() || offline || !selected.size || deleting;
    const count = visibleGuests.filter(function (guest) { return selected.has(guest.token); }).length;
    $('guest-all').checked = visibleGuests.length > 0 && count === visibleGuests.length;
    $('guest-all').indeterminate = count > 0 && count < visibleGuests.length;
    $('guest-all').disabled = !isAdmin() || offline || !visibleGuests.length;
  }

  function renderGuests() {
    document.querySelectorAll('[data-admin]').forEach(function (node) { node.hidden = !isAdmin(); });
    document.querySelector('.door').classList.toggle('is-admin', isAdmin());
    document.querySelector('.guest-table').classList.toggle('is-admin', isAdmin());
    document.querySelector('.guest-table').classList.toggle('is-door', !isAdmin());
    $('guest-export').disabled = offline || !isAdmin();
    $('admin-offline').hidden = !isAdmin() || !offline;
    $('guest-search').placeholder = isAdmin() && !offline ? 'Name, email, host or pass number' : 'Name, guest or pass number';
    // T204: totals cover the full list, including each registration's +1.
    let arrived = 0, approved = 0;
    guests.forEach(function (guest) {
      const people = 1 + (guest.guestName ? 1 : 0);
      if (guest.status === 'Approved') approved += people;
      if (guest.checkedInAt != null) arrived += people;
    });
    $('guest-summary').textContent = 'Checked in: ' + arrived + ' of ' + approved + ' people';
    $('guest-summary').hidden = isAdmin();
    renderDashboard(arrived, approved);
    const search = normalized($('guest-search').value), status = $('guest-status').value;
    visibleGuests = guests.filter(function (guest) {
      const matches = normalized([guest.name, guest.guestName, isAdmin() && !offline ? guest.email : '', isAdmin() && !offline ? guest.host : '', guest.passNo].join(' ')).includes(search);
      return matches && (status === 'all' || (status === 'checked' ? guest.checkedInAt != null : guest.status === status && (isAdmin() || status !== 'Approved' || guest.checkedInAt == null)));
    });
    $('guest-count').textContent = visibleGuests.length + ' registrations · ' + visibleGuests.reduce(function (n, guest) { return n + 1 + (guest.guestName ? 1 : 0); }, 0) + ' people';
    $('guest-rows').replaceChildren();
    renderedCount = 0;
    appendGuestRows();
  }

  function appendGuestRows() {
    visibleGuests.slice(renderedCount, shownLimit).forEach(function (guest) {
      const row = document.createElement('tr');
      const checkCell = document.createElement('td'), checkbox = document.createElement('input');
      checkCell.hidden = !isAdmin();
      checkbox.disabled = offline;
      checkbox.type = 'checkbox'; checkbox.className = 'ui-check'; checkbox.checked = selected.has(guest.token);
      checkbox.setAttribute('aria-label', 'Select ' + guest.name);
      checkbox.addEventListener('change', function () {
        checkbox.checked ? selected.add(guest.token) : selected.delete(guest.token);
        updateSelection();
      });
      checkCell.append(checkbox); row.append(checkCell);
      const nameCell = document.createElement('td'), open = document.createElement('button');
      open.type = 'button'; open.className = 'guest-name'; open.textContent = guest.name;
      nameCell.append(open);
      if (guest.role) {
        const role = document.createElement('small'); role.textContent = displayRole(guest.role); nameCell.append(role);
      }
      const mobileDetails = document.createElement('div'); mobileDetails.className = 'guest-mobile-details';
      const addMobileDetail = function (text) { if (text) { const line = document.createElement('div'); line.textContent = text; mobileDetails.append(line); } };
      addMobileDetail([guest.role ? displayRole(guest.role) : '', guest.passNo].filter(Boolean).join(' · '));
      addMobileDetail(guest.guestName ? '+1 ' + guest.guestName : '');
      addMobileDetail(isAdmin() && !offline && guest.host ? 'Host ' + guest.host : '');
      addMobileDetail(isAdmin() && guest.checkedInAt ? 'Checked in ' + registeredTime(guest.checkedInAt) : '');
      addMobileDetail(isAdmin() && !offline && guest.createdAt ? 'Registered ' + registeredTime(guest.createdAt) : '');
      nameCell.append(mobileDetails);
      row.append(nameCell);
      const statusCell = document.createElement('td'), badge = document.createElement('span');
      badge.className = 'ui-badge is-' + (guest.checkedInAt != null || guest.status === 'Approved' ? 'ok' : guest.status === 'Pending' ? 'warn' : 'bad');
      badge.textContent = !isAdmin() && guest.checkedInAt != null ? 'Checked in · ' + checkedTime(guest.checkedInAt) : guest.status;
      statusCell.append(badge);
      row.append(statusCell);
      const guestCell = document.createElement('td'); guestCell.textContent = guest.guestName || '—'; guestCell.dataset.label = 'Guest (+1)'; row.append(guestCell);
      if (isAdmin()) {
        const hostCell = document.createElement('td');
        hostCell.textContent = !offline && guest.host ? guest.host : '—';
        hostCell.dataset.label = 'Host'; row.append(hostCell);
      }
      const passCell = document.createElement('td'); passCell.textContent = guest.passNo; passCell.dataset.label = 'Pass number'; row.append(passCell);
      if (isAdmin()) {
        ['createdAt', 'checkedInAt'].forEach(function (key, index) {
          const cell = document.createElement('td');
          const value = key === 'createdAt' && offline ? '' : registeredTime(guest[key]);
          cell.textContent = value || '—';
          cell.dataset.label = ['Registered', 'Checked in'][index]; row.append(cell);
        });
      }
      row.addEventListener('click', function (event) { if (!checkCell.contains(event.target)) lookup('HP26:' + guest.token); });
      $('guest-rows').append(row);
    });
    renderedCount = Math.min(shownLimit, visibleGuests.length);
    updatePagination();
    updateSelection();
  }

  // T392: dashboard totals always use the full list, including offline admissions.
  function renderDashboard(arrived, approved) {
    if (!isAdmin()) return;
    const totals = { all: { registrations: guests.length, people: 0 } };
    ['Approved', 'Pending', 'Declined'].forEach(function (status) { totals[status] = { registrations: 0, people: 0 }; });
    guests.forEach(function (guest) {
      const people = 1 + (guest.guestName ? 1 : 0);
      totals.all.people += people;
      if (totals[guest.status]) {
        totals[guest.status].registrations++;
        totals[guest.status].people += people;
      }
    });
    const percent = approved ? Math.min(100, Math.round(arrived / approved * 100)) : 0;
    function peopleWord(count) { return count === 1 ? 'person' : 'people'; }
    const approvedPeople = approved + ' approved ' + peopleWord(approved);
    $('guest-dashboard').querySelectorAll('[data-status]').forEach(function (card) {
      const status = card.dataset.status, total = totals[status];
      const label = card.querySelector('.guest-stat-label').textContent;
      card.setAttribute('aria-pressed', String($('guest-status').value === status));
      card.querySelector('.guest-stat-number').textContent = status === 'checked' ? arrived : total.registrations;
      card.querySelector('.guest-stat-detail').textContent = status === 'checked' ? 'of ' + approvedPeople : total.people + ' ' + peopleWord(total.people);
      card.setAttribute('aria-label', label + ': ' + (status === 'checked' ? arrived + ' of ' + approvedPeople + ', ' + percent + '%' : total.registrations + (total.registrations === 1 ? ' registration, ' : ' registrations, ') + total.people + ' ' + peopleWord(total.people)) + '. Show these guests');
    });
  }

  $('guest-dashboard').querySelectorAll('[data-status]').forEach(function (card) {
    card.addEventListener('click', function () {
      if (!isAdmin()) return;
      $('guest-status').value = card.dataset.status;
      resetGuestRows();
      syncGuestFilter();
      if (matchMedia('(max-width: 767.98px)').matches) {
        const dashboard = $('guest-dashboard');
        dashboard.scrollTo({ left: dashboard.scrollLeft + card.getBoundingClientRect().left - dashboard.getBoundingClientRect().left - (dashboard.clientWidth - card.offsetWidth) / 2, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      }
    });
  });

  async function refreshGuests(notice) {
    const request = ++listRequest, requestSession = session;
    $('guest-refresh').disabled = true;
    $('guest-refresh').classList.add('is-loading');
    $('list-message').textContent = 'Loading…';
    try {
      const result = await call({ action: 'list', session: session });
      if (request !== listRequest || requestSession !== session) return;
      if (handleAuth(result.status)) return;
      if (result.status !== 200 || !Array.isArray(result.json.guests)) throw new Error('list');
      guests = result.json.guests;
      selected = new Set(Array.from(selected).filter(function (token) { return guests.some(function (guest) { return guest.token === token; }); }));
      renderGuests();
      $('list-message').textContent = result.offline ? 'Offline · from the saved list' : notice || (guests.length ? '' : 'No registrations.');
    } catch (error) {
      if (request === listRequest) $('list-message').textContent = (notice ? notice + '. ' : '') + 'Could not load the list. Try Refresh.';
    } finally {
      if (request === listRequest) {
        $('guest-refresh').disabled = false;
        $('guest-refresh').classList.remove('is-loading');
      }
    }
  }

  $('guest-search').addEventListener('input', resetGuestRows);
  $('guest-status').addEventListener('change', resetGuestRows);
  $('guest-refresh').addEventListener('click', function () { refreshGuests(); });
  $('guest-export').addEventListener('click', function () {
    if (!isAdmin() || offline) return;
    const rows = [['CATEGORY', 'TITLE', 'FIRST', 'M.', 'LAST', 'EMAIL', 'PHONE', 'COMPANY', 'HOST', 'GUEST', 'GUEST M', 'GUEST LAST', 'COUNT', 'REGISTERED', 'RETURNING', 'CHECKED IN', 'CHECK-IN TIME']];
    visibleGuests.forEach(function (guest) {
      const plusOne = !!guest.guestName;
      rows.push([displayRole(guest.role), guest.title, guest.firstName, guest.middleInitial,
        guest.lastName, guest.email, displayPhone(guest.phone), guest.company, guest.host,
        plusOne ? guest.guestFirstName : '', plusOne ? guest.guestMiddleInitial : '', plusOne ? guest.guestLastName : '', plusOne ? 2 : 1,
        exportDate(guest.createdAt), guest.returning ? 'Yes' : 'No', guest.checkedInAt != null ? 'Yes' : 'No', exportDate(guest.checkedInAt)]);
    });
    const url = URL.createObjectURL(window.doorWorkbook(rows));
    const link = document.createElement('a'), today = new Date();
    const date = today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2, '0') + '-' + String(today.getDate()).padStart(2, '0');
    link.href = url;
    link.download = 'holiday-2026-guests-' + date + '.xlsx';
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  });

  // Only poll while staff can see the list; preserve filters and selection.
  setInterval(function () {
    if (session && !document.hidden && !views.list.hidden && !busy && !deleteUi.isOpen() && !deleting) void refreshGuests();
  }, 30000);
  $('guest-all').addEventListener('change', function () {
    const checked = this.checked;
    visibleGuests.forEach(function (guest) { checked ? selected.add(guest.token) : selected.delete(guest.token); });
    renderGuests();
  });
  $('guest-delete').addEventListener('click', function () {
    if (!isAdmin() || offline) return;
    if (selected.size > 200) { $('list-message').textContent = 'Select up to 200 registrations at a time.'; return; }
    deleteTokens = Array.from(selected);
    $('delete-description').textContent = "Delete " + deleteTokens.length + " guest(s)? This can't be undone. The Excel list won't change.";
    $('delete-message').textContent = '';
    if (deleteUi.isOpen()) deleteUi.close(true); else deleteUi.open($('guest-delete'));
  });
  $('delete-confirm').addEventListener('click', async function () {
    if (deleting || !isAdmin() || offline) return;
    deleting = true;
    $('delete-confirm').disabled = true;
    $('delete-message').textContent = 'Deleting…';
    try {
      const result = await call({ action: 'delete', session: session, tokens: deleteTokens });
      if (handleAuth(result.status)) return;
      if (result.status !== 200 || !result.json.ok) throw new Error('delete');
      cacheGuests(readRows(CACHE_KEY).filter(function (row) { return !deleteTokens.includes(row.token); }));
      deleteTokens.forEach(function (token) { selected.delete(token); });
      deleteUi.close(false);
      await refreshGuests(result.json.deleted + ' deleted');
      $('guest-refresh').focus({ preventScroll: true });
    } catch (error) {
      $('delete-message').textContent = 'Could not delete. Your selection is unchanged. Try again.';
    } finally {
      deleting = false;
      $('delete-confirm').disabled = false;
      updateSelection();
    }
  });

  // T448: the server validates each field and preserves the pass state.
  const renameDialog = $('rename-dialog');
  const renameFields = ['firstName', 'middleInitial', 'lastName', 'guestFirstName', 'guestMiddleInitial', 'guestLastName'];
  $('result-edit').addEventListener('click', function () {
    if (!isAdmin() || offline || !currentPass) return;
    renameFields.forEach(function (field) {
      $('rename-' + field).value = currentPass[field] || '';
      $('error-' + field).textContent = '';
      $('rename-' + field).removeAttribute('aria-invalid');
    });
    renameDialog.querySelectorAll('[data-guest]').forEach(function (node) { node.hidden = !currentPass.guestName; });
    $('rename-message').textContent = '';
    document.body.classList.add('dialog-open');
    renameDialog.showModal();
    $('rename-firstName').focus();
  });
  $('rename-cancel').addEventListener('click', function () { renameDialog.close(); });
  renameDialog.addEventListener('close', function () { document.body.classList.remove('dialog-open'); $('result-edit').focus(); });
  $('rename-form').addEventListener('submit', async function (event) {
    event.preventDefault();
    if (!isAdmin() || offline || !currentPass) return;
    const payload = { action: 'rename', session: session, token: currentPass.token };
    renameFields.forEach(function (field) { payload[field] = $('rename-' + field).value; $('error-' + field).textContent = ''; $('rename-' + field).removeAttribute('aria-invalid'); });
    $('rename-save').disabled = true;
    $('rename-message').textContent = 'Saving…';
    try {
      const result = await call(payload);
      if (handleAuth(result.status)) { renameDialog.close(); return; }
      if (result.status === 422 && result.json.errors) {
        Object.keys(result.json.errors).forEach(function (field) {
          if (renameFields.includes(field)) { $('error-' + field).textContent = result.json.errors[field]; $('rename-' + field).setAttribute('aria-invalid', 'true'); }
        });
        $('rename-message').textContent = 'Please check the highlighted fields.';
        return;
      }
      if (result.status !== 200 || !result.json.ok) throw new Error('rename');
      currentPass = result.json;
      guests = guests.map(function (guest) { return guest.token === currentPass.token ? currentPass : guest; });
      renderGuests();
      cacheGuests(guests);
      $('result-name').textContent = currentPass.name;
      $('result-guest').hidden = !currentPass.guestName;
      $('result-guest').textContent = currentPass.guestName ? '+ 1 guest: ' + currentPass.guestName : '';
      renameDialog.close();
      $('result-edit-message').textContent = "Name updated. Remember to update the Excel if it doesn't change on its own.";
    } catch (error) { $('rename-message').textContent = 'Could not update the name. Please try again.'; }
    finally { $('rename-save').disabled = false; }
  });

  const guestDialog = $('guest-dialog');
  const guestFields = ['guestFirstName', 'guestMiddleInitial', 'guestLastName'];
  $('result-add-guest').addEventListener('click', function () {
    if (!isAdmin() || offline || !currentPass || currentPass.guestName) return;
    guestFields.forEach(function (field) {
      $('guest-' + field).value = '';
      $('guest-error-' + field).textContent = '';
      $('guest-' + field).removeAttribute('aria-invalid');
    });
    $('guest-message').textContent = '';
    document.body.classList.add('dialog-open');
    guestDialog.showModal();
    $('guest-guestFirstName').focus();
  });
  $('guest-cancel').addEventListener('click', function () { guestDialog.close(); });
  guestDialog.addEventListener('close', function () {
    document.body.classList.remove('dialog-open');
    ($('result-add-guest').hidden ? $('result-edit') : $('result-add-guest')).focus();
  });
  $('guest-form').addEventListener('submit', async function (event) {
    event.preventDefault();
    if (!isAdmin() || offline || !currentPass) return;
    const payload = { action: 'addGuest', session: session, token: currentPass.token };
    guestFields.forEach(function (field) {
      payload[field] = $('guest-' + field).value;
      $('guest-error-' + field).textContent = '';
      $('guest-' + field).removeAttribute('aria-invalid');
    });
    $('guest-save').disabled = true;
    $('guest-message').textContent = 'Saving…';
    try {
      const result = await call(payload);
      if (handleAuth(result.status)) { guestDialog.close(); return; }
      if (result.status === 422 && result.json.errors) {
        Object.keys(result.json.errors).forEach(function (field) {
          if (guestFields.includes(field)) { $('guest-error-' + field).textContent = result.json.errors[field]; $('guest-' + field).setAttribute('aria-invalid', 'true'); }
        });
        $('guest-message').textContent = 'Please check the highlighted fields.';
        return;
      }
      if (result.status === 409) { $('guest-message').textContent = 'This guest already has a +1.'; return; }
      if (result.status !== 200 || !result.json.ok) throw new Error('addGuest');
      currentPass = result.json;
      guests = guests.map(function (guest) { return guest.token === currentPass.token ? currentPass : guest; });
      renderGuests();
      cacheGuests(guests);
      $('result-guest').hidden = false;
      $('result-guest').textContent = '+ 1 guest: ' + currentPass.guestName;
      $('result-add-guest').hidden = true;
      guestDialog.close();
      $('result-edit-message').textContent = "+1 guest added. Remember to update the Excel if it doesn't change on its own.";
    } catch (error) { $('guest-message').textContent = 'Could not add the guest. Please try again.'; }
    finally { $('guest-save').disabled = false; }
  });

  // WhatsApp opens a prefilled chat; the administrator sends the message there.
  // DEMO: messaging is unavailable.
  const waDefault = '';
  const waMessageKey = 'holiday-door-whatsapp-message';
  let waGuests = [], waRequest = 0, waLimit = 50;
  const waPending = new Map();
  const waBusy = new Set();
  try { $('wa-message').value = localStorage.getItem(waMessageKey) ?? waDefault; } catch (error) { $('wa-message').value = waDefault; }
  function waNumber(value) {
    const digits = String(value || '').replace(/\D/g, '');
    if (/^[2-9]\d{9}$/.test(digits)) return '1' + digits;
    if (/^1\d{10}$/.test(digits) || /^\d{12,15}$/.test(digits)) return digits;
    return '';
  }
  function waGroups() {
    const groups = new Map();
    waGuests.forEach(function (guest) {
      const number = waNumber(guest.phone), key = number || 'invalid:' + guest.token;
      if (!groups.has(key)) groups.set(key, { key: key, number: number, phone: guest.phone, guests: [] });
      groups.get(key).guests.push(guest);
    });
    return Array.from(groups.values()).map(function (group) {
      group.name = group.guests.map(function (guest) { return guest.name; }).join(', ');
      group.sentAt = group.guests.map(function (guest) { return guest.sentAt; }).find(Boolean) || null;
      return group;
    });
  }
  function waFiltered(groups) {
    const query = normalized($('wa-search').value.trim()), digits = query.replace(/\D/g, ''), filter = $('wa-filter').value;
    return groups.filter(function (group) {
      return (waPending.has(group.key) || filter === 'all' || (filter === 'sent' ? !!group.sentAt : !group.sentAt)) &&
        (!query || normalized(group.name).includes(query) || (digits && String(group.phone).replace(/\D/g, '').includes(digits)));
    });
  }
  function waButton(label, handler) {
    const button = document.createElement('button'); button.type = 'button'; button.className = 'ui-button is-secondary is-small'; button.textContent = label;
    button.disabled = offline; button.addEventListener('click', handler); return button;
  }
  function renderWhatsApp() {
    const groups = waGroups(), valid = groups.filter(function (group) { return group.number; });
    const filtered = waFiltered(groups), next = filtered.find(function (group) { return group.number && !group.sentAt && !waPending.has(group.key); });
    $('wa-status').textContent = offline ? 'Available online only' : '';
    $('wa-reset').hidden = $('wa-message').value === waDefault;
    $('wa-progress').textContent = valid.filter(function (group) { return group.sentAt; }).length + ' of ' + valid.length + ' sent';
    $('wa-next-label').textContent = valid.length && valid.every(function (group) { return group.sentAt; }) ? 'All messages sent' : 'Send next';
    $('wa-next').disabled = offline || !next || !$('wa-message').value.trim();
    $('wa-next-detail').textContent = next ? next.name + ' · ' + displayPhone(next.phone) : '';
    $('wa-next').onclick = next ? function () { waSend(next); } : null;
    const container = $('wa-rows'); container.replaceChildren();
    filtered.slice(0, waLimit).forEach(function (group) {
      const row = document.createElement('div'); row.className = 'wa-row';
      const main = document.createElement('div'); main.className = 'wa-row-main'; row.append(main);
      const info = document.createElement('div'); info.className = 'wa-row-info'; main.append(info);
      const name = document.createElement('strong'); name.textContent = group.name; info.append(name);
      const phone = document.createElement('p'); phone.textContent = displayPhone(group.phone); info.append(phone);
      if (!group.number) { const warning = document.createElement('p'); warning.className = 'wa-warning'; warning.textContent = 'Check number'; info.append(warning); }
      else if (waPending.has(group.key)) {
        const warning = document.createElement('p'); warning.setAttribute('role', 'status'); warning.textContent = waBusy.has(group.key) ? 'Saving…' : 'Could not save the mark.'; info.append(warning);
        if (!waBusy.has(group.key)) main.append(waButton('Retry', function () { void waMark(group, waPending.get(group.key)); }));
      } else {
        if (group.sentAt) { const sent = document.createElement('p'); sent.textContent = 'Sent · ' + registeredTime(group.sentAt); info.append(sent); }
        const send = waButton(group.sentAt ? 'Send again' : 'Send', function () { waSend(group); });
        const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); icon.setAttribute('viewBox', '0 0 256 256'); icon.setAttribute('aria-hidden', 'true'); icon.classList.add('wa-icon');
        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path'); path.setAttribute('fill', 'currentColor'); path.setAttribute('d', 'M187.3,159.06A36.09,36.09,0,0,1,152,188a84.09,84.09,0,0,1-84-84A36.09,36.09,0,0,1,96.94,68.7,12,12,0,0,1,110,75.1l11.48,23a12,12,0,0,1-.75,12l-8.52,12.78a44.56,44.56,0,0,0,20.91,20.91l12.78-8.52a12,12,0,0,1,12-.75l23,11.48A12,12,0,0,1,187.3,159.06ZM236,128A108,108,0,0,1,78.77,224.15L46.34,235A20,20,0,0,1,21,209.66l10.81-32.43A108,108,0,1,1,236,128Zm-24,0A84,84,0,1,0,55.27,170.06a12,12,0,0,1,1,9.81l-9.93,29.79,29.79-9.93a12.1,12.1,0,0,1,3.8-.62,12,12,0,0,1,6,1.62A84,84,0,0,0,212,128Z'); icon.append(path); send.prepend(icon);
        send.disabled = offline || !$('wa-message').value.trim();
        if (group.sentAt) {
          const actions = document.createElement('div'); actions.className = 'wa-actions'; actions.append(send, waButton('Mark as not sent', function () { void waMark(group, false); })); row.append(actions);
        } else main.append(send);
      }
      container.append(row);
    });
    $('wa-more').hidden = filtered.length <= waLimit;
  }
  async function refreshWhatsApp() {
    const requestId = ++waRequest, auth = session;
    if (offline) { renderWhatsApp(); return; }
    try {
      const result = await request({ action: 'whatsappList', session: auth });
      if (requestId !== waRequest || auth !== session) return;
      if (handleAuth(result.status)) return;
      if (result.status !== 200 || !Array.isArray(result.json.guests)) throw new Error('list');
      waGuests = result.json.guests; renderWhatsApp();
    } catch (error) { if (requestId === waRequest) $('wa-status').textContent = 'Could not load guests. Try again.'; }
  }
  function waSend(group) {
    if (offline || !$('wa-message').value.trim()) return;
    const opened = null; // DEMO: external messaging is disabled.
    if (!opened) { $('wa-status').textContent = 'Could not open WhatsApp. Please allow pop-ups and try again.'; return; }
    void waMark(group, true);
  }
  async function waMark(group, sent) {
    waRequest++;
    waPending.set(group.key, sent); waBusy.add(group.key); renderWhatsApp();
    const auth = session;
    try {
      const result = await request({ action: 'whatsappMark', session: auth, tokens: group.guests.map(function (guest) { return guest.token; }), sent: sent }, true);
      if (auth !== session) return;
      if (handleAuth(result.status)) return;
      if (result.status !== 200 || !result.json.ok) throw new Error('mark');
      group.guests.forEach(function (guest) {
        guest.sentAt = result.json.sentAt;
        const current = waGuests.find(function (item) { return item.token === guest.token; });
        if (current) current.sentAt = result.json.sentAt;
      });
      waPending.delete(group.key);
    } catch (error) {} finally {
      waRequest++;
      waBusy.delete(group.key);
      if (auth === session) { renderWhatsApp(); if (!waBusy.size) void refreshWhatsApp(); }
    }
  }
  $('wa-message').addEventListener('input', function () { try { localStorage.setItem(waMessageKey, this.value); } catch (error) {} renderWhatsApp(); });
  $('wa-reset').addEventListener('click', function () { $('wa-message').value = waDefault; try { localStorage.removeItem(waMessageKey); } catch (error) {} renderWhatsApp(); });
  ['wa-search', 'wa-filter'].forEach(function (id) { $(id).addEventListener('input', function () { waLimit = 50; renderWhatsApp(); }); });
  $('wa-more').addEventListener('click', function () { waLimit += 50; renderWhatsApp(); });

  document.addEventListener('visibilitychange', function () {
    if (document.hidden) stopCamera();
    else if (!views.scan.hidden) startCamera();
    if (!document.hidden && !views.whatsapp.hidden) { showWaNext(); void refreshWhatsApp(); }
  });

  if (session && pendingCode) lookup(pendingCode);
  else if (session) switchTab(tabOrder()[0]);
  else show('login');
  if (session) { if (pendingCode || activeTab !== 'list') void refreshGuests(); void syncQueue(); }
}());
