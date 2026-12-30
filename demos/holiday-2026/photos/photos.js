// T444: staff photo uploads and admin moderation.
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const resetAddScroll = StaffUI.hideOnScroll($('add-photos'), () => $('workspace').hidden || $('upload-menu').classList.contains('is-open'));
  const door = '../invitation/door.php', api = '../invitation/photos.php';
  const key = 'holiday-door-session', roleKey = 'holiday-door-role';
  let session = null, role = null, rev = null, running = false, generation = 0, offlineGeneration = 0;
  const queue = [];
  let queueTimer = null, queueFadeTimer = null;
  const queuePanel = document.querySelector('.upload-queue');
  const dismissQueue = document.createElement('button');
  dismissQueue.type = 'button'; dismissQueue.className = 'ui-button is-secondary is-small'; dismissQueue.textContent = 'Dismiss'; dismissQueue.hidden = true;
  queuePanel.append(dismissQueue);
  function cancelQueueTimer() {
    clearTimeout(queueTimer); clearTimeout(queueFadeTimer); queueTimer = null; queueFadeTimer = null;
    queuePanel.classList.remove('is-fading');
  }
  function removeQueueItems(predicate) {
    for (let i = queue.length - 1; i >= 0; i--) {
      if (!predicate(queue[i])) continue;
      const item = queue.splice(i, 1)[0];
      if (item.preview) URL.revokeObjectURL(item.preview);
      if (item.row) item.row.remove();
    }
  }
  dismissQueue.addEventListener('click', () => { cancelQueueTimer(); removeQueueItems(() => true); renderQueue(); });
  const galleryCards = new Map();
  const groups = { official: { photos: [], limit: 30 }, original: { photos: [], limit: 30 }, guest: { photos: [], limit: 30 } };
  let galleryReady = false, viewerClosedAt = 0;
  if (history.state && history.state.photosViewer) history.replaceState({ photosGallery: true }, '');
  // T499: selection is keyed by ID so it also covers undrawn thumbnails.
  const selected = new Set();
  let selecting = false, deletingSelection = false, downloadingSelection = false, downloadCancelled = false, selectionNotice = '', selectionAnchor = null;
  const deletedDuringSelection = new Set();
  const officialSelect = document.createElement('button');
  officialSelect.id = 'official-select-all'; officialSelect.className = 'ui-link selection-all';
  officialSelect.type = 'button'; officialSelect.textContent = 'Select all'; officialSelect.hidden = true;
  $('photo-filter').parentNode.before(officialSelect);
  let activeFilter = 'all';
  const filterNames = { all: 'All photos', hidden: 'Hidden', final: 'Final', ai: 'AI enhanced' };
  function matchesFilter(photo, filter) { return filter === 'all' || (filter === 'hidden' && !!photo.hidden) || (filter === 'final' && photo.aiStatus === 'final') || (filter === 'ai' && !!photo.ai); }
  function updateSelection() {
    $('workspace').classList.toggle('is-selecting', selecting);
    $('select-photos').hidden = selecting || !allPhotos.some(canDelete);
    const bar = $('selection-bar');
    bar.classList.toggle('is-open', selecting);
    bar.inert = !selecting;
    bar.setAttribute('aria-hidden', String(!selecting));
    if (selecting) {
      if (!downloadingSelection) $('selection-count').textContent = selectionNotice || selected.size + ' selected';
      $('selection-download').disabled = deletingSelection || downloadingSelection || !selected.size;
      const chosen = allPhotos.filter(photo => selected.has(photo.id));
      $('selection-hide').hidden = role !== 'admin';
      $('selection-hide').disabled = deletingSelection || downloadingSelection || !chosen.length;
      const showSelected = chosen.length && chosen.every(photo => photo.hidden);
      $('selection-hide').querySelector('.selection-label').textContent = showSelected ? 'Show' : 'Hide';
      $('selection-hide').setAttribute('aria-label', showSelected ? 'Show to guests' : 'Hide from guests');
      $('selection-hide').setAttribute('aria-pressed', String(!!showSelected));
      $('selection-hide').dataset.tooltip = showSelected ? 'Show to guests' : 'Hide from guests';
      $('selection-delete').disabled = deletingSelection || downloadingSelection || !selected.size;
      $('selection-enhance').disabled = deletingSelection || downloadingSelection || !allPhotos.some(photo => selected.has(photo.id) && photo.official && photo.aiStatus === 'none');
      $('selection-cancel').disabled = deletingSelection;
    }
    ['official', 'original', 'guest'].forEach(group => {
      const button = $(group + '-select-all'), eligible = groups[group].photos.filter(canDelete);
      button.hidden = !selecting || !eligible.length;
      button.disabled = deletingSelection || downloadingSelection;
      button.textContent = eligible.length && eligible.every(photo => selected.has(photo.id)) ? 'Deselect all' : 'Select all';
    });
    galleryCards.forEach((card, id) => {
      const photo = allPhotos.find(item => item.id === id), open = card.querySelector('.photo-open');
      if (!photo) return;
      card.classList.toggle('is-selected', selecting && selected.has(id));
      card.classList.toggle('is-unselectable', selecting && !canDelete(photo));
      if (selecting) { open.setAttribute('aria-pressed', String(selected.has(id))); open.setAttribute('aria-label', selected.has(id) ? 'Photo selected' : 'Select photo'); }
      else { open.removeAttribute('aria-pressed'); open.setAttribute('aria-label', 'View photo'); }
    });
  }
  function endSelection() {
    if (deletingSelection) return;
    if (downloadingSelection) { downloadCancelled = true; return; }
    selectionNotice = '';
    selecting = false; selected.clear(); selectionAnchor = null; updateSelection(); resetAddScroll();
  }
  function selectPhoto(id, range) {
    if (deletingSelection || downloadingSelection) return;
    const photos = groups.official.photos.concat(groups.original.photos, groups.guest.photos), index = photos.findIndex(photo => photo.id === id);
    if (index < 0 || !canDelete(photos[index])) return;
    const anchor = photos.findIndex(photo => photo.id === selectionAnchor);
    if (range && anchor >= 0) photos.slice(Math.min(anchor, index), Math.max(anchor, index) + 1).filter(canDelete).forEach(photo => selected.add(photo.id));
    else if (selected.has(id)) selected.delete(id); else selected.add(id);
    selectionNotice = ''; selectionAnchor = id; updateSelection();
  }
  $('select-photos').addEventListener('click', () => { selecting = true; updateSelection(); });
  let photoHold = null, holdClick = false, holdReset = null, touchMenu = false;
  function cancelHold() { if (photoHold) clearTimeout(photoHold.timer); photoHold = null; }
  document.addEventListener('pointerdown', event => {
    clearTimeout(holdReset); holdClick = false;
    if (photoHold) { cancelHold(); return; }
    const open = event.target.closest('.photo-open'), card = open && open.closest('.photos-tile');
    if (card && event.pointerType === 'mouse') touchMenu = false;
    if (!card || event.button !== 0 || !event.isPrimary) return;
    touchMenu = event.pointerType !== 'mouse';
    const photo = allPhotos.find(item => item.id === card.dataset.id);
    if (!photo || !canDelete(photo) || deletingSelection || downloadingSelection || (selecting && event.pointerType !== 'touch')) return;
    const hold = photoHold = { id: event.pointerId, open, x: event.clientX, y: event.clientY, range: selecting, type: event.pointerType };
    hold.timer = setTimeout(() => {
      if (photoHold !== hold || !open.isConnected || !open.getClientRects().length || selecting !== hold.range || deletingSelection || downloadingSelection || !allPhotos.some(item => item.id === photo.id && canDelete(item))) return;
      if (!selecting) selecting = true;
      selectPhoto(photo.id, hold.range); holdClick = true;
      if (!hold.range && hold.type === 'touch' && navigator.vibrate) { try { navigator.vibrate(40); } catch (error) {} }
    }, 450);
  }, true);
  document.addEventListener('pointermove', event => { if (photoHold && event.pointerId === photoHold.id && (Math.hypot(event.clientX - photoHold.x, event.clientY - photoHold.y) > 10 || !photoHold.open.contains(document.elementFromPoint(event.clientX, event.clientY)))) cancelHold(); }, true);
  document.addEventListener('pointerup', event => { if (photoHold && event.pointerId === photoHold.id) cancelHold(); if (holdClick) holdReset = setTimeout(() => { holdClick = false; }, 400); }, true);
  document.addEventListener('pointercancel', () => { cancelHold(); if (holdClick) holdReset = setTimeout(() => { holdClick = false; }, 400); }, true);
  document.addEventListener('click', event => { if (holdClick) { holdClick = false; clearTimeout(holdReset); event.preventDefault(); event.stopImmediatePropagation(); } }, true);
  $('workspace').addEventListener('contextmenu', event => { if (event.target.closest('.photo-open') && (touchMenu || selecting)) event.preventDefault(); });
  $('selection-cancel').addEventListener('click', endSelection);
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && selecting && !$('gallery-delete-menu').classList.contains('is-open')) endSelection(); });
  ['official', 'original', 'guest'].forEach(group => $(group + '-select-all').addEventListener('click', () => {
    if (deletingSelection || downloadingSelection) return;
    const photos = groups[group].photos.filter(canDelete), deselect = photos.every(photo => selected.has(photo.id));
    photos.forEach(photo => deselect ? selected.delete(photo.id) : selected.add(photo.id)); selectionNotice = ''; updateSelection();
  }));
  async function setHidden(photos, hidden) {
    const old = photos.map(photo => photo.hidden);
    photos.forEach(photo => { photo.hidden = hidden; }); renderGallery(allPhotos);
    try {
      for (let i = 0; i < photos.length; i += 500) {
        const result = await jsonRequest(api, { action: 'hide', session, ids: photos.slice(i, i + 500).map(photo => photo.id), hidden });
        if (!result.response.ok || !result.data.ok) throw new Error('Hide failed');
      }
      rev = null; await list();
    } catch (error) {
      photos.forEach((photo, i) => { photo.hidden = old[i]; }); renderGallery(allPhotos);
      $('gallery-message').textContent = "Couldn't update these photos. Try again.";
      viewerStatus.textContent = "Couldn't update these photos. Try again.";
      rev = null;
    }
  }
  $('selection-hide').addEventListener('click', () => {
    const photos = allPhotos.filter(photo => selected.has(photo.id));
    if (!photos.length || role !== 'admin') return;
    const hidden = !photos.every(photo => photo.hidden); endSelection(); setHidden(photos, hidden);
  });
  async function enhancePhotos(ids) {
    const previous = allPhotos.filter(photo => ids.includes(photo.id) && photo.official && photo.aiStatus === 'none');
    if (!previous.length) return;
    previous.forEach(photo => { photo.aiStatus = 'queued'; }); renderGallery(allPhotos);
    try {
      for (let i = 0; i < ids.length; i += 500) {
        const result = await jsonRequest(api, { action: 'enhance', session: session, ids: ids.slice(i, i + 500) });
        if (!result.response.ok || !result.data.ok) throw new Error('Enhance failed');
      }
      rev = null; await list();
    } catch (error) {
      previous.forEach(photo => { photo.aiStatus = 'none'; }); renderGallery(allPhotos);
      $('gallery-message').textContent = "Couldn't start editing. Try again.";
      $('viewer-status').textContent = "Couldn't start editing. Try again.";
      rev = null; list();
    }
  }
  $('selection-enhance').addEventListener('click', async () => {
    const ids = allPhotos.filter(photo => selected.has(photo.id) && photo.official && photo.aiStatus === 'none').map(photo => photo.id);
    if (!ids.length || deletingSelection) return;
    deletingSelection = true; updateSelection(); $('selection-count').textContent = 'Enhancing ' + ids.length + ' photos\u2026';
    await enhancePhotos(ids); deletingSelection = false; endSelection();
  });
  $('selection-delete').addEventListener('click', async () => {
    if (!selected.size || deletingSelection) return;
    const ids = Array.from(selected);
    if (!await confirmGalleryDelete($('selection-delete'), ids.length, true)) return;
    deletingSelection = true; deletedDuringSelection.clear(); updateSelection();
    let done = 0, next = 0; const failed = new Set(), current = session;
    const progress = () => { $('selection-count').textContent = 'Deleting ' + done + ' of ' + ids.length + '…'; };
    progress();
    async function worker() {
      while (next < ids.length) {
        const id = ids[next++];
        try {
          const result = await jsonRequest(api, { action: 'delete', session: current, id: id });
          if (!result.response.ok && result.response.status !== 404) throw new Error('Delete failed');
          deletedDuringSelection.add(id); selected.delete(id); renderGallery(allPhotos.filter(photo => photo.id !== id));
        } catch (error) { failed.add(id); }
        done++; progress();
      }
    }
    await Promise.all(Array.from({ length: Math.min(3, ids.length) }, worker));
    if (listing) await listing;
    rev = null; await list();
    deletingSelection = false;
    if (failed.size) {
      selected.clear(); failed.forEach(id => { if (allPhotos.some(photo => photo.id === id)) selected.add(id); });
      updateSelection(); $('gallery-message').textContent = "Couldn't delete " + failed.size + ' photos. Try again.';
    } else endSelection();
  });
  const observer = new IntersectionObserver(entries => entries.forEach(entry => {
    if (!entry.isIntersecting || !session || !galleryReady) return;
    const group = entry.target.id.replace('-sentinel', '');
    if (groups[group].limit < groups[group].photos.length) { groups[group].limit += 30; drawGroup(group); }
  }), { rootMargin: '800px' });
  ['official', 'original', 'guest'].forEach(group => observer.observe($(group + '-sentinel')));
  try { session = localStorage.getItem(key); role = localStorage.getItem(roleKey); } catch (error) {}
  function save(value, userRole) {
    session = value; role = userRole;
    try { if (value) { localStorage.setItem(key, value); localStorage.setItem(roleKey, userRole); } else { localStorage.removeItem(key); localStorage.removeItem(roleKey); } } catch (error) {}
  }
  async function jsonRequest(url, body) {
    const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), cache: 'no-store' });
    let data = {}; try { data = await response.json(); } catch (error) {}
    return { response, data };
  }
  function show(active) {
    $('login').hidden = active; $('workspace').hidden = !active; $('auth').hidden = !active;
    $('header').hidden = active; $('title-art').hidden = active; $('active-title').hidden = !active;
    $('role').textContent = role === 'admin' ? 'Admin' : 'Photographer';
    $('guest-section').hidden = role !== 'admin';
    document.body.classList.toggle('photos-view', active);
    if (active) resetAddScroll();
  }
  function expire(current) {
    if (current !== session) return;
    closeViewer(true);
    if (!deletingSelection) endSelection();
    generation++; save(null, null); rev = null;
    queue.forEach(item => { if (item.status === 'Uploading') item.status = 'Queued'; });
    renderQueue(); show(false); $('login-message').textContent = 'Session expired. Enter your PIN again.';
  }
  // T490: one list request at a time; uploads add their photo locally and only re-list every 30 s.
  let listing = null, listAgain = false, lastList = 0, allPhotos = [];
  function uploading() { return queue.some(item => item.status === 'Queued' || item.status === 'Uploading'); }
  function list() {
    if (listing) { listAgain = true; return listing; }
    listing = fetchList().finally(() => { listing = null; if (listAgain) { listAgain = false; list(); } });
    return listing;
  }
  async function fetchList() {
    if (!session || !navigator.onLine) return;
    const current = session; lastList = Date.now();
    try {
      const result = await jsonRequest(api, { action: 'list', session: current, rev: rev });
      if (current !== session) return;
      if (result.response.status === 401 || result.response.status === 403 || result.response.status === 404) { expire(current); return; }
      if (!result.response.ok || !result.data.ok) throw new Error('List failed');
      if (result.data.same) return;
      rev = result.data.rev; renderGallery(result.data.photos);
    } catch (error) { $('gallery-message').textContent = 'Could not load photos. Please try again.'; }
  }
  function renderGallery(photos) {
    if (deletingSelection) photos = photos.filter(photo => !deletedDuringSelection.has(photo.id));
    allPhotos = photos;
    const seen = new Set(photos.map(photo => photo.id));
    const filtered = photos.filter(photo => matchesFilter(photo, activeFilter));
    const visible = new Set(filtered.map(photo => photo.id));
    selected.forEach(id => { if (!visible.has(id)) selected.delete(id); });
    document.querySelectorAll('#filter-menu [role=menuitemradio]').forEach(button => {
      const filter = button.dataset.filter;
      button.setAttribute('aria-checked', String(filter === activeFilter));
      button.querySelector('.filter-count').textContent = photos.filter(photo => matchesFilter(photo, filter)).length;
    });
    $('filter-active').hidden = activeFilter === 'all';
    $('filter-name').textContent = filterNames[activeFilter];
    $('photo-filter').classList.toggle('is-active', activeFilter !== 'all');
    $('filter-empty').hidden = activeFilter === 'all' || filtered.length > 0;
    $('filter-empty').textContent = activeFilter === 'all' ? '' : 'No ' + filterNames[activeFilter].toLowerCase() + ' photos.';
    $('gallery-message').textContent = photos.length ? '' : 'No photos yet.';
    groups.official.photos = filtered.filter(photo => photo.official && photo.aiStatus !== 'none');
    groups.original.photos = filtered.filter(photo => photo.official && photo.aiStatus === 'none');
    groups.guest.photos = filtered.filter(photo => !photo.official);
    const published = photos.filter(photo => photo.official && photo.aiStatus !== 'none');
    const featured = published.find(photo => photo.ai || photo.aiStatus === 'final') || published[0] || photos.find(photo => photo.official);
    const chronological = (a, b) => (Number.isInteger(a.seq) ? a.seq : Infinity) - (Number.isInteger(b.seq) ? b.seq : Infinity);
    groups.official.photos.sort(chronological); groups.original.photos.sort(chronological);
    const hero = $('hero-image');
    const heroUrl = featured && (featured.ai || featured.display);
    if (heroUrl) { if (hero.getAttribute('src') !== heroUrl) hero.src = heroUrl; $('hero-open').hidden = false; }
    else { $('hero-open').hidden = true; hero.removeAttribute('src'); }
    galleryReady = true;
    $('official-section').hidden = false;
    $('original-section').hidden = !groups.original.photos.length;
    $('guest-section').hidden = role !== 'admin' || !groups.guest.photos.length;
    $('original-count').textContent = '(' + groups.original.photos.length + ')';
    $('official-count').textContent = '(' + groups.official.photos.length + ')';
    $('guest-count').textContent = '(' + groups.guest.photos.length + ')';
    $('total-count').textContent = photos.length + (photos.length === 1 ? ' photo' : ' photos');
    galleryCards.forEach((card, id) => { if (!seen.has(id)) { card.remove(); galleryCards.delete(id); } });
    drawGroup('official'); drawGroup('original'); drawGroup('guest'); updateSelection();
    if (!viewer.hidden) renderViewer(true);
  }
  function drawGroup(group) {
    const gallery = $(group + '-gallery'), photos = groups[group].photos.slice(0, groups[group].limit);
    photos.forEach(photo => {
      let card = galleryCards.get(photo.id);
      if (!card) {
        card = document.createElement('article'); card.className = 'photo photos-tile'; card.dataset.id = photo.id;
        const img = document.createElement('img'); img.draggable = false; img.loading = 'lazy'; img.decoding = 'async'; img.width = 480; img.height = 480;
        img.addEventListener('load', () => img.classList.add('is-loaded'));
        // T489: the thumbnail opens the viewer; the trash button stays separate.
        const open = document.createElement('button'); open.type = 'button'; open.className = 'photo-open'; open.setAttribute('aria-label', 'View photo');
        open.addEventListener('click', event => {
          if (selecting) selectPhoto(photo.id, event.shiftKey); else openViewer(photo.id, open);
        });
        open.append(img);
        const badge = document.createElement('span'); badge.className = 'photo-ai-status ui-badge is-on-photo'; badge.hidden = true;
        const hiddenBadge = document.createElement('span'); hiddenBadge.className = 'photo-ai-status photo-hidden-status ui-badge is-on-photo'; hiddenBadge.textContent = 'Hidden';
        card.append(open, badge, hiddenBadge);
        const button = document.createElement('button'); button.type = 'button'; button.className = 'photo-delete'; button.setAttribute('aria-label', 'Delete photo');
        button.setAttribute('aria-haspopup', 'dialog'); button.setAttribute('aria-expanded', 'false'); button.setAttribute('aria-controls', 'gallery-delete-menu');
        button.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/></svg>';
        button.addEventListener('click', async function () {
          if (!await confirmGalleryDelete(button, 1, false)) return;
          button.disabled = true;
          try {
            const result = await jsonRequest(api, { action: 'delete', session: session, id: photo.id });
            if (!result.response.ok) throw new Error('Delete failed');
            rev = null; await list();
          } catch (error) { $('gallery-message').textContent = 'Could not delete this photo. Please try again.'; button.disabled = false; }
        });
        const enhance = document.createElement('button'); enhance.type = 'button'; enhance.className = 'photo-enhance'; enhance.setAttribute('aria-label', 'Enhance photo');
        enhance.innerHTML = '<svg viewBox="0 0 256 256" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M232 116 174 94 152 36a12 12 0 0 0-23 0l-21 58-59 22a12 12 0 0 0 0 23l59 21 21 58a12 12 0 0 0 23 0l22-58 58-21a12 12 0 0 0 0-23Z"/></svg>';
        enhance.addEventListener('click', () => enhancePhotos([photo.id]));
        card.append(button, enhance); galleryCards.set(photo.id, card);
      }
      const img = card.querySelector('img'); if (img.getAttribute('src') !== photo.thumb) { img.classList.remove('is-loaded'); img.src = photo.thumb; }
      img.alt = 'Photo by ' + photo.by; img.title = photo.name || img.alt;
      card.classList.toggle('is-hidden-photo', !!photo.hidden); card.querySelector('.photo-hidden-status').hidden = !photo.hidden;
      const badge = card.querySelector('.photo-ai-status');
      badge.textContent = ['queued', 'running'].includes(photo.aiStatus) ? 'Enhancing…' : photo.aiStatus === 'failed' ? 'Original' : photo.aiStatus === 'final' ? 'Final' : '';
      badge.hidden = !badge.textContent;
      card.querySelector('.photo-delete').hidden = !canDelete(photo);
      card.querySelector('.photo-enhance').hidden = !photo.official || photo.aiStatus !== 'none';
    });
    let cursor = gallery.firstElementChild;
    photos.forEach(photo => { const card = galleryCards.get(photo.id); if (card !== cursor) gallery.insertBefore(card, cursor); else cursor = cursor.nextElementSibling; });
    while (cursor) { const next = cursor.nextElementSibling; cursor.remove(); galleryCards.delete(cursor.dataset.id); cursor = next; }
    const sentinel = $(group + '-sentinel');
    observer.unobserve(sentinel); observer.observe(sentinel);
    if (selecting) updateSelection();
  }
  // T489: photo viewer, adapted from the invitation gallery (holiday.js openPhoto/renderPhotoViewer).
  const viewer = $('viewer'), viewerFull = $('viewer-full'), viewerPreview = $('viewer-preview'), viewerStrip = $('viewer-strip');
  const viewerMore = $('viewer-more'), viewerMenu = $('viewer-menu'), viewerShare = $('viewer-share'), viewerDownload = $('viewer-download'), viewerOriginal = $('viewer-original');
  const viewerDelete = $('viewer-delete'), viewerDeleteMenu = $('viewer-delete-menu'), viewerDeleteConfirm = $('viewer-delete-confirm'), viewerStatus = $('viewer-status');
  let viewerId = null, viewerIndex = 0, viewerOriginalShown = false, viewerOpener = null, viewerHistory = false, viewerStripJump = false, viewerDeleting = false;
  let exportGeneration = 0, exportFile = null, downloadPending = false;
  const exportCache = new Map();
  function canDelete(photo) { return role === 'admin' || (role === 'photographer' && photo.official); }
  // Same order as the grid: official first, then (admin only) guest photos. Includes photos not drawn yet.
  function viewerList() { return groups.official.photos.concat(groups.original.photos, role === 'admin' ? groups.guest.photos : []); }
  function photoSrc(photo, original) { return (!original && photo.ai) || photo.display || photo.full; }
  function canShareFile(file) { try { return matchMedia('(pointer: coarse)').matches && !!(navigator.share && navigator.canShare && navigator.canShare({ files: [file] })); } catch (error) { return false; } }
  function resetExport() { exportGeneration++; exportFile = null; downloadPending = false; viewerMore.removeAttribute('aria-busy'); viewerStatus.textContent = ''; }
  const stripObserver = 'IntersectionObserver' in window ? new IntersectionObserver((entries, obs) => entries.forEach(entry => {
    if (!entry.isIntersecting) return; const thumb = entry.target; thumb.src = thumb.dataset.src; obs.unobserve(thumb);
  }), { root: viewerStrip, rootMargin: '0px 200px' }) : null;
  function openViewer(id, opener) {
    if (!viewerList().some(photo => photo.id === id)) return;
    viewerId = id; viewerOriginalShown = false; viewerOpener = opener || null; viewerStripJump = true;
    viewer.classList.remove('is-immersive'); viewer.hidden = false; document.body.classList.add('viewer-open');
    history.scrollRestoration = 'manual';
    if (!viewerHistory) {
      if (!(history.state && history.state.photosGallery)) history.pushState({ photosGallery: true }, '');
      viewerHistory = true; history.pushState({ photosViewer: true }, '');
    }
    renderViewer(); $('viewer-close').focus();
  }
  // useHistory: also remove the history entry that openViewer added (false when Back already did).
  function closeViewer(useHistory) {
    if (viewer.hidden) return;
    viewerClosedAt = Date.now();
    closeMenu(); closeDeleteMenu(); closeEnhanceMenu(); viewer.hidden = true; viewer.classList.remove('is-immersive'); document.body.classList.remove('viewer-open');
    const lastId = viewerId;
    viewerZoom.reset(); viewerId = null; resetExport(); exportCache.clear(); viewerFull.removeAttribute('src'); delete viewerFull.dataset.src;
    if (viewerHistory) { viewerHistory = false; if (useHistory) history.back(); }
    viewerOpener = null;
    const group = Object.keys(groups).find(key => groups[key].photos.some(photo => photo.id === lastId));
    if (group) {
      const index = groups[group].photos.findIndex(photo => photo.id === lastId);
      if (index >= groups[group].limit) { groups[group].limit = index + 1; drawGroup(group); }
      const card = galleryCards.get(lastId), opener = card && card.querySelector('.photo-open');
      if (opener) {
        opener.focus({ preventScroll: true });
        const rect = opener.getBoundingClientRect();
        if (rect.bottom <= 0 || rect.top >= innerHeight) opener.scrollIntoView({ block: 'center' });
      }
    }
    resetAddScroll();
  }
  // T492: position the stamp inside the actual object-fit: contain rectangle.
  const stampImage = document.querySelector('#viewer-full'), stampFrame = document.querySelector('#viewer-stamp');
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
  function renderViewer(refresh) {
    const list = viewerList();
    let photo = list.find(item => item.id === viewerId);
    if (!photo) {
      // The current photo was deleted elsewhere: move to the one that took its place.
      if (!list.length) { closeViewer(true); return; }
      photo = list[Math.min(viewerIndex, list.length - 1)]; viewerId = photo.id; viewerOriginalShown = false; refresh = false;
    }
    if (viewerFull.dataset.photoId !== photo.id) viewerZoom.reset();
    viewerIndex = list.indexOf(photo);
    $('viewer-prev').disabled = viewerIndex === 0; $('viewer-next').disabled = viewerIndex === list.length - 1;
    $('viewer-name').textContent = photo.name || '';
    $('viewer-hide').hidden = role !== 'admin'; $('viewer-hide').setAttribute('aria-pressed', String(!!photo.hidden)); $('viewer-hide').lastElementChild.textContent = photo.hidden ? 'Show to guests' : 'Hide from guests';
    if (!refresh) { closeMenu(); closeDeleteMenu(); closeEnhanceMenu(); }
    const src = photoSrc(photo, viewerOriginalShown);
    stampOfficial = !!photo.official;
    if (!stampOfficial) stampFrame.classList.remove('is-visible');
    if (viewerFull.dataset.src !== src || viewerFull.dataset.photoId !== photo.id) {
      viewerFull.dataset.src = src; viewerFull.dataset.photoId = photo.id;
      stampFrame.classList.remove('is-visible');
      viewerPreview.src = photo.thumb; viewerPreview.classList.remove('is-hidden'); viewerFull.classList.remove('is-loaded');
      viewerFull.onload = () => { if (viewerFull.dataset.src === src) { viewerFull.classList.add('is-loaded'); viewerPreview.classList.add('is-hidden'); positionPhotoStamp(); } };
      viewerFull.src = src;
      if (viewerFull.complete && viewerFull.naturalWidth) { viewerFull.classList.add('is-loaded'); viewerPreview.classList.add('is-hidden'); }
      resetExport();
      if (refresh && viewerMoreUi.isOpen()) prepareExport(photo);
    }
    requestAnimationFrame(positionPhotoStamp);
    viewerFull.alt = 'Event photo by ' + photo.by;
    $('viewer-author').textContent = photo.by;
    const stamp = String(photo.takenAt || photo.createdAt || ''), date = new Date(/^\d{4}-\d\d-\d\d \d\d:/.test(stamp) ? stamp.replace(' ', 'T') + 'Z' : stamp);
    $('viewer-time').textContent = isNaN(date) ? '' : new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' }).format(date);
    $('viewer-compare').hidden = !photo.ai;
    viewerOriginal.hidden = !photo.ai; viewerOriginal.setAttribute('aria-pressed', String(viewerOriginalShown));
    viewerOriginal.setAttribute('aria-label', viewerOriginalShown ? 'Show edited' : 'Show original'); viewerOriginal.querySelector('span').textContent = viewerOriginalShown ? 'Show edited' : 'Show original';
    viewerDelete.hidden = !canDelete(photo);
    $('viewer-enhance').hidden = !photo.official || !['none', 'done', 'failed'].includes(photo.aiStatus);
    $('viewer-enhance').setAttribute('aria-label', photo.aiStatus === 'none' ? 'Enhance' : 'AI options');
    $('viewer-enhance').title = photo.aiStatus === 'none' ? 'Enhance' : 'AI options';
    const existing = new Map(Array.from(viewerStrip.children).map(button => [button.dataset.id, button]));
    const ids = new Set(list.map(item => item.id));
    existing.forEach((button, id) => { if (!ids.has(id)) { if (stripObserver) stripObserver.unobserve(button.querySelector('img')); button.remove(); } });
    let cursor = viewerStrip.firstElementChild;
    list.forEach(item => {
      let button = existing.get(item.id);
      if (!button) {
        button = document.createElement('button'); button.type = 'button'; button.dataset.id = item.id;
        const thumb = document.createElement('img'); thumb.loading = 'lazy'; thumb.decoding = 'async'; thumb.alt = ''; button.append(thumb);
        button.addEventListener('click', () => { viewerId = button.dataset.id; viewerOriginalShown = false; renderViewer(); });
      }
      button.setAttribute('aria-label', 'View photo by ' + item.by);
      const thumb = button.querySelector('img');
      if (thumb.dataset.src !== item.thumb) { thumb.dataset.src = item.thumb; thumb.removeAttribute('src'); if (stripObserver) stripObserver.observe(thumb); else thumb.src = item.thumb; }
      button.classList.toggle('is-current', item.id === photo.id); if (item.id === photo.id) button.setAttribute('aria-current', 'true'); else button.removeAttribute('aria-current');
      if (button !== cursor) viewerStrip.insertBefore(button, cursor); else cursor = cursor.nextElementSibling;
    });
    if (!refresh) {
      requestAnimationFrame(() => {
        const current = viewerStrip.querySelector('.is-current'), jump = viewerStripJump; viewerStripJump = false;
        if (current) current.scrollIntoView({ inline: 'center', block: 'nearest', behavior: jump || matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
      });
      if (list.length > 1) [-1, 1].forEach(delta => { const next = list[(viewerIndex + delta + list.length) % list.length]; new Image().src = photoSrc(next, false); });
    }
  }
  function movePhoto(delta) {
    const list = viewerList(); if (list.length < 2) return;
    const i = list.findIndex(item => item.id === viewerId); if (i < 0) return;
    if (i + delta < 0 || i + delta >= list.length) return;
    viewerId = list[i + delta].id; viewerOriginalShown = false; renderViewer();
  }
  // T513: the photographer page saves the photo as is, without the event stamp (guests keep it).
  function photoExport(photo, src) {
    const cacheKey = photo.id + '|' + src;
    if (exportCache.has(cacheKey)) return exportCache.get(cacheKey);
    const name = photo.name ? photo.name.replace(/\.[^.]*$/, '') + (photo.ai && src === photo.ai ? '-edited' : '') + '.jpg' : 'subin-holiday-party-' + photo.id.slice(0, 8) + '.jpg';
    const promise = fetch(src).then(response => { if (!response.ok) throw new Error('Photo export failed'); return response.blob(); }).then(data => new File([data], name, { type: 'image/jpeg' }));
    exportCache.set(cacheKey, promise);
    while (exportCache.size > 2) exportCache.delete(exportCache.keys().next().value);
    promise.catch(() => { if (exportCache.get(cacheKey) === promise) exportCache.delete(cacheKey); });
    return promise;
  }
  function prepareExport(photo) {
    const current = ++exportGeneration;
    exportFile = null; viewerStatus.textContent = '';
    viewerShare.hidden = !canShareFile(new File([''], 'photo.jpg', { type: 'image/jpeg' })); viewerShare.disabled = true;
    photoExport(photo, photo.ai && !viewerOriginalShown ? photo.ai : photo.full).then(file => {
      if (current !== exportGeneration) return;
      exportFile = file; viewerShare.hidden = !canShareFile(file); viewerShare.disabled = false;
      if (downloadPending) { downloadPending = false; viewerMore.removeAttribute('aria-busy'); saveExport(); }
    }).catch(() => {
      if (current !== exportGeneration) return;
      downloadPending = false; viewerMore.removeAttribute('aria-busy'); viewerStatus.textContent = "Couldn't prepare this photo.";
    });
  }
  function saveExport() {
    saveFile(exportFile, exportFile.name);
  }
  function saveFile(file, name) {
    const url = URL.createObjectURL(file), link = document.createElement('a');
    link.href = url; link.download = name; document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  // ZIP STORE records reference the original files; only CRC calculation reads their bytes.
  const crcTable = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let crc = i;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    crcTable[i] = crc >>> 0;
  }
  async function fileCrc(file) {
    let crc = 0xffffffff;
    for (let offset = 0; offset < file.size; offset += 1024 * 1024) {
      const bytes = new Uint8Array(await file.slice(offset, offset + 1024 * 1024).arrayBuffer());
      if (downloadCancelled) return 0;
      for (let i = 0; i < bytes.length; i++) crc = (crc >>> 8) ^ crcTable[(crc ^ bytes[i]) & 255];
    }
    return (crc ^ 0xffffffff) >>> 0;
  }
  function zipHeader(length, signature) {
    const bytes = new Uint8Array(length), view = new DataView(bytes.buffer);
    view.setUint32(0, signature, true);
    return { bytes, view };
  }
  function buildZip(entries) {
    const parts = [], central = []; let offset = 0, centralSize = 0;
    entries.forEach(entry => {
      const name = new TextEncoder().encode(entry.name), local = zipHeader(30, 0x04034b50), directory = zipHeader(46, 0x02014b50);
      local.view.setUint16(4, 20, true); local.view.setUint16(6, 0x800, true);
      local.view.setUint32(14, entry.crc, true); local.view.setUint32(18, entry.file.size, true); local.view.setUint32(22, entry.file.size, true); local.view.setUint16(26, name.length, true);
      directory.view.setUint16(4, 20, true); directory.view.setUint16(6, 20, true); directory.view.setUint16(8, 0x800, true);
      directory.view.setUint32(16, entry.crc, true); directory.view.setUint32(20, entry.file.size, true); directory.view.setUint32(24, entry.file.size, true); directory.view.setUint16(28, name.length, true); directory.view.setUint32(42, offset, true);
      parts.push(local.bytes, name, entry.file); central.push(directory.bytes, name);
      offset += local.bytes.length + name.length + entry.file.size; centralSize += directory.bytes.length + name.length;
    });
    const end = zipHeader(22, 0x06054b50);
    end.view.setUint16(8, entries.length, true); end.view.setUint16(10, entries.length, true); end.view.setUint32(12, centralSize, true); end.view.setUint32(16, offset, true);
    return new Blob([...parts, ...central, end.bytes], { type: 'application/zip' });
  }
  $('selection-download').addEventListener('click', async () => {
    if (deletingSelection || downloadingSelection || !selected.size) return;
    const photos = groups.official.photos.concat(groups.original.photos, groups.guest.photos).filter(photo => selected.has(photo.id) && canDelete(photo));
    if (!photos.length) return;
    downloadingSelection = true; downloadCancelled = false; selectionNotice = ''; updateSelection();
    let prepared = 0, failed = 0;
    const batches = Math.ceil(photos.length / 100);
    try {
      for (let batch = 0; batch < batches && !downloadCancelled; batch++) {
        const entries = [], names = new Set();
        for (const photo of photos.slice(batch * 100, (batch + 1) * 100)) {
          $('selection-count').textContent = 'Preparing ' + (prepared + failed + 1) + ' of ' + photos.length + '\u2026';
          try {
            const file = await photoExport(photo, photo.ai || photo.full);
            if (downloadCancelled) break;
            let name = file.name, suffix = 2;
            while (names.has(name)) name = file.name.replace(/\.jpg$/i, '') + '-' + suffix++ + '.jpg';
            const crc = photos.length > 1 ? await fileCrc(file) : 0;
            if (downloadCancelled) break;
            names.add(name); entries.push({ file, name, crc }); prepared++;
          } catch (error) { failed++; }
        }
        if (downloadCancelled) break;
        if (entries.length) {
          if (photos.length === 1) saveFile(entries[0].file, entries[0].name);
          else saveFile(buildZip(entries), 'subin-holiday-party-photos' + (batches > 1 ? '-' + (batch + 1) + '-of-' + batches : '') + '.zip');
        }
      }
      if (!downloadCancelled && failed) selectionNotice = prepared ? 'Downloaded ' + prepared + ' of ' + photos.length + ' photos. ' + failed + " couldn't be prepared." : "Couldn't prepare these photos.";
    } finally {
      downloadingSelection = false; updateSelection();
    }
  });
  const galleryDeleteConfirm = $('gallery-delete-confirm');
  let galleryDeleteResolve = null, galleryDeleteAccepted = false;
  const galleryDelete = StaffUI.menu($('gallery-delete-menu'), { width: 260, place: 'beside', onClose: () => {
    const resolve = galleryDeleteResolve, accepted = galleryDeleteAccepted;
    galleryDeleteResolve = null; galleryDeleteAccepted = false; resolve(accepted);
  } });
  function confirmGalleryDelete(trigger, count, multiple) {
    if (galleryDelete.trigger() === trigger) { galleryDelete.close(true); return Promise.resolve(false); }
    galleryDelete.close(false);
    $('gallery-delete-description').textContent = multiple ? count + ' photos will be deleted for everyone.' : 'This photo will be deleted for everyone.';
    galleryDeleteConfirm.textContent = multiple ? 'Delete ' + count + ' Photos' : 'Delete Photo';
    return new Promise(resolve => { galleryDeleteResolve = resolve; galleryDelete.open(trigger); });
  }
  galleryDeleteConfirm.addEventListener('click', () => { galleryDeleteAccepted = true; galleryDelete.close(false); });
  const viewerEnhance = $('viewer-enhance'), enhanceMenu = $('viewer-enhance-menu'), enhanceConfirm = $('viewer-enhance-confirm');
  const viewerMoreUi = StaffUI.menu(viewerMenu, { width: 230, place: 'beside' });
  const viewerDeleteUi = StaffUI.menu(viewerDeleteMenu, { width: 260, place: 'beside' });
  const viewerEnhanceUi = StaffUI.menu(enhanceMenu, { width: 310, place: 'beside' });
  const closeMenu = () => viewerMoreUi.close(false), closeDeleteMenu = () => viewerDeleteUi.close(false), closeEnhanceMenu = () => viewerEnhanceUi.close(false);
  viewerMore.addEventListener('click', () => {
    if (viewerMoreUi.isOpen()) { closeMenu(); return; }
    const photo = viewerList().find(item => item.id === viewerId); if (photo) prepareExport(photo);
    viewerMoreUi.open(viewerMore);
  });
  viewerDownload.addEventListener('click', () => {
    closeMenu(); viewerMore.focus();
    if (!exportFile) { downloadPending = true; viewerMore.setAttribute('aria-busy', 'true'); const photo = viewerList().find(item => item.id === viewerId); if (photo) prepareExport(photo); return; }
    saveExport();
  });
  viewerShare.addEventListener('click', () => {
    closeMenu(); viewerMore.focus();
    if (!exportFile || !canShareFile(exportFile)) return;
    navigator.share({ files: [exportFile], title: 'Subin Holiday Party' }).catch(error => { if (error.name !== 'AbortError') viewerStatus.textContent = "Couldn't share this photo."; });
  });
  $('viewer-hide').addEventListener('click', () => { const photo = viewerList().find(item => item.id === viewerId); closeMenu(); if (photo && role === 'admin') setHidden([photo], !photo.hidden); });
  // DEMO: hold Compare to see the original.
  const compare = $('viewer-compare');
  function compareOriginal(value) { if (!viewerId) return; viewerOriginalShown = value; renderViewer(true); }
  compare.addEventListener('pointerdown', event => { event.preventDefault(); compare.setPointerCapture(event.pointerId); compareOriginal(true); });
  ['pointerup', 'pointercancel', 'lostpointercapture', 'blur'].forEach(type => compare.addEventListener(type, () => compareOriginal(false)));
  compare.addEventListener('keydown', event => { if ((event.key === ' ' || event.key === 'Enter') && !event.repeat) { event.preventDefault(); compareOriginal(true); } });
  compare.addEventListener('keyup', event => { if (event.key === ' ' || event.key === 'Enter') { event.preventDefault(); compareOriginal(false); } });
  viewerOriginal.addEventListener('click', () => { closeMenu(); viewerMore.focus(); viewerOriginalShown = !viewerOriginalShown; renderViewer(); });
  viewerDelete.addEventListener('click', () => {
    if (viewerDeleteUi.isOpen()) { closeDeleteMenu(); return; }
    if (viewerId) viewerDeleteUi.open(viewerDelete);
  });
  viewerDeleteConfirm.addEventListener('click', async () => {
    closeDeleteMenu(); if (!viewerId || viewerDeleting) return;
    const id = viewerId; viewerDeleting = true; viewerDelete.disabled = true;
    try {
      const result = await jsonRequest(api, { action: 'delete', session: session, id: id });
      if ([401, 403].includes(result.response.status)) { expire(session); return; }
      if (!result.response.ok) throw new Error('Delete failed');
      // Remove it locally so the viewer moves to the next photo right away; the list call confirms.
      groups.official.photos = groups.official.photos.filter(item => item.id !== id); groups.original.photos = groups.original.photos.filter(item => item.id !== id); groups.guest.photos = groups.guest.photos.filter(item => item.id !== id);
      if (viewerId === id) { renderViewer(); if (!viewer.hidden) $('viewer-close').focus(); }
      rev = null; await list();
    } catch (error) { viewerStatus.textContent = "Couldn't delete this photo."; }
    finally { viewerDeleting = false; viewerDelete.disabled = false; }
  });
  $('viewer-close').addEventListener('click', () => closeViewer(true));
  $('viewer-prev').addEventListener('click', () => movePhoto(-1)); $('viewer-next').addEventListener('click', () => movePhoto(1));
  viewerEnhance.addEventListener('click', () => {
    const photo = viewerList().find(item => item.id === viewerId);
    if (!photo) return;
    if (photo.aiStatus === 'none') { enhancePhotos([photo.id]); return; }
    if (viewerEnhanceUi.isOpen()) { closeEnhanceMenu(); return; }
    viewerEnhanceUi.open(viewerEnhance);
  });
  enhanceConfirm.addEventListener('click', async () => {
    closeEnhanceMenu(); const photo = viewerList().find(item => item.id === viewerId); if (!photo) return;
    viewerEnhance.disabled = true;
    try {
      const result = await jsonRequest(api, { action: 'reenhance', session: session, ids: [photo.id] });
      if (!result.response.ok || !result.data.ok || !result.data.updated) throw new Error('Reenhance failed');
      photo.aiStatus = 'queued'; renderGallery(allPhotos); if (viewerId === photo.id) renderViewer(true);
      rev = null; await list();
    } catch (error) { viewerStatus.textContent = "Couldn't enhance this photo again."; }
    finally { viewerEnhance.disabled = false; }
  });
  $('viewer-revert').addEventListener('click', async () => {
    closeEnhanceMenu(); const photo = viewerList().find(item => item.id === viewerId); if (!photo) return;
    viewerEnhance.disabled = true;
    try {
      const result = await jsonRequest(api, { action: 'revert', session: session, ids: [photo.id] });
      if (!result.response.ok || !result.data.ok || !result.data.updated) throw new Error('Revert failed');
      photo.aiStatus = 'none'; photo.ai = null; viewerOriginalShown = false;
      for (const key of exportCache.keys()) if (key.startsWith(photo.id + '|')) exportCache.delete(key);
      rev = null; await list();
      if (viewerId === photo.id && !viewer.hidden) viewerStatus.textContent = 'Moved back to Originals.';
    } catch (error) { viewerStatus.textContent = "Couldn't go back to the original. Try again."; }
    finally { viewerEnhance.disabled = false; }
  });
  document.addEventListener('keydown', event => {
    if (viewer.hidden) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      if (viewerEnhanceUi.isOpen()) viewerEnhanceUi.close(true);
      else if (viewerDeleteUi.isOpen()) viewerDeleteUi.close(true);
      else if (viewerMoreUi.isOpen()) viewerMoreUi.close(true);
      else closeViewer(true);
      return;
    }
    if ((event.key === 'ArrowLeft' || event.key === 'ArrowRight') && !viewerMoreUi.isOpen() && !viewerDeleteUi.isOpen() && !viewerEnhanceUi.isOpen()) { event.preventDefault(); movePhoto(event.key === 'ArrowLeft' ? -1 : 1); }
  });
  // Shared gestures keep taps, swipes and zoom mutually exclusive.
  const viewerStage = document.querySelector('.photos-viewer-image');
  const viewerZoom = window.PhotoZoom.attach(viewerStage, viewerStage.querySelector('.photo-zoom-layer'), {
    active: () => !viewer.hidden && !viewerMoreUi.isOpen() && !viewerDeleteUi.isOpen() && !viewerEnhanceUi.isOpen(),
    onTap: () => { closeMenu(); closeDeleteMenu(); viewer.classList.toggle('is-immersive'); },
    onSwipe: delta => movePhoto(delta), onClose: () => closeViewer(true)
  });
  // T535: a double press on Back must not act on the page underneath (Lock sits below it).
  $('workspace').addEventListener('click', event => { const since = Date.now() - viewerClosedAt; if (since < 400 || (since < 1000 && event.detail > 1)) { event.preventDefault(); event.stopPropagation(); } }, true);
  // Android Back closes the viewer without leaving the page.
  window.addEventListener('popstate', () => {
    const state = history.state;
    if (state && state.photosViewer) return;
    const wasOpen = !viewer.hidden;
    if (wasOpen) { viewerHistory = false; closeViewer(false); }
    if (!(state && state.photosGallery)) {
      if (wasOpen || Date.now() - viewerClosedAt < 1000) history.forward();
      else history.back();
    }
  });
  $('login-form').addEventListener('submit', async function (event) {
    event.preventDefault(); $('login-message').textContent = '';
    const button = event.currentTarget.querySelector('button'); button.disabled = true;
    try {
      const result = await jsonRequest(door, { action: 'login', pin: $('pin').value }); $('pin').value = '';
      if (!result.response.ok) { $('login-message').textContent = 'Could not unlock. Check your PIN and try again.'; return; }
      if (result.data.role === 'door') { await jsonRequest(door, { action: 'logout', session: result.data.session }).catch(() => {}); $('login-message').textContent = "This PIN can't upload photos."; return; }
      if (!['admin', 'photographer'].includes(result.data.role)) throw new Error('Unknown role');
      save(result.data.session, result.data.role); rev = null; show(true); await list(); processQueue();
    } catch (error) { $('login-message').textContent = 'Could not connect. Please try again.'; }
    finally { button.disabled = false; }
  });
  $('lock').addEventListener('click', function () {
    closeViewer(true);
    endSelection();
    activeFilter = 'all'; filterUi.close(false);
    const old = session; generation++; save(null, null); show(false); rev = null;
    cancelQueueTimer();
    queue.forEach(item => { if (item.preview) URL.revokeObjectURL(item.preview); }); queue.length = 0; $('queue').replaceChildren(); renderQueue(); $('official-gallery').replaceChildren(); $('original-gallery').replaceChildren(); $('guest-gallery').replaceChildren(); galleryCards.clear(); groups.official.limit = 30; groups.original.limit = 30; groups.guest.limit = 30; galleryReady = false;
    if (old) jsonRequest(door, { action: 'logout', session: old }).catch(() => {});
  });
  function addFiles(files, final = false) {
    // DEMO: uploads are disabled.
    return;
    if (!files.length) return;
    setFilter('all');
    clearNotice();
    cancelQueueTimer();
    Array.from(files).forEach(file => {
      const raw = /\.(nef|cr2|cr3|arw|dng|raf|orf|rw2|pef|srw)$/i.test(file.name);
      const item = { file, final, preview: null, status: raw ? "RAW files aren't supported. Please upload JPEG." : 'Queued' }; queue.push(item);
    });
    renderQueue(); processQueue();
  }
  const filterButton = $('photo-filter'), filterMenu = $('filter-menu');
  const filterItems = Array.from(filterMenu.querySelectorAll('[role=menuitemradio]'));
  const filterUi = StaffUI.menu(filterMenu, { width: 230, place: 'over', initialFocus: () => filterItems.find(item => item.dataset.filter === activeFilter) });
  function setFilter(filter) {
    if (filter === activeFilter) return;
    activeFilter = filter; selected.clear(); selectionAnchor = null; selectionNotice = '';
    Object.values(groups).forEach(group => { group.limit = 30; });
    renderGallery(allPhotos);
  }
  filterButton.addEventListener('click', () => { if (filterUi.isOpen()) filterUi.close(true); else filterUi.open(filterButton); });
  filterItems.forEach(item => item.addEventListener('click', () => { setFilter(item.dataset.filter); filterUi.close(true); }));
  $('filter-clear').addEventListener('click', () => { setFilter('all'); filterButton.focus(); });
  const uploadButton = $('add-photos'), uploadMenu = $('upload-menu');
  const uploadUi = StaffUI.menu(uploadMenu, { width: 280, place: 'over', align: 'center' });
  uploadButton.addEventListener('click', () => {
    $('take-photo').hidden = !matchMedia('(pointer: coarse)').matches;
    if (uploadUi.isOpen()) uploadUi.close(true); else uploadUi.open(uploadButton);
  });
  let noticeTimer, noticeFadeTimer;
  function clearNotice() {
    clearTimeout(noticeTimer); clearTimeout(noticeFadeTimer);
    const connection = $('connection');
    connection.classList.remove('notice', 'is-fading');
    connection.textContent = navigator.onLine ? '' : 'Offline. Uploads will resume when you reconnect.';
  }
  function dismissNotice() {
    clearTimeout(noticeTimer); clearTimeout(noticeFadeTimer);
    const connection = $('connection');
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { clearNotice(); return; }
    connection.classList.add('is-fading');
    noticeFadeTimer = setTimeout(clearNotice, 300);
  }
  function showNotice(text) {
    clearNotice();
    if (!navigator.onLine) return;
    const connection = $('connection'), message = document.createElement('span'), button = document.createElement('button');
    message.textContent = text; button.type = 'button'; button.className = 'notice-dismiss';
    button.setAttribute('aria-label', 'Dismiss'); button.textContent = '\u00d7';
    button.addEventListener('click', dismissNotice);
    connection.classList.add('notice'); connection.append(message, button);
    noticeTimer = setTimeout(dismissNotice, 6000);
  }
  [['take-photo', 'files-camera'], ['choose-files', 'files-browse'], ['upload-final', 'files-final']].forEach(([option, input]) => {
    $(option).addEventListener('click', () => { uploadUi.close(true); $(input).click(); });
    $(input).addEventListener('change', function () {
      if (!this.files.length) showNotice('No files were received. Try again and tap Select or Done after choosing.');
      addFiles(this.files, input === 'files-final'); this.value = '';
    });
    $(input).addEventListener('cancel', () => { showNotice('No files were received. Try again and tap Select or Done after choosing.'); });
  });
  const zone = document.body;
  let internalDrag = false;
  document.addEventListener('dragstart', event => {
    internalDrag = true;
    event.preventDefault();
  });
  document.addEventListener('dragend', () => { internalDrag = false; });
  // A canceled dragstart may end with pointerup instead of dragend.
  document.addEventListener('pointerup', () => { internalDrag = false; });
  const isExternalFileDrag = event => !internalDrag && event.dataTransfer && Array.from(event.dataTransfer.types).includes('Files');
  ['dragenter', 'dragover'].forEach(type => zone.addEventListener(type, event => {
    event.preventDefault();
    if (isExternalFileDrag(event)) zone.classList.add('dragging');
    else zone.classList.remove('dragging');
  }));
  zone.addEventListener('dragleave', event => { event.preventDefault(); zone.classList.remove('dragging'); });
  zone.addEventListener('drop', event => {
    event.preventDefault();
    zone.classList.remove('dragging');
    if (isExternalFileDrag(event)) addFiles(event.dataTransfer.files);
    internalDrag = false;
  });
  function renderQueue() {
    const pending = queue.some(item => item.status === 'Queued' || item.status === 'Uploading');
    const failed = queue.some(item => !['Queued', 'Uploading', 'Uploaded'].includes(item.status));
    if (!pending && failed) removeQueueItems(item => item.status === 'Uploaded');
    dismissQueue.hidden = pending || !failed;
    $('count').hidden = queue.length === 0;
    $('count').textContent = queue.filter(item => item.status === 'Uploaded').length + ' of ' + queue.length + ' uploaded';
    const list = $('queue');
    queue.forEach(item => {
      if (!item.row) {
        const row = document.createElement('li'), preview = document.createElement('div'), details = document.createElement('div'), name = document.createElement('span'), status = document.createElement('span'), retry = document.createElement('button');
        preview.className = 'queue-preview'; details.className = 'details'; name.textContent = item.file.name; if (item.final) { const tag = document.createElement('span'); tag.className = 'ui-badge is-on-photo'; tag.textContent = 'Final'; name.append(' ', tag); } status.className = 'status';
        retry.type = 'button'; retry.className = 'ui-button is-secondary is-small'; retry.textContent = 'Retry'; retry.addEventListener('click', () => { cancelQueueTimer(); item.status = 'Queued'; renderQueue(); processQueue(); });
        details.append(name, status); row.append(preview, details, retry); list.append(row); item.row = row;
      }
      item.row.querySelector('.status').textContent = item.status;
      item.row.querySelector('button').hidden = item.status !== 'Error';
    });
    if (queue.length && !pending && !failed && !queueTimer) {
      queueFadeTimer = setTimeout(() => queuePanel.classList.add('is-fading'), 2700);
      queueTimer = setTimeout(() => { cancelQueueTimer(); removeQueueItems(() => true); renderQueue(); }, 3000);
    }
  }
  function blob(canvas, quality) { return new Promise((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error('Encoding failed')), 'image/jpeg', quality)); }
  async function encode(bitmap, max, quality, limit) {
    let scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
    for (let attempt = 0; attempt < 12; attempt++) {
      const canvas = document.createElement('canvas'); canvas.width = Math.max(1, Math.round(bitmap.width * scale)); canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const result = await blob(canvas, quality); canvas.width = canvas.height = 1;
      if (result.size <= limit) return result;
      if (quality > .5) quality -= .1; else scale *= .8;
    }
    throw new Error('Image too large');
  }
  // Read only the bounded EXIF header before the upload strips metadata.
  async function photoTakenAt(file) {
    try {
      const view = new DataView(await file.slice(0, 256 * 1024).arrayBuffer()), length = view.byteLength;
      if (length < 4 || view.getUint16(0) !== 0xffd8) return null;
      let pos = 2, base = 0, end = 0;
      while (pos + 4 <= length && view.getUint8(pos) === 0xff) {
        const marker = view.getUint8(pos + 1), size = view.getUint16(pos + 2);
        if (size < 2 || pos + 2 + size > length) return null;
        if (marker === 0xe1 && size >= 14 && view.getUint32(pos + 4) === 0x45786966 && view.getUint16(pos + 8) === 0) { base = pos + 10; end = pos + 2 + size; break; }
        if (marker === 0xda || marker === 0xd9) return null;
        pos += size + 2;
      }
      if (!base || base + 8 > end) return null;
      const order = view.getUint16(base), little = order === 0x4949;
      if ((!little && order !== 0x4d4d) || view.getUint16(base + 2, little) !== 42) return null;
      const u16 = at => { if (at < base || at + 2 > end) throw Error('EXIF bounds'); return view.getUint16(at, little); };
      const u32 = at => { if (at < base || at + 4 > end) throw Error('EXIF bounds'); return view.getUint32(at, little); };
      function entries(offset) {
        const at = base + offset, count = u16(at), result = {};
        if (count > 512 || at + 2 + count * 12 > end) throw Error('EXIF bounds');
        for (let i = 0; i < count; i++) {
          const entry = at + 2 + i * 12, tag = u16(entry), type = u16(entry + 2), n = u32(entry + 4);
          if (tag === 0x8769 && type === 4 && n === 1) result[tag] = u32(entry + 8);
          if ([0x9003, 0x9011, 0x0132].includes(tag) && type === 2 && n > 0 && n <= 64) {
            const start = n <= 4 ? entry + 8 : base + u32(entry + 8);
            if (start < base || start + n > end) throw Error('EXIF bounds');
            let value = ''; for (let j = 0; j < n && view.getUint8(start + j); j++) value += String.fromCharCode(view.getUint8(start + j));
            result[tag] = value;
          }
        }
        return result;
      }
      const main = entries(u32(base + 4)), exif = main[0x8769] ? entries(main[0x8769]) : {};
      const match = /^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})$/.exec(exif[0x9003] || main[0x0132] || '');
      if (!match) return null;
      const parts = match.slice(1).map(Number), local = Date.UTC(parts[0], parts[1] - 1, parts[2], parts[3], parts[4], parts[5]);
      const check = new Date(local);
      if (check.getUTCFullYear() !== parts[0] || check.getUTCMonth() !== parts[1] - 1 || check.getUTCDate() !== parts[2] || parts[3] > 23 || parts[4] > 59 || parts[5] > 59) return null;
      let timestamp, offset = /^([+-])(\d{2}):(\d{2})$/.exec(exif[0x9011] || '');
      if (offset) {
        if (+offset[2] > 23 || +offset[3] > 59) return null;
        timestamp = local - (offset[1] === '+' ? 1 : -1) * (+offset[2] * 60 + +offset[3]) * 60000;
      } else {
        const format = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
        timestamp = local;
        for (let i = 0; i < 2; i++) {
          const values = {}; format.formatToParts(new Date(timestamp)).forEach(part => { values[part.type] = +part.value; });
          timestamp += local - Date.UTC(values.year, values.month - 1, values.day, values.hour, values.minute, values.second);
        }
      }
      return new Date(timestamp).toISOString().replace('.000Z', 'Z');
    } catch (error) { return null; }
  }
  async function upload(item, currentSession) {
    let bitmap;
    try { bitmap = await createImageBitmap(item.file, { imageOrientation: 'from-image' }); }
    catch (error) { const unsupported = new Error('Unsupported image'); unsupported.unsupportedImage = true; throw unsupported; }
    try {
      const full = await encode(bitmap, 2400, .85, 3 * 1024 * 1024), thumb = await encode(bitmap, 480, .75, 300 * 1024), display = await encode(bitmap, 2048, .85, 1024 * 1024);
      if (!item.preview && queue.includes(item)) {
        item.preview = URL.createObjectURL(thumb); const img = document.createElement('img'); img.alt = ''; img.src = item.preview; item.row.querySelector('.queue-preview').append(img);
      }
      const form = new FormData(); form.append('action', 'upload'); form.append('session', currentSession); form.append('name', item.file.name); const takenAt = await photoTakenAt(item.file); if (takenAt) form.append('takenAt', takenAt); if (item.final) form.append('final', '1'); form.append('full', full, 'photo.jpg'); form.append('thumb', thumb, 'thumb.jpg'); form.append('display', display, 'display.jpg');
      for (let attempt = 0; attempt < 2; attempt++) {
        if (currentSession !== session || !navigator.onLine) throw new Error('Upload interrupted');
        let response;
        try { response = await fetch(api, { method: 'POST', body: form, cache: 'no-store' }); }
        catch (error) { if (attempt || currentSession !== session || !navigator.onLine) throw error; }
        if (response && response.ok) { const data = await response.json().catch(() => null); return data && data.photo; }
        if (response && [401, 403, 404].includes(response.status)) { expire(currentSession); throw new Error('Session expired'); }
        if (attempt || (response && response.status < 500) || currentSession !== session) throw new Error('Upload failed');
        await new Promise(resolve => setTimeout(resolve, 2000));
        if (currentSession !== session || !navigator.onLine) throw new Error('Upload interrupted');
      }
    } finally { bitmap.close(); }
  }
  async function processQueue() {
    if (running || !session || !navigator.onLine) return;
    running = true; const run = generation;
    try {
      while (session && navigator.onLine && run === generation) {
        const item = queue.find(entry => entry.status === 'Queued'); if (!item) break;
        item.status = 'Uploading'; renderQueue(); const offlineAtStart = offlineGeneration;
        try { const photo = await upload(item, session); if (run !== generation) break; item.status = 'Uploaded'; if (photo && photo.id) renderGallery([photo].concat(allPhotos.filter(entry => entry.id !== photo.id))); else list(); }
        catch (error) { if (run !== generation) break; item.status = error.unsupportedImage ? "This file isn't a supported image." : !navigator.onLine || offlineAtStart !== offlineGeneration ? 'Queued' : 'Error'; }
        renderQueue();
      }
    } finally { running = false; if (run !== generation && session) processQueue(); else if (session) list(); }
  }
  function connectivity() { clearNotice(); if (navigator.onLine) { processQueue(); list(); } }
  window.addEventListener('online', connectivity); window.addEventListener('offline', function () { offlineGeneration++; connectivity(); });

  document.addEventListener('visibilitychange', () => { if (!document.hidden) list(); });
  // DEMO: poll faster only during enhancement.
  setInterval(() => { if (!document.hidden && allPhotos.some(photo => ['queued', 'running'].includes(photo.aiStatus))) list(); }, 1000);
  setInterval(() => { if (!document.hidden && (!uploading() || Date.now() - lastList >= 30000)) list(); }, 10000);
  if (session && ['admin', 'photographer'].includes(role)) { show(true); list(); } else show(false);
  connectivity();
}());
