/* App: data loading, input, labels, search, info card, tours, layers UI */
(function (E) {
  'use strict';
  const { DEG, R, V, clamp, lerp, smooth } = E;
  const $ = (id) => document.getElementById(id);
  const canvas = $('gl'), st = E.cam;
  const prog = (f, m) => { $('lbar').style.width = (f * 100) + '%'; if (m) $('lmsg').textContent = m; };
  const j = (u) => fetch(u).then(r => { if (!r.ok) throw new Error(u); return r.json(); });
  const PARTS = { 'data/roads.bin.txt': 2, 'img/etopo16': 3 };
  const getParts = async (u, kind) => { const n = PARTS[u]; if (!n) { const r = await fetch(u + (kind === 'img' ? '.png' : '')); if (!r.ok) throw new Error(u); return kind === 'txt' ? r.text() : r.blob(); } const out = []; for (let i = 1; i <= n; i++) { const r = await fetch(u + (kind === 'img' ? '.part' : '.part') + i); if (!r.ok) throw new Error(u); out.push(kind === 'txt' ? await r.text() : await r.blob()); } return kind === 'txt' ? out.join('') : new Blob(out, { type: 'image/png' }); };
  const b = (u) => getParts(u + '.txt', 'txt').then(async (t) => { // gzip + base64 packed binary
    const bin = atob(t), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return new Response(new Blob([u8]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  });
  const im = (u) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error(u)); i.src = u; });
  E.layers.landmarks = true; E.layers.labels = true; E.layers.peaks = true; E.layers.airports = true;

  /* ---------- features ---------- */
  const F = []; const byType = {};
  function addF(o) { if (!o.name) return o; o.name = String(o.name); o.dir = E.dirLL(o.lat * DEG, o.lon * DEG); o.p = V.mul(o.dir, R); o.id = F.length; F.push(o); (byType[o.type] || (byType[o.type] = [])).push(o); return o; }
  const fmtPop = (n) => n >= 1e6 ? (n / 1e6).toFixed(n >= 1e7 ? 0 : 1) + ' million' : n >= 1e3 ? Math.round(n / 1e3) + ',' + String(Math.round(n % 1e3)).padStart(3, '0').slice(0, 3) : String(n);
  const fmtNum = (n) => Math.round(n).toLocaleString('en-US');
  function fmtLL(lat, lon) { return Math.abs(lat).toFixed(4) + '° ' + (lat >= 0 ? 'N' : 'S') + ', ' + Math.abs(lon).toFixed(4) + '° ' + (lon >= 0 ? 'E' : 'W'); }
  const fmtDist = (km) => km >= 100 ? fmtNum(km) + ' km' : km >= 1 ? km.toFixed(1) + ' km' : Math.round(km * 1000) + ' m';

  function ingest(D) {
    for (const c of D.countries) addF({ type: 'country', name: c[0], lat: c[1], lon: c[2], pop: c[3], rank: c[4], sub: c[5], iso: c[6] });
    for (const r of D.regions.marine) addF({ type: r[3] === 'ocean' ? 'ocean' : 'marine', name: r[0], lat: r[1], lon: r[2], kind: r[3], rank: r[4] });
    for (const r of D.regions.land) addF({ type: 'land', name: r[0], lat: r[1], lon: r[2], kind: r[3], rank: r[4] });
    const seen = new Set();
    for (const p of D.places) { seen.add(p[0] + '|' + Math.round(p[1] * 4) + '|' + Math.round(p[2] * 4)); addF({ type: 'city', name: p[0], lat: p[1], lon: p[2], pop: p[3], country: p[4], admin: p[5] }); }
    for (const p of D.places2) { const k = p[0] + '|' + Math.round(p[1] * 4) + '|' + Math.round(p[2] * 4); if (seen.has(k)) continue; addF({ type: 'city', name: p[0], lat: p[1], lon: p[2], pop: p[3], country: p[4], admin: p[5] }); }
    for (const p of D.peaks) addF({ type: 'peak', name: p[0], lat: p[1], lon: p[2], elev: p[3], kind: p[4] });
    for (const p of D.volcanoes) addF({ type: 'volcano', name: p[0], lat: p[1], lon: p[2], elev: p[3], kind: p[4], country: p[5], status: (p[6] || '').trim() });
    for (const p of D.airports) addF({ type: 'airport', name: p[0], lat: p[1], lon: p[2], code: p[3], size: p[4] });
    for (const p of D.ports) addF({ type: 'port', name: p[0], lat: p[1], lon: p[2] });
    for (const L of E.LANDMARKS) addF({ type: 'landmark', name: L.name, lat: L.lat, lon: L.lon, sub: L.sub, h: L.h, id2: L.id });
    // peaks that are mountains shouldn't double as volcano markers: nothing else needed
  }

  /* ---------- labels ---------- */
  const labelsEl = $('labels'), pool = new Map();
  let shown = [];
  function popMinFor(W) { return 5e6 * Math.pow(W / 6000, 1.4); }
  function wantLabel(f, W, rng) {
    switch (f.type) {
      case 'country': return rng > 650 && rng < 16000 ? clamp((rng - 650) / 500, 0, 1) * (rng > 9000 ? clamp((16000 - rng) / 4000, 0, 1) : 1) * (0.8 + 0.2 * clamp(f.rank / 5, 0, 1)) : 0;
      case 'ocean': return rng > 3500 ? clamp((rng - 3500) / 2500, 0, 1) * clamp((60000 - rng) / 20000, 0, 1) : 0;
      case 'marine': return W < 20000 / Math.pow(2, f.rank * 0.8) + 300 && W > 12 ? 1 : 0;
      case 'land': return W < 11000 / Math.pow(2, f.rank * 0.9) + 100 && W > 8 ? 1 : 0;
      case 'city': return f.pop > popMinFor(W) && W < 9000 ? 1 : 0;
      case 'peak': return W < 400 + f.elev * 0.9 && W > 3 ? 1 : 0;
      case 'volcano': return W < 600 + (f.elev > 0 ? f.elev * 0.1 : 0) && W > 3 && E.layers.peaks ? 1 : 0;
      case 'airport': return W < (f.size === 'large' ? 1200 : f.size === 'mid' ? 450 : 200) && W > 1 ? 1 : 0;
      case 'port': return W < 160 && W > 1 ? 1 : 0;
      case 'landmark': return W < 2400 && E.layers.landmarks ? 1 : 0;
    }
    return 0;
  }
  const prioOf = (f) => ({ landmark: 100, country: 90, ocean: 80, city: 20 + Math.log10(f.pop + 10) * 8, marine: 55 - (f.rank || 0), land: 48 - (f.rank || 0), peak: 45 + f.elev / 400, volcano: 38, airport: f.size === 'large' ? 40 : 28, port: 24 })[f.type] || 10;
  const hCache = new Map();
  function surfaceP(f) {
    let h = f.type === 'peak' || f.type === 'volcano' ? Math.max(f.elev, 0) / 1000 : (f.type === 'city' || f.type === 'airport' || f.type === 'landmark') && st.alt < 400 ? (hCache.has(f.id) ? hCache.get(f.id) : (hCache.set(f.id, E.groundKm(f.lat * DEG, f.lon * DEG, 0.4)), hCache.get(f.id))) : 0;
    const k = R + h * st.exag; return [f.dir[0] * k, f.dir[1] * k, f.dir[2] * k];
  }
  function updateLabels() {
    const vis = E.layers.labels;
    if (!vis) { for (const [k, el] of pool) { el.style.display = 'none'; } shown = []; return; }
    const W = st.range * 1.15, rng = st.range, cl = V.len(st.C);
    const cands = [];
    const camDir = V.mul(st.C, 1 / cl);
    for (const f of F) {
      const w = wantLabel(f, W, rng); if (w <= 0) continue;
      const dd = V.dot(camDir, f.dir);
      if (dd < R / cl - 0.02) continue; // beyond horizon
      cands.push([f, w]);
    }
    const out = [];
    for (const [f, w] of cands) {
      const P = surfaceP(f); if (!E.visibleFromCam(P)) continue;
      const q = E.project(P); if (!q.ok) continue;
      // fade labels hugging the horizon
      const nrm = f.dir, toC = V.norm(V.sub(st.C, P)), grazing = V.dot(nrm, toC);
      if (grazing < 0.06) continue;
      out.push({ f, x: q.x, y: q.y, w, pr: prioOf(f) * (0.6 + 0.4 * clamp(grazing * 2, 0, 1)) + (f.type === 'country' ? 0 : 0) });
    }
    out.sort((a, b) => b.pr - a.pr);
    const boxes = [], keep = [], max = innerWidth < 700 ? 55 : 120;
    for (const o of out) {
      if (keep.length >= max) break;
      const f = o.f, size = f.type === 'country' ? 8.6 * (f.name.length) + 14 : f.type === 'ocean' ? 14 * f.name.length : 6.4 * f.name.length + 18;
      const h = f.type === 'ocean' ? 22 : 17, pad = f.type === 'country' || f.type === 'ocean' ? 14 : 3;
      const x0 = (f.type === 'country' || f.type === 'ocean' || f.type === 'marine' ? o.x - size / 2 : o.x - 6) , y0 = o.y - h / 2;
      let hit = false;
      for (const bx of boxes) if (x0 < bx[2] + pad && x0 + size > bx[0] - pad && y0 < bx[3] + 2 && y0 + h > bx[1] - 2) { hit = true; break; }
      if (hit) continue;
      boxes.push([x0, y0, x0 + size, y0 + h]); o.x0 = x0; o.y0 = y0; keep.push(o);
    }
    const used = new Set();
    for (const o of keep) {
      const f = o.f; let el = pool.get(f.id);
      if (!el) {
        el = document.createElement('div'); el.className = 'lb ' + (f.type === 'city' ? 'city' + (f.pop > 3e6 ? ' big' : '') : f.type === 'ocean' ? 'ocean' : f.type);
        const txt = f.type === 'peak' ? f.name + ' · ' + fmtNum(f.elev) + ' m' : f.type === 'airport' ? f.name + (f.code ? ' (' + f.code + ')' : '') : f.name;
        el.innerHTML = (['country', 'ocean', 'marine', 'land'].includes(f.type) ? '' : '<i></i>') + txt.replace(/</g, '&lt;');
        labelsEl.appendChild(el); pool.set(f.id, el);
      }
      el.style.display = 'block'; el.style.opacity = o.w; el.style.transform = 'translate(' + (o.x0).toFixed(1) + 'px,' + (o.y0).toFixed(1) + 'px)'; used.add(f.id);
    }
    for (const [id, el] of pool) if (!used.has(id)) { if (el.style.display !== 'none') el.style.display = 'none'; }
    if (pool.size > 700) { let n = 0; for (const [id, el] of pool) { if (!used.has(id)) { el.remove(); pool.delete(id); if (++n > 300) break; } } }
    shown = keep;
  }

  /* ---------- UI helpers ---------- */
  const toast = (m, ms) => { const t = $('toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('show'), ms || 3200); };
  let touched = false;
  function interact() { touched = true; E.inertia = E.inertia; }

  /* ---------- input ---------- */
  const ptrs = new Map(); let mode = null, grab = null, lastMove = null, dragged = 0, downAt = null;
  function hitAt(x, y) { return E.rayHit(x, y); }
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('pointerdown', (e) => {
    canvas.focus(); canvas.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY, px: e.clientX, py: e.clientY });
    interact(); E.inertia = null; st.fly = null; E.zoomAnchor = null; st.goal = st.range;
    if (ptrs.size === 1) {
      dragged = 0; downAt = { x: e.clientX, y: e.clientY, t: performance.now() };
      mode = (e.button === 2 || e.button === 1 || e.ctrlKey || e.shiftKey) ? 'rot' : 'pan';
      if (mode === 'pan') { const h = hitAt(e.clientX, e.clientY); grab = h.hit ? h.dir : null; lastMove = null; }
      canvas.classList.add('drag');
    } else if (ptrs.size === 2) { mode = 'pinch'; const [a, c] = [...ptrs.values()]; pinch = { d: Math.hypot(a.x - c.x, a.y - c.y), ang: Math.atan2(c.y - a.y, c.x - a.x), my: (a.y + c.y) / 2 }; }
  });
  let pinch = null;
  canvas.addEventListener('pointermove', (e) => {
    const p = ptrs.get(e.pointerId); mouse.x = e.clientX; mouse.y = e.clientY; mouse.dirty = true;
    if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY; dragged += Math.abs(dx) + Math.abs(dy);
    if (mode === 'pan' && ptrs.size === 1) {
      if (!grab) { // started off-globe: try again
        const h = hitAt(e.clientX, e.clientY); if (h.hit) grab = h.dir; return;
      }
      E.frameVectors();
      const h = hitAt(e.clientX, e.clientY);
      if (h.hit) {
        const Bv = h.dir, A = grab; const ax = V.cross(Bv, A), s = V.len(ax), c = V.dot(Bv, A), ang = Math.atan2(s, c);
        if (s > 1e-12) {
          const axis = V.mul(ax, 1 / s); E.rotateAbout(axis, ang);
          const now = performance.now(); if (lastMove && now - lastMove.t < 80) { const dt = Math.max((now - lastMove.t) / 1000, 0.004); lastMove.rate = lastMove.rate * 0.5 + (ang / dt) * 0.5; lastMove.axis = axis; } else lastMove = { rate: 0, axis, t: now };
          lastMove.t = now;
        }
      }
    } else if (mode === 'rot' && ptrs.size === 1) {
      st.heading += dx * 0.0055; st.tilt = clamp(st.tilt - dy * 0.0045, 0, 85 * DEG);
    } else if (mode === 'pinch' && ptrs.size === 2) {
      const [a, c] = [...ptrs.values()]; const d = Math.hypot(a.x - c.x, a.y - c.y), ang = Math.atan2(c.y - a.y, c.x - a.x), my = (a.y + c.y) / 2;
      if (pinch.d > 8) { const k = pinch.d / d; st.range = clamp(st.range * k, st.minRange, st.maxRange); st.goal = st.range; }
      let da = ang - pinch.ang; da = Math.atan2(Math.sin(da), Math.cos(da)); st.heading -= da;
      st.tilt = clamp(st.tilt - (my - pinch.my) * 0.004, 0, 85 * DEG);
      pinch = { d, ang, my };
    }
  });
  function endPtr(e) {
    const had = ptrs.has(e.pointerId); ptrs.delete(e.pointerId); if (!had) return;
    if (ptrs.size === 0) {
      canvas.classList.remove('drag');
      if (mode === 'pan' && lastMove && performance.now() - lastMove.t < 70 && lastMove.rate > 0.02 && dragged > 12) E.inertia = { axis: lastMove.axis, rate: clamp(lastMove.rate, 0, 3) };
      if (dragged < 6 && downAt && performance.now() - downAt.t < 450 && e.type === 'pointerup' && e.button === 0) clickAt(e.clientX, e.clientY);
      mode = null; grab = null;
    } else if (ptrs.size === 1) { mode = 'pan'; const q = [...ptrs.values()][0]; const h = hitAt(q.x, q.y); grab = h.hit ? h.dir : null; }
  }
  canvas.addEventListener('pointerup', endPtr); canvas.addEventListener('pointercancel', endPtr);
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault(); interact(); st.fly = null; E.inertia = null;
    let d = e.deltaY; if (e.deltaMode === 1) d *= 33; else if (e.deltaMode === 2) d *= 600;
    d = clamp(d, -240, 240);
    if (e.ctrlKey && !e.metaKey && Math.abs(e.deltaY) < 50) d *= 4; // trackpad pinch
    const k = Math.exp(d * 0.0017); const h = hitAt(e.clientX, e.clientY);
    const ng = clamp(st.goal * k, st.minRange, st.maxRange);
    if (d < 0 && h.hit) E.zoomAnchor = h.dir; else if (d > 0) E.zoomAnchor = null;
    st.goal = ng;
  }, { passive: false });
  canvas.addEventListener('dblclick', (e) => {
    const h = hitAt(e.clientX, e.clientY); if (!h.hit) return; const ll = E.llDir(h.dir);
    E.flyTo({ lat: ll.lat / DEG, lon: ll.lon / DEG, range: Math.max(st.range * 0.32, st.minRange * 2) });
  });
  const keys = new Set();
  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT') return;
    keys.add(e.key.toLowerCase()); interact();
    if (e.key === 'n' || e.key === 'N') E.flyTo({ dir: st.T, range: st.range, heading: 0, tilt: st.tilt / DEG });
    if (e.key === 'r' || e.key === 'R') E.flyTo({ dir: st.T, range: st.range, heading: st.heading / DEG, tilt: 0 });
    if (e.key === 'Escape') { hideCard(); closePanels(); seqToken++; capHide(); setPinMode(false); }
    if ((e.key === 'p' || e.key === 'P') && !e.ctrlKey && !e.metaKey) dropAtMouse();
  });
  window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
  E.hooks.push((dt) => {
    if (!keys.size) return;
    const sp = st.range / R * 0.9 * dt * (keys.has('shift') ? 2.5 : 1);
    let fwd = 0, side = 0;
    if (keys.has('arrowup') || keys.has('w')) fwd += 1; if (keys.has('arrowdown') || keys.has('s')) fwd -= 1;
    if (keys.has('arrowright') || keys.has('d')) side += 1; if (keys.has('arrowleft') || keys.has('a')) side -= 1;
    if (fwd || side) { E.frameVectors(); const dir = V.add(V.mul(st.hv, fwd), V.mul(V.cross(st.hv, st.T), -side)); const axis = V.cross(st.T, V.norm(dir)); E.rotateAbout(V.norm(axis), sp * 1.4); st.fly = null; E.inertia = null; }
    if (keys.has('q')) st.heading -= dt * 1.2; if (keys.has('e')) st.heading += dt * 1.2;
    if (keys.has('+') || keys.has('=')) st.goal = clamp(st.goal * Math.exp(-dt * 1.6), st.minRange, st.maxRange);
    if (keys.has('-') || keys.has('_')) st.goal = clamp(st.goal * Math.exp(dt * 1.6), st.minRange, st.maxRange);
    if (keys.has('pageup')) st.tilt = clamp(st.tilt + dt, 0, 85 * DEG); if (keys.has('pagedown')) st.tilt = clamp(st.tilt - dt, 0, 85 * DEG);
  });
  $('zin').onclick = () => { interact(); st.fly = null; st.goal = clamp(st.goal * 0.5, st.minRange, st.maxRange); };
  $('zout').onclick = () => { interact(); st.fly = null; st.goal = clamp(st.goal * 2, st.minRange, st.maxRange); };
  $('tilt').onclick = () => { interact(); const t = st.tilt > 20 * DEG ? 0 : Math.min(62, 50) ; E.flyTo({ dir: st.T, range: st.range, heading: st.heading / DEG, tilt: st.tilt > 20 * DEG ? 0 : t }); };
  $('compass').onclick = () => { interact(); E.flyTo({ dir: st.T, range: st.range, heading: ((st.heading / DEG + 180) % 360 + 360) % 360 - 180 > 0 ? 0 : 0, tilt: st.tilt / DEG }); };

  /* ---------- mouse readout ---------- */
  const mouse = { x: innerWidth / 2, y: innerHeight / 2, dirty: true };
  let rd = { lat: 0, lon: 0, ok: false };
  function updateReadout() {
    const h = hitAt(mouse.x, mouse.y);
    if (h.hit) {
      const ll = E.llDir(h.dir); rd = { lat: ll.lat / DEG, lon: ll.lon / DEG, ok: true, dir: h.dir };
      $('rlat').textContent = Math.abs(rd.lat).toFixed(4) + '° ' + (rd.lat >= 0 ? 'N' : 'S'); $('rlon').textContent = Math.abs(rd.lon).toFixed(4) + '° ' + (rd.lon >= 0 ? 'E' : 'W');
      const g = E.groundKm(ll.lat, ll.lon, st.range < 6 ? 0.012 : st.range < 60 ? 0.05 : 0.5) * 1000;
      $('rel').textContent = E.isLand(ll.lat, ll.lon) ? fmtNum(g) + ' m' : 'sea level';
    } else { rd.ok = false; $('rlat').textContent = $('rlon').textContent = $('rel').textContent = '–'; }
    const a = st.alt - (st.gCam || 0); $('ralt').textContent = a >= 100 ? fmtNum(st.alt) + ' km' : a >= 1 ? a.toFixed(1) + ' km' : Math.max(1, Math.round(a * 1000)) + ' m';
    $('rfps').textContent = Math.round(E.fps) + ' fps';
  }
  function updateScale() {
    const th = Math.tan(E.camera.fov * DEG / 2), kmpp = 2 * th * st.range / canvas.clientHeight;
    const target = kmpp * 110, mag = Math.pow(10, Math.floor(Math.log10(target))); let s = mag; for (const m of [1, 2, 5, 10]) if (mag * m <= target) s = mag * m;
    $('sbar').style.width = Math.max(20, s / kmpp) + 'px'; $('stxt').textContent = fmtDist(s);
  }

  /* ---------- picking + info card ---------- */
  function nearestShown(x, y, rad) {
    let best = null, bd = rad * rad;
    for (const o of shown) { const f = o.f; if (f.type === 'ocean') continue; const dx = o.x - x, dy = o.y - y, d = dx * dx + dy * dy; if (d < bd) { bd = d; best = f; } }
    return best;
  }
  function nearestCityTo(lat, lon) {
    let best = null, bd = 1e12;
    for (const f of byType.city) { if (Math.abs(f.lat - lat) > 3) continue; const d = E.gcDist(lat * DEG, lon * DEG, f.lat * DEG, f.lon * DEG); if (d < bd && f.pop > 20000) { bd = d; best = f; } }
    return best && { f: best, d: bd };
  }
  function typeLabel(f) { return ({ country: 'Country', ocean: 'Ocean', marine: f.kind ? f.kind[0].toUpperCase() + f.kind.slice(1) : 'Water feature', land: f.kind ? f.kind[0].toUpperCase() + f.kind.slice(1) : 'Feature', city: 'Populated place', peak: 'Mountain', volcano: 'Volcano', airport: 'Airport', port: 'Port', landmark: 'Landmark' })[f.type]; }
  let cardTarget = null;
  function showCard(f, ll) {
    const kv = [];
    const lat = f ? f.lat : ll.lat, lon = f ? f.lon : ll.lon;
    const g = E.groundKm(lat * DEG, lon * DEG, 0.05) * 1000;
    let title, sub;
    if (f) {
      title = f.name; sub = typeLabel(f) + (f.country ? ' · ' + f.country : '') + (f.admin ? ' · ' + f.admin : '') + (f.type === 'landmark' ? ' · ' + f.sub : '') + (f.type === 'country' ? ' · ' + f.sub : '');
      kv.push(['Position', fmtLL(lat, lon)]);
      if (f.pop) kv.push(['Population', fmtNum(f.pop)]);
      if (f.type === 'peak' || f.type === 'volcano') { if (f.elev > 0) kv.push(['Summit', fmtNum(f.elev) + ' m (' + fmtNum(f.elev * 3.28084) + ' ft)']); if (f.kind && f.type === 'volcano') kv.push(['Type', f.kind]); if (f.status) kv.push(['Last known', f.status]); }
      else if (f.type !== 'ocean' && f.type !== 'marine') kv.push(['Elevation', E.isLand(lat * DEG, lon * DEG) ? fmtNum(g) + ' m' : 'sea level']);
      if (f.type === 'landmark') kv.push(['Height', fmtNum(f.h) + ' m']);
      if (f.type === 'airport' && f.code) kv.push(['IATA code', f.code]);
    } else {
      const nc = nearestCityTo(lat, lon);
      title = nc && nc.d < 40 ? 'Near ' + nc.f.name : 'Selected location'; sub = nc ? (nc.d < 40 ? '' : 'Nearest city: ' + nc.f.name + ' · ' + fmtDist(nc.d)) + (nc.f.country && nc.d < 400 ? (nc.d < 40 ? '' : ' · ') + nc.f.country : '') : 'Open ocean / remote area';
      kv.push(['Position', fmtLL(lat, lon)], ['Elevation', E.isLand(lat * DEG, lon * DEG) ? fmtNum(g) + ' m' : 'sea level']);
      if (nc && nc.d >= 40) kv.push(['Nearest city', nc.f.name + ', ' + fmtDist(nc.d)]);
    }
    $('ct').textContent = title; $('cs').textContent = sub; $('ck').innerHTML = kv.map(r => '<span>' + r[0] + '</span><div>' + String(r[1]).replace(/</g, '&lt;') + '</div>').join('');
    cardTarget = { lat, lon, f };
    const acts = $('ca'); acts.innerHTML = '';
    const mk = (t, fn) => { const bt = document.createElement('button'); bt.textContent = t; bt.onclick = fn; acts.appendChild(bt); };
    mk('Fly here', () => flyToFeature(f || { type: 'point', lat, lon }));
    mk('Look down', () => E.flyTo({ lat, lon, range: Math.min(st.range, f ? rangeFor(f) : 8), tilt: 0, heading: st.heading / DEG }));
    mk('Drop pin', () => { addPin(lat, lon, f && f.type !== 'point' ? f.name : ''); });
    mk('Copy coordinates', (ev) => { const txt = lat.toFixed(5) + ', ' + lon.toFixed(5); (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject()).then(() => { ev.target.textContent = 'Copied'; }, () => { ev.target.textContent = txt; }); });
    $('card').classList.add('show');
  }
  function hideCard() { $('card').classList.remove('show'); }
  $('cx').onclick = hideCard;
  function clickAt(x, y) {
    if (pinMode) { const h0 = hitAt(x, y); if (h0.hit) { const l0 = E.llDir(h0.dir); addPin(l0.lat / DEG, l0.lon / DEG); } setPinMode(false); return; }
    const f = nearestShown(x, y, 26);
    if (f) { showCard(f); return; }
    const h = hitAt(x, y); if (!h.hit) { hideCard(); return; }
    const ll = E.llDir(h.dir); showCard(null, { lat: ll.lat / DEG, lon: ll.lon / DEG });
  }

  /* ---------- navigation targets ---------- */
  function rangeFor(f) {
    switch (f.type) {
      case 'country': return f.rank <= 2 ? 3800 : 1800; case 'ocean': return 12000; case 'marine': return 1600 / (1 + (f.rank || 0) * 0.6); case 'land': return 380;
      case 'city': return clamp(14 + Math.sqrt((f.pop || 1e5) / 1e6) * 24, 12, 90);
      case 'peak': return 16 + (f.elev || 3000) / 1000 * 2.5; case 'volcano': return 14; case 'airport': return 6; case 'port': return 5;
      case 'landmark': return clamp((f.h || 50) / 1000 * 3.6, 0.22, 1.6); default: return 8;
    }
  }
  function flyToFeature(f) {
    const t = f.type === 'landmark' ? 62 : f.type === 'peak' || f.type === 'volcano' ? 66 : f.type === 'city' ? 50 : f.type === 'airport' || f.type === 'port' ? 55 : f.type === 'country' || f.type === 'ocean' || f.type === 'marine' ? 0 : f.type === 'land' ? 30 : 45;
    const hd = f.type === 'peak' || f.type === 'volcano' ? 200 : f.type === 'landmark' ? 20 : st.heading / DEG;
    E.flyTo({ lat: f.lat, lon: f.lon, range: rangeFor(f), tilt: t, heading: f.type === 'country' || f.type === 'ocean' ? 0 : hd });
    closePanels();
  }

  /* ---------- search ---------- */
  let index = null;
  function buildIndex() {
    index = F.filter(f => f.type !== 'port').map(f => ({ f, k: f.name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''), w: f.type === 'landmark' ? 2e9 : f.type === 'country' ? 1.5e9 : f.type === 'city' ? f.pop : f.type === 'peak' ? 1e6 + f.elev * 100 : f.type === 'ocean' ? 1e9 : f.type === 'volcano' ? 3e5 : f.type === 'airport' ? 1e5 + (f.size === 'large' ? 2e5 : 0) : 5e5 }));
  }
  const qEl = $('q'), resEl = $('results'); let resList = [], selI = -1;
  function runSearch() {
    const raw = qEl.value.trim(); $('qx').style.display = raw ? '' : 'none';
    if (!raw) { resEl.style.display = 'none'; resList = []; return; }
    const m = raw.match(/^\s*(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)\s*$/);
    resList = [];
    const dm = parseDMS(raw);
    if (dm) resList.push({ name: fmtDMS(dm.lat, dm.lon), sub: 'Go to coordinates · drops a pin', f: { type: 'point', lat: dm.lat, lon: dm.lon, name: 'Coordinates' } });
    else if (m) { const lat = +m[1], lon = +m[2]; if (Math.abs(lat) <= 90 && Math.abs(lon) <= 180) resList.push({ name: lat.toFixed(4) + ', ' + lon.toFixed(4), sub: 'Go to coordinates', f: { type: 'point', lat, lon, name: 'Coordinates' } }); }
    const q = raw.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    const A = [], Bm = [];
    for (const it of index) { const p = it.k.indexOf(q); if (p === 0) A.push(it); else if (p > 0 && (it.k[p - 1] === ' ' || it.k[p - 1] === '-' || q.length > 3)) Bm.push(it); else if (it.f.code && it.f.code.toLowerCase() === q) A.push(it); }
    A.sort((a, b) => b.w - a.w); Bm.sort((a, b) => b.w - a.w);
    for (const it of A.concat(Bm).slice(0, 9)) { const f = it.f; resList.push({ name: f.name, sub: typeLabel(f) + (f.country ? ' · ' + f.country : '') + (f.type === 'landmark' ? ' · ' + f.sub : '') + (f.type === 'peak' || f.type === 'volcano' ? (f.elev > 0 ? ' · ' + fmtNum(f.elev) + ' m' : '') : ''), f }); }
    selI = resList.length ? 0 : -1; renderResults();
  }
  function renderResults() {
    resEl.innerHTML = ''; if (!resList.length) { resEl.style.display = qEl.value.trim() ? 'block' : 'none'; resEl.innerHTML = qEl.value.trim() ? '<div style="cursor:default"><small>No matches</small></div>' : ''; return; }
    resList.forEach((r, i) => { const d = document.createElement('div'); if (i === selI) d.className = 'sel'; d.innerHTML = '<b></b><small></small>'; d.firstChild.textContent = r.name; d.lastChild.textContent = r.sub; d.onmousedown = (e) => { e.preventDefault(); choose(r); }; resEl.appendChild(d); });
    resEl.style.display = 'block';
  }
  function choose(r) { qEl.value = r.name; resEl.style.display = 'none'; qEl.blur(); interact(); if (r.f.name === 'Coordinates') { addPin(r.f.lat, r.f.lon, '', true); E.flyTo({ lat: r.f.lat, lon: r.f.lon, range: 3, tilt: 0, heading: 0 }); closePanels(); return; } flyToFeature(r.f); if (r.f.type !== 'point') setTimeout(() => showCard(r.f), 900); }
  qEl.addEventListener('input', runSearch);
  qEl.addEventListener('focus', () => { if (qEl.value) runSearch(); });
  qEl.addEventListener('blur', () => setTimeout(() => { resEl.style.display = 'none'; }, 150));
  qEl.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { selI = Math.min(selI + 1, resList.length - 1); renderResults(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { selI = Math.max(selI - 1, 0); renderResults(); e.preventDefault(); }
    else if (e.key === 'Enter' && resList[selI]) choose(resList[selI]);
    else if (e.key === 'Escape') { qEl.blur(); }
  });
  $('qx').onclick = () => { qEl.value = ''; runSearch(); qEl.focus(); };

  /* ---------- explore / tours ---------- */
  const TOURS = [
    ['Natural wonders', [
      ['Mount Everest', 'Himalaya, Nepal / Tibet', 27.9881, 86.9250, 24, 68, 205],
      ['Grand Canyon', 'Arizona, USA', 36.1070, -112.1130, 30, 62, 20],
      ['Matterhorn & the Alps', 'Switzerland / Italy', 45.9766, 7.6585, 14, 70, 330],
      ['Mount Fuji', 'Honshu, Japan', 35.3606, 138.7274, 26, 60, 190],
      ['Kilimanjaro', 'Tanzania', -3.0674, 37.3556, 40, 62, 40],
      ['Great Barrier Reef', 'Queensland, Australia', -18.29, 147.70, 160, 20, 0],
      ['Iguazu Falls', 'Argentina / Brazil', -25.6953, -54.4367, 5, 60, 150],
      ['Victoria Falls', 'Zambia / Zimbabwe', -17.9243, 25.8572, 6, 58, 330],
      ['Ladakh & the Karakoram', 'Kashmir, India', 34.1526, 77.5771, 120, 65, 0],
      ['Mount Kailash', 'Tibet', 31.0675, 81.3119, 22, 62, 180]]],
    ['Cities from above', [
      ['Manhattan', 'New York, USA', 40.7580, -73.9855, 7, 55, 28],
      ['Dubai', 'UAE', 25.1972, 55.2744, 3.2, 62, 330],
      ['Paris', 'France', 48.8584, 2.2945, 2.2, 60, 100],
      ['Mumbai', 'Maharashtra, India', 18.9712, 72.8200, 14, 55, 30],
      ['Hong Kong', 'China', 22.3000, 114.1700, 22, 60, 340],
      ['Venice', 'Italy', 45.4375, 12.3358, 12, 40, 0],
      ['Istanbul & the Bosphorus', 'Türkiye', 41.0370, 28.9850, 22, 55, 40],
      ['Rio de Janeiro', 'Brazil', -22.9519, -43.2105, 4.5, 62, 240],
      ['Tokyo', 'Japan', 35.6586, 139.7454, 18, 55, 330],
      ['Singapore', 'Singapore', 1.2800, 103.8500, 22, 55, 350]]],
    ['Wonders & landmarks', [
      ['Taj Mahal', 'Agra, India', 27.1751, 78.0421, 0.62, 58, 80],
      ['Giza Pyramids', 'Egypt', 29.9792, 31.1342, 1.3, 58, 300],
      ['Colosseum', 'Rome, Italy', 41.8902, 12.4922, 0.34, 60, 220],
      ['Sydney Opera House', 'Australia', -33.8568, 151.2153, 0.55, 55, 330],
      ['Golden Gate Bridge', 'California, USA', 37.8199, -122.4783, 2.4, 60, 60],
      ['Stonehenge', 'England, UK', 51.1789, -1.8262, 0.24, 60, 40],
      ['Charminar', 'Hyderabad, India', 17.3616, 78.4747, 0.24, 62, 210]]],
    ['Fire and ice', [
      ['Vesuvius', 'Italy', 40.8210, 14.4260, 14, 62, 250],
      ['Kīlauea & Mauna Loa', 'Hawaiʻi, USA', 19.4069, -155.2834, 80, 60, 250],
      ['Eyjafjallajökull', 'Iceland', 63.6330, -19.6200, 40, 60, 160],
      ['Antarctic Peninsula', 'Antarctica', -64.80, -62.60, 600, 45, 0],
      ['Sahara dunes', 'Algeria', 27.50, 9.50, 1200, 25, 0]]]
  ];
  (function buildTours() {
    const el = $('tours');
    for (const [h, items] of TOURS) {
      const hh = document.createElement('h4'); hh.textContent = h; el.appendChild(hh);
      for (const it of items) { const d = document.createElement('div'); d.className = 't'; d.innerHTML = '<span></span><small></small>'; d.firstChild.textContent = it[0]; d.lastChild.textContent = it[1].split(',')[0]; d.onclick = () => { interact(); E.flyTo({ lat: it[2], lon: it[3], range: it[4], tilt: it[5], heading: it[6] }); if (innerWidth < 700) closePanels(); }; el.appendChild(d); }
    }
  })();
  const closePanels = () => { $('tours').style.display = 'none'; $('panel').style.display = 'none'; $('lay').classList.remove('on'); };
  $('tourbtn').onclick = () => { const o = $('tours').style.display === 'block'; closePanels(); $('tours').style.display = o ? 'none' : 'block'; };
  $('lay').onclick = () => { const o = $('panel').style.display === 'block'; closePanels(); $('panel').style.display = o ? 'none' : 'block'; $('lay').classList.toggle('on', !o); };
  document.querySelectorAll('#panel input[data-l]').forEach(i => i.onchange = () => { E.layers[i.dataset.l] = i.checked; if (i.dataset.l === 'peaks') { E.layers.airports = i.checked; } });
  document.querySelectorAll('#panel input[data-u]').forEach(i => i.onchange = () => { E.U[i.dataset.u].value = i.checked ? 1 : 0; });
  document.querySelector('#panel input[data-l=airports]').onchange = (e) => { E.layers.airports = e.target.checked; };
  $('exag').oninput = (e) => { E.U.uExag.value = +e.target.value; $('ev').textContent = (+e.target.value).toFixed(1) + '×'; };
  $('autoq').onchange = (e) => { E.autoQuality = e.target.checked; };
  const hourEl = $('hour');
  function setHourLabel() { const h = +hourEl.value, hh = Math.floor(h) % 24, mm = Math.round((h % 1) * 60); $('hv').textContent = String(hh).padStart(2, '0') + ':' + String(mm).padStart(2, '0'); }
  hourEl.oninput = () => { E.sun.hour = +hourEl.value; E.sun.mode = 'view'; setSunBtn('view'); setHourLabel(); };
  function setSunBtn(m) { document.querySelectorAll('#panel [data-sun]').forEach(b2 => b2.classList.toggle('on', b2.dataset.sun === m)); $('hrow').style.opacity = m === 'view' ? 1 : .4; }
  document.querySelectorAll('#panel [data-sun]').forEach(b2 => b2.onclick = () => { E.sun.mode = b2.dataset.sun; setSunBtn(E.sun.mode); });
  setHourLabel();

  /* ---------- per-frame app hook ---------- */
  let frameN = 0;
  E.hooks.push((dt) => {
    frameN++;
    if (!touched && E.started) { E.rotateAbout([0, 1, 0], -0.045 * dt * Math.min(1, st.range / 6000)); }
    $('needle').style.transform = 'rotate(' + (-st.heading) + 'rad)';
    if (frameN % 2 === 0) updateLabels();
    if (mouse.dirty || frameN % 15 === 0) { mouse.dirty = false; updateReadout(); }
    if (frameN % 3 === 0) updateScale();
    // the compass spin is a lie when the camera is looking straight down at the pole; fine.
  });
  $('compass').onclick = () => { interact(); E.flyTo({ dir: st.T, range: st.range, heading: 0, tilt: st.tilt / DEG }); };
  window.addEventListener('resize', () => { mouse.dirty = true; });

  /* ---------- pins, DMS, reveal fly-out, Hidden Earth ---------- */
  function dms(v, pos, neg) {
    const a = Math.abs(v); let d = Math.floor(a), m = Math.floor((a - d) * 60), sec = Math.round(((a - d) * 60 - m) * 60 * 10) / 10;
    if (sec >= 60) { sec = 0; m++; } if (m >= 60) { m = 0; d++; }
    return d + '°' + String(m).padStart(2, '0') + "'" + sec.toFixed(1).padStart(4, '0') + '"' + (v >= 0 ? pos : neg);
  }
  function fmtDMS(lat, lon) { return dms(lat, 'N', 'S') + ' ' + dms(lon, 'E', 'W'); }
  function parseDMS(t) {
    t = t.replace(/[′’']/g, "'").replace(/[″”"]/g, '"');
    let m = t.match(/(\d+(?:\.\d+)?)\s*°?\s*(?:(\d+(?:\.\d+)?)\s*'?\s*)?(?:(\d+(?:\.\d+)?)\s*"?\s*)?([NSns])\b[\s,;]*(\d+(?:\.\d+)?)\s*°?\s*(?:(\d+(?:\.\d+)?)\s*'?\s*)?(?:(\d+(?:\.\d+)?)\s*"?\s*)?([EWew])\b/);
    if (!m) return null;
    const lat = (+m[1] + (+m[2] || 0) / 60 + (+m[3] || 0) / 3600) * (/s/i.test(m[4]) ? -1 : 1);
    const lon = (+m[5] + (+m[6] || 0) / 60 + (+m[7] || 0) / 3600) * (/w/i.test(m[8]) ? -1 : 1);
    return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : null;
  }
  const pinsEl = document.createElement('div'); pinsEl.id = 'pins'; labelsEl.after(pinsEl);
  const pins = [];
  const PIN_SVG = '<svg viewBox="0 0 22 32"><path d="M11 31C11 31 1.5 19.5 1.5 11.5a9.5 9.5 0 0119 0C20.5 19.5 11 31 11 31z" fill="#ea3d33" stroke="#fff" stroke-width="1.6"/><circle cx="11" cy="11.5" r="3.6" fill="#7a1410"/></svg>';
  function addPin(lat, lon, title, temp) {
    const el = document.createElement('div'); el.className = 'pin';
    el.innerHTML = '<div class="pc"><b></b><span></span><u title="Remove pin">×</u></div>' + PIN_SVG;
    const p = { lat, lon, dir: E.dirLL(lat * DEG, lon * DEG), el, temp: !!temp };
    el.querySelector('b').textContent = title || ''; el.querySelector('b').style.display = title ? '' : 'none';
    el.querySelector('span').textContent = fmtDMS(lat, lon);
    el.querySelector('u').onclick = (ev) => { ev.stopPropagation(); removePin(p); };
    el.querySelector('.pc').onclick = () => showCard(null, { lat, lon });
    pinsEl.appendChild(el); pins.push(p); return p;
  }
  function removePin(p) { const i = pins.indexOf(p); if (i >= 0) pins.splice(i, 1); p.el.remove(); }
  function clearPins(onlyTemp) { for (const p of pins.slice()) if (!onlyTemp || p.temp) removePin(p); }
  let pinMode = false;
  function setPinMode(on) { pinMode = on; $('pinbtn').classList.toggle('on', on); canvas.style.cursor = on ? 'crosshair' : ''; if (on) toast('Click anywhere on the globe to drop a pin', 3500); }
  $('pinbtn').onclick = () => { interact(); setPinMode(!pinMode); };
  $('clrpins').onclick = () => clearPins(false);
  function dropAtMouse() { const h = hitAt(mouse.x, mouse.y); if (!h.hit) return; const ll = E.llDir(h.dir); addPin(ll.lat / DEG, ll.lon / DEG); }
  E.hooks.push(() => {
    if (!pins.length) return;
    for (const p of pins) {
      if (p.h === undefined || frameN % 20 === 0) p.h = st.range < 800 ? E.groundKm(p.lat * DEG, p.lon * DEG, 0.4) : 0;
      const k = R + Math.max(p.h, 0) * st.exag, P = [p.dir[0] * k, p.dir[1] * k, p.dir[2] * k];
      let show = E.visibleFromCam(P), q = null;
      if (show) { q = E.project(P); show = q.ok; }
      if (show && V.dot(p.dir, V.norm(V.sub(st.C, P))) < 0.05) show = false;
      if (!show) { if (p.el.style.display !== 'none') p.el.style.display = 'none'; continue; }
      p.el.style.display = 'block'; p.el.style.transform = 'translate(' + q.x.toFixed(1) + 'px,' + q.y.toFixed(1) + 'px)';
    }
  });

  /* caption + reveal sequence */
  const capEl = $('cap');
  function capShow(t, d, n) { $('cap-t').textContent = t; $('cap-d').textContent = d || ''; $('cap-n').textContent = n || ''; capEl.classList.add('show'); }
  function capHide() { capEl.classList.remove('show'); }
  let seqToken = 0;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  async function flyWait(o, tok) { E.flyTo(o); await sleep(90); while (st.fly && tok === seqToken) await sleep(90); return tok === seqToken; }
  const OUT_RANGE = 1700;
  async function reveal(it, tok, n) {
    const [name, blurb, lat, lon, range] = it;
    clearPins(true); hideCard(); capHide();
    if (!(await flyWait({ lat, lon, range, tilt: 0, heading: 0 }, tok))) return false;
    const p = addPin(lat, lon, name, true);
    capShow(name, blurb, n);
    await sleep(4200); if (tok !== seqToken) return false;
    if ($('revchk').checked) {
      capShow(name, 'Zooming out…', n);
      if (!(await flyWait({ lat, lon, range: OUT_RANGE, tilt: 0, heading: 0 }, tok))) return false;
      await sleep(2600);
    }
    return tok === seqToken;
  }
  function runOne(it) { interact(); closePanels(); const tok = ++seqToken; reveal(it, tok, '').then((ok) => { if (ok) capHide(); }); }
  async function playAll() {
    interact(); closePanels(); const tok = ++seqToken; toast('Hidden Earth tour — tap, drag or press Esc to stop', 4000);
    for (let i = 0; i < HIDDEN.length; i++) { if (!(await reveal(HIDDEN[i], tok, (i + 1) + ' / ' + HIDDEN.length))) return; }
    capHide();
  }
  canvas.addEventListener('pointerdown', () => { seqToken++; });
  canvas.addEventListener('wheel', () => { seqToken++; }, { passive: true });
  const HIDDEN = [
    ['Spot from the reel', 'The coordinates shown in the Hidden Earth clip, in the Mojave desert near the Nevada–California border. PridhviDeck has no close-up imagery here, so look at the terrain and roads.', 35.68233, -115.38147, 2.5],
    ['Groom Lake (Area 51)', 'Dry lakebed and runways of the restricted Nevada Test and Training Range base.', 37.2350, -115.8111, 7],
    ['Nazca Lines', 'Giant ancient geoglyphs scratched into the Peruvian desert floor.', -14.6925, -75.1486, 3],
    ['Richat Structure', 'The "Eye of the Sahara": a 40 km ring of eroded rock in Mauritania.', 21.1244, -11.4010, 90],
    ['Darvaza gas crater', 'A collapsed gas-drilling site in Turkmenistan that has burned for decades.', 40.2525, 58.4396, 1.2],
    ['Great Blue Hole', 'A 300 m wide marine sinkhole off the coast of Belize.', 17.3157, -87.5346, 3],
    ['Spotted Lake', 'Mineral-rich lake in British Columbia that dries into coloured spots.', 49.0775, -119.5683, 1.5],
    ['Lake Natron', 'Alkaline soda lake in Tanzania that turns red with microbes.', -2.4167, 36.0, 40],
    ['Grand Prismatic Spring', 'Yellowstone’s rainbow hot spring, about 90 m across.', 44.5250, -110.8380, 0.8],
    ['Salar de Uyuni', 'The world’s largest salt flat, in Bolivia, roughly 10,000 km².', -20.1338, -67.4891, 160],
    ['Bingham Canyon Mine', 'A copper pit mine in Utah, over 1 km deep and 4 km wide.', 40.5230, -112.1500, 7],
    ['Lake Hillier', 'A naturally pink lake on Middle Island, Western Australia.', -34.0951, 123.2037, 3],
    ['Dallol', 'Acid hot springs and salt formations in Ethiopia’s Danakil Depression.', 14.2417, 40.2989, 6],
    ['Manicouagan Reservoir', 'A ring-shaped lake filling an ancient impact crater in Quebec.', 51.3833, -68.7, 170],
    ['Meteor Crater', 'A 1.2 km wide impact crater in the Arizona desert.', 35.0275, -111.0225, 3],
    ['Moynaq, Aral Sea', 'A former port left far from the shore as the Aral Sea shrank.', 43.7683, 59.0211, 45],
    ['Svalbard Global Seed Vault', 'A seed backup vault dug into a mountain on Spitsbergen.', 78.2356, 15.4914, 8],
    ['Palm Jumeirah', 'An artificial palm-shaped island off Dubai.', 25.1124, 55.1390, 9],
    ['Zhangye Danxia', 'Striped red sandstone hills in Gansu, China.', 38.95, 100.15, 28],
    ['Pamukkale', 'White travertine terraces formed by hot springs in Türkiye.', 37.9204, 29.1187, 3],
    ['Lonar Crater', 'A meteorite crater lake in Maharashtra, India, about 1.8 km across.', 19.9760, 76.5083, 4],
    ['Great Rann of Kutch', 'A vast seasonal salt marsh in Gujarat, India that floods each monsoon.', 23.8333, 69.6667, 130],
    ['Blood Falls', 'Iron-rich brine seeping from a glacier in Antarctica’s Dry Valleys.', -77.7233, 162.2681, 4]
  ];
  (function buildHidden() {
    const el = $('tours'), wrap = document.createElement('div');
    const hh = document.createElement('h4'); hh.textContent = 'Hidden Earth'; wrap.appendChild(hh);
    const ctl = document.createElement('div'); ctl.className = 'hctl';
    ctl.innerHTML = '<button id="playall">▶ Play all</button><label><input type="checkbox" id="revchk" checked> Zoom out after</label>';
    wrap.appendChild(ctl);
    for (const it of HIDDEN) { const d = document.createElement('div'); d.className = 't'; d.innerHTML = '<span></span><small></small>'; d.firstChild.textContent = it[0]; d.lastChild.textContent = fmtDMS(it[2], it[3]).split(' ')[0]; d.onclick = () => runOne(it); wrap.appendChild(d); }
    el.insertBefore(wrap, el.firstChild);
    wrap.querySelector('#playall').onclick = playAll;
  })();
  E.F = F; E.showCard = showCard; E.addPin = addPin; E.flyToFeature = flyToFeature;

  /* ---------- boot ---------- */
  async function boot() {
    try {
      const names = ['countries', 'regions', 'places', 'places2', 'peaks', 'volcanoes', 'airports', 'ports', 'quakes'];
      let done = 0; const tick = (m) => prog(0.04 + 0.7 * (++done / 24), m);
      const D = {};
      const jobs = [];
      jobs.push(...names.map(n => j('data/' + n + '.json').then(v => { D[n] = v; tick('Loading ' + n + '…'); })));
      const packNames = ['land', 'lakes', 'rivers', 'urban', 'roads', 'rail', 'borders'];
      const P = {};
      jobs.push(...packNames.map(n => b('data/' + n + '.bin').then(v => { P[n] = v; tick('Loading ' + n + '…'); })));
      let manifest, topo, ov, night, sky;
      jobs.push(j('img/manifest.json').then(v => { manifest = v; tick('Imagery index…'); }));
      jobs.push(getParts('img/etopo16', 'img').then(bl => im(URL.createObjectURL(bl))).then(v => { topo = v; tick('Elevation…'); }));
      jobs.push(E.loadTex('img/overview.jpg').then(v => { ov = v; tick('Satellite mosaic…'); }));
      jobs.push(E.loadTex('img/night.jpg').then(v => { night = v; tick('Night lights…'); }));
      jobs.push(E.loadTex('img/sky.jpg').then(v => { sky = v; tick('Stars…'); }));
      await Promise.all(jobs);
      prog(0.78, 'Building the planet…');
      await new Promise(r => setTimeout(r, 20));
      E.setTopo(topo);
      E.addPeaks(D.peaks.map(p => ({ lat: p[1], lon: p[2], e: p[3] })));
      E.addPeaks(D.volcanoes.filter(v => v[3] > 0).map(v => ({ lat: v[1], lon: v[2], e: v[3] })));
      for (const n of ['land', 'lakes', 'rivers', 'urban', 'roads', 'rail']) E.packs[n] = E.parsePack(P[n]);
      E.buildGlobalMask();
      const bp = E.parsePack(P.borders); E.buildBorders(bp);
      E.buildQuakes(D.quakes);
      for (const t of [ov, night, sky]) { t.wrapS = T3.RepeatWrapping; t.wrapT = T3.ClampToEdgeWrapping; }
      ov.wrapS = night.wrapS = T3.RepeatWrapping;
      E.U.uGlob.value = ov; E.U.uNight.value = night; E.skyMat.uniforms.uSky.value = sky;
      E.setManifest(manifest, null);
      prog(0.88, 'Placing landmarks…');
      E.buildLandmarks();
      ingest(D); buildIndex();
      E.buildCities(byType.city.map(f => ({ lat: f.lat, lon: f.lon, pop: f.pop, name: f.name })));
      // opening shot: India from orbit
      st.T = E.dirLL(21 * DEG, 78.5 * DEG); st.range = st.goal = 15500; st.heading = 0; st.tilt = 0;
      prog(0.94, 'Rendering…');
      E.start(); E.started = true;
      let n = 0; const wait = () => { if (++n > 50 || (E.stats.tiles > 6 && n > 14)) { prog(1, ''); $('load').classList.add('gone'); setTimeout(() => $('load').remove(), 1200); setTimeout(() => toast('Scroll to zoom · drag to move · right-drag (or Ctrl-drag) to tilt & rotate · double-click to dive in', 6500), 1400); } else requestAnimationFrame(wait); };
      requestAnimationFrame(wait);
    } catch (err) {
      console.error(err); $('lmsg').textContent = 'Failed to load: ' + (err && err.message || err); $('lmsg').style.color = '#ff9a8a';
    }
  }
  const T3 = window.THREE;
  boot();
})(window.E);
