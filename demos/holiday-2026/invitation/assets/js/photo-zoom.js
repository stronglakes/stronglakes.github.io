// Shared photo viewer gestures.
(function () {
  window.PhotoZoom = { attach: function (stage, layer, options) {
    let scale = 1, x = 0, y = 0, frame = 0, timer = 0, lastTap = 0;
    let start = null, pinch = null, moved = false, multi = false;
    const pointers = new Map();
    function paint(animated) {
      layer.classList.toggle('is-zoom-animating', animated);
      stage.classList.toggle('is-zoomed', scale > 1);
      layer.style.willChange = scale > 1 ? 'transform' : '';
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(function () { layer.style.transform = `translate(${x}px, ${y}px) scale(${scale})`; });
    }
    function constrain() {
      if (scale <= 1) { scale = 1; x = y = 0; return; }
      const img = layer.querySelectorAll(':scope > img')[1], w = stage.clientWidth, h = stage.clientHeight;
      const fit = img.naturalWidth && img.naturalHeight ? Math.min(w / img.naturalWidth, h / img.naturalHeight) : 0;
      const iw = fit ? img.naturalWidth * fit : w, ih = fit ? img.naturalHeight * fit : h;
      function limit(value, size, view) {
        const edge = (view - size) / 2;
        return size * scale <= view ? view / 2 - scale * view / 2 : Math.max(view - scale * (edge + size), Math.min(-scale * edge, value));
      }
      x = limit(x, iw, w); y = limit(y, ih, h);
    }
    function zoom(next, px, py, animated) {
      next = Math.max(1, Math.min(5, next));
      const factor = next / scale;
      x = px - (px - x) * factor; y = py - (py - y) * factor; scale = next;
      constrain(); paint(animated);
    }
    function point(event) { const rect = stage.getBoundingClientRect(); return { x: event.clientX - rect.left, y: event.clientY - rect.top }; }
    function midpoint() {
      const points = Array.from(pointers.values()), a = points[0], b = points[1];
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, distance: Math.hypot(a.x - b.x, a.y - b.y) };
    }
    stage.addEventListener('wheel', function (event) {
      event.preventDefault(); const p = point(event);
      zoom(scale * Math.exp(-event.deltaY * .002), p.x, p.y, false);
    }, { passive: false });
    stage.addEventListener('pointerdown', function (event) {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      const p = point(event); pointers.set(event.pointerId, p); stage.setPointerCapture(event.pointerId);
      if (pointers.size === 1) { start = { x: p.x, y: p.y, zoomed: scale > 1 }; moved = false; multi = false; }
      if (pointers.size === 2) { multi = true; clearTimeout(timer); lastTap = 0; pinch = midpoint(); }
      if (scale > 1) stage.classList.add('is-grabbing');
    });
    stage.addEventListener('pointermove', function (event) {
      if (!pointers.has(event.pointerId)) return;
      const previous = pointers.get(event.pointerId), p = point(event); pointers.set(event.pointerId, p);
      if (start && Math.hypot(p.x - start.x, p.y - start.y) > 8) moved = true;
      if (pointers.size >= 2 && pinch) {
        const current = midpoint(); x += current.x - pinch.x; y += current.y - pinch.y;
        zoom(scale * current.distance / (pinch.distance || 1), current.x, current.y, false); pinch = current;
      } else if (scale > 1) { x += p.x - previous.x; y += p.y - previous.y; constrain(); paint(false); }
    });
    function end(event) {
      if (!pointers.has(event.pointerId)) return;
      const p = point(event); pointers.delete(event.pointerId); pinch = null;
      if (pointers.size) return;
      stage.classList.remove('is-grabbing'); if (!start) return;
      const dx = p.x - start.x, dy = p.y - start.y;
      if (event.type !== 'pointercancel' && !multi && !start.zoomed && scale === 1 && moved) {
        if (dy > 90 && dy > Math.abs(dx)) options.onClose();
        else if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) options.onSwipe(dx > 0 ? -1 : 1);
      } else if (event.type !== 'pointercancel' && !multi && !moved) {
        const now = Date.now();
        if (now - lastTap < 250) { clearTimeout(timer); lastTap = 0; zoom(scale > 1 ? 1 : 2.5, p.x, p.y, true); }
        else { lastTap = now; timer = setTimeout(function () { lastTap = 0; options.onTap(); }, 250); }
      }
      start = null;
    }
    stage.addEventListener('pointerup', end); stage.addEventListener('pointercancel', end);
    const viewer = stage.closest('.photos-viewer');
    ['gesturestart', 'gesturechange'].forEach(function (name) { viewer.addEventListener(name, function (event) { event.preventDefault(); }, { passive: false }); });
    function reset() { clearTimeout(timer); lastTap = 0; scale = 1; x = y = 0; paint(true); }
    window.addEventListener('resize', reset);
    document.addEventListener('keydown', function (event) {
      if (!options.active() || !['+', '=', '-', '0'].includes(event.key)) return;
      event.preventDefault();
      if (event.key === '0') reset();
      else zoom(scale * (event.key === '-' ? 1 / 1.3 : 1.3), stage.clientWidth / 2, stage.clientHeight / 2, false);
    });
    return { reset: reset, isZoomed: function () { return scale > 1; } };
  } };
}());
