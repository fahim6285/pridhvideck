/* Engine: renderer, camera model, quadtree terrain, atmosphere, clouds, vector lines */
(function (E) {
  'use strict';
  const T3 = window.THREE;
  const { R, DEG, clamp, lerp, smooth, V } = E;
  const canvas = document.getElementById('gl');
  const renderer = new T3.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
  renderer.autoClear = false;
  renderer.setClearColor(0x000000, 1);
  let pr = Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(pr);
  const MAXANISO = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  const camera = new T3.PerspectiveCamera(45, 1, 0.01, 1e5);
  const skyCam = new T3.PerspectiveCamera(45, 1, 1, 3e5);
  const mainScene = new T3.Scene(), skyScene = new T3.Scene(), overlayScene = new T3.Scene();
  const tileGroup = new T3.Group(); mainScene.add(tileGroup);

  /* ---------- shared uniforms ---------- */
  const U = {
    uSun: { value: new T3.Vector3(1, 0, 0) },
    uCamPos: { value: new T3.Vector3(0, 0, 20000) },
    uAtmo: { value: 1 },
    uExag: { value: 1.4 },
    uTime: { value: 0 },
    uPixAngle: { value: 0.001 },
    uLights: { value: 1 },
    uRoads: { value: 1 },
    uUrban: { value: 1 },
    uBumpFade: { value: 1 },
    uGlob: { value: null },
    uNight: { value: null }
  };
  E.U = U;

  /* ---------- camera state ---------- */
  const st = E.cam = {
    T: E.dirLL(21 * DEG, 80 * DEG), heading: 0, tilt: 0, range: 14500, goal: 14500,
    tgtH: 0, C: [0, 0, 20000], right: [1, 0, 0], up: [0, 1, 0], fwd: [0, 0, -1], alt: 14000, near: 1, far: 1e5, fly: null,
    exag: 1.4, minRange: 0.06, maxRange: 60000
  };
  E.frameId = 0;

  function frameVectors() {
    const ll = E.llDir(st.T), f = E.enu(ll.lat, ll.lon);
    st.lat = ll.lat; st.lon = ll.lon; st.E3 = f;
    const hv = V.add(V.mul(f.n, Math.cos(st.heading)), V.mul(f.e, Math.sin(st.heading)));
    st.hv = hv;
    const ct = Math.cos(st.tilt), sn = Math.sin(st.tilt);
    const fwd = V.add(V.mul(f.u, -ct), V.mul(hv, sn));
    const camUp = V.add(V.mul(f.u, sn), V.mul(hv, ct));
    const right = V.cross(fwd, camUp);
    st.fwd = fwd; st.up = camUp; st.right = right;
    const P = V.mul(st.T, R + st.tgtH * st.exag);
    const off = V.add(V.mul(f.u, ct * st.range), V.mul(hv, -sn * st.range));
    st.C = V.add(P, off);
  }
  function applyCamera() {
    const m = new T3.Matrix4().makeBasis(new T3.Vector3(...st.right), new T3.Vector3(...st.up), new T3.Vector3(-st.fwd[0], -st.fwd[1], -st.fwd[2]));
    camera.quaternion.setFromRotationMatrix(m); camera.position.set(0, 0, 0);
    skyCam.quaternion.copy(camera.quaternion); skyCam.position.set(0, 0, 0);
    const cl = V.len(st.C);
    st.alt = cl - R;
    const gC = E.groundKm(Math.asin(clamp(st.C[1] / cl, -1, 1)), Math.atan2(-st.C[2], st.C[0]), st.alt < 20 ? 0.03 : 5) * st.exag;
    st.gCam = gC;
    const above = Math.max(st.alt - gC, 0.01);
    st.near = clamp(above * 0.04, 0.0012, 900);
    st.far = Math.sqrt(Math.max(cl * cl - R * R, 0)) + 420 + (st.alt < 50 ? 300 : 0);
    camera.near = st.near; camera.far = st.far; camera.updateProjectionMatrix();
    skyCam.fov = camera.fov; skyCam.aspect = camera.aspect; skyCam.updateProjectionMatrix();
    camera.updateMatrixWorld(true); skyCam.updateMatrixWorld(true);
    U.uCamPos.value.set(st.C[0], st.C[1], st.C[2]);
    U.uPixAngle.value = (camera.fov * DEG) / renderer.domElement.height;
    U.uAtmo.value = 1 - smooth(100, 170, st.alt);
    U.uBumpFade.value = 1 - 0.85 * smooth(1500, 7000, st.alt);
  }
  E.applyCamera = applyCamera;

  /* keep the camera above the ground: raise it by lowering tilt, else back off */
  function collide() {
    for (let k = 0; k < 8; k++) {
      frameVectors();
      const cl = V.len(st.C), lat = Math.asin(clamp(st.C[1] / cl, -1, 1)), lon = Math.atan2(-st.C[2], st.C[0]);
      const g = E.groundKm(lat, lon, 0.03) * st.exag;
      const margin = 0.012 + st.range * 0.02;
      if (cl - R >= g + margin) return;
      if (st.tilt > 0.02) st.tilt = Math.max(0, st.tilt - 0.06);
      else { st.range *= 1.05; st.goal = Math.max(st.goal, st.range); }
    }
  }

  function setTargetFromDir(d) { st.T = V.norm(d); }
  E.rotateAbout = function (axis, ang) { // rotate camera frame (target and heading) about earth centre
    const c = Math.cos(ang), s = Math.sin(ang);
    const rot = (v) => V.add(V.add(V.mul(v, c), V.mul(V.cross(axis, v), s)), V.mul(axis, V.dot(axis, v) * (1 - c)));
    const fh = rot(st.hv);
    st.T = V.norm(rot(st.T));
    const ll = E.llDir(st.T), f = E.enu(ll.lat, ll.lon);
    const tp = V.sub(fh, V.mul(st.T, V.dot(fh, st.T)));
    st.heading = Math.atan2(V.dot(tp, f.e), V.dot(tp, f.n));
  };

  /* ray through screen pixel -> unit direction of hit on sphere at target height */
  E.rayHit = function (px, py) {
    const rect = canvas.getBoundingClientRect();
    const nx = ((px - rect.left) / rect.width) * 2 - 1, ny = -(((py - rect.top) / rect.height) * 2 - 1);
    const th = Math.tan(camera.fov * DEG / 2);
    let d = V.add(V.add(V.mul(st.right, nx * th * camera.aspect), V.mul(st.up, ny * th)), st.fwd); d = V.norm(d);
    const Rt = R + st.tgtH * st.exag, C = st.C;
    const b = V.dot(C, d), c = V.dot(C, C) - Rt * Rt, h = b * b - c;
    if (h >= 0) { const t = -b - Math.sqrt(h); if (t > 0) return { dir: V.norm(V.add(C, V.mul(d, t))), hit: true, ray: d }; }
    const tc = -b; const p = V.add(C, V.mul(d, tc));
    return { dir: V.norm(p), hit: false, ray: d };
  };
  /* project an absolute point (km, earth-centred) to screen */
  const _p = { x: 0, y: 0, z: 0, ok: false };
  E.project = function (P) {
    const rel = [P[0] - st.C[0], P[1] - st.C[1], P[2] - st.C[2]];
    const z = V.dot(rel, st.fwd); _p.z = z;
    if (z < st.near) { _p.ok = false; return _p; }
    const th = Math.tan(camera.fov * DEG / 2), w = canvas.clientWidth, h = canvas.clientHeight;
    _p.x = (V.dot(rel, st.right) / (z * th * camera.aspect) * 0.5 + 0.5) * w;
    _p.y = (0.5 - V.dot(rel, st.up) / (z * th) * 0.5) * h;
    _p.ok = _p.x > -80 && _p.x < w + 80 && _p.y > -40 && _p.y < h + 40; return _p;
  };
  E.visibleFromCam = function (P) { return V.dot(P, st.C) > R * R * 0.9995; };

  /* ---------- flying ---------- */
  E.flyTo = function (o) {
    const T1 = o.dir || E.dirLL(o.lat * DEG, o.lon * DEG);
    const ang = Math.acos(clamp(V.dot(st.T, T1), -1, 1)), dist = ang * R;
    let h1 = o.heading === undefined ? st.heading : o.heading * DEG;
    let dh = ((h1 - st.heading + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    const r1 = o.range, tilt1 = (o.tilt === undefined ? st.tilt / DEG : o.tilt) * DEG;
    const peak = Math.max(st.range, r1, dist * 0.55);
    st.fly = { T0: st.T.slice(), T1, ang, h0: st.heading, dh, r0: st.range, r1, t0: st.tilt, t1: tilt1, t: 0, dur: o.instant ? 0.001 : clamp(1.4 + Math.log10(1 + dist) * 1.05 + Math.abs(Math.log(r1 / st.range)) * 0.18, 1.2, 6.5), peak };
    st.goal = r1;
  };
  function stepFly(dt) {
    const f = st.fly; if (!f) return;
    f.t = Math.min(1, f.t + dt / f.dur);
    const e = f.t < 0.5 ? 4 * f.t * f.t * f.t : 1 - Math.pow(-2 * f.t + 2, 3) / 2;
    if (f.ang > 1e-7) {
      const s = Math.sin(f.ang); const a = Math.sin((1 - e) * f.ang) / s, b = Math.sin(e * f.ang) / s;
      st.T = V.norm(V.add(V.mul(f.T0, a), V.mul(f.T1, b)));
    } else st.T = f.T1.slice();
    const lr0 = Math.log(f.r0), lr1 = Math.log(f.r1), base = lerp(lr0, lr1, e);
    const extra = Math.max(0, Math.log(f.peak) - base) * Math.sin(Math.PI * e) * (f.ang > 0.002 ? 1 : 0);
    st.range = Math.exp(base + extra); st.goal = st.range;
    st.heading = f.h0 + f.dh * e; st.tilt = lerp(f.t0, f.t1, e);
    if (f.t >= 1) { st.range = f.r1; st.goal = f.r1; st.fly = null; }
  }

  /* ---------- sky + atmosphere ---------- */
  const skyMat = new T3.ShaderMaterial({ vertexShader: E.SH.SKY_VERT, fragmentShader: E.SH.SKY_FRAG, uniforms: { uSky: { value: null } }, side: T3.BackSide, depthTest: false, depthWrite: false });
  const skyMesh = new T3.Mesh(new T3.SphereGeometry(1e5, 48, 24), skyMat); skyMesh.renderOrder = -10; skyMesh.frustumCulled = false; skyScene.add(skyMesh);
  const atmoU = { uCam: { value: U.uCamPos.value }, uSunD: { value: U.uSun.value }, uSpaceW: { value: 0 }, uExpo: { value: 1.25 } };
  function atmoMat(side, depth) {
    return new T3.ShaderMaterial({
      vertexShader: E.SH.ATMO_VERT, fragmentShader: E.SH.ATMO_FRAG, uniforms: atmoU, side, transparent: true, depthTest: depth, depthWrite: false,
      blending: T3.CustomBlending, blendEquation: T3.AddEquation, blendSrc: T3.OneFactor, blendDst: T3.SrcAlphaFactor
    });
  }
  const atmoGeo = new T3.SphereGeometry(6471, 96, 48);
  const atmoBack = new T3.Mesh(atmoGeo, atmoMat(T3.BackSide, false)); atmoBack.frustumCulled = false; atmoBack.renderOrder = -5; skyScene.add(atmoBack);
  const atmoFront = new T3.Mesh(atmoGeo, atmoMat(T3.FrontSide, true)); atmoFront.frustumCulled = false; overlayScene.add(atmoFront);

  /* ---------- clouds ---------- */
  const cloudU = { uSun: U.uSun, uTime: U.uTime, uCloud: { value: 1 } };
  const cloudMesh = new T3.Mesh(new T3.SphereGeometry(R + 9, 128, 64), new T3.ShaderMaterial({
    vertexShader: E.SH.CLOUD_VERT, fragmentShader: E.SH.CLOUD_FRAG, uniforms: cloudU, transparent: true, depthWrite: false, side: T3.FrontSide
  }));
  cloudMesh.frustumCulled = false; cloudMesh.renderOrder = 5; mainScene.add(cloudMesh);
  E.cloudMesh = cloudMesh; E.cloudU = cloudU;

  /* ---------- imagery ---------- */
  const loader = new T3.TextureLoader();
  const texCache = new Map(); const packCache = new Map();
  let manifest = null; const mset = {};
  let nightManifest = null; const nset = {};
  E.setManifest = function (m, nm) {
    manifest = m; for (const L in m) mset[L] = new Set(m[L].map(a => a[0] + ',' + a[1]));
    if (nm) { nightManifest = nm; for (const L in nm) nset[L] = new Set(nm[L].map(a => a[0] + ',' + a[1])); }
  };
  function prep(tex) {
    tex.wrapS = tex.wrapT = T3.ClampToEdgeWrapping; tex.minFilter = T3.LinearMipmapLinearFilter; tex.magFilter = T3.LinearFilter;
    tex.anisotropy = MAXANISO; tex.generateMipmaps = true; return tex;
  }
  E.loadTex = (url) => new Promise((res, rej) => loader.load(url, (t) => res(prep(t)), undefined, rej));
  function getTex(key, url) {
    let e = texCache.get(key);
    if (e) { e.t = E.frameId; return e; }
    e = { tex: null, fail: false, t: E.frameId }; texCache.set(key, e);
    const m = /^t_([45])_(\d+)_(\d+)$/.exec(key);
    if (m) {
      const sh = +m[1] - 3, px = (+m[2]) >> sh, py = (+m[3]) >> sh, pk = 'p_' + px + '_' + py;
      let pp = packCache.get(pk);
      if (!pp) {
        pp = fetch('img/' + pk + '.txt').then(r => { if (!r.ok) throw 0; return r.text(); }).then(tx => {
          const o = {}; for (const ln of tx.split('\n')) { const i = ln.indexOf(' '); if (i > 0) o[ln.slice(0, i)] = ln.slice(i + 1); } return o;
        });
        packCache.set(pk, pp);
      }
      pp.then(o => { if (!o[key]) throw 0; loader.load('data:image/jpeg;base64,' + o[key], (t) => { e.tex = prep(t); }, undefined, () => { e.fail = true; }); }).catch(() => { e.fail = true; });
      return e;
    }
    loader.load(url, (t) => { e.tex = prep(t); }, undefined, () => { e.fail = true; });
    return e;
  }
  function pickSource(t, sets, prefix, maxL) {
    for (let la = Math.min(t.L, maxL); la >= 0; la--) {
      const sh = t.L - la, ax = t.x >> sh, ay = t.y >> sh;
      const s = sets[la]; if (!s || !s.has(ax + ',' + ay)) continue;
      const f = 1 / (1 << sh), fx0 = (t.x - (ax << sh)) * f, fyN = (t.y - (ay << sh)) * f, fy0 = 1 - fyN - f;
      return { key: prefix + la + '_' + ax + '_' + ay, url: 'img/' + prefix + la + '_' + ax + '_' + ay + '.jpg', rect: [(2 + fx0 * 512) / 516, (2 + fy0 * 512) / 516, (f * 512) / 516, (f * 512) / 516], lvl: la };
    }
    return null;
  }

  /* ---------- quadtree terrain ---------- */
  const N = 24, MAXL = 18, NV = (N + 1) * (N + 1);
  const IDX = (function () {
    const idx = [];
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const a = j * (N + 1) + i, b = a + 1, c = a + (N + 1), d = c + 1;
      idx.push(a, b, d, a, d, c);
    }
    const sk = NV; // skirt vertices: bottom edge i, right edge j, top edge i, left edge j (each N+1)
    const edges = [
      [(i) => i, 0], [(j) => j * (N + 1) + N, 1], [(i) => N * (N + 1) + i, 2], [(j) => j * (N + 1), 3]
    ];
    for (let e = 0; e < 4; e++) for (let k = 0; k < N; k++) {
      const t0 = edges[e][0](k), t1 = edges[e][0](k + 1), s0 = sk + e * (N + 1) + k, s1 = s0 + 1;
      idx.push(t0, t1, s1, t0, s1, s0);
    }
    return new Uint16Array(idx);
  })();

  class Tile {
    constructor(L, x, y) {
      this.L = L; this.x = x; this.y = y;
      const d = 180 / (1 << L); this.size = d; this.lat1 = 90 - y * d; this.lat0 = this.lat1 - d; this.lon0 = -180 + x * d; this.lon1 = this.lon0 + d;
      const lc = (this.lat0 + this.lat1) / 2 * DEG, lo = (this.lon0 + this.lon1) / 2 * DEG;
      this.cdir = E.dirLL(lc, lo); this.cpos = V.mul(this.cdir, R);
      let r = 0;
      for (const la of [this.lat0, this.lat1]) for (const lo2 of [this.lon0, this.lon1]) r = Math.max(r, V.len(V.sub(V.mul(E.dirLL(la * DEG, lo2 * DEG), R), this.cpos)));
      this.r0 = r; this.hx = L < 6 ? 9.5 : L < 9 ? 4.5 : L < 12 ? 2.2 : 0.8; this.rad = r + this.hx;
      this.km = d * DEG * R; this.kids = null; this.ready = false; this.mesh = null; this.used = 0; this.mver = 0; this.imgOk = false; this.imgKey = null; this.nOk = false; this.nKey = null;
    }
  }
  const roots = [new Tile(0, 0, 0), new Tile(0, 1, 0)];
  const allTiles = [];
  E.dataVer = 1;

  function buildTile(t) {
    const mask = E.raster(t.lat0, t.lat1, t.lon0, t.lon1, t.L);
    const S = E.MASK.S;
    const tex = new T3.DataTexture(mask, S, S, T3.RGBAFormat);
    tex.minFilter = T3.LinearMipmapLinearFilter; tex.magFilter = T3.LinearFilter; tex.generateMipmaps = true; tex.wrapS = tex.wrapT = T3.ClampToEdgeWrapping; tex.needsUpdate = true;
    t.maskTex = tex; t.mver = E.dataVer;

    const cw = Math.max(Math.cos((t.lat0 + t.lat1) / 2 * DEG), 0.05);
    const dxm = t.km * 1000 * cw / N, dym = t.km * 1000 / N, minWL = Math.max(0.006, (t.km / N) * 2.2);
    const hs = new Float32Array(NV);
    const nvAll = NV + 4 * (N + 1);
    const pos = new Float32Array(nvAll * 3), dirA = new Float32Array(nvAll * 3), hA = new Float32Array(nvAll), slA = new Float32Array(nvAll * 2), stA = new Float32Array(nvAll * 2);
    const skirt = Math.max(0.012, t.km * 0.035);
    let hmax = 0;
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
      const s = i / N, tt = j / N, lat = (t.lat0 + tt * t.size) * DEG, lon = (t.lon0 + s * t.size) * DEG;
      const dv = E.dirLL(lat, lon);
      const cov = E.maskAt(mask, s, tt, 0), lk = E.maskAt(mask, s, tt, 1);
      const lf = smooth(0.42, 0.62, cov);
      const h = lf > 0 ? E.terrainH(lat, lon, dv, minWL, 1 - 0.85 * lk) * lf : 0;
      hs[j * (N + 1) + i] = h;
      if (h > hmax) hmax = h;
      const k = j * (N + 1) + i;
      pos[k * 3] = dv[0] * R - t.cpos[0]; pos[k * 3 + 1] = dv[1] * R - t.cpos[1]; pos[k * 3 + 2] = dv[2] * R - t.cpos[2];
      dirA[k * 3] = dv[0]; dirA[k * 3 + 1] = dv[1]; dirA[k * 3 + 2] = dv[2];
      hA[k] = h / 1000; stA[k * 2] = s; stA[k * 2 + 1] = tt;
    }
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
      const k = j * (N + 1) + i;
      const i0 = Math.max(i - 1, 0), i1 = Math.min(i + 1, N), j0 = Math.max(j - 1, 0), j1 = Math.min(j + 1, N);
      slA[k * 2] = (hs[j * (N + 1) + i1] - hs[j * (N + 1) + i0]) / ((i1 - i0) * dxm);
      slA[k * 2 + 1] = (hs[j1 * (N + 1) + i] - hs[j0 * (N + 1) + i]) / ((j1 - j0) * dym);
    }
    // skirts
    const edgeIdx = [(q) => q, (q) => q * (N + 1) + N, (q) => N * (N + 1) + q, (q) => q * (N + 1)];
    for (let e = 0; e < 4; e++) for (let q = 0; q <= N; q++) {
      const src = edgeIdx[e](q), dst = NV + e * (N + 1) + q;
      for (let c = 0; c < 3; c++) { pos[dst * 3 + c] = pos[src * 3 + c]; dirA[dst * 3 + c] = dirA[src * 3 + c]; }
      hA[dst] = hA[src] - skirt; slA[dst * 2] = slA[src * 2]; slA[dst * 2 + 1] = slA[src * 2 + 1]; stA[dst * 2] = stA[src * 2]; stA[dst * 2 + 1] = stA[src * 2 + 1];
    }
    const g = new T3.BufferGeometry();
    g.setAttribute('position', new T3.BufferAttribute(pos, 3));
    g.setAttribute('aDir', new T3.BufferAttribute(dirA, 3));
    g.setAttribute('aH', new T3.BufferAttribute(hA, 1));
    g.setAttribute('aSlope', new T3.BufferAttribute(slA, 2));
    g.setAttribute('aST', new T3.BufferAttribute(stA, 2));
    g.setIndex(new T3.BufferAttribute(IDX, 1));
    t.rad = t.r0 + hmax / 1000 + 0.15 + (t.L < 5 ? 0.8 : 0); t.hmax = hmax;
    const ga = t.size / 360, gb = t.size / 180;
    const cell = 0.0025;
    const uni = {
      uSun: U.uSun, uCamPos: U.uCamPos, uAtmo: U.uAtmo, uExag: U.uExag, uTime: U.uTime, uPixAngle: U.uPixAngle, uLights: U.uLights, uRoads: U.uRoads, uUrban: U.uUrban, uBumpFade: U.uBumpFade,
      uGlob: U.uGlob, uNight: U.uNight,
      uImg: { value: null }, uMask: { value: tex }, uHasImg: { value: 0 },
      uImgRect: { value: new T3.Vector4(0, 0, 1, 1) },
      uGlobRect: { value: new T3.Vector4((t.lon0 + 180) / 360, (t.lat0 + 90) / 180, ga, gb) },
      uTileLL: { value: new T3.Vector4(t.lat0 * DEG, t.size * DEG, t.lon0 * DEG, t.size * DEG) },
      uTileKm: { value: t.km },
      uQ: { value: new T3.Vector4(((t.lon0 / cell) % 4096 + 4096) % 4096, ((t.lat0 / cell) % 4096 + 4096) % 4096, t.size / cell, t.size / cell) }
    };
    const mat = new T3.ShaderMaterial({ vertexShader: E.SH.TILE_VERT, fragmentShader: E.SH.TILE_FRAG, uniforms: uni, side: T3.DoubleSide, extensions: { derivatives: true } });
    // the global overview/night textures share uniform slots uGlob/uNight as sampler uniforms
    mat.uniforms.uGlob = U.uGlob; mat.uniforms.uNight = U.uNight;
    const mesh = new T3.Mesh(g, mat); mesh.frustumCulled = false; mesh.visible = false; mesh.matrixAutoUpdate = true;
    t.mesh = mesh; t.uni = uni; tileGroup.add(mesh); t.ready = true; t.imgSrc = pickSource(t, mset, 't_', 6);
    t.imgKey = t.imgSrc ? t.imgSrc.key : null; t.imgOk = false;
    allTiles.push(t);
  }
  function refreshMask(t) {
    E.raster(t.lat0, t.lat1, t.lon0, t.lon1, t.L, { out: t.maskTex.image.data });
    t.maskTex.needsUpdate = true; t.mver = E.dataVer;
  }
  function disposeTile(t) {
    if (!t.mesh) return;
    tileGroup.remove(t.mesh); t.mesh.geometry.dispose(); t.mesh.material.dispose(); if (t.maskTex) t.maskTex.dispose();
    t.mesh = null; t.ready = false; t.maskTex = null; t.uni = null;
    const i = allTiles.indexOf(t); if (i >= 0) allTiles.splice(i, 1);
  }

  const frustum = new T3.Frustum(), pm = new T3.Matrix4(), sph = new T3.Sphere();
  let renderList = [], buildQ = [], qualityK = 1;
  E.stats = { tiles: 0, built: 0 };
  function visibleTile(t) {
    // horizon
    const cl = V.len(st.C);
    const cd = Math.acos(clamp(V.dot(st.C, t.cdir) / cl, -1, 1));
    const hz = Math.acos(clamp(R / cl, 0, 1)) + 2 * Math.asin(Math.min(1, t.rad / (2 * R))) + Math.acos(R / (R + 9)) + 0.004;
    if (cd > hz) return false;
    sph.center.set(t.cpos[0] - st.C[0], t.cpos[1] - st.C[1], t.cpos[2] - st.C[2]); sph.radius = t.rad;
    return frustum.intersectsSphere(sph);
  }
  function visit(t, K) {
    if (!visibleTile(t)) return;
    t.used = E.frameId;
    const dx = t.cpos[0] - st.C[0], dy = t.cpos[1] - st.C[1], dz = t.cpos[2] - st.C[2];
    const dist = Math.max(Math.sqrt(dx * dx + dy * dy + dz * dz) - t.rad * 0.9, 1e-4);
    if (t.L < MAXL && t.km / dist > K) {
      if (!t.kids) { t.kids = []; for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) t.kids.push(new Tile(t.L + 1, t.x * 2 + i, t.y * 2 + j)); }
      let all = true;
      for (const k of t.kids) if (!k.ready) { all = false; buildQ.push([dist, k]); }
      if (all) { for (const k of t.kids) visit(k, K); return; }
    }
    if (t.ready) renderList.push(t); else buildQ.push([dist, t]);
  }
  let imgReq = 0;
  function updateTiles() {
    pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); frustum.setFromProjectionMatrix(pm);
    const K = clamp(14 * N * U.uPixAngle.value * qualityK, 0.05, 3);
    renderList = []; buildQ = [];
    for (const r of roots) visit(r, K);
    // build nearest tiles first within budget
    buildQ.sort((a, b) => a[0] - b[0]);
    const t0 = performance.now(); let nb = 0, seen = new Set();
    for (const [, t] of buildQ) {
      if (t.ready || seen.has(t)) continue; seen.add(t);
      if (nb > 0 && performance.now() - t0 > 7) break;
      buildTile(t); nb++;
    }
    // draw list: hide all, show selected
    for (const t of allTiles) if (t.mesh.visible) t.mesh.visible = false;
    const cam = st.C;
    for (const t of renderList) {
      if (!t.mesh) continue;
      t.mesh.visible = true;
      t.mesh.position.set(t.cpos[0] - cam[0], t.cpos[1] - cam[1], t.cpos[2] - cam[2]);
      t.mesh.updateMatrix(); t.mesh.updateMatrixWorld(true);
      // late bound textures
      if (t.imgKey && !t.imgOk) {
        const e = getTex(t.imgKey, t.imgSrc.url);
        if (e.tex) { t.uni.uImg.value = e.tex; t.uni.uHasImg.value = 1; const r = t.imgSrc.rect; t.uni.uImgRect.value.set(r[0], r[1], r[2], r[3]); t.imgOk = true; }
        else if (e.fail) { t.imgKey = null; }
      } else if (t.imgOk) { const e = texCache.get(t.imgKey); if (e) e.t = E.frameId; }
      if (t.mver !== E.dataVer && t.L >= 3 && imgReq++ % 3 === 0) refreshMask(t);
    }
    // ancestors keep alive
    E.stats.tiles = renderList.length; E.stats.built = allTiles.length;
    if (renderList.length > 650) qualityK = Math.min(qualityK * 1.1, 4); else if (renderList.length < 380) qualityK = Math.max(qualityK * 0.98, 0.6);
    // eviction
    if (allTiles.length > 950) {
      const stale = allTiles.filter(t => t.L > 2 && E.frameId - t.used > 240).sort((a, b) => a.used - b.used);
      for (let i = 0; i < Math.min(stale.length, allTiles.length - 800); i++) disposeTile(stale[i]);
    }
    if (texCache.size > 110) {
      const arr = [...texCache.entries()].filter(([, e]) => e.tex && E.frameId - e.t > 300).sort((a, b) => a[1].t - b[1].t);
      for (let i = 0; i < Math.min(arr.length, texCache.size - 90); i++) { arr[i][1].tex.dispose(); texCache.delete(arr[i][0]); }
    }
  }
  E.dbg = () => ({ rl: renderList.length, bq: buildQ.length, roots: roots.map(r => [r.ready, visibleTile(r), r.kids && r.kids.map(k => [k.ready, visibleTile(k)])]), K: clamp(14 * N * U.uPixAngle.value * qualityK, 0.05, 3), qk: qualityK, near: camera.near, far: camera.far });
  E.prebuild = function (maxL, cb) {
    const q = [...roots]; const out = [];
    while (q.length) { const t = q.shift(); if (!t.ready) buildTile(t); if (t.L < maxL) { t.kids = []; for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) t.kids.push(new Tile(t.L + 1, t.x * 2 + i, t.y * 2 + j)); q.push(...t.kids); } }
  };

  /* ---------- border lines + other global vector overlays ---------- */
  const lineU = { uExag: U.uExag, uLift: { value: 0.3 }, uCamPos: U.uCamPos, uAlphaC: { value: 0.75 }, uAlphaS: { value: 0.0 } };
  let lineMesh = null;
  E.buildBorders = function (pack) {
    const verts = [], kinds = [], idx = [];
    let n = 0;
    for (const r of pack.recs) for (const v of r.rings) {
      const m = v.length / 2; if (m < 2) continue;
      for (let q = 0; q < m; q++) {
        const lon = v[q * 2] * 1e-4 * DEG, lat = v[q * 2 + 1] * 1e-4 * DEG, d = E.dirLL(lat, lon);
        verts.push(d[0], d[1], d[2], E.topoAt(lat, lon) / 1000); kinds.push(r.cls);
        if (q > 0) idx.push(n - 1, n); n++;
      }
    }
    const dir = new Float32Array(n * 3), hh = new Float32Array(n), kd = new Float32Array(n);
    for (let i = 0; i < n; i++) { dir[i * 3] = verts[i * 4]; dir[i * 3 + 1] = verts[i * 4 + 1]; dir[i * 3 + 2] = verts[i * 4 + 2]; hh[i] = verts[i * 4 + 3]; kd[i] = kinds[i]; }
    const g = new T3.BufferGeometry();
    g.setAttribute('position', new T3.BufferAttribute(dir, 3)); g.setAttribute('aDir', new T3.BufferAttribute(dir, 3));
    g.setAttribute('aH', new T3.BufferAttribute(hh, 1)); g.setAttribute('aKind', new T3.BufferAttribute(kd, 1));
    g.setIndex(new T3.BufferAttribute(new Uint32Array(idx), 1));
    lineMesh = new T3.LineSegments(g, new T3.ShaderMaterial({ vertexShader: E.SH.LINE_VERT, fragmentShader: E.SH.LINE_FRAG, uniforms: lineU, transparent: true, depthTest: false, depthWrite: false }));
    lineMesh.frustumCulled = false; lineMesh.renderOrder = 8; mainScene.add(lineMesh); E.lineMesh = lineMesh;
  };
  E.lineU = lineU;

  /* earthquakes */
  const ptU = { uCamPos: U.uCamPos, uSizeMul: { value: 1 }, uTime: U.uTime, uExag: U.uExag, uAlpha: { value: 0.85 } };
  E.buildQuakes = function (arr) {
    const n = arr.length, dir = new Float32Array(n * 3), mag = new Float32Array(n);
    for (let i = 0; i < n; i++) { const d = E.dirLL(arr[i][1] * DEG, arr[i][2] * DEG); dir.set(d, i * 3); mag[i] = arr[i][3]; }
    const g = new T3.BufferGeometry(); g.setAttribute('position', new T3.BufferAttribute(dir, 3)); g.setAttribute('aDir', new T3.BufferAttribute(dir, 3)); g.setAttribute('aMag', new T3.BufferAttribute(mag, 1));
    const m = new T3.Points(g, new T3.ShaderMaterial({ vertexShader: E.SH.PT_VERT, fragmentShader: E.SH.PT_FRAG, uniforms: ptU, transparent: true, depthTest: false, depthWrite: false, blending: T3.AdditiveBlending }));
    m.frustumCulled = false; m.renderOrder = 9; m.visible = false; mainScene.add(m); E.quakeMesh = m;
  };
  E.atmo = { back: atmoBack, front: atmoFront, U: atmoU }; E.mainScene = mainScene; E.renderer = renderer; E.camera = camera; E.T3 = T3;
  E.hooks = [];

  /* ---------- sun ---------- */
  E.sun = { mode: 'view', hour: 14, playing: false };
  function updateSun() {
    const real = E.sunDirUTC(new Date());
    let lat = real.lat, lon;
    if (E.sun.mode === 'live') lon = real.lon;
    else lon = st.lon + (12 - E.sun.hour) * 15 * DEG * -1 * -1;
    if (E.sun.mode !== 'live') lon = st.lon + (12 - E.sun.hour) * 15 * DEG;
    const d = E.dirLL(lat, lon); U.uSun.value.set(d[0], d[1], d[2]);
    E.sunLL = { lat, lon };
  }

  /* ---------- resize + main loop ---------- */
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    renderer.setPixelRatio(pr); renderer.setSize(w, h, false); camera.aspect = w / h; skyCam.aspect = w / h;
  }
  window.addEventListener('resize', resize); resize();
  E.setPixelRatio = (v) => { pr = v; resize(); };
  E.getPixelRatio = () => pr;

  let last = performance.now(), fpsAcc = 0, fpsN = 0, lowT = 0;
  E.fps = 60;
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, 0.1); last = now; E.frameId++;
    U.uTime.value = now / 1000;
    // smooth zoom
    if (!st.fly) {
      const old = st.range; st.range = Math.exp(lerp(Math.log(st.range), Math.log(st.goal), 1 - Math.exp(-dt * 8)));
      if (E.zoomAnchor && st.range < old) { const f = 1 - st.range / old; const T = st.T, A = E.zoomAnchor; const ang = Math.acos(clamp(V.dot(T, A), -1, 1)); if (ang > 1e-9) { const s = Math.sin(ang), k = Math.min(f * 1.0, 0.95); st.T = V.norm(V.add(V.mul(T, Math.sin((1 - k) * ang) / s), V.mul(A, Math.sin(k * ang) / s))); } }
      if (Math.abs(Math.log(st.range / st.goal)) < 1e-3) E.zoomAnchor = null;
    }
    stepFly(dt);
    if (E.inertia) { const a = E.inertia; E.rotateAbout(a.axis, a.rate * dt); a.rate *= Math.pow(0.02, dt); if (Math.abs(a.rate) < 1e-4) E.inertia = null; }
    st.tilt = clamp(st.tilt, 0, 85 * DEG); st.range = clamp(st.range, st.minRange, st.maxRange); st.goal = clamp(st.goal, st.minRange, st.maxRange);
    // target height follows terrain smoothly
    const th = E.groundKm(st.lat || 0, st.lon || 0, st.range < 20 ? 0.04 : 4) * st.exag;
    st.tgtH += (th - st.tgtH) * (1 - Math.exp(-dt * 6));
    st.exag = U.uExag.value;
    collide();
    updateSun();
    applyCamera();
    // atmosphere sides
    const inside = st.alt < 100;
    atmoBack.visible = inside; atmoFront.visible = !inside;
    atmoU.uSpaceW.value = smooth(100, 170, st.alt);
    atmoBack.position.set(-st.C[0], -st.C[1], -st.C[2]); atmoFront.position.copy(atmoBack.position);
    cloudMesh.position.copy(atmoBack.position);
    cloudMesh.visible = E.layers.clouds;
    if (lineMesh) {
      lineMesh.position.copy(atmoBack.position); lineMesh.visible = E.layers.borders;
      lineU.uAlphaC.value = 0.8 * (1 - 0.55 * smooth(40, 4, st.alt)); lineU.uAlphaS.value = E.layers.borders ? 0.5 * smooth(5200, 1800, st.alt) : 0; lineU.uLift.value = 0.12 + st.alt * 0.0004;
    }
    if (E.quakeMesh) { E.quakeMesh.position.copy(atmoBack.position); E.quakeMesh.visible = E.layers.quakes; ptU.uSizeMul.value = 0.6 + 0.8 * smooth(8000, 400, st.alt); }
    updateTiles();
    for (const h of E.hooks) h(dt);
    // render
    renderer.clear();
    renderer.render(skyScene, skyCam);
    renderer.clearDepth();
    renderer.render(mainScene, camera);
    if (!inside) renderer.render(overlayScene, camera);
    // adaptive resolution
    fpsAcc += dt; fpsN++;
    if (fpsAcc > 1.2) { E.fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0; if (E.autoQuality) { if (E.fps < 22 && pr > 0.7) { pr = Math.max(0.7, pr - 0.25); resize(); } else if (E.fps > 56 && pr < Math.min(window.devicePixelRatio || 1, 2) - 0.01 && ++lowT > 3) { pr = Math.min(pr + 0.25, Math.min(window.devicePixelRatio || 1, 2)); lowT = 0; resize(); } } }
  }
  E.layers = { borders: true, labels: true, clouds: true, quakes: false, volcanoes: true, airports: true, peaks: true, cities3d: true };
  E.autoQuality = true;
  E.start = function () { requestAnimationFrame(frame); };
  E.frameVectors = frameVectors;
  E.skyMat = skyMat;
})(window.E = window.E || {});
