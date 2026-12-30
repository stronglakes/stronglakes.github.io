/* Shared offline backend for the Holiday 2026 demos. */
(function () {
  'use strict';

  const envelopeDemo = /\/envelope\//.test(location.pathname);
  const prefix = envelopeDemo ? 'holiday-demo:envelope:' : 'holiday-demo:';
  const belongs = function (key) { return key && key.startsWith(prefix) && (envelopeDemo || !key.startsWith('holiday-demo:envelope:')); };
  const storage = Storage.prototype;
  const native = { get: storage.getItem, set: storage.setItem, remove: storage.removeItem,
    key: storage.key, length: Object.getOwnPropertyDescriptor(storage, 'length').get };
  const scoped = function (key) { return prefix + String(key); };
  storage.getItem = function (key) { return native.get.call(this, scoped(key)); };
  storage.setItem = function (key, value) { return native.set.call(this, scoped(key), value); };
  storage.removeItem = function (key) { return native.remove.call(this, scoped(key)); };
  storage.key = function (index) {
    const keys = [];
    for (let i = 0; i < native.length.call(this); i++) {
      const key = native.key.call(this, i);
      if (belongs(key)) keys.push(key.slice(prefix.length));
    }
    return keys[index] === undefined ? null : keys[index];
  };
  storage.clear = function () {
    for (let i = native.length.call(this) - 1; i >= 0; i--) {
      const key = native.key.call(this, i);
      if (belongs(key)) native.remove.call(this, key);
    }
  };
  Object.defineProperty(storage, 'length', { configurable: true, enumerable: true, get: function () {
    let count = 0;
    for (let i = 0; i < native.length.call(this); i++) {
      const key = native.key.call(this, i);
      if (belongs(key)) count++;
    }
    return count;
  } });

  const stateKey = 'state';
  const passKey = 'holiday-2026-passes';
  const seedKey = 'seeded-pass';
  const stateVersion = 4;
  const guestTokens = [
    'a93f2c6b4871d0e5f392a4bc761ed809', '3bc814e7f5d9a2604e71c8b3a609fd52',
    'd7105a92e4c83b6f019ad753c2e648bf', '56e2c891af340d7b9e516c2a83fb704d',
    '8f41d3b620a7c95e4b6d0182f3e9ac75', 'c2b7e4d098f163a5b49e720d6a31fc58',
    '1d96af38c7e452b0f61a9d2e83b705c4', 'e48b07c2d916a35f82e4c709b6fd135a',
    '724cae19b3f860d52a7e491c06b8f35d', 'bf305d8a127e496c50f3a2b9d681ce74',
    '4423fe4aef17bf708ae7d9ed6670f315', 'cae467ac0bc2918a6a7789b096da5677', '1ed170908535ffa35fd5cc8669ccb65f', '7ec9bbe06dc7c119b2f6d1261e85d923', '97d679877057a1bfdb0c89915e03e588', '8f907c383a99c6926dddbd2491512bc0', '0db319ca8d44ed7d4590623a94ed6bcb', '8be0c8487de37840c82fd5ef0894faee', 'a7c9814cd29579eb1780ad8a0d864ab2', 'e88e5ee9a1e770ff1aa71fea40474e91', '57a2c2e404981b3047c33a5d527691ac', '28abdca7440a392b13f537e136648028', '737b620ab44426c97fc1a059d3162eae', '2d34b28c6a54ac7d72c494d291dc8fe3'
  ];
  const firstToken = guestTokens[0];
  const scriptURL = new URL(document.currentScript.src, location.href);
  const photoBase = new URL('photos/', scriptURL);
  const initialGuests = [
    ['Eleanor', 'Whitman', 'Judge', 'Approved', 'James', 'Whitman'],
    ['Oliver', 'Bennett', 'Attorney', 'Approved', '', ''],
    ['Amelia', 'Brooks', 'Friend', 'Approved', 'Henry', 'Brooks'],
    ['Noah', 'Carter', 'Judge', 'Approved', '', ''],
    ['Sophia', 'Davis', 'Attorney', 'Approved', 'Mia', 'Davis'],
    ['Lucas', 'Evans', 'Friend', 'Approved', '', ''],
    ['Grace', 'Foster', 'Other', 'Approved', '', ''],
    ['Benjamin', 'Gray', 'Attorney', 'Pending', '', ''],
    ['Charlotte', 'Hayes', 'Friend', 'Pending', 'Samuel', 'Hayes'],
    ['Daniel', 'Irving', 'Judge', 'Declined', '', ''],
    ['Victoria', 'Whitman', 'Attorney', 'Approved', 'Peter', 'Whitman'],
    ['Liam', 'Jones', 'Friend', 'Approved', '', ''], ['Isabella', 'Kelly', 'Judge', 'Approved', 'Ryan', 'Kelly'],
    ['Mason', 'Lane', 'Attorney', 'Approved', '', ''], ['Ava', 'Miller', 'Friend', 'Approved', 'Ethan', 'Miller'],
    ['Logan', 'Nelson', 'Other', 'Approved', '', ''], ['Harper', 'Owens', 'Attorney', 'Approved', '', ''],
    ['Elijah', 'Parker', 'Friend', 'Approved', 'Ella', 'Parker'], ['Abigail', 'Reed', 'Judge', 'Approved', '', ''],
    ['William', 'Scott', 'Friend', 'Approved', '', ''], ['Emily', 'Turner', 'Attorney', 'Pending', '', ''],
    ['Alexander', 'Vega', 'Friend', 'Pending', 'Nora', 'Vega'], ['Sofia', 'Wells', 'Other', 'Pending', '', ''],
    ['Jacob', 'Young', 'Judge', 'Declined', '', '']
  ].map(function (row, i) {
    return { token: guestTokens[i], firstName: row[0], lastName: row[1],
      middleInitial: '', email: row[0].toLowerCase() + '@example.com', phone: '212-555-01' + String(i).padStart(2, '0'),
      role: row[2], status: row[3], guestFirstName: row[4], guestMiddleInitial: '', guestLastName: row[5],
      checkedInAt: (i < 4 || i === 11 || i === 12) ? '2026-12-19T00:' + String(i * 2).padStart(2, '0') + ':00Z' : null,
      host: i % 2 ? 'Alex Example' : 'Morgan Example', company: i % 3 ? 'Example Company' : '', returning: i % 2 === 0,
      title: row[2] === 'Judge' ? 'Hon.' : '', createdAt: '2026-' + (i < 12 ? '11' : '12') + '-' + String(i % 12 + 1).padStart(2, '0') + 'T15:00:00Z' };
  });
  function initialState() { return { version: stateVersion, guests: initialGuests.map(function (g) { return Object.assign({}, g); }), photos: ['done','final','final','done','none','none','none','final','final'].map(function(status,i) { return { id: String(i+1).padStart(32,'0'), sample: ['exterior','party','venue','tower','bar','skyline','arrival','lobby','lights'][i], aiStatus: status, owner: i === 7 ? guestTokens[1] : i === 8 ? guestTokens[2] : null, hidden: false }; }), revision: 1 }; }
  function readState() {
    try { const value = JSON.parse(localStorage.getItem(stateKey)); if (value && value.version === stateVersion && Array.isArray(value.guests)) return value; } catch (error) {}
    // Discard passes and cached pass details associated with an obsolete state.
    localStorage.removeItem(passKey);
    localStorage.removeItem(seedKey);
    localStorage.removeItem('holiday-2026-pass-data');
    const value = initialState(); writeState(value); return value;
  }
  function writeState(value) { localStorage.setItem(stateKey, JSON.stringify(value)); }
  function reset() { localStorage.clear(); sessionStorage.clear(); }
  function fullName(first, middle, last) { return [first, middle ? middle.replace(/\.+$/, '') + '.' : '', last].filter(Boolean).join(' '); }
  function passData(guest) {
    return { ok: true, name: fullName(guest.firstName, guest.middleInitial, guest.lastName), lastName: guest.lastName,
      role: guest.role, guestName: fullName(guest.guestFirstName, guest.guestMiddleInitial, guest.guestLastName),
      status: guest.status, passNo: 'HP26-' + guest.token.slice(0, 6).toUpperCase(), photos: guest.status === 'Approved',
      photosUpload: false, checkedIn: !!guest.checkedInAt, canEditGuest: guest.status === 'Approved', wallet: false,
      bringsGuest: guest.guestFirstName ? 'Yes' : 'No', guestFirstName: guest.guestFirstName,
      guestMiddleInitial: guest.guestMiddleInitial, guestLastName: guest.guestLastName };
  }
  function email(value) { return String(value || '').trim().toLowerCase(); }
  function phone(value) { return String(value || '').replace(/\D/g, '').replace(/^1(?=\d{10}$)/, ''); }
  function validEmail(value) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value); }
  function response(status, body) { return { status: status, body: body }; }
  function getGuest(value) { return readState().guests.find(function (guest) { return guest.token === value; }); }
  function prefill(data) {
    if (!validEmail(email(data.email))) return response(422, { ok: false });
    return response(200, email(data.email) === 'returning@example.com' ?
      { ok: true, title: 'Mr.', first: 'Alex', middle: 'J', last: 'Example', role: 'Friend', hasPhone: true } : { ok: false });
  }
  function mail(data) {
    const address = email(data['E-mail']);
    const first = String(data['First Name'] || '').trim(), last = String(data['Last Name'] || '').trim();
    const number = phone(data['Phone Number']), role = String(data.Role || '').trim();
    const guestFirst = String(data['Guest First Name'] || '').trim(), guestLast = String(data['Guest Last Name'] || '').trim();
    const plusOne = data['Will you bring one guest?'] === 'Yes';
    if (!validEmail(address) || !first || !last || number.length < 7 || !role || (plusOne && (!guestFirst || !guestLast))) return response(422, { ok: false });
    const state = readState();
    if (state.guests.some(function (guest) { return guest.email === address; })) return response(409, { ok: false, duplicate: true });
    let token;
    do {
      token = Array.from(crypto.getRandomValues(new Uint8Array(16)), function (byte) { return byte.toString(16).padStart(2, '0'); }).join('');
    } while (state.guests.some(function (guest) { return guest.token === token; }));
    state.guests.push({ token: token, firstName: first, lastName: last, middleInitial: String(data['Middle Initial'] || '').trim(),
      email: address, phone: number, role: role === 'Other' && data['Role Other'] ? 'Other: ' + String(data['Role Other']).trim() : role,
      status: 'Approved', guestFirstName: plusOne ? guestFirst : '', guestMiddleInitial: plusOne ? String(data['Guest Middle Initial'] || '').trim() : '',
      guestLastName: plusOne ? guestLast : '', checkedInAt: null, host: String(data.Host || ''), company: String(data.Company || ''), title: String(data.Title || ''), returning: false, createdAt: new Date().toISOString() });
    writeState(state); return response(200, { ok: true, token: token });
  }
  function pass(data) { const guest = getGuest(data.token); return guest ? response(200, passData(guest)) : response(404, { ok: false }); }
  function find(data) {
    const guest = readState().guests.find(function (item) { return item.email === email(data.email) && phone(item.phone) === phone(data.phone); });
    return guest ? response(200, { ok: true, token: guest.token }) : response(404, { ok: false });
  }
  function editGuest(data) {
    const state = readState(), guest = state.guests.find(function (item) { return item.token === data.token; });
    if (!guest) return response(404, { ok: false });
    if (guest.status === 'Declined') return response(409, { ok: false, reason: 'declined' });
    const yes = data.bringsGuest === 'Yes' || data.bringsGuest === true;
    if (yes && (!String(data.guestFirstName || '').trim() || !String(data.guestLastName || '').trim())) return response(422, { ok: false, errors: { guestFirstName: 'Required', guestLastName: 'Required' } });
    guest.guestFirstName = yes ? String(data.guestFirstName).trim() : '';
    guest.guestMiddleInitial = yes ? String(data.guestMiddleInitial || '').trim() : '';
    guest.guestLastName = yes ? String(data.guestLastName).trim() : '';
    guest.status = 'Approved'; writeState(state); return response(200, passData(guest));
  }
  let samplesPromise;
  function samples() {
    if (window.HOLIDAY_DEMO_PHOTOS) return Promise.resolve(window.HOLIDAY_DEMO_PHOTOS);
    if (!samplesPromise) samplesPromise = new Promise(function (resolve, reject) {
      const script = document.createElement('script'); script.src = new URL('samples.js', photoBase).href;
      script.onload = function () { resolve(window.HOLIDAY_DEMO_PHOTOS || []); };
      script.onerror = function () { reject(new Error('Sample photos unavailable')); };
      (document.head || document.documentElement).appendChild(script);
    });
    return samplesPromise;
  }
  function access(data, photos) {
    if (data.action === 'backdrop') return response(200, { ok: true, photos: photos.map(function (item) { return { src: item.tiny }; }) });
    if (data.key) { const guest = getGuest(data.key); return guest && guest.status === 'Approved' ? response(200, { ok: true, upload: false }) : response(404, { ok: false }); }
    const contact = String(data.contact || '').trim();
    if (!contact || (contact.includes('@') ? !validEmail(email(contact)) : phone(contact).length < 7)) return response(422, { ok: false });
    const guest = readState().guests.find(function (item) { return item.status === 'Approved' && (contact.includes('@') ? item.email === email(contact) : phone(item.phone) === phone(contact)); });
    return guest ? response(200, { ok: true, key: guest.token, upload: false }) : response(404, { ok: false });
  }
  function photoList(data, samples) {
    const state = readState(), staff = data.session === doorSession && localStorage.getItem('holiday-door-session') === doorSession, wall = data.session === 'holiday-demo-wall', guest = getGuest(data.token);
    if (!staff && !wall && (!guest || guest.status !== 'Approved')) return response(403, { ok: false });
    let changed = false;
    state.photos.forEach(function (photo) {
      if (!photo.startedAt) return;
      const elapsed = Date.now() - photo.startedAt, next = elapsed >= 3500 ? 'done' : elapsed >= 1000 ? 'running' : 'queued';
      if (photo.aiStatus !== next) { photo.aiStatus = next; changed = true; }
      if (next === 'done') { delete photo.startedAt; delete photo.previousAi; }
    });
    if (changed) { state.revision++; writeState(state); }
    if (data.action === 'upload') return response(403, { ok: false });
    if (data.action === 'delete') {
      const photo = state.photos.find(function (item) { return item.id === data.id; });
      if (!photo || wall || (!staff && photo.owner !== guest.token)) return response(404, { ok: false });
      state.photos = state.photos.filter(function (item) { return item.id !== data.id; }); state.revision++; writeState(state); return response(200, { ok: true });
    }
    if (staff && ['enhance','reenhance','revert','hide'].includes(data.action)) {
      let updated = 0;
      state.photos.forEach(function (photo) {
        if (!Array.isArray(data.ids) || !data.ids.includes(photo.id)) return;
        if (data.action === 'hide') photo.hidden = !!data.hidden;
        else if (photo.owner) return;
        else if (data.action === 'revert') { photo.aiStatus = 'none'; delete photo.startedAt; delete photo.previousAi; }
        else { photo.previousAi = photo.aiStatus === 'done'; photo.aiStatus = 'queued'; photo.startedAt = Date.now(); }
        updated++;
      });
      if (updated) { state.revision++; writeState(state); } return response(200, { ok: true, updated: updated });
    }
    if (data.action !== 'list') return response(422, { ok: false });
    const rev = String(state.revision) + ':' + (staff ? 'staff' : wall ? 'wall' : guest.token);
    if (data.rev === rev) return response(200, { ok: true, rev: rev, same: true });
    const list = state.photos.filter(function (photo) { return staff || (!photo.hidden && (photo.owner ? !wall : ['done','final'].includes(photo.aiStatus) || !!photo.previousAi)); }).map(function (photo) {
      const sample = samples.find(function (item) { return item.name === photo.sample; }), owner = state.guests.find(function (item) { return item.token === photo.owner; });
      const raw = sample.raw ? '-raw' : '', url = function (suffix) { return new URL(sample.name + suffix + '.jpg', photoBase).href; }, hasAi = sample.raw && (photo.aiStatus === 'done' || photo.previousAi);
      return { id: photo.id, name: 'HP26_' + photo.id.slice(-4) + '.jpg', thumb: url(hasAi ? '-t' : raw + '-t'), full: url(raw), display: url(raw), ai: hasAi ? url('') : null, aiStatus: photo.aiStatus, hidden: photo.hidden, by: photo.owner ? (owner ? owner.firstName + ' ' + owner.lastName[0] + '.' : 'Guest') : 'Official', official: !photo.owner, mine: !!guest && photo.owner === guest.token, createdAt: '2026-12-19T02:00:00Z', takenAt: '2026-12-19T02:00:00Z', seq: Number(photo.id) };
    });
    return response(200, { ok: true, rev: rev, same: false, photos: list });
  }
  // DEMO: staff and invitation share the same simulated guests.
  const doorSession = 'holiday-demo-admin';
  function doorPass(guest) {
    return Object.assign({}, guest, { ok: true, name: fullName(guest.firstName, guest.middleInitial, guest.lastName),
      guestName: fullName(guest.guestFirstName, guest.guestMiddleInitial, guest.guestLastName), passNo: 'HP26-' + guest.token.slice(0, 6).toUpperCase() });
  }
  function door(data) {
    if (data.action === 'login') {
      if (!String(data.pin || '').trim()) return response(422, { ok: false });
      localStorage.setItem('holiday-door-session', doorSession);
      return response(200, { ok: true, session: doorSession, role: 'admin' });
    }
    if (data.session !== doorSession || localStorage.getItem('holiday-door-session') !== doorSession) return response(401, { ok: false });
    if (data.action === 'logout') { localStorage.removeItem('holiday-door-session'); return response(200, { ok: true }); }
    const state = readState();
    if (data.action === 'list') return response(200, { ok: true, guests: state.guests.map(doorPass) });
    if (data.action === 'lookup') {
      const code = String(data.code || '').trim().toUpperCase();
      const matches = state.guests.filter(function (guest) { return code === 'HP26:' + guest.token.toUpperCase() || code.replace(/^HP26-/, '') === guest.token.slice(0, 6).toUpperCase(); });
      return matches.length === 1 ? response(200, doorPass(matches[0])) : response(matches.length ? 409 : 404, { ok: false, reason: matches.length ? 'ambiguous' : 'missing' });
    }
    if (data.action === 'delete') {
      if (!Array.isArray(data.tokens) || !data.tokens.length || data.tokens.length > 200) return response(422, { ok: false });
      const before = state.guests.length;
      state.guests = state.guests.filter(function (guest) { return !data.tokens.includes(guest.token); });
      writeState(state); return response(200, { ok: true, deleted: before - state.guests.length });
    }
    const guest = state.guests.find(function (item) { return item.token === data.token; });
    if (!guest) return response(404, { ok: false });
    if (data.action === 'checkin') {
      if (guest.checkedInAt) return response(409, { ok: false, reason: 'used', checkedInAt: guest.checkedInAt });
      if (guest.status !== 'Approved') return response(409, { ok: false, reason: 'status', status: guest.status });
      guest.checkedInAt = new Date().toISOString(); writeState(state); return response(200, { ok: true, checkedInAt: guest.checkedInAt });
    }
    if (data.action === 'rename' || data.action === 'addGuest') {
      if (data.action === 'addGuest' && guest.guestFirstName) return response(409, { ok: false });
      const fields = data.action === 'addGuest' ? ['guestFirstName', 'guestMiddleInitial', 'guestLastName'] :
        ['firstName', 'middleInitial', 'lastName'].concat(guest.guestFirstName ? ['guestFirstName', 'guestMiddleInitial', 'guestLastName'] : []);
      const errors = {}, values = {};
      fields.forEach(function (field) {
        const value = typeof data[field] === 'string' ? data[field].trim() : '', initial = /middleInitial/i.test(field), max = initial ? 3 : 200;
        if (value.length > max || (!initial && (!value || /http|www\.|[<>]/i.test(value)))) errors[field] = 'Please enter a valid name.';
        else values[field] = initial ? value.toUpperCase() : value;
      });
      if (Object.keys(errors).length) return response(422, { ok: false, errors: errors });
      Object.assign(guest, values); writeState(state); return response(200, doorPass(guest));
    }
    return response(422, { ok: false });
  }
  const endpoints = { 'door.php': door, 'prefill.php': prefill, 'mail.php': mail, 'pass.php': pass, 'find.php': find, 'guest.php': editGuest,
    'photo-access.php': access, 'photos.php': photoList, 'wallet.php': function () { return response(403, { ok: false, wallet: false }); } };
  window.HolidayDemo = { reset: reset, get state() { return readState(); }, endpoints: endpoints };

  // DEMO: each visit starts with an administrator session.
  if (/\/(door|photos)\//.test(location.pathname)) {
    localStorage.setItem('holiday-door-session', doorSession);
    localStorage.setItem('holiday-door-role', 'admin');
  }

  // Migrate old state before reading or seeding any saved passes.
  readState();
  const params = new URLSearchParams(location.search), phase = params.get('phase');
  let passes;
  try { passes = JSON.parse(localStorage.getItem(passKey) || '[]'); if (!Array.isArray(passes)) passes = []; } catch (error) { passes = []; }
  if (['during', 'after', 'closed'].includes(phase) && passes.length === 0) {
    localStorage.setItem(passKey, JSON.stringify([{ token: firstToken, name: 'Eleanor Whitman' }]));
    localStorage.setItem(seedKey, firstToken);
  } else if (phase === 'before' && localStorage.getItem(seedKey) === firstToken) {
    if (passes.length === 1 && passes[0].token === firstToken) localStorage.removeItem(passKey);
    localStorage.removeItem(seedKey);
  }
  let changed = false;
  if (phase === 'before' && !params.has('countdown')) { params.set('countdown', String(8 * 86400)); changed = true; }
  if (phase === 'during' && !params.has('eventday')) { params.set('eventday', '1'); changed = true; }
  if (changed) history.replaceState(history.state, '', location.pathname + '?' + params.toString() + location.hash);

  const originalFetch = window.fetch.bind(window);
  function target(input) { return new URL(typeof input === 'string' || input instanceof URL ? input : input.url, location.href); }
  function isLocal(url) { return url.origin === location.origin || url.protocol === 'blob:' || url.protocol === 'data:'; }
  function endpoint(url) { return url.pathname.split('/').pop().toLowerCase(); }
  function bodyObject(body) {
    if (!body) return {};
    if (body instanceof FormData || body instanceof URLSearchParams) return Object.fromEntries(body.entries());
    if (typeof body === 'string') { try { return JSON.parse(body); } catch (error) { return Object.fromEntries(new URLSearchParams(body)); } }
    return {};
  }
  function delayed(signal, task) {
    return new Promise(function (resolve, reject) {
      if (signal && signal.aborted) { reject(new DOMException('Aborted', 'AbortError')); return; }
      let done = false;
      const timer = setTimeout(async function () {
        try { const value = await task(); if (!done) { done = true; if (signal) signal.removeEventListener('abort', abort); resolve(value); } }
        catch (error) { if (!done) { done = true; if (signal) signal.removeEventListener('abort', abort); reject(error); } }
      }, 250 + Math.floor(Math.random() * 451));
      function abort() { if (done) return; done = true; clearTimeout(timer); reject(new DOMException('Aborted', 'AbortError')); }
      if (signal) signal.addEventListener('abort', abort, { once: true });
    });
  }
  window.fetch = function (input, options) {
    options = options || {};
    let url; try { url = target(input); } catch (error) { return Promise.reject(error); }
    if (!isLocal(url)) return Promise.reject(new TypeError('External requests are disabled in this demo'));
    const name = endpoint(url), signal = options.signal || (input instanceof Request ? input.signal : null);
    if (name.endsWith('.php')) {
      return delayed(signal, async function () {
        let body = options.body;
        if (body === undefined && input instanceof Request && input.method !== 'GET' && input.method !== 'HEAD') {
          const copy = input.clone();
          body = (copy.headers.get('content-type') || '').includes('multipart/form-data') ? await copy.formData() : await copy.text();
        }
        const handler = endpoints[name];
        const photoSamples = name === 'photos.php' || name === 'photo-access.php' ? await samples() : undefined;
        if (signal && signal.aborted) throw new DOMException('Aborted', 'AbortError');
        const result = handler ? await handler(bodyObject(body), photoSamples) : response(404, { ok: false });
        return new Response(JSON.stringify(result.body), { status: result.status, headers: { 'Content-Type': 'application/json' } });
      });
    }
    return originalFetch(input, options);
  };
  const NativeXHR = window.XMLHttpRequest;
  function DemoXHR() {
    const xhr = new NativeXHR();
    const open = xhr.open, send = xhr.send;
    let blocked = false, simulated = false, requestURL = '', method = 'GET', controller;
    xhr.open = function (verb, url) {
      const parsed = new URL(url, location.href); requestURL = parsed.href; method = verb;
      blocked = !isLocal(parsed); simulated = !blocked && endpoint(parsed).endsWith('.php');
      if (!blocked && !simulated) return open.apply(xhr, arguments);
      return open.call(xhr, verb, location.href, true);
    };
    xhr.send = function (body) {
      if (!blocked && !simulated) return send.apply(xhr, arguments);
      controller = new AbortController();
      const define = function (name, value) { Object.defineProperty(xhr, name, { configurable: true, value: value }); };
      if (blocked) { setTimeout(function () { xhr.dispatchEvent(new Event('error')); xhr.dispatchEvent(new Event('loadend')); }, 0); return; }
      window.fetch(requestURL, { method: method, body: body, signal: controller.signal }).then(async function (res) {
        const text = await res.text(); define('readyState', 4); define('status', res.status); define('statusText', res.statusText);
        define('responseURL', requestURL); define('responseText', text); define('response', xhr.responseType === 'json' ? JSON.parse(text) : text);
        xhr.dispatchEvent(new Event('readystatechange')); xhr.dispatchEvent(new Event('load')); xhr.dispatchEvent(new Event('loadend'));
      }).catch(function (error) { if (error.name !== 'AbortError') { xhr.dispatchEvent(new Event('error')); xhr.dispatchEvent(new Event('loadend')); } });
    };
    const abort = xhr.abort;
    xhr.abort = function () { if (controller) { controller.abort(); xhr.dispatchEvent(new Event('abort')); xhr.dispatchEvent(new Event('loadend')); } else abort.call(xhr); };
    return xhr;
  }
  DemoXHR.prototype = NativeXHR.prototype;
  ['UNSENT', 'OPENED', 'HEADERS_RECEIVED', 'LOADING', 'DONE'].forEach(function (key) { DemoXHR[key] = NativeXHR[key]; });
  window.XMLHttpRequest = DemoXHR;
  navigator.sendBeacon = function (url) { try { const parsed = new URL(url, location.href); if (!isLocal(parsed) || endpoint(parsed).endsWith('.php')) return false; } catch (error) { return false; } return false; };
  window.open = function () { announce(); return null; };
  let notice;
  function announce() {
    if (!notice) return;
    notice.textContent = ''; requestAnimationFrame(function () { notice.textContent = 'Disabled in this demo'; });
    clearTimeout(announce.timer); announce.timer = setTimeout(function () { notice.textContent = ''; }, 3000);
  }
  document.addEventListener('click', function (event) {
    const link = event.target.closest && event.target.closest('a[href]');
    if (!link) return;
    const href = link.getAttribute('href'); let url;
    try { url = new URL(href, location.href); } catch (error) { return; }
    if (!isLocal(url) || endpoint(url) === 'calendar.php' || (href === '#' && /whatsapp/i.test(link.textContent + ' ' + link.id))) {
      event.preventDefault(); event.stopImmediatePropagation(); announce();
    }
  }, true);
  window.addEventListener('message', function (event) {
    if (event.origin !== location.origin || !event.data || event.data.type !== 'holiday-demo') return;
    if (event.data.action === 'reset') { reset(); location.reload(); }
    if (event.data.action === 'pause') document.querySelectorAll('video, audio').forEach(function (media) { media.pause(); });
    if (['pause', 'play'].includes(event.data.action)) window.dispatchEvent(new Event('holiday-demo:' + event.data.action));
  });
  function addControls() {
    const panel = document.createElement('div'); panel.className = 'holiday-demo-label';
    const label = document.createElement('span'); label.textContent = 'Demo con datos ficticios'; panel.appendChild(label);
    if (window.parent === window) {
      const button = document.createElement('button'); button.type = 'button'; button.textContent = 'Reiniciar demo';
      button.addEventListener('click', function () { reset(); location.reload(); }); panel.appendChild(button);
    }
    notice = document.createElement('div'); notice.className = 'holiday-demo-notice'; notice.setAttribute('role', 'status');
    document.body.appendChild(panel); document.body.appendChild(notice);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addControls, { once: true }); else addControls();
}());
