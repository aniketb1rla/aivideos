/* growthZ.ai — AI Film Showreel
   Curved WebGL strip + glass-rim post-process, GSAP UI. */
(() => {
'use strict';
const $ = s => document.querySelector(s);
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const saveData = !!(navigator.connection && navigator.connection.saveData);
const ss = (a, b, x) => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };

let W = innerWidth, H = innerHeight, DPR = Math.min(devicePixelRatio || 1, 2);
let MOBILE = W < 760;
const cfg = () => MOBILE
  ? { cw: .42, pitch: .44, tb: [.25, .025, .66, .10], dk: .1786 / .44, vis: 1.05 }
  : { cw: .174, pitch: .1786, tb: [.217, .03, .659, .135], dk: 1, vis: .62 };
let C = cfg();

/* ---------- WebGL ---------- */
const canvas = $('#gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(DPR);
renderer.setSize(W, H, false);
renderer.setClearColor(0x070B14, 1);
const rt = new THREE.WebGLRenderTarget(W * DPR, H * DPR, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
const scene = new THREE.Scene(), post = new THREE.Scene(), cam = new THREE.Camera();

const shared = {
  uRes: { value: new THREE.Vector2(W, H) },
  uCW: { value: C.cw },
  uTB: { value: new THREE.Vector4(...C.tb) },
  uDK: { value: C.dk },
  uTime: { value: 0 },
};

// background: sculpted liquid-silk caustic fold in growthZ.ai brand colors
const bgMat = new THREE.ShaderMaterial({
  uniforms: {
    uRes: shared.uRes,
    uTime: shared.uTime,
    uMotion: { value: reduce ? 0 : 1 },
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }`,
  fragmentShader: `
    uniform vec2 uRes; uniform float uTime, uMotion; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }

    vec3 gzPalette(float t){
      vec3 cBlue    = vec3(.004,.373,.973); // #015FF8
      vec3 cViolet  = vec3(.478,.235,.984); // #7A3CFB
      vec3 cMagenta = vec3(.851,.039,1.000); // #D90AFF
      vec3 cCoral   = vec3(1.000,.353,.408); // #FF5A68
      vec3 c = mix(cBlue, cViolet, smoothstep(.05, .42, t));
      c = mix(c, cMagenta, smoothstep(.38, .72, t));
      c = mix(c, cCoral,   smoothstep(.68, .98, t));
      return c;
    }

    void main(){
      float asp = uRes.x / uRes.y;
      vec2 p = (vUv - .5) * vec2(asp, 1.);
      float t = uTime * .28 * uMotion;

      // sweeping, undulating S-curve silk fold
      float wave = .15 * sin(p.x * 1.35 - t * .95 + .35)
                 + .055 * cos(p.x * 2.2 + t * .65)
                 + .20 * p.x - .05;
      float d = p.y - wave;

      // asymmetric caustic: sharp shadow drop above the ridge, silky bloom below
      float sharp = mix(11., 4.5, smoothstep(-.35 * asp, .45 * asp, p.x));
      float shadowSide = exp(-max(d, 0.) * sharp);
      float bloomSide  = exp(-max(-d, 0.) * 2.25);
      float fold = shadowSide * bloomSide;

      // luminous caustic core right along the ridge (peaks center-left, fades right)
      float xFade = smoothstep(.62 * asp, -.28 * asp, p.x);
      float ridge = exp(-abs(d) * mix(22., 7., smoothstep(-.3 * asp, .4 * asp, p.x))) * (.35 + .65 * xFade);

      // soft secondary upper-left silk wash
      vec2 uw = (p - vec2(-.40 * asp, .36)) / vec2(.52 * asp, .40);
      float upperWash = exp(-dot(uw, uw) * 1.9) * .36;

      // growthZ.ai color sweep along the fold
      float colorT = clamp(vUv.x * .85 + .15 * sin(t * .4 + p.y * 1.5), 0., 1.);
      vec3 foldCol = gzPalette(colorT);
      vec3 upperCol = mix(vec3(.004, .373, .973), vec3(.478, .235, .984), smoothstep(-.4, .3, p.x));

      // deep velvety obsidian-navy base
      vec3 c = vec3(.012, .016, .036);
      c += foldCol * fold * (.42 + .46 * xFade);
      c += mix(foldCol, vec3(.90, .86, 1.), .48) * ridge * .52;
      c += upperCol * upperWash;

      // keep corners & bottom-left HUD area clean and high-contrast
      float edgeVig = mix(1.04, .68, smoothstep(.28, .92, length(vUv - .5)));
      c *= edgeVig;

      // triangular dither to eliminate gradient banding
      float n = (h(vUv * uRes + fract(uTime)) + h(vUv * uRes + fract(uTime) + 17.3) - 1.) * .005;
      gl_FragColor = vec4(max(c + n, 0.), 1.);
    }`,
  depthTest: false, depthWrite: false,
});
const bg = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), bgMat);
bg.frustumCulled = false; bg.renderOrder = 0; scene.add(bg);

const cardVS = `
  uniform vec2 uRes; uniform float uX,uS,uCW,uDK; uniform vec4 uTB;
  varying vec2 vUv;
  void main(){
    vUv=uv;
    float W=uRes.x, H=uRes.y;
    float cx=W*.5+uX*W;
    float px=cx+position.x*uCW*W*uS;
    float dxn=(px-W*.5)/W;
    float topY=H*(uTB.x-uTB.y*smoothstep(.30,.45,abs(dxn)));
    float botY=H*(uTB.z-uTB.w*smoothstep(.12,.39,abs(uX)*uDK));
    float c=(topY+botY)*.5, hh=(botY-topY)*uS;
    float py=c-position.y*hh;
    gl_Position=vec4(px/W*2.-1., 1.-py/H*2., 0., 1.);
  }`;
const cardFS = `
  uniform sampler2D uTex, uVid; uniform vec2 uSize;
  uniform float uHas,uRev,uSeed,uHover,uLive,uImgA,uVidA;
  varying vec2 vUv;
  float hash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
  vec2 cover(vec2 uv,float ia){ float a=uSize.x/uSize.y; vec2 s=ia>a?vec2(a/ia,1.):vec2(1.,ia/a); return (uv-.5)*s+.5; }
  void main(){
    vec2 p=(vUv-.5)*uSize; float r=uSize.x*.048;
    vec2 q=abs(p)-uSize*.5+r;
    float d=length(max(q,0.))+min(max(q.x,q.y),0.)-r;
    float al=1.-smoothstep(-.8,.8,d);
    vec3 img=texture2D(uTex,cover(vUv,uImgA)).rgb;
    if(uLive>.001){ vec3 v=texture2D(uVid,cover(vUv,uVidA)).rgb; img=mix(img,v,uLive); }
    img=mix(vec3(.05,.07,.11),img,uHas);
    vec3 col=img;
    if(uRev<.999){
      vec2 g=vec2(5.,7.); vec2 cell=floor(vUv*g);
      float th=hash(cell+uSeed)*.92+.04;
      float r=uRev*1.12;            /* overshoot so the last cells finish their pixel stage */
      if(th>r){ col=vec3(.075,.11,.18); }
      else if(th>r-.12){ vec3 px=texture2D(uTex,cover((cell+.5)/g,uImgA)).rgb*.8; col=mix(img,mix(vec3(.05,.07,.11),px,uHas),.85); }
    }
    col*=1.+uHover*.08;
    gl_FragColor=vec4(col,al);
  }`;

// post: glass rim + brand edge lights
const postMat = new THREE.ShaderMaterial({
  uniforms: { uScene: { value: rt.texture }, uRes: { value: new THREE.Vector2(W * DPR, H * DPR) }, uT: shared.uTime },
  vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }`,
  fragmentShader: `
    uniform sampler2D uScene; uniform vec2 uRes; uniform float uT; varying vec2 vUv;
    float sdRR(vec2 p, vec2 b, float r){ vec2 q=abs(p)-b+r; return length(max(q,0.))+min(max(q.x,q.y),0.)-r; }
    float inside(vec2 px){ return -sdRR(px-uRes*.5, uRes*.5, .22*min(uRes.x,uRes.y)); }
    vec3 samp(vec2 px){ return texture2D(uScene, clamp(px/uRes, vec2(.0005), vec2(.9995))).rgb; }
    void main(){
      vec2 px=vUv*uRes; float m=min(uRes.x,uRes.y);
      float d=inside(px);
      float rim=.17*m*(1.+.3*smoothstep(.25,0.,vUv.y));
      float t=clamp(1.-d/rim,0.,1.);
      vec2 e=vec2(1.,0.);
      vec2 gr=vec2(inside(px+e.xy)-inside(px-e.xy), inside(px+e.yx)-inside(px-e.yx));
      vec2 n=-normalize(gr+1e-5);
      vec2 off=n*t*t*rim*.46;
      vec2 tg=vec2(-n.y,n.x);
      float spread=t*t*t*.003*m;
      vec3 col=vec3(0.);
      for(int i=-2;i<=2;i++){
        vec2 o=tg*float(i)*spread;
        col.r+=samp(px-off*1.06+o).r;
        col.g+=samp(px-off+o).g;
        col.b+=samp(px-off*.94+o).b;
      }
      col/=5.;
      gl_FragColor=vec4(col,1.);
    }`,
  depthTest: false, depthWrite: false,
});
const pq = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), postMat);
pq.frustumCulled = false; post.add(pq);

/* ---------- state ---------- */
let films = [], cards = [], N = 0, P = C.pitch;
let pos = 0, target = 0, centre = -1, mode = 'loading', introDone = false;
let titleShown = -1, frame = 0, last = performance.now(), rot = 0, stillSince = 0;
let nBrands = 0, hovered = -1, liveIdx = -1, cur = -1, returnToIndex = false;
const wrap = x => { const span = N * P; return ((x % span) + span * 1.5) % span - span / 2; };

const blank = new THREE.DataTexture(new Uint8Array([13, 20, 33, 255]), 1, 1, THREE.RGBAFormat);
blank.needsUpdate = true;
const vEl = document.createElement('video');
vEl.muted = true; vEl.loop = true; vEl.playsInline = true; vEl.setAttribute('playsinline', ''); vEl.preload = 'auto';
const vTex = new THREE.VideoTexture(vEl);
vTex.minFilter = THREE.LinearFilter; vTex.magFilter = THREE.LinearFilter;
const geo = new THREE.PlaneGeometry(1, 1, 48, 1);
const loader = new THREE.TextureLoader(); loader.setCrossOrigin('anonymous');

/* ---------- helpers ---------- */
function topAt(px) { return H * (C.tb[0] - C.tb[1] * ss(.30, .45, Math.abs((px - W / 2) / W))); }
function botFor(x) { return H * (C.tb[2] - C.tb[3] * ss(.12, .39, Math.abs(x) * C.dk)); }
function cardPt(c, u, v) {
  const px = W / 2 + c.x * W + u * C.cw * W * c.s;
  const t = topAt(px), b = botFor(c.x), m = (t + b) / 2, hh = (b - t) * c.s;
  return [px, m - v * hh];
}
function pick(mx, my) {
  for (let i = 0; i < N; i++) {
    const c = cards[i]; if (Math.abs(c.x) > .75) continue;
    const l = cardPt(c, -.5, 0)[0], r = cardPt(c, .5, 0)[0];
    if (mx < l || mx > r) continue;
    const t = topAt(mx), b = botFor(c.x), m = (t + b) / 2, hh = (b - t) * c.s;
    if (my >= m - hh / 2 && my <= m + hh / 2) return i;
  }
  return -1;
}
function goTo(i) { target += wrap(i * P - target); }
const fmtDur = s => { s = Math.round(s); return s < 60 ? s + 's' : Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const pad = n => String(n).padStart(2, '0');
const MON = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const fmtDate = iso => { if (!iso) return ''; const [y, m, d] = iso.split('-').map(Number); return `${d} ${MON[m - 1]} ${y}`; };
const aspectLabel = f => f.h > f.w ? '9:16 vertical' : (f.w > f.h ? '16:9 wide' : '1:1 square');

/* ---------- sound ---------- */
let ac = null, sfxOn = false;
function blip(f) {
  if (!sfxOn || !ac) return;
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = 'square'; o.frequency.value = f;
  g.gain.setValueAtTime(.0001, ac.currentTime);
  g.gain.exponentialRampToValueAtTime(.035, ac.currentTime + .005);
  g.gain.exponentialRampToValueAtTime(.0001, ac.currentTime + .09);
  o.connect(g).connect(ac.destination); o.start(); o.stop(ac.currentTime + .1);
}
$('#sfx').addEventListener('click', e => {
  sfxOn = !sfxOn; e.currentTarget.setAttribute('aria-pressed', sfxOn);
  if (sfxOn && !ac) ac = new (window.AudioContext || window.webkitAudioContext)();
  blip(660);
});

/* ---------- toast ---------- */
const toastEl = $('#toast');
function toast(msg) {
  toastEl.textContent = msg;
  gsap.killTweensOf(toastEl);
  gsap.timeline()
    .fromTo(toastEl, { opacity: 0, y: 8, scale: .97 }, { opacity: 1, y: 0, scale: 1, duration: .25, ease: 'expo.out' })
    .to(toastEl, { opacity: 0, duration: .2, ease: 'power1.out' }, '+=1.8');
}

/* ---------- title scramble ---------- */
const titleEl = $('#title'), brandLine = $('#brandLine');
const AZ = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
const rnd = n => Array.from({ length: n }, () => AZ[Math.random() * AZ.length | 0]).join('');
const code = () => rnd(2 + (Math.random() * 2 | 0)) + ' ' + rnd(3 + (Math.random() * 2 | 0));

/* ---------- build ---------- */
async function init() {
  films = await (await fetch('videos.json')).json();
  N = films.length;
  $('#cTot').textContent = pad(N);
  $('#filmCount').textContent = N;

  const labels = $('#labels');
  const perBrand = {};
  films.forEach((f, i) => {
    perBrand[f.brandId] = (perBrand[f.brandId] || 0) + 1;
    f.n = perBrand[f.brandId];
    const u = {
      uRes: shared.uRes, uCW: shared.uCW, uTB: shared.uTB, uDK: shared.uDK,
      uX: { value: 0 }, uS: { value: 1 }, uSize: { value: new THREE.Vector2(1, 1) },
      uTex: { value: blank }, uVid: { value: vTex }, uHas: { value: 0 }, uRev: { value: 0 },
      uSeed: { value: Math.random() * 100 }, uHover: { value: 0 }, uLive: { value: 0 },
      uImgA: { value: f.w / f.h }, uVidA: { value: f.w / f.h },
    };
    const mat = new THREE.ShaderMaterial({ uniforms: u, vertexShader: cardVS, fragmentShader: cardFS, transparent: true, depthTest: false, depthWrite: false });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false; mesh.renderOrder = 1; scene.add(mesh);
    const lab = document.createElement('div');
    lab.className = 'lab'; lab.textContent = `${f.brand} ${pad(f.n)}`;
    labels.appendChild(lab);
    cards.push({ f, u, mesh, lab, x: 0, s: 1, hs: 1, vis: false, loaded: false });
  });

  // brand list
  const brands = [];
  films.forEach((f, i) => { if (!brands.find(b => b.id === f.brandId)) brands.push({ id: f.brandId, name: f.brand, first: i, count: 0 }); brands.find(b => b.id === f.brandId).count++; });
  nBrands = brands.length;
  const ul = $('#brands');
  brands.forEach(b => {
    const li = document.createElement('li'), bt = document.createElement('button');
    bt.textContent = b.name; bt.dataset.brand = b.id;
    bt.addEventListener('click', () => { goTo(b.first); blip(880); });
    li.appendChild(bt); ul.appendChild(li);
  });

  buildIndex(brands);
  buildBlocks();

  // textures + loader progress
  let done = 0;
  const shown = { v: 0 }, numEl = $('#ldNum');
  const prog = () => gsap.to(shown, { v: Math.round(done / N * 100), duration: .4, ease: 'power2.out', onUpdate: () => numEl.textContent = Math.round(shown.v) });
  const all = cards.map(c => new Promise(res => {
    loader.load(c.f.poster, tex => {
      tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false;
      c.u.uTex.value = tex; c.u.uImgA.value = tex.image.width / tex.image.height; c.loaded = true;
      gsap.to(c.u.uHas, { value: 1, duration: .5 });
      done++; prog(); res();
    }, undefined, () => { done++; prog(); res(); });
  }));
  await Promise.race([Promise.all(all), new Promise(r => setTimeout(r, 6000))]);
  if (document.fonts && document.fonts.ready) await document.fonts.ready;
  requestAnimationFrame(tick);
  intro();
}

/* ---------- intro ---------- */
function intro() {
  shown100();
  document.body.classList.add('intro');
  const tl = gsap.timeline({ defaults: { ease: 'expo.out' } });
  tl.to('#loader .ld-num, #loader .ld-txt', { opacity: 0, y: -20, duration: .5, ease: 'power2.in', delay: .25 })
    .to('#loader .ld-glyph', { scale: .4, opacity: 0, duration: .5, ease: 'power2.in' }, '<')
    .to('#loader', { clipPath: 'inset(0 0 100% 0)', duration: reduce ? .01 : .9, ease: 'power4.inOut' }, '-=.1')
    .set('#loader', { display: 'none' })
    .add(() => {
      mode = 'reel'; introDone = true;
      const t0 = performance.now() / 1000;
      cards.forEach(c => {
        if (Math.abs(c.x) < C.vis) { c.vis = true; c.u.uRev.value = 0; gsap.to(c.u.uRev, { value: 1, duration: reduce ? .01 : .9, ease: 'none', delay: reduce ? 0 : .2 + Math.abs(c.x) * .8 }); }
      });
      const h = location.hash.slice(1);
      const i = films.findIndex(f => f.id === h);
      if (i >= 0) { goTo(i); pos = target; setTimeout(() => openFilm(i), 600); }
    }, '-=.35')
    .from('.topbar .nav, .topbar .logo', { y: -12, opacity: 0, stagger: .05, duration: .7, clearProps: 'opacity,transform,translate,rotate,scale', onComplete: () => document.body.classList.remove('intro') }, '<')
    .from('.bottombar .sfx, .bottombar .copy, #brands li', { y: 12, opacity: 0, stagger: .03, duration: .7 }, '<.1')
    .from('#titleWrap > *', { yPercent: 40, opacity: 0, stagger: .06, duration: .8 }, '<.1')
    .from('#meta', { opacity: 0, y: 12, duration: .7 }, '<.1')
    .from('#play', { scale: .6, opacity: 0, rotation: -60, duration: .9, ease: 'back.out(1.4)' }, '<.1');
}
function shown100() { gsap.to('#ldNum', { textContent: 100, duration: .3, snap: { textContent: 1 } }); }

/* ---------- centre change ---------- */
const tickEl = $('#tick'), filmName = $('#filmName'), cIdx = $('#cIdx'), cDur = $('#cDur'), cMade = $('#cMade');
function onCentre() {
  const f = films[centre];
  tickEl.style.left = (centre / Math.max(N - 1, 1) * 100) + '%';
  cIdx.textContent = pad(centre + 1);
  cDur.textContent = fmtDur(f.dur);
  cMade.textContent = f.made ? 'Made ' + fmtDate(f.made) : '';
  gsap.fromTo(filmName, { opacity: 0, y: 6 }, { opacity: 1, y: 0, duration: .45, ease: 'expo.out', overwrite: true });
  filmName.textContent = f.title;
  const ul = $('#brands');
  ul.querySelectorAll('button').forEach(b => {
    const on = b.dataset.brand === f.brandId;
    b.classList.toggle('on', on); b.setAttribute('aria-current', on ? 'true' : 'false');
    if (on && ul.scrollWidth > ul.clientWidth) ul.scrollTo({ left: b.offsetLeft - ul.clientWidth / 2 + b.offsetWidth / 2, behavior: reduce ? 'auto' : 'smooth' });
  });
  if (introDone) blip(1400);
}
function settleTitle() {
  const f = films[centre];
  titleShown = centre;
  titleEl.textContent = f.brand.toUpperCase();
  brandLine.textContent = 'AI film for';
}

/* ---------- live preview of centre card ---------- */
function startLive(i) {
  const c = cards[i]; if (!c.loaded || saveData) return;
  liveIdx = i;
  vEl.src = c.f.src; vEl.currentTime = 0;
  const onPlay = () => {
    vEl.removeEventListener('playing', onPlay);
    if (liveIdx !== i) return;
    c.u.uVidA.value = (vEl.videoWidth || c.f.w) / (vEl.videoHeight || c.f.h);
    gsap.to(c.u.uLive, { value: 1, duration: .7, ease: 'power2.out' });
  };
  vEl.addEventListener('playing', onPlay);
  vEl.play().catch(() => {});
}
function stopLive() {
  if (liveIdx < 0) return;
  const c = cards[liveIdx]; liveIdx = -1;
  gsap.to(c.u.uLive, { value: 0, duration: .3, onComplete: () => { if (liveIdx < 0) vEl.pause(); } });
}

/* ---------- frame loop ---------- */
const ring = $('#play .ring');
function tick(now) {
  const dt = Math.min((now - last) / 1000, .1); last = now; frame++;
  shared.uTime.value = now / 1000;
  pos += (target - pos) * (1 - Math.pow(1 - .12, dt * 30));
  const gap = Math.abs(target - pos), moving = gap > .004;

  let best = -1, bd = 1e9;
  for (let i = 0; i < N; i++) {
    const c = cards[i];
    const x = wrap(i * P - pos); c.x = x;
    const ax = Math.abs(x);
    if (ax < bd) { bd = ax; best = i; }
    c.mesh.visible = ax < C.vis + .25;
    if (introDone) {
      if (ax < C.vis && !c.vis) {
        c.vis = true; c.u.uSeed.value = Math.random() * 100; c.u.uRev.value = 0;
        gsap.to(c.u.uRev, { value: 1, duration: reduce ? .01 : .75, ease: 'none', delay: Math.random() * .12 });
      } else if (ax > C.vis + .05) c.vis = false;
    }
    c.s += (c.hs - c.s) * Math.min(1, dt * 10);
    c.u.uX.value = x; c.u.uS.value = c.s;
    if (c.mesh.visible) {
      c.u.uSize.value.set(C.cw * W * c.s, (botFor(x) - topAt(W / 2 + x * W)) * c.s);
      const [x0, y0] = cardPt(c, -.5, .5), [x1, y1] = cardPt(c, .5, .5);
      const a = Math.atan2(y1 - y0, x1 - x0);
      c.lab.style.transform = `translate(${x0 + 2}px,${y0 - H * .006}px) rotate(${a}rad) translateY(-100%)`;
      c.lab.style.opacity = c.vis ? 1 : 0;
    } else if (c.lab.style.opacity !== '0') c.lab.style.opacity = 0;
  }
  if (best !== centre) { centre = best; onCentre(); }

  if (moving) {
    stillSince = now;
    if (!reduce && frame % 3 === 0) { titleEl.textContent = code(); titleShown = -1; }
    if (liveIdx >= 0 && liveIdx !== centre) stopLive();
    if (gap > .05 && liveIdx >= 0) stopLive();
  } else {
    if (titleShown !== centre) settleTitle();
    if (mode === 'reel' && introDone && liveIdx !== centre && now - stillSince > 450) { stopLive(); startLive(centre); }
  }

  rot += dt * (14 + Math.min(gap * 2600, 520));
  ring.style.transform = `rotate(${rot}deg)`;

  renderer.setRenderTarget(rt); renderer.render(scene, cam);
  renderer.setRenderTarget(null); renderer.render(post, cam);
  requestAnimationFrame(tick);
}

/* ---------- input ---------- */
const sens = () => C.pitch / .1786;
addEventListener('wheel', e => {
  if (mode !== 'reel') return;
  e.preventDefault();
  let d = Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
  if (e.deltaMode === 1) d *= 33;
  target += d * .00042 * sens();
}, { passive: false });

let down = null;
canvas.addEventListener('pointerdown', e => {
  if (mode !== 'reel') return;
  down = { x: e.clientX, y: e.clientY, t: target, moved: false, lx: e.clientX, lt: performance.now(), v: 0 };
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', e => {
  if (down) {
    const dx = e.clientX - down.x;
    if (Math.abs(dx) > 5) { down.moved = true; document.body.classList.add('dragging'); }
    if (down.moved) {
      target = down.t - dx / W * 1.1;
      const now = performance.now(), dtm = Math.max(now - down.lt, 1);
      down.v = (e.clientX - down.lx) / dtm; down.lx = e.clientX; down.lt = now;
    }
    return;
  }
  if (mode !== 'reel' || e.pointerType !== 'mouse') return;
  const h = pick(e.clientX, e.clientY);
  if (h !== hovered) {
    if (hovered >= 0) { cards[hovered].hs = 1; gsap.to(cards[hovered].u.uHover, { value: 0, duration: .3 }); }
    hovered = h;
    if (h >= 0) { cards[h].hs = 1.015; gsap.to(cards[h].u.uHover, { value: 1, duration: .3 }); }
    document.body.classList.toggle('hover-card', h >= 0);
  }
});
const endDrag = e => {
  if (!down) return;
  document.body.classList.remove('dragging');
  if (!down.moved) {
    const h = pick(e.clientX, e.clientY);
    if (h >= 0) openFilm(h);
  } else {
    target -= down.v * .1;
  }
  down = null;
};
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', () => { down = null; document.body.classList.remove('dragging'); });

addEventListener('keydown', e => {
  if (e.key === 'Escape') { if (mode === 'viewer') closeFilm(); else if (mode === 'index') closeIndex(); return; }
  if (mode === 'viewer') {
    if (e.target.tagName === 'VIDEO') return;
    if (e.key === 'ArrowRight') swapFilm(cur + 1);
    if (e.key === 'ArrowLeft') swapFilm(cur - 1);
    return;
  }
  if (mode !== 'reel') return;
  if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { target = Math.round(target / P) * P + P; e.preventDefault(); }
  if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { target = Math.round(target / P) * P - P; e.preventDefault(); }
  if ((e.key === 'Enter' || e.key === ' ') && (document.activeElement === document.body || document.activeElement === canvas)) { e.preventDefault(); openFilm(centre); }
});

$('#play').addEventListener('click', () => { blip(220); openFilm(centre); });
$('#navFilms').addEventListener('click', () => toast(`${N} AI films · ${nBrands} brands · 2026`));
$('#navIndex').addEventListener('click', openIndex);
$('#logo').addEventListener('click', e => { e.preventDefault(); if (mode === 'viewer') closeFilm(); if (mode === 'index') closeIndex(); goTo(0); });

/* ---------- viewer ---------- */
const viewer = $('#viewer'), vVideo = $('#vVideo'), vFrame = $('#vFrame'), vBlocks = $('#vBlocks');
function buildBlocks() { for (let i = 0; i < 35; i++) vBlocks.appendChild(document.createElement('i')); }
function revealBlocks() {
  const b = vBlocks.children;
  gsap.killTweensOf(b);
  gsap.set(b, { opacity: 1 });
  gsap.to(b, { opacity: 0, duration: .06, delay: () => reduce ? 0 : .3 + Math.random() * .7 });
}
const CLIENT_BRANDS = new Set(['clever-cards', 'arriv', 'dieture']);
function fillFilm(i) {
  const f = films[i]; cur = i;
  vFrame.classList.toggle('vert', f.h >= f.w);
  vFrame.classList.toggle('hor', f.w > f.h);
  vFrame.style.aspectRatio = `${f.w} / ${f.h}`;
  vVideo.poster = f.poster; vVideo.src = f.src;
  $('#vNum').textContent = `Film ${pad(i + 1)} / ${pad(N)}`;
  $('#vBrand').textContent = f.brand;
  $('#vTitle').textContent = f.title;
  $('#vMeta').innerHTML = '';
  [['Made', fmtDate(f.made)], ['Length', fmtDur(f.dur)], ['Format', aspectLabel(f)]].forEach(([k, v]) => {
    if (!v) return; const dt = document.createElement('dt'), dd = document.createElement('dd');
    dt.textContent = k; dd.textContent = v; $('#vMeta').append(dt, dd);
  });
  $('#vNote').textContent = CLIENT_BRANDS.has(f.brandId)
    ? 'AI videos produced for branding and performance ads'
    : 'Created as a sample video for their brand presentation';
  const more = $('#vMore'); more.innerHTML = '';
  const same = films.map((g, j) => [g, j]).filter(([g]) => g.brandId === f.brandId);
  $('#vMoreH').style.display = same.length > 1 ? '' : 'none';
  more.style.display = same.length > 1 ? '' : 'none';
  same.forEach(([g, j]) => {
    const b = document.createElement('button');
    b.setAttribute('aria-label', `Play ${g.title}`);
    if (j === i) { b.classList.add('on'); b.setAttribute('aria-current', 'true'); }
    const im = document.createElement('img'); im.src = g.poster; im.alt = ''; im.loading = 'lazy';
    b.appendChild(im); b.addEventListener('click', () => swapFilm(j));
    more.appendChild(b);
  });
  requestAnimationFrame(() => {
    const over = more.scrollWidth > more.clientWidth + 2;
    more.classList.toggle('scrolls', over);
    more.scrollLeft = 0;
    const on = more.querySelector('.on');
    if (over && on && on.offsetLeft + on.offsetWidth > more.clientWidth - 24) more.scrollLeft = on.offsetLeft - more.clientWidth / 2 + on.offsetWidth / 2;
  });
  history.replaceState(null, '', '#' + f.id);
  const p = vVideo.play(); if (p) p.catch(() => {});
}
function openFilm(i) {
  if (i < 0 || mode === 'loading') return;
  returnToIndex = mode === 'index';
  mode = 'viewer'; stopLive();
  if (hovered >= 0) { cards[hovered].hs = 1; cards[hovered].u.uHover.value = 0; hovered = -1; document.body.classList.remove('hover-card'); }
  viewer.hidden = false;
  fillFilm(i);
  blip(440);
  gsap.fromTo(viewer, { clipPath: 'inset(50% 0% 50% 0%)' }, { clipPath: 'inset(0% 0% 0% 0%)', duration: reduce ? .01 : .5, ease: 'expo.out' });
  gsap.fromTo('.v-l', { y: reduce ? 0 : 16, opacity: 0 }, { y: 0, opacity: 1, stagger: .045, duration: .5, ease: 'expo.out', delay: reduce ? 0 : .15 });
  gsap.fromTo(vFrame, { scale: reduce ? 1 : .97, opacity: 0 }, { scale: 1, opacity: 1, duration: .5, ease: 'expo.out', delay: .1 });
  revealBlocks();
  $('#vClose').focus({ preventScroll: true, focusVisible: false });
}
function swapFilm(j) {
  j = (j + N) % N;
  blip(1400);
  gsap.timeline()
    .to(['#vFrame', '.v-info'], { opacity: 0, filter: 'blur(4px)', duration: .14, ease: 'power1.out' })
    .add(() => { fillFilm(j); revealBlocks(); })
    .to(['#vFrame', '.v-info'], { opacity: 1, filter: 'blur(0px)', duration: .28, ease: 'expo.out', clearProps: 'filter' });
}
function closeFilm() {
  vVideo.pause();
  gsap.to(viewer, {
    clipPath: 'inset(50% 0% 50% 0%)', duration: reduce ? .01 : .3, ease: 'power3.out', onComplete: () => {
      viewer.hidden = true;
      vVideo.removeAttribute('src'); vVideo.load();
      history.replaceState(null, '', location.pathname);
      if (returnToIndex) { mode = 'index'; } else { mode = 'reel'; goTo(cur); }
    }
  });
}
$('#vClose').addEventListener('click', closeFilm);
$('#vPrev').addEventListener('click', () => swapFilm(cur - 1));
$('#vNext').addEventListener('click', () => swapFilm(cur + 1));

/* ---------- index ---------- */
const ix = $('#index');
function buildIndex(brands) {
  const body = $('#ixBody');
  brands.forEach(b => {
    const sec = document.createElement('section'); sec.className = 'ix-brand';
    const h = document.createElement('h3');
    h.innerHTML = `<b></b><span>${b.count} film${b.count > 1 ? 's' : ''}</span>`;
    h.querySelector('b').textContent = b.name;
    const grid = document.createElement('div'); grid.className = 'ix-grid';
    films.forEach((f, i) => {
      if (f.brandId !== b.id) return;
      const card = document.createElement('button');
      card.className = 'ix-card' + (f.w > f.h ? ' wide' : '');
      card.innerHTML = `<div class="th"><img alt="" loading="lazy"><span class="dur"></span></div><p></p><p class="made"></p>`;
      card.querySelector('.made').textContent = f.made ? 'Made ' + fmtDate(f.made) : '';
      card.querySelector('img').src = f.poster;
      card.querySelector('.dur').textContent = fmtDur(f.dur);
      card.querySelector('p').textContent = f.title;
      card.setAttribute('aria-label', `Play ${f.brand}: ${f.title}`);
      card.addEventListener('click', () => openFilm(i));
      grid.appendChild(card);
    });
    sec.append(h, grid); body.appendChild(sec);
  });
}
function openIndex() {
  if (mode !== 'reel') return;
  mode = 'index'; stopLive(); ix.hidden = false; ix.scrollTop = 0;
  gsap.fromTo(ix, { clipPath: 'inset(0% 0% 100% 0%)' }, { clipPath: 'inset(0% 0% 0% 0%)', duration: reduce ? .01 : .5, ease: 'expo.out' });
  gsap.fromTo('.ix-head > *, .ix-brand h3, .ix-card', { y: reduce ? 0 : 14, opacity: 0 }, { y: 0, opacity: 1, duration: .45, ease: 'expo.out', stagger: { each: .02, from: 'start' }, delay: reduce ? 0 : .12 });
  $('#ixClose').focus({ preventScroll: true, focusVisible: false });
}
function closeIndex() {
  gsap.to(ix, { clipPath: 'inset(100% 0% 0% 0%)', duration: reduce ? .01 : .3, ease: 'power3.out', onComplete: () => { ix.hidden = true; mode = 'reel'; } });
}
$('#ixClose').addEventListener('click', closeIndex);

/* ---------- resize ---------- */
addEventListener('resize', () => {
  W = innerWidth; H = innerHeight; DPR = Math.min(devicePixelRatio || 1, 2);
  const wasMobile = MOBILE; MOBILE = W < 760; C = cfg();
  if (wasMobile !== MOBILE) { const idx = Math.round(target / P); P = C.pitch; target = pos = idx * P; }
  renderer.setPixelRatio(DPR); renderer.setSize(W, H, false);
  rt.setSize(W * DPR, H * DPR);
  shared.uRes.value.set(W, H);
  postMat.uniforms.uRes.value.set(W * DPR, H * DPR);
  shared.uCW.value = C.cw; shared.uTB.value.set(...C.tb); shared.uDK.value = C.dk;
});

init().catch(err => { console.error(err); $('#ldNum').textContent = '!'; document.querySelector('.ld-txt').textContent = 'Could not load the reel'; });
})();
