/* GLSL for terrain tiles, atmosphere, clouds, sky, lines, points, solids and buildings */
(function (E) {
  'use strict';
  const COMMON = `
const float RE = 6371.0;
vec3 tonemap(vec3 c){ c = (c*(2.51*c+0.03))/(c*(2.43*c+0.59)+0.14); return pow(clamp(c,0.0,1.0), vec3(1.0/2.2)); }
float hash31(vec3 p){ p = fract(p*0.1031); p += dot(p, p.zyx+31.32); return fract((p.x+p.y)*p.z); }
float hash21(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*0.1031); p3 += dot(p3, p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
vec4 noised(vec3 x){
  vec3 i = floor(x), f = fract(x);
  vec3 u = f*f*f*(f*(f*6.0-15.0)+10.0);
  vec3 du = 30.0*f*f*(f*(f-2.0)+1.0);
  float a = hash31(i), b = hash31(i+vec3(1,0,0)), c = hash31(i+vec3(0,1,0)), d = hash31(i+vec3(1,1,0));
  float e = hash31(i+vec3(0,0,1)), f1 = hash31(i+vec3(1,0,1)), g = hash31(i+vec3(0,1,1)), h = hash31(i+vec3(1,1,1));
  float k0=a, k1=b-a, k2=c-a, k3=e-a, k4=a-b-c+d, k5=a-c-e+g, k6=a-b-e+f1, k7=-a+b+c-d+e-f1-g+h;
  return vec4(k0 + k1*u.x + k2*u.y + k3*u.z + k4*u.x*u.y + k5*u.y*u.z + k6*u.z*u.x + k7*u.x*u.y*u.z,
    du*vec3(k1 + k4*u.y + k6*u.z + k7*u.y*u.z, k2 + k5*u.z + k4*u.x + k7*u.z*u.x, k3 + k6*u.x + k5*u.y + k7*u.x*u.y));
}
uniform vec3 uCamPos;
uniform vec3 uSun;
uniform float uAtmo;
vec3 sunColor(float sunUp){ return mix(vec3(1.0,0.42,0.16), vec3(1.0,0.96,0.88), smoothstep(-0.02,0.30,sunUp)); }
vec3 applyHaze(vec3 col, vec3 wrel, float fragAlt, vec3 up){
  float camAlt = length(uCamPos) - RE;
  float d = length(wrel);
  float dh = fragAlt - camAlt;
  float e0 = exp(-max(camAlt,0.0)/8.0), e1 = exp(-max(fragAlt,0.0)/8.0);
  float tau = abs(dh) < 0.02 ? 0.015*d*e0 : 0.015*d*abs((e0-e1)*8.0/dh);
  tau = min(tau, 2.2)*uAtmo;
  float T = exp(-tau);
  float sunUp = dot(up, uSun);
  float light = clamp(sunUp*1.1 + 0.26, 0.015, 1.0);
  vec3 sky = vec3(0.50,0.68,1.0)*1.25*light;
  float warm = smoothstep(0.30,0.0,sunUp)*smoothstep(-0.18,0.0,sunUp);
  sky = mix(sky, vec3(1.0,0.55,0.30)*1.3*light*3.0, warm*0.55);
  return col*T + sky*(1.0-T);
}
`;

  /* ---------------- terrain tiles ---------------- */
  const TILE_VERT = `
attribute vec3 aDir; attribute float aH; attribute vec2 aSlope; attribute vec2 aST;
uniform float uExag;
varying vec3 vDir; varying float vH; varying vec2 vSlope; varying vec2 vST; varying vec3 vWRel;
void main(){
  vec3 p = position + aDir*(aH*uExag);
  vec4 w = modelMatrix*vec4(p,1.0);
  vWRel = w.xyz;
  vDir = aDir; vH = aH; vSlope = aSlope; vST = aST;
  gl_Position = projectionMatrix*viewMatrix*w;
}`;
  const TILE_FRAG = `
precision highp float;
uniform sampler2D uImg, uMask, uGlob, uNight;
uniform vec4 uImgRect, uGlobRect, uTileLL, uQ;
uniform float uHasImg, uExag, uTime, uPixAngle, uTileKm, uLights, uRoads, uUrban, uBumpFade;
varying vec3 vDir; varying float vH; varying vec2 vSlope; varying vec2 vST; varying vec3 vWRel;
${COMMON}
void fbmTerrain(vec3 p, float fp, float bumpWL, out float val, out vec3 grad){
  val = 0.0; grad = vec3(0.0);
  float f = 1.0/40.0, a = 1.0;
  for(int i=0;i<15;i++){
    float wl = 1.0/f;
    float w = smoothstep(1.2*fp, 4.0*fp, wl);
    if(w <= 0.002) break;
    vec4 n = noised(p*f);
    val += (n.x-0.5)*a*w;
    if(wl < bumpWL) grad += n.yzw*f*a*w;
    f *= 2.02; a *= 0.52;
  }
}
void waveField(vec3 p, float fp, out vec3 grad){
  grad = vec3(0.0);
  float f = 1.0/2.5, a = 1.0;
  for(int i=0;i<9;i++){
    float wl = 1.0/f;
    float w = smoothstep(1.5*fp, 5.0*fp, wl);
    if(w <= 0.002) break;
    vec4 n = noised(p*f + vec3(uTime*0.0009*(1.0+float(i)*0.3), 0.0, uTime*0.0006));
    grad += n.yzw*f*a*w;
    f *= 2.1; a *= 0.5;
  }
}
void main(){
  vec3 up = normalize(vDir);
  float distKm = length(vWRel);
  float fp = max(distKm*uPixAngle, 1e-5);
  vec3 V = -vWRel/distKm;
  float camAlt = length(uCamPos) - RE;
  float lat = uTileLL.x + vST.y*uTileLL.y;
  float sunUp = dot(up, uSun);
  float dayF = smoothstep(-0.10, 0.12, sunUp);
  vec3 sunC = sunColor(sunUp);

  vec3 imgS = uHasImg > 0.5 ? texture2D(uImg, uImgRect.xy + vST*uImgRect.zw).rgb : texture2D(uGlob, uGlobRect.xy + vST*uGlobRect.zw).rgb;
  vec3 img = pow(imgS, vec3(2.2)); { float lu = dot(img, vec3(0.3,0.59,0.11)); img = mix(vec3(lu), img, 1.22); img = pow(max(img, vec3(0.0)), vec3(1.12)); }
  vec2 guv = uGlobRect.xy + vST*uGlobRect.zw;
  vec4 m = texture2D(uMask, (vec2(2.0) + vST*252.0)/256.0);
  vec3 p = vDir*RE;
  vec2 q = vec2(uQ.x + vST.x*uQ.z, uQ.y + vST.y*uQ.w);   // 1/400 degree cells

  float texKm = uTileKm/252.0;
  float wigAmt = 0.42*smoothstep(texKm*3.0, texKm*0.6, fp);
  float wig = wigAmt > 0.001 ? (noised(p/(texKm*3.5)).x - 0.5)*2.0*wigAmt : 0.0;
  float thr = 0.5 + wig;
  float aa = max(fwidth(m.r)*0.85, 0.025);
  float land = smoothstep(thr-aa, thr+aa, m.r);
  float lakeC = smoothstep(0.22, 0.55, m.g)*land;
  float waterC = max(1.0-land, lakeC);

  float lumaS = dot(imgS, vec3(0.299,0.587,0.114));
  float mx = max(imgS.r, max(imgS.g, imgS.b)), mn = min(imgS.r, min(imgS.g, imgS.b));
  float sat = (mx-mn)/(mx+1e-4);
  float veg = smoothstep(0.0, 0.07, imgS.g - max(imgS.r*0.95, imgS.b));
  float forest = veg*smoothstep(0.44, 0.24, lumaS);
  float snowImg = smoothstep(0.74, 0.90, lumaS)*smoothstep(0.22, 0.06, sat);
  float desert = smoothstep(0.02, 0.10, imgS.r - imgS.b)*(1.0-veg);

  float rug = clamp(length(vSlope)*5.0 + smoothstep(600.0, 3500.0, vH*1000.0)*0.5, 0.0, 1.0);
  float bumpS = (0.035 + 0.30*rug)*uBumpFade;
  float val; vec3 grad;
  fbmTerrain(p, fp, uTileKm*0.1, val, grad);
  vec3 east = normalize(cross(vec3(0.0,1.0,0.0), up));
  vec3 north = cross(up, east);
  vec3 N = normalize(up - uExag*(vSlope.x*east + vSlope.y*north));
  vec3 gradT = grad - dot(grad, up)*up;
  N = normalize(N - gradT*(13.0*bumpS)*min(uExag,2.0));

  vec3 col;
  if (land > 0.01) {
    float far = smoothstep(1500.0, 9000.0, camAlt);
    vec3 alb = img*(1.0 + val*0.55*(1.0-0.75*far)*vec3(1.1,1.0,0.9));
    alb *= mix(1.0, 0.70 + 0.8*(val+0.35), forest*0.8*smoothstep(8.0, 0.2, fp));
    // fields
    float farmFade = smoothstep(0.35, 0.06, fp);
    if (farmFade > 0.0 && veg > 0.25 && forest < 0.7) {
      vec2 fc = q*1.0; vec2 id = floor(mod(fc, 4096.0)); vec2 fr = fract(fc);
      float h = hash21(id);
      vec3 fcol = mix(vec3(0.17,0.26,0.07), vec3(0.46,0.40,0.17), h);
      fcol = mix(fcol, vec3(0.32,0.22,0.12), step(0.82, h));
      float edge = min(min(fr.x, fr.y), min(1.0-fr.x, 1.0-fr.y));
      fcol *= 0.82 + 0.18*smoothstep(0.0, 0.04, edge);
      alb = mix(alb, fcol*(0.9+0.2*val), farmFade*veg*(1.0-forest)*0.8*(1.0-rug));
    }
    // desert ripples
    if (desert > 0.1 && fp < 0.3) {
      float rip = sin(dot(p.xz, vec2(0.8,0.6))*220.0 + val*14.0)*0.5+0.5;
      alb *= 1.0 + (rip-0.5)*0.18*desert*smoothstep(0.3, 0.03, fp);
    }
    // rock, snow
    float steep = smoothstep(0.14, 0.46, length(vSlope)*uExag + 0.25*val*smoothstep(1500.0, 4000.0, vH*1000.0));
    vec3 rockC = vec3(0.27,0.23,0.19)*(0.65 + 0.7*(val+0.5));
    alb = mix(alb, rockC, steep*0.8*(1.0-snowImg*0.6));
    float hm = vH*1000.0;
    float snowLine = mix(600.0, 5700.0, pow(max(cos(lat),0.0), 1.8)) + val*900.0;
    float sn = smoothstep(snowLine, snowLine+500.0, hm)*(1.0-steep*0.88);
    sn = clamp(max(sn, snowImg), 0.0, 1.0);
    alb = mix(alb, vec3(0.88,0.91,0.95)*(0.92+0.1*val), sn);
    // urban
    float u = smoothstep(0.3, 0.7, m.b)*uUrban;
    if (u > 0.0) {
      vec3 uc = vec3(0.24,0.22,0.21);
      float pf = smoothstep(0.16, 0.025, fp);
      if (pf > 0.0) {
        vec2 qb = q*3.0; vec2 ib = floor(mod(qb,4096.0)); vec2 fb = fract(qb);
        float st = 1.0 - smoothstep(0.0, 0.07, min(min(fb.x,fb.y), min(1.0-fb.x,1.0-fb.y)));
        float hb = hash21(ib);
        vec3 blk = mix(vec3(0.38,0.34,0.30), vec3(0.20,0.21,0.23), hb);
        vec2 qp = q*12.0; float hp = hash21(floor(mod(qp,4096.0)));
        blk *= 0.85 + 0.3*hp*smoothstep(0.05, 0.01, fp);
        uc = mix(uc, mix(blk, vec3(0.11,0.11,0.12), st), pf);
      }
      alb = mix(alb, uc, u*0.82*mix(1.0, 0.07, smoothstep(0.6, 3.0, fp))*(1.0-snowImg*0.5));
    }
    // roads and rail
    float ra = m.a;
    float major = smoothstep(0.82, 0.96, ra);
    float minor = smoothstep(0.55, 0.70, ra)*(1.0-major);
    float rail = smoothstep(0.28, 0.40, ra)*(1.0-smoothstep(0.45, 0.55, ra));
    vec3 rc = major*vec3(0.88,0.66,0.33) + minor*vec3(0.66,0.64,0.60) + rail*vec3(0.28,0.28,0.30);
    float rk = clamp(major*0.92 + minor*0.65 + rail*0.55, 0.0, 1.0)*uRoads*mix(1.0, 0.22, smoothstep(0.5, 4.0, fp));
    alb = mix(alb, rc/max(major+minor+rail, 1e-3), rk*clamp(major+minor+rail,0.0,1.0));
    // beach
    float beach = (1.0-smoothstep(thr, thr+0.28, m.r))*smoothstep(0.6, 0.02, fp)*(1.0-steep);
    alb = mix(alb, vec3(0.62,0.56,0.42), beach*0.5);

    float ndl = max(dot(N, uSun), 0.0)*smoothstep(-0.04, 0.08, sunUp);
    vec3 amb = mix(vec3(0.020,0.028,0.050), vec3(0.34,0.46,0.72), dayF)*(0.55 + 0.45*dot(N, up));
    col = alb*(sunC*ndl*1.7 + amb);
    // night lights
    float nightF = 1.0 - smoothstep(-0.14, 0.04, sunUp);
    vec3 nl = pow(texture2D(uNight, guv).rgb, vec3(2.2))*3.2*smoothstep(0.1, 0.9, fp/20.0 + 0.2);
    float urb = smoothstep(0.3,0.7,m.b);
    if (fp < 0.4) {
      vec2 ql = q*14.0; float hl = hash21(floor(mod(ql,4096.0)));
      nl = vec3(1.0,0.72,0.38)*urb*step(0.5,hl)*0.9*smoothstep(0.4,0.03,fp) + nl*smoothstep(0.4,3.0,fp);
      nl += vec3(1.0,0.8,0.5)*major*0.5*urb;
    }
    col += nl*nightF*uLights*(1.0-snowImg*0.4);
  }
  if (waterC > 0.01) {
    vec3 wg; waveField(p, fp, wg);
    vec3 wgT = wg - dot(wg, up)*up;
    float calm = mix(0.55, 1.0, smoothstep(2000.0, 30.0, camAlt));
    vec3 Nw = normalize(up - wgT*0.07*calm);
    vec3 wb = mix(img, vec3(0.03,0.16,0.24), 0.0);
    wb = mix(wb, wb*vec3(0.8,1.0,1.05) + vec3(0.0,0.02,0.03), lakeC);
    float ndv = clamp(dot(Nw, V), 0.0, 1.0);
    float F = 0.02 + 0.98*pow(1.0-ndv, 5.0);
    vec3 rd = reflect(-V, Nw);
    vec3 skyR = mix(vec3(0.62,0.74,1.0), vec3(0.10,0.28,0.70), clamp(dot(rd, up), 0.0, 1.0))*(0.15 + 0.85*clamp(sunUp*1.2+0.3, 0.0, 1.0));
    vec3 Hh = normalize(uSun + V);
    float nh = max(dot(Nw, Hh), 0.0);
    float spec = (pow(nh, 700.0)*2.4 + pow(nh, 70.0)*0.10)*smoothstep(0.0, 0.1, sunUp);
    float ndl = max(dot(Nw, uSun), 0.0)*smoothstep(-0.04, 0.08, sunUp);
    vec3 amb = mix(vec3(0.014,0.022,0.04), vec3(0.30,0.42,0.68), dayF);
    vec3 wc = wb*(sunC*ndl*1.6 + amb)*(1.0-F) + skyR*F*0.9 + sunC*spec*(1.0-0.8*lakeC*0.0);
    float edge = 1.0 - smoothstep(0.0, 0.20, abs(m.r - thr));
    float foam = edge*smoothstep(0.35, 0.02, fp)*(0.45 + 0.55*noised(p*(1.0/0.006) + vec3(uTime*0.05,0.0,0.0)).x)*(1.0-lakeC);
    wc += vec3(0.8,0.85,0.9)*foam*0.35*(0.2+dayF);
    float shallow = (1.0-smoothstep(thr-0.4, thr, m.r))*smoothstep(0.6, 0.02, fp);
    wc = mix(wc, wc*vec3(0.7,1.25,1.2) + vec3(0.0,0.04,0.04)*dayF, shallow*0.45*(1.0-lakeC));
    col = (land > 0.01) ? mix(col, wc, waterC) : wc;
  }
  float fragAlt = length(vDir*RE + up*0.0) - RE + vH*uExag;
  col = applyHaze(col, vWRel, fragAlt, up);
  gl_FragColor = vec4(tonemap(col), 1.0);
}`;

  /* ---------------- atmosphere shell ---------------- */
  const ATMO_VERT = `
varying vec3 vWRel;
void main(){ vec4 w = modelMatrix*vec4(position,1.0); vWRel = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`;
  const ATMO_FRAG = `
precision highp float;
uniform vec3 uCam, uSunD; uniform float uSpaceW, uExpo;
varying vec3 vWRel;
const float Rp = 6371.0, Ra = 6471.0;
vec2 raySphere(vec3 ro, vec3 rd, float r){
  float b = dot(ro, rd), c = dot(ro, ro) - r*r, h = b*b - c;
  if (h < 0.0) return vec2(1e9, -1e9);
  h = sqrt(h); return vec2(-b-h, -b+h);
}
void main(){
  vec3 rd = normalize(vWRel), ro = uCam;
  vec2 ta = raySphere(ro, rd, Ra);
  float t0 = max(ta.x, 0.0), t1 = ta.y;
  if (t1 < 0.0) discard;
  vec2 tp = raySphere(ro, rd, Rp);
  bool hit = tp.y > 0.0 && tp.x < t1 && tp.x > 0.0;
  if (hit) t1 = min(t1, tp.x);
  const int NS = 14; const int NL = 5;
  float seg = (t1 - t0)/float(NS);
  vec3 bR = vec3(5.5e-3, 13.0e-3, 22.4e-3), bM = vec3(21e-3);
  vec3 sumR = vec3(0.0), sumM = vec3(0.0); float odR = 0.0, odM = 0.0;
  for (int i=0;i<NS;i++){
    vec3 pos = ro + rd*(t0 + seg*(float(i)+0.5));
    float h = max(length(pos) - Rp, 0.0);
    float dR = exp(-h/8.0)*seg, dM = exp(-h/1.2)*seg;
    odR += dR; odM += dM;
    vec2 tps = raySphere(pos, uSunD, Rp);
    if (tps.x > 0.0 && tps.y > 0.0) continue;
    vec2 tl = raySphere(pos, uSunD, Ra);
    float ls = tl.y/float(NL), lR = 0.0, lM = 0.0;
    for (int j=0;j<NL;j++){
      vec3 lp = pos + uSunD*(ls*(float(j)+0.5));
      float lh = max(length(lp) - Rp, 0.0);
      lR += exp(-lh/8.0)*ls; lM += exp(-lh/1.2)*ls;
    }
    vec3 att = exp(-(bR*(odR+lR) + bM*1.1*(odM+lM)));
    sumR += dR*att; sumM += dM*att;
  }
  float mu = dot(rd, uSunD);
  float phR = 3.0/(16.0*3.14159265)*(1.0+mu*mu);
  float g = 0.76;
  float phM = 3.0/(8.0*3.14159265)*((1.0-g*g)*(1.0+mu*mu))/((2.0+g*g)*pow(1.0+g*g-2.0*g*mu, 1.5));
  vec3 col = 22.0*(sumR*bR*phR + sumM*bM*phM);
  vec3 T = exp(-(bR*odR + bM*1.1*odM));
  float alpha = dot(T, vec3(1.0/3.0));
  if (!hit) { float sd = smoothstep(0.99965, 0.99995, mu); col += vec3(1.0,0.95,0.85)*sd*alpha*30.0; }
  if (hit) { col *= uSpaceW*0.1; alpha = mix(1.0, alpha, uSpaceW); }
  col = 1.0 - exp(-col*uExpo);
  col = pow(col, vec3(1.0/2.2));
  gl_FragColor = vec4(col, alpha);
}`;

  /* ---------------- starry background ---------------- */
  const SKY_VERT = `varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix*viewMatrix*(modelMatrix*vec4(position,1.0)); }`;
  const SKY_FRAG = `precision highp float; uniform sampler2D uSky; varying vec3 vD;
void main(){
  vec3 d = normalize(vD);
  vec2 uv = vec2(atan(-d.z, d.x)/6.2831853 + 0.5, asin(clamp(d.y,-1.0,1.0))/3.14159265 + 0.5);
  vec3 c = texture2D(uSky, uv).rgb;
  c = pow(c, vec3(1.6))*1.5;
  gl_FragColor = vec4(c, 1.0);
}`;

  /* ---------------- clouds ---------------- */
  const CLOUD_VERT = `varying vec3 vWRel; varying vec3 vD;
void main(){ vD = normalize(position); vec4 w = modelMatrix*vec4(position,1.0); vWRel = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`;
  const CLOUD_FRAG = `precision highp float; uniform vec3 uSun; uniform float uTime, uCloud;
varying vec3 vWRel; varying vec3 vD;
${COMMON.replace('uniform vec3 uCamPos;', '').replace('uniform vec3 uSun;', '').replace(/vec3 applyHaze[\s\S]*$/, '')}
float fbm(vec3 p){ float s=0.0,a=0.5; for(int i=0;i<6;i++){ s+=a*noised(p).x; p=p*2.03+vec3(1.7,9.2,3.1); a*=0.5; } return s; }
void main(){
  vec3 d = normalize(vD);
  float ang = uTime*0.00002; float c=cos(ang), s=sin(ang);
  vec3 q = vec3(c*d.x - s*d.z, d.y, s*d.x + c*d.z);
  vec3 w = q*2.2; w += 0.6*vec3(noised(w*1.7).x, noised(w*1.7+5.0).x, noised(w*1.7+11.0).x);
  float n = fbm(w*2.0) ;
  float lat = abs(d.y);
  float band = 0.06*cos(lat*9.0) + 0.05*sin(lat*4.0);
  float cover = smoothstep(0.585, 0.80, n + band);
  float dist = length(vWRel);
  float a = cover*0.86*uCloud*smoothstep(1.5, 14.0, dist);
  float sunUp = dot(d, uSun);
  float lit = smoothstep(-0.12, 0.25, sunUp);
  float thick = smoothstep(0.62, 1.0, n+band);
  vec3 col = mix(vec3(1.0), vec3(0.62,0.66,0.74), thick*0.6)*(0.04 + 1.0*lit*(0.6+0.4*clamp(sunUp,0.0,1.0)));
  col = mix(col, vec3(1.0,0.62,0.4)*lit, smoothstep(0.25,0.0,sunUp)*smoothstep(-0.1,0.0,sunUp)*0.5);
  gl_FragColor = vec4(pow(clamp(col,0.0,1.0), vec3(1.0/2.2)), a);
}`;

  /* ---------------- vector lines (borders) ---------------- */
  const LINE_VERT = `attribute vec3 aDir; attribute float aH; attribute float aKind;
uniform float uExag, uLift; varying float vKind; varying vec3 vP;
void main(){
  vec3 p = aDir*(6371.0 + aH*uExag + uLift);
  vP = p; vKind = aKind;
  gl_Position = projectionMatrix*viewMatrix*(modelMatrix*vec4(p,1.0));
}`;
  const LINE_FRAG = `precision highp float; uniform vec3 uCamPos; uniform float uAlphaC, uAlphaS; varying float vKind; varying vec3 vP;
void main(){
  if (dot(vP, uCamPos) < 6371.0*6371.0) discard;
  float a = vKind < 0.5 ? uAlphaC : uAlphaS;
  vec3 c = vKind < 0.5 ? vec3(1.0,0.90,0.52) : vec3(0.95,0.88,0.72);
  gl_FragColor = vec4(c, a);
}`;

  /* ---------------- earthquake points ---------------- */
  const PT_VERT = `attribute vec3 aDir; attribute float aMag; uniform vec3 uCamPos; uniform float uSizeMul, uTime, uExag;
varying float vMag; varying float vVis;
void main(){
  vec3 p = aDir*6371.5; vMag = aMag;
  vVis = dot(p, uCamPos) > 6371.0*6371.0 ? 1.0 : 0.0;
  gl_Position = projectionMatrix*viewMatrix*(modelMatrix*vec4(p,1.0));
  float pulse = 1.0 + 0.25*sin(uTime*2.0 + aDir.x*40.0);
  gl_PointSize = (2.0 + (aMag-5.4)*3.6)*uSizeMul*pulse;
}`;
  const PT_FRAG = `precision highp float; varying float vMag; varying float vVis; uniform float uAlpha;
void main(){
  if (vVis < 0.5) discard;
  vec2 c = gl_PointCoord*2.0-1.0; float r = dot(c,c); if (r>1.0) discard;
  vec3 col = mix(vec3(1.0,0.85,0.25), vec3(1.0,0.22,0.12), clamp((vMag-5.5)/1.8, 0.0, 1.0));
  float a = (1.0-r)*(1.0-r)*uAlpha + smoothstep(0.35,0.0,r)*0.5;
  gl_FragColor = vec4(col, a);
}`;

  /* ---------------- landmark solids ---------------- */
  const SOLID_VERT = `attribute vec3 color; varying vec3 vC; varying vec3 vN; varying vec3 vWRel;
void main(){
  vC = color; vN = mat3(modelMatrix)*normal;
  vec4 w = modelMatrix*vec4(position,1.0); vWRel = w.xyz;
  gl_Position = projectionMatrix*viewMatrix*w;
}`;
  const SOLID_FRAG = `precision highp float; varying vec3 vC; varying vec3 vN; varying vec3 vWRel;
${COMMON}
void main(){
  vec3 N = normalize(vN);
  vec3 absP = uCamPos + vWRel; vec3 up = normalize(absP);
  float sunUp = dot(up, uSun);
  float dayF = smoothstep(-0.10, 0.12, sunUp);
  float ndl = max(dot(N, uSun), 0.0)*smoothstep(-0.04, 0.08, sunUp);
  vec3 amb = mix(vec3(0.03,0.035,0.06), vec3(0.42,0.52,0.74), dayF)*(0.55+0.45*dot(N,up));
  vec3 alb = pow(vC, vec3(2.2));
  vec3 col = alb*(sunColor(sunUp)*ndl*1.7 + amb);
  col = applyHaze(col, vWRel, length(absP)-RE, up);
  gl_FragColor = vec4(tonemap(col), 1.0);
}`;

  /* ---------------- instanced buildings ---------------- */
  const BLD_VERT = `attribute vec3 iPos; attribute vec3 iSize; attribute vec2 iRC;
uniform vec3 uE, uN, uU; uniform float uExag;
varying vec3 vN; varying vec3 vWRel; varying vec3 vLoc; varying vec2 vRC; varying vec3 vSize;
void main(){
  vec3 loc = vec3(position.x*iSize.x, position.y*iSize.z, position.z*iSize.y)*0.001;
  float cr = cos(iRC.x), sr = sin(iRC.x);
  vec2 xz = vec2(cr*loc.x - sr*loc.z, sr*loc.x + cr*loc.z);
  float e = iPos.x + xz.x, n = iPos.y - xz.y;
  float drop = -(e*e + n*n)/(2.0*6371.0);
  float up = iPos.z*0.001*uExag + loc.y + drop;
  vec3 pos = uE*e + uN*n + uU*up;
  vec2 nr = vec2(cr*normal.x - sr*normal.z, sr*normal.x + cr*normal.z);
  vN = uE*nr.x + uU*normal.y - uN*nr.y;
  vLoc = vec3(position.x*iSize.x, position.y*iSize.z, position.z*iSize.y);
  vRC = iRC; vSize = iSize;
  vec4 w = modelMatrix*vec4(pos,1.0); vWRel = w.xyz;
  gl_Position = projectionMatrix*viewMatrix*w;
}`;
  const BLD_FRAG = `precision highp float; varying vec3 vN; varying vec3 vWRel; varying vec3 vLoc; varying vec2 vRC; varying vec3 vSize;
${COMMON}
void main(){
  vec3 N = normalize(vN);
  vec3 absP = uCamPos + vWRel; vec3 up = normalize(absP);
  float sunUp = dot(up, uSun);
  float dayF = smoothstep(-0.10, 0.12, sunUp);
  float seed = vRC.y;
  float side = 1.0 - smoothstep(0.5, 0.8, abs(dot(N, up)));
  vec3 wall = mix(vec3(0.55,0.56,0.58), vec3(0.45,0.55,0.66), fract(seed*7.3));
  wall = mix(wall, vec3(0.66,0.60,0.52), step(0.7, fract(seed*3.7)));
  vec3 alb = wall; float win = 0.0; float lit = 0.0;
  if (side > 0.5) {
    float hz = abs(vLoc.x) + abs(vLoc.z);
    float fl = floor(vLoc.y/3.6), co = floor(hz/3.0);
    float cellY = fract(vLoc.y/3.6), cellX = fract(hz/3.0);
    win = smoothstep(0.12,0.2,cellY)*smoothstep(0.88,0.8,cellY)*smoothstep(0.1,0.18,cellX)*smoothstep(0.9,0.82,cellX);
    float on = step(0.62, hash21(vec2(fl*1.7+seed*91.0, co*2.3+seed*13.0)));
    alb = mix(wall, vec3(0.10,0.15,0.22)*(0.8+0.5*fract(seed*5.1)), win*0.85);
    lit = win*on;
  } else { alb = vec3(0.50,0.50,0.52); }
  alb = pow(alb, vec3(2.2));
  float ndl = max(dot(N, uSun), 0.0)*smoothstep(-0.04, 0.08, sunUp);
  vec3 amb = mix(vec3(0.03,0.035,0.06), vec3(0.42,0.52,0.74), dayF)*(0.55+0.45*dot(N,up));
  vec3 col = alb*(sunColor(sunUp)*ndl*1.7 + amb);
  float nightF = 1.0 - smoothstep(-0.14, 0.04, sunUp);
  col += vec3(1.0,0.78,0.45)*lit*nightF*1.6;
  col = applyHaze(col, vWRel, length(absP)-RE, up);
  gl_FragColor = vec4(tonemap(col), 1.0);
}`;

  E.SH = { TILE_VERT, TILE_FRAG, ATMO_VERT, ATMO_FRAG, SKY_VERT, SKY_FRAG, CLOUD_VERT, CLOUD_FRAG, LINE_VERT, LINE_FRAG, PT_VERT, PT_FRAG, SOLID_VERT, SOLID_FRAG, BLD_VERT, BLD_FRAG };
})(window.E = window.E || {});
