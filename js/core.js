/* Core math, noise, datasets and terrain model for the globe */
(function (E) {
  'use strict';
  const R = 6371, DEG = Math.PI / 180;
  E.R = R; E.DEG = DEG;
  const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  E.clamp = clamp; E.lerp = lerp; E.smooth = smooth;

  const V = E.V = {
    add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
    sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
    mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
    dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    len: (a) => Math.hypot(a[0], a[1], a[2]),
    norm: (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
    mad: (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s]
  };
  // Y is the polar axis. lon increases eastwards.
  E.dirLL = (lat, lon) => { const c = Math.cos(lat); return [c * Math.cos(lon), Math.sin(lat), -c * Math.sin(lon)]; };
  E.llDir = (d) => ({ lat: Math.asin(clamp(d[1], -1, 1)), lon: Math.atan2(-d[2], d[0]) });
  E.enu = (lat, lon) => {
    const sl = Math.sin(lon), cl = Math.cos(lon), sp = Math.sin(lat), cp = Math.cos(lat);
    return { e: [-sl, 0, -cl], n: [-sp * cl, cp, sp * sl], u: [cp * cl, sp, -cp * sl] };
  };
  E.gcDist = (la1, lo1, la2, lo2) => { // km, radians in
    const s1 = Math.sin((la2 - la1) / 2), s2 = Math.sin((lo2 - lo1) / 2);
    const a = s1 * s1 + Math.cos(la1) * Math.cos(la2) * s2 * s2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
  };

  /* ---------- value noise (CPU) ---------- */
  function h3(x, y, z) {
    let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  }
  function n3(x, y, z) {
    const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
    let fx = x - ix, fy = y - iy, fz = z - iz;
    fx = fx * fx * fx * (fx * (fx * 6 - 15) + 10); fy = fy * fy * fy * (fy * (fy * 6 - 15) + 10); fz = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
    const a = h3(ix, iy, iz), b = h3(ix + 1, iy, iz), c = h3(ix, iy + 1, iz), d = h3(ix + 1, iy + 1, iz);
    const e = h3(ix, iy, iz + 1), f = h3(ix + 1, iy, iz + 1), g = h3(ix, iy + 1, iz + 1), h = h3(ix + 1, iy + 1, iz + 1);
    const x1 = a + (b - a) * fx, x2 = c + (d - c) * fx, x3 = e + (f - e) * fx, x4 = g + (h - g) * fx;
    const y1 = x1 + (x2 - x1) * fy, y2 = x3 + (x4 - x3) * fy;
    return (y1 + (y2 - y1) * fz) * 2 - 1;
  }
  E.hash = h3;
  E.noise3 = n3;
  E.rng = function (seed) { // mulberry32
    let a = seed >>> 0;
    return function () { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  };

  /* ---------- coarse elevation + real summit stamps ---------- */
  let topo = null, TW = 0, TH = 0;
  const M_PER_UNIT = 9000 / 16383;
  E.setTopo = function (img) { // 14-bit elevation packed in R (high byte) and G (low byte, 6 high bits used), 0..9000 m
    const c = document.createElement('canvas'); c.width = TW = img.width; c.height = TH = img.height;
    const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0);
    const d = x.getImageData(0, 0, TW, TH).data; topo = new Uint16Array(TW * TH);
    for (let i = 0; i < topo.length; i++) topo[i] = ((d[i * 4] << 8) | d[i * 4 + 1]) >> 2;
  };
  function topoAt(lat, lon) { // radians -> metres
    if (!topo) return 0;
    let fx = ((lon / Math.PI + 1) * 0.5) * TW - 0.5, fy = (0.5 - lat / Math.PI) * TH - 0.5;
    fx = ((fx % TW) + TW) % TW; fy = clamp(fy, 0, TH - 1.001);
    const x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0, x1 = (x0 + 1) % TW;
    const a = topo[y0 * TW + x0], b = topo[y0 * TW + x1], c = topo[(y0 + 1) * TW + x0], d = topo[(y0 + 1) * TW + x1];
    return ((a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty) * M_PER_UNIT;
  }
  E.topoAt = topoAt;

  const peakGrid = new Map(); const peakList = [];
  E.addPeaks = function (arr) { // [{lat,lon (deg), e (m)}]
    for (const p of arr) {
      const lat = p.lat * DEG, lon = p.lon * DEG, b = topoAt(lat, lon);
      if (p.e <= b + 150) continue;
      const o = { lat, lon, e: p.e, b, cl: Math.cos(lat), sg: 3.5 + p.e / 1000 * 1.7 };
      peakList.push(o);
      const k = Math.floor(p.lat / 2) + ',' + Math.floor(p.lon / 2);
      (peakGrid.get(k) || peakGrid.set(k, []).get(k)).push(o);
    }
  };
  function peakBump(lat, lon) {
    if (!peakList.length) return 0;
    const la = lat / DEG, lo = lon / DEG, cx = Math.floor(la / 2), cy = Math.floor(lo / 2);
    let add = 0;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const arr = peakGrid.get((cx + i) + ',' + (cy + j)); if (!arr) continue;
      for (const p of arr) {
        const dx = (lon - p.lon) * p.cl * R, dy = (lat - p.lat) * R, d = Math.hypot(dx, dy);
        if (d > p.sg * 4) continue;
        const amp = p.e - p.b; add = Math.max(add, amp * Math.exp(-Math.pow(d / p.sg, 1.35)));
      }
    }
    return add;
  }

  /* land metres: base + summit stamps + fractal detail down to minWL (km) */
  E.terrainH = function (lat, lon, dir, minWL, rugMul) {
    let base = topoAt(lat, lon);
    base += peakBump(lat, lon);
    const rg = (0.10 + 0.9 * smooth(80, 1800, base)) * (rugMul === undefined ? 1 : rugMul);
    const px = dir[0] * R, py = dir[1] * R, pz = dir[2] * R;
    let sum = 0, wl = 120, k = 0;
    while (wl >= minWL && k < 15) {
      const f = 1 / wl, n = n3(px * f, py * f, pz * f);
      const m = n + (1 - 2 * Math.abs(n) - n) * (0.35 + 0.4 * rg);
      sum += m * 11 * Math.pow(wl, 0.86) * rg * (1 + 3.0 * smooth(700, 3500, base));
      wl *= 0.5; k++;
    }
    return Math.max(base + Math.min(sum, 900 + 0.12 * base), 1);
  };

  /* ---------- binary vector packs ---------- */
  function parsePack(buf) {
    const u = new Uint32Array(buf), i32 = new Int32Array(buf);
    const n = u[0]; let o = 1; const recs = new Array(n);
    for (let r = 0; r < n; r++) {
      const cls = u[o++], nr = u[o++]; const rings = new Array(nr);
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      for (let k = 0; k < nr; k++) {
        const np = u[o++]; const v = i32.subarray(o, o + np * 2); o += np * 2; rings[k] = v;
        for (let q = 0; q < v.length; q += 2) { const x = v[q], y = v[q + 1]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      }
      recs[r] = { cls, rings, bb: [x0 * 1e-4, y0 * 1e-4, x1 * 1e-4, y1 * 1e-4], mark: 0 };
    }
    const cell = 2, nx = 180, ny = 90, grid = new Array(nx * ny);
    for (let r = 0; r < n; r++) {
      const b = recs[r].bb;
      const cx0 = clamp(Math.floor((b[0] + 180) / cell), 0, nx - 1), cx1 = clamp(Math.floor((b[2] + 180) / cell), 0, nx - 1);
      const cy0 = clamp(Math.floor((b[1] + 90) / cell), 0, ny - 1), cy1 = clamp(Math.floor((b[3] + 90) / cell), 0, ny - 1);
      for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) { const k = cy * nx + cx; (grid[k] || (grid[k] = [])).push(r); }
    }
    return { recs, grid, nx, ny, cell, stamp: 0 };
  }
  E.parsePack = parsePack;
  function query(pack, w, e, s, n) { // degrees
    const out = []; const st = ++pack.stamp, { nx, ny, cell } = pack;
    const cx0 = clamp(Math.floor((w + 180) / cell), 0, nx - 1), cx1 = clamp(Math.floor((e + 180) / cell), 0, nx - 1);
    const cy0 = clamp(Math.floor((s + 90) / cell), 0, ny - 1), cy1 = clamp(Math.floor((n + 90) / cell), 0, ny - 1);
    for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) {
      const l = pack.grid[cy * nx + cx]; if (!l) continue;
      for (const id of l) { const r = pack.recs[id]; if (r.mark === st) continue; r.mark = st; const b = r.bb; if (b[2] < w || b[0] > e || b[3] < s || b[1] > n) continue; out.push(r); }
    }
    return out;
  }
  E.query = query;

  /* ---------- rasterising vector layers into a 4-channel mask ----------
     R land coverage, G inland water (lakes + rivers), B urban, A roads/rail */
  const S = 256, MG = 2, INNER = S - 2 * MG;
  E.MASK = { S, MG, INNER };
  const cvA = document.createElement('canvas'), cvB = document.createElement('canvas');
  cvA.width = cvA.height = cvB.width = cvB.height = S;
  const xa = cvA.getContext('2d', { willReadFrequently: true }), xb = cvB.getContext('2d', { willReadFrequently: true });
  E.packs = {};
  function fillRecs(ctx, recs, w0, n0, sx, sy) {
    for (const r of recs) {
      ctx.beginPath();
      for (const v of r.rings) {
        const m = v.length; if (m < 6) continue;
        ctx.moveTo((v[0] * 1e-4 - w0) * sx, (n0 - v[1] * 1e-4) * sy);
        for (let q = 2; q < m; q += 2) ctx.lineTo((v[q] * 1e-4 - w0) * sx, (n0 - v[q + 1] * 1e-4) * sy);
        ctx.closePath();
      }
      ctx.fill('evenodd');
    }
  }
  function strokeRecs(ctx, recs, w0, n0, sx, sy) {
    ctx.beginPath();
    for (const r of recs) for (const v of r.rings) {
      const m = v.length; if (m < 4) continue;
      ctx.moveTo((v[0] * 1e-4 - w0) * sx, (n0 - v[1] * 1e-4) * sy);
      for (let q = 2; q < m; q += 2) ctx.lineTo((v[q] * 1e-4 - w0) * sx, (n0 - v[q + 1] * 1e-4) * sy);
    }
    ctx.stroke();
  }
  /* extent in degrees of the *inner* tile; returns Uint8Array S*S*4, rows south->north */
  E.raster = function (latS, latN, lonW, lonE, L, opts) {
    opts = opts || {};
    const dlon = (lonE - lonW) / INNER, dlat = (latN - latS) / INNER;
    const w0 = lonW - MG * dlon, e0 = lonE + MG * dlon, s0 = latS - MG * dlat, n0 = latN + MG * dlat;
    const sx = S / (e0 - w0), sy = S / (n0 - s0);
    const P = E.packs;
    xa.globalCompositeOperation = 'source-over'; xa.fillStyle = '#000'; xa.fillRect(0, 0, S, S);
    xa.globalCompositeOperation = 'lighter';
    if (P.land) { xa.fillStyle = '#f00'; fillRecs(xa, query(P.land, w0, e0, s0, n0), w0, n0, sx, sy); }
    if (P.lakes) { xa.fillStyle = '#0f0'; fillRecs(xa, query(P.lakes, w0, e0, s0, n0), w0, n0, sx, sy); }
    if (P.rivers && L >= 3) {
      const rc = query(P.rivers, w0, e0, s0, n0).filter(r => r.cls <= (L < 5 ? 3 : L < 7 ? 5 : L < 9 ? 7 : 10));
      xa.strokeStyle = '#0f0'; xa.lineWidth = L < 6 ? 1 : 1.5; xa.lineJoin = 'round'; strokeRecs(xa, rc, w0, n0, sx, sy);
    }
    if (P.urban && L >= 4) { xa.fillStyle = '#00f'; fillRecs(xa, query(P.urban, w0, e0, s0, n0), w0, n0, sx, sy); }
    const dA = xa.getImageData(0, 0, S, S).data;
    let dB = null;
    if ((P.roads || P.rail) && L >= 5) {
      xb.globalCompositeOperation = 'source-over'; xb.fillStyle = '#000'; xb.fillRect(0, 0, S, S);
      xb.globalCompositeOperation = 'lighten'; xb.lineJoin = 'round';
      if (P.rail && L >= 6) { xb.strokeStyle = 'rgb(90,90,90)'; xb.lineWidth = 1; strokeRecs(xb, query(P.rail, w0, e0, s0, n0), w0, n0, sx, sy); }
      if (P.roads) {
        const rr = query(P.roads, w0, e0, s0, n0);
        if (L >= 8) { xb.strokeStyle = 'rgb(170,170,170)'; xb.lineWidth = 1.2; strokeRecs(xb, rr.filter(r => r.cls === 2), w0, n0, sx, sy); }
        if (L >= 6) { xb.strokeStyle = 'rgb(210,210,210)'; xb.lineWidth = 1.3; strokeRecs(xb, rr.filter(r => r.cls === 1), w0, n0, sx, sy); }
        xb.strokeStyle = '#fff'; xb.lineWidth = L < 7 ? 1.1 : 1.8; strokeRecs(xb, rr.filter(r => r.cls === 0), w0, n0, sx, sy);
      }
      dB = xb.getImageData(0, 0, S, S).data;
    }
    const out = opts.out || new Uint8Array(S * S * 4);
    for (let j = 0; j < S; j++) {
      const src = (S - 1 - j) * S * 4, dst = j * S * 4;
      for (let i = 0; i < S; i++) {
        const a = src + i * 4, b = dst + i * 4;
        out[b] = dA[a]; out[b + 1] = dA[a + 1]; out[b + 2] = dA[a + 2]; out[b + 3] = dB ? dB[a] : 0;
      }
    }
    return out;
  };
  /* bilinear land/lake coverage lookup in a tile mask (s,t in 0..1, t from south) */
  E.maskAt = function (data, s, t, ch) {
    const x = MG + s * INNER - 0.5, y = MG + t * INNER - 0.5;
    const x0 = clamp(Math.floor(x), 0, S - 2), y0 = clamp(Math.floor(y), 0, S - 2), fx = clamp(x - x0, 0, 1), fy = clamp(y - y0, 0, 1);
    const i = (y0 * S + x0) * 4 + ch;
    const a = data[i], b = data[i + 4], c = data[i + S * 4], d = data[i + S * 4 + 4];
    return ((a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy) / 255;
  };

  /* ---------- coarse global land mask for point queries ---------- */
  let gl = null; const GW = 2048, GH = 1024;
  E.buildGlobalMask = function () {
    if (!E.packs.land) return;
    const c = document.createElement('canvas'); c.width = GW; c.height = GH; const x = c.getContext('2d', { willReadFrequently: true });
    x.fillStyle = '#000'; x.fillRect(0, 0, GW, GH); x.fillStyle = '#fff';
    fillRecs(x, E.packs.land.recs, -180, 90, GW / 360, GH / 180);
    const d = x.getImageData(0, 0, GW, GH).data; gl = new Uint8Array(GW * GH);
    for (let i = 0; i < gl.length; i++) gl[i] = d[i * 4];
  };
  E.isLand = function (lat, lon) {
    if (!gl) return true;
    const x = clamp(Math.floor((lon / Math.PI + 1) * 0.5 * GW), 0, GW - 1), y = clamp(Math.floor((0.5 - lat / Math.PI) * GH), 0, GH - 1);
    return gl[y * GW + x] > 127;
  };
  /* ground height in km used by camera, markers, models (consistent with tile meshes up to detail) */
  E.groundKm = function (lat, lon, minWL) {
    if (!E.isLand(lat, lon)) return 0;
    return E.terrainH(lat, lon, E.dirLL(lat, lon), minWL || 0.03) / 1000;
  };

  /* ---------- sun position ---------- */
  E.sunDirUTC = function (date) {
    const jd = date.getTime() / 86400000 + 2440587.5, n = jd - 2451545.0;
    const L = (280.460 + 0.9856474 * n) % 360, g = ((357.528 + 0.9856003 * n) % 360) * DEG;
    const lam = (L + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * DEG, eps = (23.439 - 0.0000004 * n) * DEG;
    const dec = Math.asin(Math.sin(eps) * Math.sin(lam));
    const ra = Math.atan2(Math.cos(eps) * Math.sin(lam), Math.cos(lam));
    const gmst = ((18.697374558 + 24.06570982441908 * n) % 24) * 15 * DEG;
    const lon = ra - gmst; // longitude where sun is overhead (east positive)
    return { lat: dec, lon: ((lon + Math.PI * 3) % (Math.PI * 2)) - Math.PI };
  };
})(window.E = window.E || {});
