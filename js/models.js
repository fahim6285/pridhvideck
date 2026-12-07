/* Landmark 3D models + instanced procedural city blocks */
(function (E) {
  'use strict';
  const T3 = window.THREE, { DEG, V, clamp } = E;

  /* ---------- tiny geometry builder (km units, local frame x=east y=up z=south) ---------- */
  class B {
    constructor() { this.p = []; this.n = []; this.c = []; }
    add(g, m, col) {
      g = g.index ? g.toNonIndexed() : g; g.applyMatrix4(m);
      const nm = new T3.Matrix3().getNormalMatrix(m), pa = g.attributes.position.array, na = g.attributes.normal.array;
      const c = new T3.Color(col);
      for (let i = 0; i < pa.length; i += 3) {
        this.p.push(pa[i], pa[i + 1], pa[i + 2]);
        const v = new T3.Vector3(na[i], na[i + 1], na[i + 2]).applyMatrix3(nm).normalize(); this.n.push(v.x, v.y, v.z);
        this.c.push(c.r, c.g, c.b);
      }
    }
    box(x, y, z, sx, sy, sz, col, ry) { // metres in, base centre at (x,y,z)
      const m = new T3.Matrix4().compose(new T3.Vector3(x, y + sy / 2, z).multiplyScalar(1e-3), new T3.Quaternion().setFromEuler(new T3.Euler(0, ry || 0, 0)), new T3.Vector3(1e-3, 1e-3, 1e-3));
      this.add(new T3.BoxGeometry(sx, sy, sz), m, col); return this;
    }
    cyl(x, y, z, rt, rb, h, col, seg) {
      const m = new T3.Matrix4().makeTranslation(x * 1e-3, (y + h / 2) * 1e-3, z * 1e-3).multiply(new T3.Matrix4().makeScale(1e-3, 1e-3, 1e-3));
      this.add(new T3.CylinderGeometry(rt, rb, h, seg || 16), m, col); return this;
    }
    sph(x, y, z, r, col, sy, seg) { // sphere/dome centre (x,y,z), sy vertical squash
      const m = new T3.Matrix4().makeTranslation(x * 1e-3, y * 1e-3, z * 1e-3).multiply(new T3.Matrix4().makeScale(1e-3, 1e-3 * (sy || 1), 1e-3));
      this.add(new T3.SphereGeometry(r, seg || 18, 12), m, col); return this;
    }
    pyr(x, y, z, w, h, col, ry) { // square pyramid
      const m = new T3.Matrix4().compose(new T3.Vector3(x, y + h / 2, z).multiplyScalar(1e-3), new T3.Quaternion().setFromEuler(new T3.Euler(0, (ry || 0) + Math.PI / 4, 0)), new T3.Vector3(1e-3, 1e-3, 1e-3));
      this.add(new T3.ConeGeometry(w / Math.SQRT2, h, 4, 1), m, col); return this;
    }
    geo() {
      const g = new T3.BufferGeometry();
      g.setAttribute('position', new T3.BufferAttribute(new Float32Array(this.p), 3));
      g.setAttribute('normal', new T3.BufferAttribute(new Float32Array(this.n), 3));
      g.setAttribute('color', new T3.BufferAttribute(new Float32Array(this.c), 3)); return g;
    }
  }

  const STONE = 0xd8cdb5, WHITE = 0xf2f0ea, IRON = 0x6a5a48, GLASS = 0x7fa0bd, RED = 0xb8473a, GREEN = 0x4f7d55, GOLD = 0xd4af37, SAND = 0xd9b87a, GREY = 0x9aa0a6, DARK = 0x3a3f46, BLUE = 0x3f6fae;

  const M = {
    eiffel(b) {
      b.box(0, 0, 0, 130, 4, 130, 0x555555);
      const legs = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
      for (const [sx, sz] of legs) { b.cyl(sx * 38, 0, sz * 38, 4, 7, 58, IRON, 6); b.cyl(sx * 22, 56, sz * 22, 3, 4, 58, IRON, 6); }
      b.box(0, 52, 0, 76, 6, 76, IRON); b.box(0, 112, 0, 40, 5, 40, IRON);
      b.cyl(0, 117, 0, 5, 13, 110, IRON, 8); b.cyl(0, 225, 0, 1.2, 5, 70, IRON, 8); b.cyl(0, 293, 0, 0.4, 1.2, 31, IRON, 6); return 324;
    },
    liberty(b) {
      b.box(0, 0, 0, 90, 12, 90, 0x7d756a); b.box(0, 12, 0, 50, 36, 50, STONE); b.box(0, 48, 0, 36, 10, 36, STONE);
      b.cyl(0, 58, 0, 6, 9, 40, 0x6fb5a0, 10); b.sph(0, 100, 0, 5.5, 0x6fb5a0); b.cyl(0, 102, 0, 0.2, 5, 5, 0x6fb5a0, 7);
      b.cyl(9, 90, 0, 1.2, 1.8, 18, 0x6fb5a0, 6); b.sph(9, 110, 0, 2, GOLD); return 93;
    },
    taj(b) {
      b.box(0, 0, 0, 320, 4, 320, 0xc9bfa8); b.box(0, 4, 0, 100, 7, 100, WHITE);
      b.box(0, 11, 0, 56, 26, 56, WHITE); b.sph(0, 37, 0, 17, WHITE, 1.1, 22); b.cyl(0, 52, 0, 0.3, 2, 8, GOLD, 6);
      for (const s of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { b.cyl(s[0] * 40, 11, s[1] * 40, 3, 3.4, 40, WHITE, 8); b.sph(s[0] * 40, 53, s[1] * 40, 3.4, WHITE, 0.8); }
      for (const s of [-1, 1]) { b.box(s * 35, 4, 0, 8, 10, 18, 0xb3523f); b.box(s * 35, 4, 0, 10, 4, 2, 0xb3523f); }
      b.box(0, 3, 90, 12, 8, 120, 0x3f7aa3); return 73;
    },
    pyramids(b) {
      b.pyr(0, 0, 0, 230, 139, SAND); b.pyr(-190, -2, 210, 215, 136, 0xd1b078); b.pyr(-330, -4, 420, 108, 66, 0xcfab72);
      b.pyr(-390, -3, 330, 34, 20, 0xcdaa6d); b.pyr(-390, -3, 380, 34, 20, 0xcdaa6d); b.pyr(-390, -3, 430, 34, 20, 0xcdaa6d); return 139;
    },
    burj(b) {
      b.cyl(0, 0, 0, 28, 30, 40, GLASS, 3);
      const t = [[160, 20, 20], [140, 40, 18], [120, 50, 15], [100, 50, 12], [80, 60, 9], [60, 60, 6], [40, 60, 4]];
      let y = 0; for (let i = 0; i < 7; i++) { const h = [120, 120, 120, 120, 120, 120, 140][i]; const r = [28, 25, 22, 19, 15, 11, 7][i]; b.cyl(0, y, 0, r * 0.94, r, h, 0x9fb7c9, 3); y += h; }
      b.cyl(0, y, 0, 0.5, 4, 120, 0xb9c0c8, 6); return y + 120;
    },
    bigben(b) {
      b.box(0, 0, 0, 20, 52, 20, 0xc7b58d); b.box(0, 52, 0, 15, 12, 15, 0xc7b58d); b.box(0, 64, 0, 16, 10, 16, GOLD); b.pyr(0, 74, 0, 14, 20, 0x3c5a4a);
      b.cyl(0, 94, 0, 0.2, 0.8, 8, GOLD, 4); b.box(30, 0, 0, 80, 22, 16, 0xcdbd95); b.box(30, 22, 0, 82, 5, 17, 0x59655c); return 96;
    },
    colosseum(b) {
      const g = new T3.CylinderGeometry(78, 80, 50, 40, 1, true);
      b.add(g, new T3.Matrix4().makeTranslation(0, 25e-3, 0).multiply(new T3.Matrix4().makeScale(1e-3, 1e-3, 0.78e-3)), 0xc2a77f);
      b.add(new T3.CylinderGeometry(52, 60, 30, 40, 1, true), new T3.Matrix4().makeTranslation(0, 15e-3, 0).multiply(new T3.Matrix4().makeScale(1e-3, 1e-3, 0.78e-3)), 0xa89066);
      b.cyl(0, 0, 0, 40, 40, 2, 0xcbb48a, 30); return 50;
    },
    opera(b) {
      b.box(0, 0, 0, 180, 6, 120, 0xcdbfa7);
      const s = [[-45, -10, 38], [-20, -5, 30], [10, 0, 24], [48, 8, 36], [70, 12, 25]];
      for (const [x, z, r] of s) b.sph(x, 6, z, r, WHITE, 0.95, 16);
      b.sph(-30, 4, 28, 26, WHITE, 0.8); return 60;
    },
    goldengate(b) {
      for (const x of [-640, 640]) { b.box(x, -20, 0, 14, 227, 8, RED); b.box(x, 120, 0, 18, 5, 12, RED); b.box(x, 160, 0, 18, 5, 12, RED); }
      b.box(0, 67, 0, 2800, 3, 28, 0xa9473b);
      for (let s = -1; s <= 1; s += 2) for (let x = -640; x <= 640; x += 20) { const y = 67 + 146 * Math.pow(x / 640, 2) * 0.93; b.box(x, y, s * 14, 1.5, 1.5, 1.5, RED); b.box(x, 67, s * 14, 0.8, y - 67, 0.8, RED); }
      for (const sgn of [-1, 1]) { b.box(sgn * 1400, 67, 0, 900, 3, 28, 0xa9473b); } return 227;
    },
    christ(b) {
      b.box(0, 0, 0, 40, 8, 40, 0x7a746a); b.box(0, 8, 0, 18, 12, 18, STONE); b.cyl(0, 20, 0, 3.4, 5, 18, WHITE, 8); b.box(0, 36, 0, 28, 3, 2.2, WHITE); b.sph(0, 42, 0, 2.2, WHITE); return 44;
    },
    petronas(b) {
      for (const x of [-42, 42]) { let y = 0; const rs = [24, 22, 20, 17, 14, 11, 8, 5]; for (const r of rs) { b.cyl(x, y, 0, r * 0.92, r, 55, 0xc3cbd3, 8); y += 55; } b.cyl(x, y, 0, 0.5, 3, 40, 0xc3cbd3, 6); }
      b.box(0, 165, 0, 40, 10, 8, 0xaab3bb); b.box(0, 0, 0, 160, 12, 90, 0x6b7078, 0); return 450;
    },
    space(b) {
      b.cyl(0, 0, 0, 3, 3, 150, 0xe3e1d8, 8); b.cyl(0, 150, 0, 15, 4, 8, 0xe3e1d8, 12); b.cyl(0, 158, 0, 14, 15, 6, 0xcf6a3a, 12); b.cyl(0, 164, 0, 12, 14, 4, 0xe3e1d8, 12); b.cyl(0, 168, 0, 0.3, 3, 24, 0xe3e1d8, 6); return 184;
    },
    tokyo(b) {
      b.cyl(0, 0, 0, 14, 16, 100, 0xd8472f, 4); b.cyl(0, 100, 0, 7, 12, 50, 0xf4f4f0, 4); b.cyl(0, 150, 0, 3, 6, 100, 0xd8472f, 4); b.cyl(0, 250, 0, 0.5, 3, 83, 0xf4f4f0, 4); b.box(0, 98, 0, 36, 6, 36, 0xd8472f, Math.PI / 4); return 333;
    },
    indiagate(b) {
      b.box(0, 0, 0, 44, 14, 20, 0xb08a6a); b.box(0, 14, 0, 40, 28, 16, 0xc29b78); b.box(0, 0, 0, 14, 28, 22, 0x1a1512); b.box(0, 42, 0, 44, 3, 20, 0xb08a6a); return 45;
    },
    lotus(b) {
      b.cyl(0, 0, 0, 60, 62, 3, 0x7ea8cc, 30);
      for (let i = 0; i < 27; i++) { const a = i / 27 * Math.PI * 2; const m = new T3.Matrix4().compose(new T3.Vector3(Math.cos(a) * 14e-3, 17e-3, Math.sin(a) * 14e-3), new T3.Quaternion().setFromEuler(new T3.Euler(0.28 * Math.sin(a + 1.6) * -1, -a + Math.PI / 2, 0.28 * Math.cos(a + 1.6))), new T3.Vector3(1e-3, 1e-3, 1e-3)); b.add(new T3.ConeGeometry(11, 34, 3), m, WHITE); }
      b.sph(0, 0, 0, 20, WHITE, 0.9, 14); return 34;
    },
    charminar(b) {
      b.box(0, 0, 0, 30, 20, 30, 0xd8c9a8); b.box(0, 20, 0, 28, 8, 28, 0xd3c4a2); for (const s of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { b.cyl(s[0] * 15, 0, s[1] * 15, 1.8, 2.2, 48, 0xd8c9a8, 8); b.sph(s[0] * 15, 49, s[1] * 15, 2.2, 0xd8c9a8, 1.4); b.cyl(s[0] * 15, 20, s[1] * 15, 2.2, 2.2, 1, 0xb9a77f, 8); } return 56;
    },
    gateway(b) {
      b.box(0, 0, 0, 26, 18, 16, 0xc4a77b); b.box(0, 18, 0, 22, 8, 12, 0xc4a77b); for (const s of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) b.cyl(s[0] * 10, 18, s[1] * 6, 1.5, 1.8, 8, 0xb4976b, 8); b.box(0, 0, 0, 10, 15, 18, 0x1a1512); return 26;
    },
    pisa(b) {
      b.cyl(0, 0, 0, 9.5, 10, 56, WHITE, 24); b.cyl(0, 56, 0, 6.5, 6.5, 6, 0xe5e1d5, 16); b.box(20, 0, 0, 25, 28, 90, 0xe9e5d9); return 62;
    },
    stonehenge(b) {
      for (let i = 0; i < 30; i++) { const a = i / 30 * Math.PI * 2; b.box(Math.cos(a) * 15, 0, Math.sin(a) * 15, 2.1, 4.1, 1.1, 0x8a8a84, -a); if (i % 3 === 0) b.box(Math.cos(a) * 15, 4.1, Math.sin(a) * 15, 7.4, 0.9, 1.4, 0x8a8a84, -a + 0.1); }
      for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2 + 0.3; b.box(Math.cos(a) * 6, 0, Math.sin(a) * 6, 2, 6.5, 1.5, 0x7d7d78, -a); } return 7;
    },
    sagrada(b) {
      b.box(0, 0, 0, 90, 45, 60, 0xc5b392); for (let i = 0; i < 8; i++) b.cyl(-36 + i * 10.5, 45, 22, 2.2, 2.8, 62 + (i % 4) * 14, 0xbfa985, 8);
      b.cyl(0, 45, 0, 8, 10, 120, 0xbfa985, 10); b.cyl(0, 165, 0, 0.5, 8, 50, 0xd3c4a5, 8); return 172;
    }
  };
  E.LANDMARKS = [
    { id: 'eiffel', name: 'Eiffel Tower', sub: 'Paris, France', lat: 48.85837, lon: 2.29448, m: 'eiffel', rot: 0.0 },
    { id: 'liberty', name: 'Statue of Liberty', sub: 'New York, USA', lat: 40.68925, lon: -74.04450, m: 'liberty' },
    { id: 'taj', name: 'Taj Mahal', sub: 'Agra, India', lat: 27.17500, lon: 78.04210, m: 'taj', rot: 0.18 },
    { id: 'giza', name: 'Great Pyramid of Giza', sub: 'Giza, Egypt', lat: 29.97920, lon: 31.13420, m: 'pyramids', rot: 0.0 },
    { id: 'burj', name: 'Burj Khalifa', sub: 'Dubai, UAE', lat: 25.19720, lon: 55.27440, m: 'burj' },
    { id: 'bigben', name: 'Big Ben', sub: 'London, UK', lat: 51.50073, lon: -0.12463, m: 'bigben', rot: 0.9 },
    { id: 'colosseum', name: 'Colosseum', sub: 'Rome, Italy', lat: 41.89021, lon: 12.49223, m: 'colosseum', rot: 0.5 },
    { id: 'opera', name: 'Sydney Opera House', sub: 'Sydney, Australia', lat: -33.85680, lon: 151.21530, m: 'opera', rot: -0.6 },
    { id: 'ggb', name: 'Golden Gate Bridge', sub: 'San Francisco, USA', lat: 37.81990, lon: -122.47830, m: 'goldengate', rot: 0.0 },
    { id: 'christ', name: 'Christ the Redeemer', sub: 'Rio de Janeiro, Brazil', lat: -22.95190, lon: -43.21050, m: 'christ' },
    { id: 'petronas', name: 'Petronas Towers', sub: 'Kuala Lumpur, Malaysia', lat: 3.15790, lon: 101.71160, m: 'petronas' },
    { id: 'space', name: 'Space Needle', sub: 'Seattle, USA', lat: 47.62050, lon: -122.34930, m: 'space' },
    { id: 'tokyotower', name: 'Tokyo Tower', sub: 'Tokyo, Japan', lat: 35.65860, lon: 139.74540, m: 'tokyo' },
    { id: 'indiagate', name: 'India Gate', sub: 'New Delhi, India', lat: 28.61290, lon: 77.22950, m: 'indiagate', rot: 1.57 },
    { id: 'lotus', name: 'Lotus Temple', sub: 'New Delhi, India', lat: 28.55350, lon: 77.25880, m: 'lotus' },
    { id: 'charminar', name: 'Charminar', sub: 'Hyderabad, India', lat: 17.36160, lon: 78.47470, m: 'charminar' },
    { id: 'gateway', name: 'Gateway of India', sub: 'Mumbai, India', lat: 18.92200, lon: 72.83470, m: 'gateway', rot: 0.3 },
    { id: 'pisa', name: 'Leaning Tower of Pisa', sub: 'Pisa, Italy', lat: 43.72300, lon: 10.39660, m: 'pisa' },
    { id: 'stonehenge', name: 'Stonehenge', sub: 'Wiltshire, UK', lat: 51.17890, lon: -1.82620, m: 'stonehenge' },
    { id: 'sagrada', name: 'Sagrada Família', sub: 'Barcelona, Spain', lat: 41.40360, lon: 2.17440, m: 'sagrada', rot: 0.78 }
  ];

  const solidMat = () => new T3.ShaderMaterial({ vertexShader: E.SH.SOLID_VERT, fragmentShader: E.SH.SOLID_FRAG, uniforms: { uCamPos: E.U.uCamPos, uSun: E.U.uSun, uAtmo: E.U.uAtmo }, side: T3.DoubleSide });
  const group = new T3.Group(); let built = false;
  E.buildLandmarks = function () {
    if (built) return; built = true;
    const mat = solidMat();
    for (const L of E.LANDMARKS) {
      const b = new B(); L.h = M[L.m](b);
      const mesh = new T3.Mesh(b.geo(), mat); mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.visible = false;
      L.mesh = mesh; L.dir = E.dirLL(L.lat * DEG, L.lon * DEG); L.gh = null; group.add(mesh);
    }
    E.mainScene.add(group);
    E.hooks.push(updateLandmarks);
  };
  function updateLandmarks() {
    const cam = E.cam, on = E.layers.landmarks !== false;
    for (const L of E.LANDMARKS) {
      const P = V.mul(L.dir, E.R), dx = P[0] - cam.C[0], dy = P[1] - cam.C[1], dz = P[2] - cam.C[2], d = Math.hypot(dx, dy, dz);
      const vis = on && d < 140 && cam.alt < 90;
      L.mesh.visible = vis; if (!vis) continue;
      if (L.gh === null) L.gh = E.groundKm(L.lat * DEG, L.lon * DEG, 0.008) * 1000;
      const f = E.enu(L.lat * DEG, L.lon * DEG), up = f.u, rot = (L.rot || 0), cr = Math.cos(rot), sr = Math.sin(rot);
      // local x east, y up, z south ; rotate about up by `rot`
      const ex = V.add(V.mul(f.e, cr), V.mul(f.n, -sr)), nz = V.add(V.mul(f.n, cr), V.mul(f.e, sr));
      const h = L.gh * 1e-3 * E.U.uExag.value - 0.006;
      const ox = P[0] + up[0] * h - cam.C[0], oy = P[1] + up[1] * h - cam.C[1], oz = P[2] + up[2] * h - cam.C[2];
      L.mesh.matrix.set(ex[0], up[0], -nz[0], ox, ex[1], up[1], -nz[1], oy, ex[2], up[2], -nz[2], oz, 0, 0, 0, 1);
      L.mesh.matrixWorldNeedsUpdate = true; L.mesh.matrixWorld.copy(L.mesh.matrix);
    }
  }

  /* ---------- procedural city blocks ---------- */
  const bGeo = (function () {
    const g = new T3.BoxGeometry(1, 1, 1); g.translate(0, 0.5, 0); return g;
  })();
  const bMat = () => new T3.ShaderMaterial({ vertexShader: E.SH.BLD_VERT, fragmentShader: E.SH.BLD_FRAG, uniforms: { uCamPos: E.U.uCamPos, uSun: E.U.uSun, uAtmo: E.U.uAtmo, uExag: E.U.uExag, uE: { value: new T3.Vector3() }, uN: { value: new T3.Vector3() }, uU: { value: new T3.Vector3() } }, side: T3.FrontSide });
  const cities = []; let cityPlaces = null; const cityMeshes = new Map(); const cgroup = new T3.Group();
  function inPoly(pack, lon, lat) {
    const rs = E.query(pack, lon - 0.0005, lon + 0.0005, lat - 0.0005, lat + 0.0005);
    for (const r of rs) {
      let inside = false;
      for (const v of r.rings) {
        for (let i = 0, j = v.length - 2; i < v.length; j = i, i += 2) {
          const xi = v[i] * 1e-4, yi = v[i + 1] * 1e-4, xj = v[j] * 1e-4, yj = v[j + 1] * 1e-4;
          if ((yi > lat) !== (yj > lat) && lon < (xj - xi) * (lat - yi) / (yj - yi) + xi) inside = !inside;
        }
      } if (inside) return true;
    } return false;
  }
  function buildCity(c) {
    const rng = E.rng(Math.floor(c.lat * 1000 + c.lon * 7919)), pop = c.pop;
    const R = clamp(5 + Math.sqrt(pop / 1e6) * 6.5, 4.5, 22), N = clamp(Math.floor(Math.sqrt(pop) * 8), 2600, 26000);
    const f = E.enu(c.lat * DEG, c.lon * DEG), cl = Math.max(Math.cos(c.lat * DEG), 0.05);
    const dlat = R / 111.195, dlon = R / (111.195 * cl);
    const mask = E.raster(c.lat - dlat, c.lat + dlat, c.lon - dlon, c.lon + dlon, 10);
    const ok = (e, n) => { // e,n km from centre -> urban land?
      const s = 0.5 + e / (2 * R), t = 0.5 + n / (2 * R); if (s < 0 || s > 1 || t < 0 || t > 1) return false;
      return E.maskAt(mask, s, t, 0) > 0.7 && E.maskAt(mask, s, t, 2) > 0.45 && E.maskAt(mask, s, t, 1) < 0.2;
    };
    // coarse ground grid (metres)
    const GN = 72, gr = new Float32Array((GN + 1) * (GN + 1));
    for (let j = 0; j <= GN; j++) for (let i = 0; i <= GN; i++) {
      const e = (i / GN * 2 - 1) * R, n = (j / GN * 2 - 1) * R;
      gr[j * (GN + 1) + i] = E.groundKm((c.lat + n / 111.195) * DEG, (c.lon + e / (111.195 * cl)) * DEG, 0.05) * 1000;
    }
    const gAt = (e, n) => { const x = clamp((e / R + 1) * 0.5 * GN, 0, GN - 1e-3), y = clamp((n / R + 1) * 0.5 * GN, 0, GN - 1e-3), i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, k = j * (GN + 1) + i; return (gr[k] * (1 - fx) + gr[k + 1] * fx) * (1 - fy) + (gr[k + GN + 1] * (1 - fx) + gr[k + GN + 2] * fx) * fy; };
    const lmN = []; for (const L of E.LANDMARKS) { const ee = (L.lon - c.lon) * 111.195 * cl, nn = (L.lat - c.lat) * 111.195; if (Math.hypot(ee, nn) < R + 1) lmN.push([ee, nn, 0.14 + L.h / 1000 * 0.6]); }
    const arr = [], used = new Set(), tall = pop > 1e7 ? 1 : pop > 5e6 ? 0.72 : pop > 2e6 ? 0.4 : pop > 8e5 ? 0.2 : 0.1;
    let tries = 0; const tryMax = N * 10, r0 = R * 0.2;
    while (arr.length < N && tries++ < tryMax) {
      const a = rng() * Math.PI * 2, core = rng() < 0.5; const r = core ? r0 * Math.sqrt(rng()) : R * Math.sqrt(rng());
      let e = Math.cos(a) * r, n = Math.sin(a) * r;
      const gs = 0.052; e = Math.round(e / gs) * gs; n = Math.round(n / gs) * gs;
      const key = Math.round(e / gs) * 4001 + Math.round(n / gs); if (used.has(key)) continue;
      if (!ok(e, n)) continue;
      let near = false; for (const q of lmN) if (Math.hypot(e - q[0], n - q[1]) < q[2]) { near = true; break; } if (near) continue; used.add(key);
      const cw = Math.exp(-Math.pow(Math.hypot(e, n) / (R * 0.3), 2));
      const w = 22 + rng() * 22, d = 22 + rng() * 22;
      let h = 7 + rng() * 14 + (rng() < 0.05 + 0.55 * cw ? rng() * rng() * (120 * tall + 280 * tall * cw) : 0);
      if (cw > 0.35 && rng() < 0.4) h += 20 * rng();
      const gh = gAt(e, n) - 3;
      arr.push([e + (rng() - 0.5) * 0.004, n + (rng() - 0.5) * 0.004, gh, w, d, h + 3, (rng() < 0.5 ? 0 : 1) * 0 + (rng() - 0.5) * 0.04, rng()]);
    }
    if (!arr.length) return null;
    const g = new T3.InstancedBufferGeometry(); g.index = bGeo.index; g.attributes.position = bGeo.attributes.position; g.attributes.normal = bGeo.attributes.normal;
    const n = arr.length, ip = new Float32Array(n * 3), is = new Float32Array(n * 3), ir = new Float32Array(n * 2);
    arr.forEach((o, i) => { ip.set([o[0], o[1], o[2]], i * 3); is.set([o[3], o[4], o[5]], i * 3); ir.set([o[6], o[7]], i * 2); });
    g.setAttribute('iPos', new T3.InstancedBufferAttribute(ip, 3)); g.setAttribute('iSize', new T3.InstancedBufferAttribute(is, 3)); g.setAttribute('iRC', new T3.InstancedBufferAttribute(ir, 2));
    g.instanceCount = n;
    const mesh = new T3.Mesh(g, bMat()); mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.visible = false;
    cgroup.add(mesh);
    return { mesh, f, c, n, t: 0 };
  }
  E.buildCities = function (list) {
    cityPlaces = list.filter(p => p.pop > 3.5e5).sort((a, b) => b.pop - a.pop).slice(0, 380);
    E.mainScene.add(cgroup); E.hooks.push(updateCities);
  };
  let cityTick = 0;
  function updateCities() {
    const cam = E.cam;
    if (!cityPlaces || E.layers.cities3d === false || cam.alt > 14) { for (const o of cityMeshes.values()) o.mesh.visible = false; return; }
    if (++cityTick % 20 === 1 || cam.alt < 2.5 && cityTick % 8 === 1) {
      let best = null, bd = 1e9; const cd = V.norm(cam.C);
      for (const c of cityPlaces) {
        if (!c.dir) c.dir = E.dirLL(c.lat * DEG, c.lon * DEG);
        const d = Math.acos(clamp(V.dot(cd, c.dir), -1, 1)) * 6371;
        c.d = d; if (d < 38 + c.pop / 3e5 && d < bd && !cityMeshes.has(c)) { bd = d; best = c; }
      }
      if (best) { const o = buildCity(best); cityMeshes.set(best, o || { mesh: { visible: false }, f: null, n: 0 }); if (cityMeshes.size > 9) { let old = null, ot = 1e12; for (const [k, v] of cityMeshes) if (v.t < ot && k !== best) { ot = v.t; old = k; } if (old) { const v = cityMeshes.get(old); if (v.mesh.geometry) { cgroup.remove(v.mesh); v.mesh.geometry.dispose(); v.mesh.material.dispose(); } cityMeshes.delete(old); } } }
    }
    for (const [c, o] of cityMeshes) {
      if (!o.f) continue;
      const P = V.mul(c.dir, E.R), d = Math.hypot(P[0] - cam.C[0], P[1] - cam.C[1], P[2] - cam.C[2]);
      const vis = d < 70 + c.pop / 2e5;
      o.mesh.visible = vis; if (!vis) continue; o.t = E.frameId;
      const u = o.mesh.material.uniforms; u.uE.value.set(...o.f.e); u.uN.value.set(...o.f.n); u.uU.value.set(...o.f.u);
      o.mesh.position.set(P[0] - cam.C[0], P[1] - cam.C[1], P[2] - cam.C[2]); o.mesh.updateMatrix(); o.mesh.matrixWorld.copy(o.mesh.matrix);
    }
  }
})(window.E = window.E || {});
