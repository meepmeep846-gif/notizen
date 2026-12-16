// Kueken-Raum in 3D (three.js, WebGL). Wird erst geladen, wenn man durch eine Tuer geht.
// Laufwege und Zusammenstoesse rechnet der Rust-Kern (room_step), Darstellung und Verhalten laufen hier.
import * as THREE from './vendor/three.min.mjs';

const RW = 7, RD = 6, RH = 3;                         // Raum: Breite x, Tiefe z, Hoehe y; vorne (z = +RD/2) ist die Tuer, durch die du kommst
const MAT = '#ffd23d';
const WALLS = ['#f4e9dc', '#e8f0e4', '#e3ecf6', '#f6e3e3', '#efe6f6', '#fdf3d6', '#d9e4e0', '#3b3f4a', '#f7f7f5', '#e9dccb'];
const COLORS = ['#e86a5a', '#f2a541', '#f4d35e', '#7cc47f', '#4fa3d8', '#8b7fd6', '#e889b5', '#f6f1e7', '#6b4f3a', '#3a3d46'];
const FLOORS = { holz: 'Holz hell', dunkel: 'Holz dunkel', fliesen: 'Fliesen', teppich: 'Teppichboden', wiese: 'Wiese' };
const PATTERNS = { uni: 'Uni', streifen: 'Streifen', punkte: 'Punkte', paneel: 'Holzpaneel' };
const ITEMS = {
  bett: { n: 'Bett', w: 1.3, d: 0.9, c: '#4fa3d8', seat: 0.36, sleep: true },
  sofa: { n: 'Sofa', w: 1.5, d: 0.7, c: '#e86a5a', seat: 0.36 },
  teppich: { n: 'Teppich', w: 1.7, d: 1.7, c: '#f2a541', walk: true, seat: 0.02 },
  kissen: { n: 'Kissen', w: 0.6, d: 0.6, c: '#8b7fd6', walk: true, seat: 0.12 },
  napf: { n: 'Futternapf', w: 0.42, d: 0.42, c: '#e86a5a', food: true },
  haus: { n: 'Kükenhaus', w: 0.9, d: 0.8, c: '#6b4f3a', sleep: true, inside: true },
  pflanze: { n: 'Pflanze', w: 0.5, d: 0.5, c: '#7cc47f' },
  lampe: { n: 'Stehlampe', w: 0.4, d: 0.4, c: '#f6f1e7', light: true },
  regal: { n: 'Regal', w: 1.2, d: 0.35, c: '#6b4f3a' },
  tisch: { n: 'Tisch', w: 0.9, d: 0.9, c: '#f6f1e7' },
};
export const DESIGNS = { klassisch: 'Klassisch', moppel: 'Moppel', mini: 'Mini', cool: 'Cool', ninja: 'Ninja', ente: 'Ente' };
const uid = () => Math.random().toString(36).slice(2, 10);

export function newRoom(name) {
  return { id: uid(), name: name || 'Zimmer', wall: WALLS[0], pattern: 'uni', floor: 'holz',
    items: [{ id: uid(), t: 'teppich', x: 0, z: 0.4, ry: 0, c: ITEMS.teppich.c }, { id: uid(), t: 'napf', x: 1.6, z: 0.9, ry: 0, c: ITEMS.napf.c },
      { id: uid(), t: 'bett', x: -1.9, z: -1.7, ry: 0, c: ITEMS.bett.c }, { id: uid(), t: 'pflanze', x: 2.55, z: -2.05, ry: 0, c: ITEMS.pflanze.c },
      { id: uid(), t: 'lampe', x: -2.6, z: 0.3, ry: 0, c: ITEMS.lampe.c }, { id: uid(), t: 'haus', x: 1.6, z: -1.8, ry: 0, c: ITEMS.haus.c }],
    chicks: [] };
}

// ---------- Texturen (selbst gezeichnet) ----------
function canvasTex(w, h, draw, rep = [1, 1]) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...rep); t.anisotropy = 4; return t;
}
let seed = 1; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
function floorTex(kind) {
  seed = 7;
  if (kind === 'fliesen') return canvasTex(256, 256, (x, w, h) => { x.fillStyle = '#d9dde2'; x.fillRect(0, 0, w, h); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { x.fillStyle = (i + j) % 2 ? '#f4f5f7' : '#e7eaee'; x.fillRect(i * 64 + 2, j * 64 + 2, 60, 60); } }, [3, 2.5]);
  if (kind === 'teppich') return canvasTex(256, 256, (x, w, h) => { x.fillStyle = '#b9c7d6'; x.fillRect(0, 0, w, h); for (let i = 0; i < 9000; i++) { x.fillStyle = `rgba(${rnd() < .5 ? '255,255,255' : '60,80,110'},${rnd() * .12})`; x.fillRect(rnd() * w, rnd() * h, 2, 2); } }, [3, 2.5]);
  if (kind === 'wiese') return canvasTex(256, 256, (x, w, h) => { x.fillStyle = '#7fbf5a'; x.fillRect(0, 0, w, h); for (let i = 0; i < 5000; i++) { const g = 120 + rnd() * 90 | 0; x.strokeStyle = `rgba(${g * .5 | 0},${g},${g * .35 | 0},.55)`; const a = rnd() * w, b = rnd() * h; x.beginPath(); x.moveTo(a, b); x.lineTo(a + (rnd() - .5) * 4, b - 3 - rnd() * 5); x.stroke(); } }, [3, 2.5]);
  const dark = kind === 'dunkel';
  return canvasTex(512, 512, (x, w, h) => {
    const base = dark ? [110, 72, 46] : [214, 176, 128];
    for (let r = 0; r < 8; r++) {
      let off = (r % 2) * 180; const y = r * 64;
      for (let s = -1; s < 4; s++) {
        const k = 0.86 + rnd() * 0.24, X = s * 256 + off; x.fillStyle = `rgb(${base[0] * k | 0},${base[1] * k | 0},${base[2] * k | 0})`; x.fillRect(X, y, 256, 64);
        for (let g = 0; g < 14; g++) { x.strokeStyle = `rgba(${dark ? '40,22,10' : '120,80,40'},${0.06 + rnd() * 0.08})`; x.lineWidth = 1 + rnd() * 1.5; x.beginPath(); const yy = y + 4 + rnd() * 56; x.moveTo(X, yy); x.bezierCurveTo(X + 80, yy + (rnd() - .5) * 8, X + 170, yy + (rnd() - .5) * 8, X + 256, yy); x.stroke(); }
        x.fillStyle = `rgba(0,0,0,${dark ? .35 : .18})`; x.fillRect(X, y, 2, 64);
      }
      x.fillStyle = `rgba(0,0,0,${dark ? .4 : .22})`; x.fillRect(0, y, w, 2);
    }
  }, [1.6, 1.4]);
}
function wallTex(color, pattern) {
  return canvasTex(256, 256, (x, w, h) => {
    x.fillStyle = color; x.fillRect(0, 0, w, h);
    const dark = new THREE.Color(color).getHSL({}).l < 0.4, ink = dark ? 'rgba(255,255,255,.07)' : 'rgba(0,0,0,.055)';
    if (pattern === 'streifen') { x.fillStyle = ink; for (let i = 0; i < 8; i += 2) x.fillRect(i * 32, 0, 32, h); }
    if (pattern === 'punkte') { x.fillStyle = ink.replace(/[\d.]+\)$/, dark ? '.12)' : '.09)'); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { x.beginPath(); x.arc(32 + i * 64 + (j % 2) * 32, 32 + j * 64, 7, 0, 7); x.fill(); } }
    if (pattern === 'paneel') { x.fillStyle = ink; for (let i = 0; i < 8; i++) x.fillRect(i * 32, 0, 3, h); }
  }, [3, 1.5]);
}

// ---------- Moebel aus einfachen Formen ----------
const M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.75, metalness: 0, ...o });
function mesh(geo, mat, x = 0, y = 0, z = 0, cast = true) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = cast; m.receiveShadow = true; return m; }
const rbox = (w, h, d) => new THREE.BoxGeometry(w, h, d, 2, 2, 2);
function buildItem(it, night) {
  const g = new THREE.Group(), c = it.c, T = ITEMS[it.t] || ITEMS.kissen, wood = M('#8a5a3b'), lite = new THREE.Color(c).offsetHSL(0, -0.05, 0.12);
  if (it.t === 'bett') {
    g.add(mesh(rbox(1.3, 0.22, 0.9), wood, 0, 0.11, 0)); g.add(mesh(rbox(1.24, 0.12, 0.84), M('#fbfaf6'), 0, 0.27, 0));
    g.add(mesh(rbox(0.9, 0.06, 0.86), M(c), 0.18, 0.34, 0)); g.add(mesh(new THREE.SphereGeometry(0.2, 20, 12).scale(1.1, 0.4, 1.6), M('#ffffff'), -0.45, 0.37, 0));
    g.add(mesh(rbox(0.08, 0.55, 0.9), wood, -0.65, 0.27, 0));
  } else if (it.t === 'sofa') {
    g.add(mesh(rbox(1.5, 0.28, 0.7), M(c), 0, 0.16, 0)); g.add(mesh(rbox(1.5, 0.45, 0.18), M(c), 0, 0.42, -0.26));
    for (const s of [-1, 1]) g.add(mesh(rbox(0.16, 0.36, 0.7), M(c), s * 0.67, 0.3, 0));
    for (const s of [-1, 1]) g.add(mesh(rbox(0.6, 0.08, 0.5), M(lite), s * 0.3, 0.34, 0.04));
  } else if (it.t === 'teppich') {
    g.add(mesh(new THREE.CylinderGeometry(0.85, 0.85, 0.02, 48), M(c, { roughness: 1 }), 0, 0.01, 0, false));
    g.add(mesh(new THREE.TorusGeometry(0.7, 0.025, 6, 48).rotateX(Math.PI / 2), M(lite, { roughness: 1 }), 0, 0.022, 0, false));
  } else if (it.t === 'kissen') {
    g.add(mesh(new THREE.SphereGeometry(0.3, 24, 14).scale(1, 0.32, 1), M(c, { roughness: 1 }), 0, 0.09, 0));
  } else if (it.t === 'napf') {
    const pts = []; for (let i = 0; i <= 10; i++) { const a = i / 10; pts.push(new THREE.Vector2(0.12 + 0.09 * Math.sin(a * 1.4), a * 0.12)); }
    g.add(mesh(new THREE.LatheGeometry(pts, 32), M(c, { side: THREE.DoubleSide, roughness: .4 }), 0, 0, 0));
    const grain = M('#e8c46a'); for (let i = 0; i < 26; i++) { const a = rnd() * 6.28, r = rnd() * 0.15; g.add(mesh(new THREE.SphereGeometry(0.018, 6, 4), grain, Math.cos(a) * r, 0.1 + rnd() * 0.02, Math.sin(a) * r, false)); }
  } else if (it.t === 'haus') {
    g.add(mesh(rbox(0.9, 0.55, 0.8), M(c), 0, 0.275, 0));
    const roof = new THREE.CylinderGeometry(0.01, 0.72, 0.4, 4, 1).rotateY(Math.PI / 4).scale(1.0, 1, 0.92);
    g.add(mesh(roof, M('#c94b3b'), 0, 0.75, 0));
    g.add(mesh(new THREE.CircleGeometry(0.17, 24), M('#2a1d14', { roughness: 1 }), 0, 0.24, 0.401, false));
  } else if (it.t === 'pflanze') {
    const pts = [new THREE.Vector2(0.12, 0), new THREE.Vector2(0.17, 0.3), new THREE.Vector2(0.16, 0.32)];
    g.add(mesh(new THREE.LatheGeometry(pts, 24), M('#c8734a'), 0, 0, 0));
    const leaf = M(c, { roughness: .6 });
    for (let i = 0; i < 9; i++) { const a = i / 9 * 6.28, l = mesh(new THREE.SphereGeometry(0.13, 12, 8).scale(0.45, 1.5, 0.2), leaf, Math.cos(a) * 0.08, 0.5 + (i % 3) * 0.06, Math.sin(a) * 0.08); l.rotation.set(Math.sin(a) * 0.6, -a, Math.cos(a) * 0.6); g.add(l); }
  } else if (it.t === 'lampe') {
    g.add(mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.04, 24), M('#3a3d46', { metalness: .5, roughness: .4 }), 0, 0.02, 0));
    g.add(mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.45, 8), M('#3a3d46', { metalness: .5, roughness: .4 }), 0, 0.74, 0));
    const shade = mesh(new THREE.CylinderGeometry(0.16, 0.26, 0.3, 24, 1, true), M(c, { side: THREE.DoubleSide, emissive: new THREE.Color('#ffcf8a'), emissiveIntensity: night ? 0.9 : 0.15 }), 0, 1.5, 0);
    g.add(shade); const L = new THREE.PointLight('#ffc27a', night ? 6 : 0.6, 5, 1.6); L.position.set(0, 1.42, 0); g.add(L); g.userData.light = L;
  } else if (it.t === 'regal') {
    for (const y of [0.02, 0.4, 0.78]) g.add(mesh(rbox(1.2, 0.04, 0.35), M(c), 0, y, 0));
    for (const s of [-1, 1]) g.add(mesh(rbox(0.04, 0.82, 0.35), M(c), s * 0.58, 0.41, 0));
    for (let i = 0; i < 12; i++) { const h = 0.2 + rnd() * 0.12; g.add(mesh(rbox(0.05 + rnd() * 0.03, h, 0.22), M(COLORS[i % COLORS.length]), -0.5 + i * 0.085, (i < 6 ? 0.04 : 0.42) + h / 2, 0)); }
  } else if (it.t === 'tisch') {
    g.add(mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.05, 32), M(c), 0, 0.5, 0));
    g.add(mesh(new THREE.CylinderGeometry(0.04, 0.06, 0.48, 12), wood, 0, 0.25, 0)); g.add(mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.03, 24), wood, 0, 0.015, 0));
  }
  g.position.set(it.x, 0, it.z); g.rotation.y = (it.ry || 0) * Math.PI / 2; g.userData.item = it; return g;
}
const foot = it => { const T = ITEMS[it.t]; return (it.ry || 0) % 2 ? [T.d, T.w] : [T.w, T.d]; };

// ---------- Kueken in 3D (aus Kugeln, weich gerundet) ----------
function buildChick(design) {
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  const col = design === 'ente' ? '#fff3c4' : design === 'mini' ? '#ffe46b' : design === 'moppel' ? '#ffc93a' : MAT;
  const fluff = M(col, { roughness: 0.92, emissive: new THREE.Color(col), emissiveIntensity: 0.16 }), orange = M('#f39a2b', { roughness: .5 }), black = M('#1d1d22', { roughness: .2 }), white = M('#ffffff', { roughness: .1 });
  const k = design === 'moppel' ? 1.22 : design === 'mini' ? 0.78 : 1;
  const b = mesh(new THREE.SphereGeometry(0.24, 32, 24).scale(design === 'moppel' ? 1.15 : 1, 0.95, 0.98), fluff, 0, 0.27, 0); body.add(b);
  body.add(mesh(new THREE.SphereGeometry(0.16, 20, 14).scale(1, 0.8, 0.6), M(new THREE.Color(col).offsetHSL(0, -0.1, 0.12), { roughness: 1 }), 0, 0.2, 0.12, false));    // Bauch
  const eyes = new THREE.Group(); body.add(eyes); eyes.position.set(0, 0.33, 0.2);
  for (const s of [-1, 1]) { const e = mesh(new THREE.SphereGeometry(0.033, 14, 10), black, s * 0.085, 0, 0, false); e.add(mesh(new THREE.SphereGeometry(0.011, 8, 6), white, 0.01, 0.012, 0.026, false)); eyes.add(e); }
  for (const s of [-1, 1]) body.add(mesh(new THREE.SphereGeometry(0.04, 12, 8).scale(1, 0.6, 0.4), M('#ff9d8a', { roughness: 1, transparent: true, opacity: .75 }), s * 0.14, 0.26, 0.19, false));
  const beak = new THREE.Group(); beak.position.set(0, 0.28, 0.235); body.add(beak);
  if (design === 'ente') beak.add(mesh(new THREE.SphereGeometry(0.07, 16, 8).scale(1, 0.35, 0.9), orange, 0, 0, 0.02, false));
  else { beak.add(mesh(new THREE.ConeGeometry(0.04, 0.08, 12).rotateX(Math.PI / 2), orange, 0, 0.008, 0.03, false)); beak.add(mesh(new THREE.ConeGeometry(0.03, 0.05, 12).rotateX(Math.PI / 2), orange, 0, -0.018, 0.02, false)); }
  for (let i = 0; i < 3; i++) { const t = mesh(new THREE.ConeGeometry(0.025, 0.09, 8), fluff, (i - 1) * 0.035, 0.53, 0.02 - Math.abs(i - 1) * 0.02); t.rotation.z = (1 - i) * 0.35; body.add(t); }
  const wings = [];
  for (const s of [-1, 1]) { const p = new THREE.Group(); p.position.set(s * 0.22, 0.3, -0.01); const w = mesh(new THREE.SphereGeometry(0.1, 16, 10).scale(0.35, 0.95, 0.75), M(new THREE.Color(col).offsetHSL(0, 0.05, -0.06), { roughness: .95 }), 0, -0.07, 0); p.add(w); body.add(p); wings.push(p); }
  const legs = [];
  for (const s of [-1, 1]) {
    const p = new THREE.Group(); p.position.set(s * 0.08, 0.08, 0.02); g.add(p);
    p.add(mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.08, 6), orange, 0, -0.04, 0));
    for (const a of [-0.45, 0, 0.45]) { const t = mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.07, 6).rotateX(Math.PI / 2), orange, Math.sin(a) * 0.03, -0.078, 0.03); t.rotation.y = a; p.add(t); }
    legs.push(p);
  }
  if (design === 'cool') { const gl = new THREE.Group(); gl.position.set(0, 0.335, 0.225); for (const s of [-1, 1]) gl.add(mesh(rbox(0.085, 0.05, 0.02), M('#111', { roughness: .1, metalness: .3 }), s * 0.06, 0, 0, false)); gl.add(mesh(rbox(0.05, 0.015, 0.015), M('#111'), 0, 0.01, 0, false)); body.add(gl); eyes.visible = false; }
  if (design === 'ninja') { body.add(mesh(new THREE.TorusGeometry(0.2, 0.025, 8, 32).rotateX(Math.PI / 2).scale(1.18, 1, 1.18), M('#e23b3b'), 0, 0.4, 0, false)); const tail = mesh(rbox(0.03, 0.025, 0.18), M('#e23b3b'), 0.06, 0.4, -0.3, false); tail.rotation.y = 0.4; body.add(tail); }
  g.scale.setScalar(k); g.userData = { body, eyes, wings, legs, k };
  return g;
}

// ---------- Ich-Perspektive: umsehen, gehen, hocken ----------
const EYE = 1.25, EYE_LOW = 0.5;
function fpCam(cam, me) { const bob = Math.sin(me.step) * 0.025 * me.moving; cam.position.set(me.x, me.eye + bob, me.z); cam.rotation.set(me.pitch, me.yaw, Math.sin(me.step * 0.5) * 0.004 * me.moving, 'YXZ'); }
// ---------- Oeffnen ----------
const CSS = `
#room3d{position:fixed;inset:0;z-index:80;background:#1b1712;touch-action:none;-webkit-user-select:none;user-select:none;font:15px/1.3 -apple-system,system-ui,sans-serif}
#room3d canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
#room3d .rb{position:absolute;border:0;background:rgba(255,255,255,.9);color:#16181d;border-radius:999px;height:44px;padding:0 18px;font-weight:650;box-shadow:0 6px 20px rgba(0,0,0,.18);-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px)}
#room3d .rb.on{background:var(--acc,#0a7cff);color:#fff}
#room3d .rback{left:calc(14px + env(safe-area-inset-left));top:calc(14px + env(safe-area-inset-top));width:52px;padding:0;font-size:22px}
#room3d .rtitle{position:absolute;left:84px;top:calc(26px + env(safe-area-inset-top));color:#fff;font-weight:700;font-size:17px;text-shadow:0 1px 6px rgba(0,0,0,.4)}
#room3d .rtop{position:absolute;right:calc(14px + env(safe-area-inset-right));top:calc(14px + env(safe-area-inset-top));display:flex;gap:8px}
#room3d .rtop .rb{position:static}
#room3d .rpanel{position:absolute;left:50%;bottom:calc(16px + env(safe-area-inset-bottom));transform:translateX(-50%);width:min(680px,calc(100% - 24px));background:rgba(255,255,255,.94);border-radius:22px;box-shadow:0 12px 40px rgba(0,0,0,.25);padding:12px 14px;-webkit-backdrop-filter:blur(18px);backdrop-filter:blur(18px);color:#16181d}
#room3d .rpanel:empty{display:none}
#room3d .rtabs{display:flex;gap:6px;margin-bottom:10px}#room3d .rtabs button,#room3d .rchips button{border:0;border-radius:999px;padding:8px 14px;background:rgba(118,118,128,.12);font-weight:600;color:inherit}
#room3d .rtabs button.on,#room3d .rchips button.on{background:var(--acc,#0a7cff);color:#fff}
#room3d .rchips{display:flex;flex-wrap:wrap;gap:6px}
#room3d .rsw{display:flex;flex-wrap:wrap;gap:8px;margin:6px 0}#room3d .rsw button{width:34px;height:34px;border-radius:50%;border:2px solid rgba(0,0,0,.1)}#room3d .rsw button.on{box-shadow:0 0 0 3px var(--acc,#0a7cff)}
#room3d .rrow{display:flex;align-items:center;gap:8px;padding:6px 0}#room3d .rrow b{flex:1}
#room3d .rh{font-weight:700;margin:2px 0 8px}
#room3d .rjoy{position:absolute;left:calc(22px + env(safe-area-inset-left));bottom:calc(22px + env(safe-area-inset-bottom));width:124px;height:124px;border-radius:50%;background:rgba(255,255,255,.18);box-shadow:inset 0 0 0 2px rgba(255,255,255,.35);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);touch-action:none}
#room3d .rjoy i{position:absolute;left:50%;top:50%;width:54px;height:54px;margin:-27px 0 0 -27px;border-radius:50%;background:rgba(255,255,255,.9);box-shadow:0 4px 14px rgba(0,0,0,.25);transition:transform .12s}
#room3d .rpanel{z-index:2}
#room3d .rhint{position:absolute;left:50%;top:calc(76px + env(safe-area-inset-top));transform:translateX(-50%);background:rgba(0,0,0,.55);color:#fff;padding:8px 14px;border-radius:999px;font-size:13px;pointer-events:none;transition:opacity .4s}
`;
export async function openRoom(o) {
  // o: { rooms, room, save(), step(state, obs, w, d, dt) | null, onExit(chickOut|null), sound(p), fromRect, designs }
  if (!document.getElementById('room3dCss')) { const s = document.createElement('style'); s.id = 'room3dCss'; s.textContent = CSS; document.head.appendChild(s); }
  const root = document.createElement('div'); root.id = 'room3d'; document.body.appendChild(root);
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1)); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05; renderer.outputColorSpace = THREE.SRGBColorSpace;
  root.appendChild(renderer.domElement);
  const ui = document.createElement('div'); root.appendChild(ui);
  ui.innerHTML = `<button class="rb rback" aria-label="Raum verlassen">‹</button><div class="rtitle"></div><div class="rtop"><button class="rb rcrouch">Hocken</button><button class="rb radd">Küken dazu</button><button class="rb rdeco">Einrichten</button></div><div class="rhint" style="opacity:0"></div><div class="rjoy" aria-label="Gehen"><i></i></div><div class="rpanel"></div>`;
  const $ = s => ui.querySelector(s), panel = $('.rpanel');
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(68, 1, 0.03, 60);
  const me = { x: 0, z: RD / 2 + 0.9, yaw: 0, pitch: -0.22, eye: EYE, tEye: EYE, step: 0, moving: 0, goal: null, jx: 0, jz: 0, keys: {} };
  let look = null, room = o.room, items = [], chicks = [], deco = false, sel = null, drag = null, raf = 0, last = performance.now(), alive = true, exiting = null;
  const hour = new Date().getHours(), night = hour >= 20 || hour < 7, dusk = hour === 19 || hour === 7;
  // Licht
  const hemi = new THREE.HemisphereLight(night ? '#5b6a99' : '#fff6e8', night ? '#2a2420' : '#b49a7c', night ? 0.35 : 1.0); scene.add(hemi);
  const sun = new THREE.DirectionalLight(night ? '#8ea4ff' : dusk ? '#ffb070' : '#fff1d6', night ? 0.35 : 2.2);
  sun.position.set(-2.5, 4.5, -6); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.camera.left = -5; sun.shadow.camera.right = 5; sun.shadow.camera.top = 5; sun.shadow.camera.bottom = -5; sun.shadow.bias = -0.0008; sun.shadow.radius = 4;
  scene.add(sun); scene.add(sun.target);
  const fill = new THREE.DirectionalLight('#ffffff', night ? 0.1 : 0.35); fill.position.set(3, 4, 6); scene.add(fill);
  scene.background = new THREE.Color(night ? '#141018' : '#2a221b'); scene.fog = new THREE.Fog(scene.background, 14, 30);
  // Raum
  const shell = new THREE.Group(); scene.add(shell);
  function buildShell() {
    shell.clear();
    const fl = mesh(new THREE.PlaneGeometry(RW, RD).rotateX(-Math.PI / 2), M('#ffffff', { map: floorTex(room.floor), roughness: room.floor === 'fliesen' ? 0.35 : 0.8 }), 0, 0, 0, false); shell.add(fl);
    const wt = wallTex(room.wall, room.pattern), wm = M('#ffffff', { map: wt, roughness: 0.95 });
    const back = new THREE.Group(); shell.add(back);
    // Rueckwand mit Fenster (Loch aus 4 Teilen)
    const wx0 = 0.4, wx1 = 2.0, wy0 = 1.0, wy1 = 2.35;
    const part = (x0, x1, y0, y1) => { const g = new THREE.PlaneGeometry(x1 - x0, y1 - y0); const m = mesh(g, wm, (x0 + x1) / 2, (y0 + y1) / 2, -RD / 2, false); m.receiveShadow = true; back.add(m); };
    part(-RW / 2, wx0, 0, RH); part(wx1, RW / 2, 0, RH); part(wx0, wx1, 0, wy0); part(wx0, wx1, wy1, RH);
    const sky = canvasTex(64, 256, (x, w, h) => { const gr = x.createLinearGradient(0, 0, 0, h); const C = night ? ['#0b1030', '#26305e'] : dusk ? ['#5a6fb0', '#ffb27a'] : ['#6fb6ff', '#d8efff']; gr.addColorStop(0, C[0]); gr.addColorStop(1, C[1]); x.fillStyle = gr; x.fillRect(0, 0, w, h); if (night) { x.fillStyle = '#fff'; for (let i = 0; i < 40; i++) x.fillRect(rnd() * w, rnd() * h * 0.7, 1, 1); } });
    const skyM = mesh(new THREE.PlaneGeometry(wx1 - wx0 + 0.3, wy1 - wy0 + 0.3), new THREE.MeshBasicMaterial({ map: sky }), (wx0 + wx1) / 2, (wy0 + wy1) / 2, -RD / 2 - 0.2, false); back.add(skyM);
    if (night) { const moon = mesh(new THREE.CircleGeometry(0.12, 24), new THREE.MeshBasicMaterial({ color: '#fff7d6' }), 1.55, 2.05, -RD / 2 - 0.15, false); back.add(moon); }
    else { const sunD = mesh(new THREE.CircleGeometry(0.16, 24), new THREE.MeshBasicMaterial({ color: dusk ? '#ffcf8a' : '#fffbe8' }), 0.8, 2.0, -RD / 2 - 0.15, false); back.add(sunD); }
    const frameM = M('#ffffff', { roughness: .5 });
    for (const [x, y, w, h] of [[(wx0 + wx1) / 2, wy0, wx1 - wx0 + 0.12, 0.08], [(wx0 + wx1) / 2, wy1, wx1 - wx0 + 0.12, 0.08], [wx0, (wy0 + wy1) / 2, 0.08, wy1 - wy0], [wx1, (wy0 + wy1) / 2, 0.08, wy1 - wy0], [(wx0 + wx1) / 2, (wy0 + wy1) / 2, 0.05, wy1 - wy0]]) back.add(mesh(rbox(w, h, 0.1), frameM, x, y, -RD / 2 + 0.02));
    back.add(mesh(rbox(wx1 - wx0 + 0.3, 0.05, 0.22), frameM, (wx0 + wx1) / 2, wy0 - 0.06, -RD / 2 + 0.1));
    for (const s of [-1, 1]) { const w = mesh(new THREE.PlaneGeometry(RD, RH).rotateY(-s * Math.PI / 2), wm, s * RW / 2, RH / 2, 0, false); w.receiveShadow = true; shell.add(w); }
    const base = M(new THREE.Color(room.wall).offsetHSL(0, 0, -0.18));
    shell.add(mesh(rbox(RW, 0.1, 0.03), base, 0, 0.05, -RD / 2 + 0.015)); for (const s of [-1, 1]) shell.add(mesh(rbox(0.03, 0.1, RD), base, s * (RW / 2 - 0.015), 0.05, 0));
    const ceil = mesh(new THREE.PlaneGeometry(RW, RD).rotateX(Math.PI / 2), M('#fbf7f0', { roughness: 1 }), 0, RH, 0, false); shell.add(ceil);   // Decke
    shell.add(mesh(new THREE.CylinderGeometry(0.28, 0.32, 0.06, 32), M('#ffffff', { emissive: new THREE.Color('#fff1d0'), emissiveIntensity: night ? 1.2 : 0.4 }), 0, RH - 0.03, 0, false));
    // Vorderwand mit der Tuer, durch die du gekommen bist; draussen leuchtet deine Notiz
    const DWd = 1.1, DHt = 2.25, fm = M('#ffffff', { map: wt, roughness: 0.95, side: THREE.DoubleSide });
    const fpart = (x0, x1, y0, y1) => { const m = mesh(new THREE.PlaneGeometry(x1 - x0, y1 - y0).rotateY(Math.PI), fm, (x0 + x1) / 2, (y0 + y1) / 2, RD / 2, false); shell.add(m); };
    fpart(-RW / 2, -DWd / 2, 0, RH); fpart(DWd / 2, RW / 2, 0, RH); fpart(-DWd / 2, DWd / 2, DHt, RH);
    shell.add(mesh(rbox(RW, 0.1, 0.03), base, 0, 0.05, RD / 2 - 0.015));
    const trim = M('#fbfaf6', { roughness: .5 });
    for (const [x, y, w, hh] of [[-DWd / 2 - 0.05, DHt / 2, 0.1, DHt], [DWd / 2 + 0.05, DHt / 2, 0.1, DHt], [0, DHt + 0.05, DWd + 0.2, 0.1]]) shell.add(mesh(rbox(w, hh, 0.16), trim, x, y, RD / 2));
    const leaf = new THREE.Group(); leaf.position.set(DWd / 2, 0, RD / 2 + 0.04); leaf.rotation.y = 1.9; shell.add(leaf);       // Tuerblatt nach aussen offen
    leaf.add(mesh(rbox(DWd - 0.04, DHt - 0.04, 0.05), M('#a8683a', { roughness: .6 }), -(DWd - 0.04) / 2, (DHt - 0.04) / 2, 0));
    leaf.add(mesh(new THREE.SphereGeometry(0.035, 12, 8), M('#f1c24a', { metalness: .6, roughness: .3 }), -DWd + 0.14, 1.0, 0.05));
    const paper = canvasTex(256, 256, (x, w, hh) => { x.fillStyle = '#ffffff'; x.fillRect(0, 0, w, hh); x.fillStyle = '#c9d3e3'; for (let y = 18; y < hh; y += 22) x.fillRect(0, y, w, 2); x.fillStyle = '#e8a0a0'; x.fillRect(48, 0, 2, hh); });
    const out = mesh(new THREE.PlaneGeometry(4, 3.2).rotateY(Math.PI), new THREE.MeshBasicMaterial({ map: paper, side: THREE.DoubleSide }), 0, 1.4, RD / 2 + 2.2, false); shell.add(out);
    const outFloor = mesh(new THREE.PlaneGeometry(4, 2.2).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#eef0f4' }), 0, 0.001, RD / 2 + 1.1, false); shell.add(outFloor);
    // Fussmatte vorne: hier geht es nach draussen
    const mat = mesh(rbox(1.0, 0.02, 0.55), M('#7a5a3c', { roughness: 1 }), 0, 0.01, RD / 2 - 0.35, false); shell.add(mat);
    shell.add(mesh(rbox(0.8, 0.021, 0.04), M('#5a3f2a', { roughness: 1 }), 0, 0.012, RD / 2 - 0.35, false));
  }
  const furn = new THREE.Group(); scene.add(furn);
  function buildItems() { furn.clear(); items = room.items.map(it => { const g = buildItem(it, night); furn.add(g); return g; }); }
  // Kueken
  const chickGroup = new THREE.Group(); scene.add(chickGroup);
  function addChick3d(rec, x, z) {
    const g = buildChick(rec.design || 'klassisch'); chickGroup.add(g);
    const ch = { rec, g, x: x ?? (Math.random() - .5) * 3, z: z ?? (Math.random() - .5) * 2, y: 0, vx: 0, vz: 0, tx: 0, tz: 0, yaw: Math.random() * 6, st: 'idle', next: performance.now() + 500 + Math.random() * 1500, ph: Math.random() * 6, blink: 0, r: 0.22 * g.userData.k, sp: 0.55 / Math.sqrt(g.userData.k) };
    ch.tx = ch.x; ch.tz = ch.z; chicks.push(ch); return ch;
  }
  function rebuildChicks() { chickGroup.clear(); const old = chicks; chicks = []; room.chicks.forEach((rec, i) => { const p = old.find(c => c.rec.id === rec.id); const ch = addChick3d(rec, p ? p.x : -1 + i * 0.6, p ? p.z : 0.6 + (i % 2) * 0.4); if (p) { ch.yaw = p.yaw; } }); }
  buildShell(); buildItems(); rebuildChicks();
  // Hindernisse fuer den Rust-Kern
  function obstacles(ex) { const L = []; for (const it of room.items) { const T = ITEMS[it.t]; if (!T || T.walk || it === ex) continue; const [w, d] = foot(it); L.push(it.x - w / 2, it.z - d / 2, it.x + w / 2, it.z + d / 2); } return new Float32Array(L); }
  let OBS = obstacles();
  const free = (x, z, r = 0.25) => { if (Math.abs(x) > RW / 2 - r || Math.abs(z) > RD / 2 - r) return false; for (let i = 0; i < OBS.length; i += 4) if (x > OBS[i] - r && x < OBS[i + 2] + r && z > OBS[i + 1] - r && z < OBS[i + 3] + r) return false; return true; };
  const spot = () => { for (let k = 0; k < 40; k++) { const x = (Math.random() - .5) * (RW - 0.8), z = (Math.random() - .5) * (RD - 0.8); if (free(x, z)) return [x, z]; } return [0, 0.8]; };
  // ---------- Verhalten ----------
  const go = (ch, x, z, then, run) => { ch.tx = x; ch.tz = z; ch.st = 'walk'; ch.then = then || null; ch.run = !!run; ch.until = performance.now() + 9000; };
  const hop = (ch, x, z, y, h = 0.35, then) => { ch.hop = { t0: performance.now(), dur: 520, x0: ch.x, z0: ch.z, y0: ch.y, x1: x, z1: z, y1: y, h }; ch.st = 'hop'; ch.then = then || null; o.sound && o.sound(1.15); };
  const near = (it) => { const [w, d] = foot(it), a = Math.random() * 6.28; for (let k = 0; k < 12; k++) { const b = a + k * 0.52, x = it.x + Math.cos(b) * (w / 2 + 0.28), z = it.z + Math.sin(b) * (d / 2 + 0.28); if (free(x, z, 0.2)) return [x, z]; } return null; };
  function think(ch, now) {
    const r = Math.random(), find = f => room.items.filter(it => f(ITEMS[it.t] || {}));
    const beds = find(T => T.sleep), seats = find(T => T.seat && !T.sleep), food = find(T => T.food), others = chicks.filter(c => c !== ch && c.st !== 'hop');
    const sleepy = night ? 0.55 : 0.08;
    if (r < sleepy && beds.length) { const b = beds[Math.random() * beds.length | 0], p = near(b); if (p) { go(ch, p[0], p[1], () => climb(ch, b, 'sleep')); return; } }
    const q = Math.random();
    if (q < 0.32) { const [x, z] = spot(); go(ch, x, z); }
    else if (q < 0.45 && food.length) { const f = food[0], [x, z] = near(f) || spot(); go(ch, x, z, () => { ch.face = Math.atan2(f.x - ch.x, f.z - ch.z); ch.st = 'eat'; ch.next = now + 3000 + Math.random() * 3000; }); }
    else if (q < 0.56 && seats.length) { const s = seats[Math.random() * seats.length | 0]; if (ITEMS[s.t].walk) go(ch, s.x + (Math.random() - .5) * 0.5, s.z + (Math.random() - .5) * 0.5, () => { ch.st = 'sit'; ch.next = performance.now() + 4000 + Math.random() * 5000; }); else { const p = near(s); if (p) go(ch, p[0], p[1], () => climb(ch, s, 'sit')); } }
    else if (q < 0.68 && others.length) { const b = others[Math.random() * others.length | 0]; go(ch, b.x + (ch.x < b.x ? -1 : 1) * (ch.r + b.r) * 1.05, b.z, () => { ch.face = Math.atan2(b.x - ch.x, b.z - ch.z); b.face = Math.atan2(ch.x - b.x, ch.z - b.z); if (b.st === 'walk' || b.st === 'idle') { b.st = 'idle'; b.next = performance.now() + 1600; } ch.st = 'nuzzle'; ch.next = performance.now() + 1200; b.nuz = performance.now() + 1200; o.sound && o.sound(1.25); }); }
    else if (q < 0.76 && others.length) { const b = others[Math.random() * others.length | 0]; ch.chase = b; ch.st = 'walk'; ch.run = true; ch.until = now + 4000 + Math.random() * 3000; }
    else if (q < 0.86) { ch.st = 'look'; ch.next = now + 1500 + Math.random() * 1500; }
    else if (q < 0.93) { ch.st = 'peck'; ch.next = now + 1500; }
    else { hop(ch, ch.x, ch.z, 0, 0.3); }
  }
  function climb(ch, it, mode) {                         // auf Bett/Sofa huepfen
    const T = ITEMS[it.t];
    if (T.inside) { hop(ch, it.x + Math.sin(it.ry * Math.PI / 2) * 0.1, it.z + Math.cos((it.ry || 0) * Math.PI / 2) * 0.1, 0, 0.2, () => { ch.st = mode; ch.on = it; ch.inHouse = true; ch.next = performance.now() + 9000 + Math.random() * 9000; }); return; }
    const [w, d] = foot(it), x = it.x + (Math.random() - .5) * (w - 0.5) * 0.7, z = it.z + (Math.random() - .5) * (d - 0.4) * 0.5;
    hop(ch, x, z, T.seat, 0.4, () => { ch.st = mode; ch.on = it; ch.next = performance.now() + (mode === 'sleep' ? 12000 : 5000) + Math.random() * 6000; });
  }
  function getOff(ch) { const p = near(ch.on) || spot(); ch.inHouse = false; const it = ch.on; ch.on = null; hop(ch, p[0], p[1], 0, 0.3, () => { ch.st = 'idle'; ch.next = performance.now() + 600; }); }
  // ---------- Schleife ----------
  const ray = new THREE.Raycaster(), floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), v2 = new THREE.Vector2(), tmp = new THREE.Vector3();
  let st8 = new Float32Array(0);
  function walkMe(dt) {                                  // Joystick, Tasten oder Tippen auf den Boden
    let fx = me.jx, fz = me.jz; const K = me.keys;
    if (K.w || K.arrowup) fz -= 1; if (K.s || K.arrowdown) fz += 1; if (K.a || K.arrowleft) fx -= 1; if (K.d || K.arrowright) fx += 1;
    let vx = 0, vz = 0; const sp = me.tEye < 1 ? 1.0 : 1.7;
    if (fx || fz) { me.goal = null; const L = Math.min(1, Math.hypot(fx, fz)), a = Math.atan2(fx, fz) + me.yaw; vx = Math.sin(a) * sp * L; vz = Math.cos(a) * sp * L; }
    else if (me.goal) { const dx = me.goal[0] - me.x, dz = me.goal[1] - me.z, d = Math.hypot(dx, dz); if (d < 0.08) me.goal = null; else { const s = Math.min(sp, d * 3); vx = dx / d * s; vz = dz / d * s; } }
    const nx = me.x + vx * dt, nz = me.z + vz * dt, R0 = 0.28;
    const ok = (x, z) => Math.abs(x) < RW / 2 - R0 && Math.abs(z) < RD / 2 - R0 && !blocked(x, z, R0);
    if (ok(nx, nz)) { me.x = nx; me.z = nz; } else if (ok(nx, me.z)) me.x = nx; else if (ok(me.x, nz)) me.z = nz; else me.goal = null;
    const m = Math.min(1, Math.hypot(vx, vz) / 1.2); me.moving += (m - me.moving) * Math.min(1, 8 * dt); me.step += dt * 8.5 * me.moving;
  }
  const blocked = (x, z, r) => { for (let i = 0; i < OBS.length; i += 4) if (x > OBS[i] - r && x < OBS[i + 2] + r && z > OBS[i + 1] - r && z < OBS[i + 3] + r) return true; return false; };
  function resize() { const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); cam.aspect = w / h; cam.fov = w < h ? 80 : 68; cam.updateProjectionMatrix(); fpCam(cam, me); }
  resize(); addEventListener('resize', resize);
  function frame(now) {
    raf = 0; if (!alive) return; const dt = Math.min(0.05, (now - last) / 1000); last = now;
    // Kamera-Flug beim Betreten / Verlassen
    if (enter) { const k = Math.min(1, (now - enter.t0) / enter.dur), e = k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2; me.z = enter.z0 + (enter.z1 - enter.z0) * e; me.x = enter.x0 + (enter.x1 - enter.x0) * e; me.yaw = enter.y0 + (enter.y1 - enter.y0) * e; me.step += dt * 9; me.moving = 1 - Math.abs(2 * k - 1); if (k >= 1) { enter = null; me.moving = 0; } }
    else walkMe(dt);
    me.eye += (me.tEye - me.eye) * Math.min(1, 6 * dt); fpCam(cam, me);
    // Laufen: Rust-Kern (oder gleiche Rechnung in JavaScript)
    if (st8.length !== (chicks.length + 1) * 8) st8 = new Float32Array((chicks.length + 1) * 8);
    chicks.forEach((c, i) => {
      if (c.chase) { if (!chicks.includes(c.chase) || now > c.until) { c.chase = null; c.st = 'idle'; c.next = now + 800; } else { c.tx = c.chase.x; c.tz = c.chase.z; if (Math.hypot(c.chase.x - c.x, c.chase.z - c.z) < c.r + c.chase.r + 0.02) { const b = c.chase; c.chase = null; c.st = 'idle'; c.next = now + 900; b.chase = c; b.st = 'walk'; b.run = true; b.until = now + 3500; hop(b, b.x, b.z, 0, 0.25, () => { b.st = 'walk'; }); } } }
      const walking = c.st === 'walk' && !c.on, s = i * 8;
      st8[s] = c.x; st8[s + 1] = c.z; st8[s + 2] = c.vx; st8[s + 3] = c.vz; st8[s + 4] = c.tx; st8[s + 5] = c.tz; st8[s + 6] = c.r; st8[s + 7] = walking ? c.sp * (c.run ? 2.1 : 1) : 0;
    });
    { const s = chicks.length * 8; st8[s] = Math.max(-RW / 2 + .3, Math.min(RW / 2 - .3, me.x)); st8[s + 1] = Math.max(-RD / 2 + .3, Math.min(RD / 2 - .3, me.z)); st8[s + 2] = st8[s + 3] = 0; st8[s + 4] = st8[s]; st8[s + 5] = st8[s + 1]; st8[s + 6] = 0.3; st8[s + 7] = 0; }   // du stehst im Raum: Kueken laufen um dich herum
    if (chicks.length) (o.step || roomStepJS)(st8, OBS, RW, RD, dt);
    chicks.forEach((c, i) => {
      const s = i * 8;
      if (c.st !== 'hop' && !c.on && c !== (drag && drag.ch)) { c.x = st8[s]; c.z = st8[s + 1]; c.vx = st8[s + 2]; c.vz = st8[s + 3]; }
      const spd = Math.hypot(c.vx, c.vz);
      if (c.st === 'walk' && !c.chase && (Math.hypot(c.tx - c.x, c.tz - c.z) < 0.05 || now > c.until)) { c.st = 'idle'; c.vx = c.vz = 0; c.next = now + 600 + Math.random() * 1800; const t = c.then; c.then = null; if (t) t(); }
      if (c.st === 'hop') { const H = c.hop, k = Math.min(1, (now - H.t0) / H.dur); c.x = H.x0 + (H.x1 - H.x0) * k; c.z = H.z0 + (H.z1 - H.z0) * k; c.y = H.y0 + (H.y1 - H.y0) * k + Math.sin(k * Math.PI) * H.h; if (k >= 1) { c.y = H.y1; c.st = 'idle'; c.next = now + 500; const t = c.then; c.then = null; if (t) t(); } }
      if ((c.st === 'idle' || c.st === 'look') && now > c.next && !exiting) { if (c.on) getOff(c); else think(c, now); }
      if ((c.st === 'sleep' || c.st === 'sit' || c.st === 'eat' || c.st === 'peck' || c.st === 'nuzzle') && now > c.next && !exiting) { if (c.on && Math.random() < .6) getOff(c); else { c.st = 'idle'; c.next = now + 300; } }
      // Blickrichtung: beim Laufen in Laufrichtung, sonst zum Ziel oder zur Kamera
      let want = c.yaw;
      if (spd > 0.05 && c.st === 'walk') want = Math.atan2(c.vx, c.vz);
      else if (c.st === 'look' || c.st === 'tap') want = Math.atan2(cam.position.x - c.x, cam.position.z - c.z);
      else if (c.face != null) want = c.face;
      let dy = ((want - c.yaw + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI; c.yaw += dy * Math.min(1, 10 * dt);
      if (c.st === 'walk') c.face = null;
      // Koerper bewegen
      const U = c.g.userData, B = U.body; c.ph += dt * (spd > 0.05 ? 6 + spd * 14 : 2);
      c.g.position.set(c.x, c.y, c.z); c.g.rotation.y = c.yaw; c.g.visible = !c.inHouse;
      const walkA = c.st === 'walk' ? Math.min(1, spd / 0.4) : 0;
      U.legs[0].rotation.x = Math.sin(c.ph) * 0.7 * walkA; U.legs[1].rotation.x = -Math.sin(c.ph) * 0.7 * walkA;
      B.position.y = Math.abs(Math.sin(c.ph)) * 0.025 * walkA; B.rotation.z = Math.sin(c.ph) * 0.09 * walkA;
      const breath = c.st === 'sleep' ? Math.sin(now / 700) * 0.035 : Math.sin(now / 450 + c.ph) * 0.012;
      B.scale.set(1 + breath, 1 - breath + (c.st === 'sit' ? -0.06 : 0), 1 + breath);
      const peck = (c.st === 'eat' || c.st === 'peck') ? Math.max(0, Math.sin(now / 140)) * 0.55 : 0, nuz = c.st === 'nuzzle' || (c.nuz > now) ? Math.sin(now / 120) * 0.15 + 0.2 : 0;
      B.rotation.x = peck + nuz + (c.st === 'look' ? -0.12 : 0);
      const flap = c.st === 'hop' || c.run ? Math.sin(now / 45) * 0.9 : 0;
      U.wings[0].rotation.z = -0.1 - Math.max(0, flap); U.wings[1].rotation.z = 0.1 + Math.max(0, flap);
      if (now > c.blink) c.blink = now + 2200 + Math.random() * 3500;
      U.eyes.scale.y = c.st === 'sleep' ? 0.12 : (c.blink - now < 130 ? 0.12 : 1);
    });
    renderer.render(scene, cam);
    if (alive) raf = requestAnimationFrame(frame);
  }
  // ---------- Bedienen ----------
  const hint = (t, ms = 2600) => { const h = $('.rhint'); h.textContent = t; h.style.opacity = 1; clearTimeout(hint.t); hint.t = setTimeout(() => h.style.opacity = 0, ms); };
  const pick = e => { v2.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); ray.setFromCamera(v2, cam); return ray; };
  const hitChick = e => { const h = pick(e).intersectObjects(chickGroup.children, true)[0]; if (!h) return null; let g = h.object; while (g && g.parent !== chickGroup) g = g.parent; return chicks.find(c => c.g === g) || null; };
  const hitItem = e => { const h = pick(e).intersectObjects(furn.children, true)[0]; if (!h) return null; let g = h.object; while (g && g.parent !== furn) g = g.parent; return g; };
  const floorAt = e => pick(e).ray.intersectPlane(floorPlane, tmp) ? [tmp.x, tmp.z] : null;
  const cv = renderer.domElement; let pd = null;
  cv.addEventListener('pointerdown', e => {
    cv.setPointerCapture(e.pointerId); pd = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId };
    if (deco) { const g = hitItem(e); if (g) { selectItem(g.userData.item); const f = floorAt(e); drag = { it: g.userData.item, g, ox: f ? f[0] - g.position.x : 0, oz: f ? f[1] - g.position.z : 0, id: e.pointerId }; return; } }
    look = { id: e.pointerId, x: e.clientX, y: e.clientY };
  });
  cv.addEventListener('pointermove', e => {
    if (drag && drag.id === e.pointerId && drag.it) { const f = floorAt(e); if (f) { const [w, d] = foot(drag.it); const x = Math.max(-RW / 2 + w / 2, Math.min(RW / 2 - w / 2, f[0] - drag.ox)), z = Math.max(-RD / 2 + d / 2, Math.min(RD / 2 - d / 2 - 0.2, f[1] - drag.oz)); drag.it.x = Math.round(x * 20) / 20; drag.it.z = Math.round(z * 20) / 20; drag.g.position.set(drag.it.x, 0.04, drag.it.z); } return; }
    if (look && look.id === e.pointerId) { me.yaw -= (e.clientX - look.x) * 0.0055; me.pitch = Math.max(-1.1, Math.min(0.6, me.pitch - (e.clientY - look.y) * 0.0045)); look.x = e.clientX; look.y = e.clientY; }
  });
  const up = e => {
    if (drag && drag.id === e.pointerId) { drag.g.position.y = 0; drag = null; OBS = obstacles(); for (const c of chicks) if (c.on && !room.items.includes(c.on)) c.on = null; o.save(); return; }
    if (look && look.id === e.pointerId) look = null;
    if (pd && pd.id === e.pointerId && Math.hypot(e.clientX - pd.x, e.clientY - pd.y) < 8 && performance.now() - pd.t < 400) tap(e);
    pd = null;
  };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  cv.addEventListener('wheel', e => { e.preventDefault(); me.yaw -= e.deltaX * 0.003; me.pitch = Math.max(-1.1, Math.min(0.6, me.pitch - e.deltaY * 0.002)); }, { passive: false });
  const kd = e => { if (e.target.closest && e.target.closest('input,textarea')) return; me.keys[e.key.toLowerCase()] = e.type === 'keydown'; };
  addEventListener('keydown', kd); addEventListener('keyup', kd);
  const joy = ui.querySelector('.rjoy'), knob = joy.firstElementChild; let jp = null;
  joy.addEventListener('pointerdown', e => { e.stopPropagation(); joy.setPointerCapture(e.pointerId); const r = joy.getBoundingClientRect(); jp = { id: e.pointerId, cx: r.left + r.width / 2, cy: r.top + r.height / 2, R: r.width / 2 }; jmove(e); });
  const jmove = e => { if (!jp || e.pointerId !== jp.id) return; let dx = (e.clientX - jp.cx) / jp.R, dy = (e.clientY - jp.cy) / jp.R; const L = Math.hypot(dx, dy); if (L > 1) { dx /= L; dy /= L; } me.jx = Math.abs(dx) < .12 ? 0 : dx; me.jz = Math.abs(dy) < .12 ? 0 : dy; knob.style.transform = `translate(${dx * jp.R * .55}px,${dy * jp.R * .55}px)`; };
  const jend = e => { if (!jp || e.pointerId !== jp.id) return; jp = null; me.jx = me.jz = 0; knob.style.transform = ''; };
  joy.addEventListener('pointermove', jmove); joy.addEventListener('pointerup', jend); joy.addEventListener('pointercancel', jend);
  ui.querySelector('.rcrouch').onclick = e => { me.tEye = me.tEye > 1 ? EYE_LOW : EYE; e.currentTarget.classList.toggle('on', me.tEye < 1); e.currentTarget.textContent = me.tEye < 1 ? 'Aufstehen' : 'Hocken'; };
  function tap(e) {
    const ch = hitChick(e);
    if (ch && !deco) {
      sel = ch; if (ch.on) getOff(ch); else hop(ch, ch.x, ch.z, ch.y, 0.32, () => { ch.st = 'tap'; ch.next = performance.now() + 1500; });
      o.sound && o.sound(1.4); chickPanel(ch); return;
    }
    if (!deco) {
      sel = null; panel.innerHTML = '';
      const f = floorAt(e); if (f && Math.hypot(f[0] - me.x, f[1] - me.z) > 0.4) { const d = Math.hypot(f[0] - me.x, f[1] - me.z), k = Math.max(0, (d - 0.6) / d); me.goal = [me.x + (f[0] - me.x) * k, me.z + (f[1] - me.z) * k]; }   // bis kurz davor gehen
    }
  }
  function chickPanel(ch) {
    const others = o.rooms.list.filter(r => r.id !== room.id);
    panel.innerHTML = `<div class="rh">${DESIGNS[ch.rec.design] || 'Küken'}</div><div class="rchips"><button data-a="out">Rausholen</button>${others.map(r => `<button data-a="mv:${r.id}">Umziehen: ${esc(r.name)}</button>`).join('')}</div>
      <div class="rh" style="margin-top:10px">Aussehen</div><div class="rchips">${Object.entries(DESIGNS).map(([k, n]) => `<button data-a="ds:${k}" class="${ch.rec.design === k ? 'on' : ''}">${n}</button>`).join('')}</div>`;
    panel.onclick = ev => {
      const a = ev.target.closest('button') && ev.target.closest('button').dataset.a; if (!a) return;
      if (a === 'out') { panel.innerHTML = ''; takeOut(ch); }
      if (a.startsWith('mv:')) { const r = o.rooms.list.find(x => x.id === a.slice(3)); if (r) { room.chicks = room.chicks.filter(x => x !== ch.rec); r.chicks.push(ch.rec); chickGroup.remove(ch.g); chicks = chicks.filter(c => c !== ch); o.save(); panel.innerHTML = ''; hint('Ist umgezogen nach ' + r.name + '.'); } }
      if (a.startsWith('ds:')) { ch.rec.design = a.slice(3); o.save(); const p = { x: ch.x, z: ch.z, y: ch.y, yaw: ch.yaw }; chickGroup.remove(ch.g); ch.g = buildChick(ch.rec.design); chickGroup.add(ch.g); Object.assign(ch, p, { r: 0.22 * ch.g.userData.k, sp: 0.55 / Math.sqrt(ch.g.userData.k) }); chickPanel(ch); }
    };
  }
  function takeOut(ch) {                                 // zur Fussmatte laufen, dann raus
    if (ch.on) { ch.on = null; ch.inHouse = false; }
    exiting = ch; for (const c of chicks) if (c !== ch && c.st === 'walk') { c.st = 'idle'; c.next = performance.now() + 4000; }
    hint('Geht zur Tür …');
    me.goal = null; go(ch, 0, RD / 2 - 0.45, () => { ch.face = 0; hop(ch, 0, RD / 2 - 0.15, 0, 0.3, () => { room.chicks = room.chicks.filter(x => x !== ch.rec); o.save(); close(ch.rec); }); });
  }
  // ---------- Einrichten ----------
  let tab = 'moebel';
  function selectItem(it) { sel = it; decoPanel(); }
  function decoPanel() {
    const it = sel && sel.t ? sel : null;
    if (it) {
      panel.innerHTML = `<div class="rh">${ITEMS[it.t].n} · ziehen zum Verschieben</div><div class="rsw">${COLORS.map(c => `<button data-c="${c}" style="background:${c}" class="${it.c === c ? 'on' : ''}"></button>`).join('')}</div><div class="rchips"><button data-a="rot">Drehen</button><button data-a="del">Entfernen</button><button data-a="ok">Fertig</button></div>`;
    } else {
      const T = (k, n) => `<button data-t="${k}" class="${tab === k ? 'on' : ''}">${n}</button>`;
      let body = '';
      if (tab === 'moebel') body = `<div class="rchips">${Object.entries(ITEMS).map(([k, v]) => `<button data-add="${k}">${v.n}</button>`).join('')}</div>`;
      if (tab === 'wand') body = `<div class="rsw">${WALLS.map(c => `<button data-w="${c}" style="background:${c}" class="${room.wall === c ? 'on' : ''}"></button>`).join('')}</div><div class="rchips">${Object.entries(PATTERNS).map(([k, n]) => `<button data-p="${k}" class="${room.pattern === k ? 'on' : ''}">${n}</button>`).join('')}</div>`;
      if (tab === 'boden') body = `<div class="rchips">${Object.entries(FLOORS).map(([k, n]) => `<button data-f="${k}" class="${room.floor === k ? 'on' : ''}">${n}</button>`).join('')}</div>`;
      if (tab === 'raeume') body = o.rooms.list.map(r => `<div class="rrow"><b>${esc(r.name)}${r.id === room.id ? ' (hier)' : ''}</b><span style="color:#888">${r.chicks.length} Küken</span>${r.id !== room.id ? `<button class="rb" style="position:static;height:36px" data-go="${r.id}">Ansehen</button>` : ''}<button class="rb" style="position:static;height:36px" data-ren="${r.id}">Umbenennen</button></div>`).join('') + `<div class="rchips" style="margin-top:6px"><button data-new="1">Neuer Raum</button></div>`;
      panel.innerHTML = `<div class="rtabs">${T('moebel', 'Möbel')}${T('wand', 'Wand')}${T('boden', 'Boden')}${T('raeume', 'Räume')}</div>${body}`;
    }
    panel.onclick = ev => {
      const b = ev.target.closest('button'); if (!b) return; const d = b.dataset;
      if (d.t) { tab = d.t; decoPanel(); return; }
      if (d.add) { const T = ITEMS[d.add], p = (() => { for (let k = 0; k < 60; k++) { const x = (Math.random() - .5) * (RW - T.w - 0.4), z = (Math.random() - .5) * (RD - T.d - 0.8); if (T.walk || free(x, z, Math.max(T.w, T.d) / 2 + 0.1)) return [x, z]; } return [0, 0]; })(); const it = { id: uid(), t: d.add, x: Math.round(p[0] * 20) / 20, z: Math.round(p[1] * 20) / 20, ry: 0, c: T.c }; room.items.push(it); buildItems(); OBS = obstacles(); o.save(); sel = it; decoPanel(); hint('Zum Verschieben ziehen.'); return; }
      if (d.c && it) { it.c = d.c; buildItems(); o.save(); decoPanel(); return; }
      if (d.a === 'rot' && it) { it.ry = ((it.ry || 0) + 1) % 4; const [w, dd] = foot(it); it.x = Math.max(-RW / 2 + w / 2, Math.min(RW / 2 - w / 2, it.x)); it.z = Math.max(-RD / 2 + dd / 2, Math.min(RD / 2 - dd / 2, it.z)); buildItems(); OBS = obstacles(); o.save(); return; }
      if (d.a === 'del' && it) { room.items = room.items.filter(x => x !== it); for (const c of chicks) if (c.on === it) { c.on = null; c.inHouse = false; c.y = 0; c.st = 'idle'; } buildItems(); OBS = obstacles(); o.save(); sel = null; decoPanel(); return; }
      if (d.a === 'ok') { sel = null; decoPanel(); return; }
      if (d.w) { room.wall = d.w; buildShell(); o.save(); decoPanel(); return; }
      if (d.p) { room.pattern = d.p; buildShell(); o.save(); decoPanel(); return; }
      if (d.f) { room.floor = d.f; buildShell(); o.save(); decoPanel(); return; }
      if (d.ren) { const r = o.rooms.list.find(x => x.id === d.ren), n = prompt('Name des Raums', r.name); if (n && n.trim()) { r.name = n.trim().slice(0, 30); o.save(); if (r === room) $('.rtitle').textContent = r.name; decoPanel(); } return; }
      if (d.new) { const r = newRoom('Raum ' + (o.rooms.list.length + 1)); o.rooms.list.push(r); o.save(); decoPanel(); hint('Neuer Raum angelegt. Zieh eine neue Tür auf eine Seite, um ihn mit der Notiz zu verbinden.', 4200); return; }
      if (d.go) { const r = o.rooms.list.find(x => x.id === d.go); if (r) switchRoom(r); return; }
    };
  }
  function switchRoom(r) { room = r; o.room = r; $('.rtitle').textContent = r.name; buildShell(); buildItems(); OBS = obstacles(); chicks = []; chickGroup.clear(); rebuildChicks(); me.yaw = 0; me.pitch = -0.22; enter = { t0: performance.now(), dur: 1100, z0: RD / 2 + 0.9, z1: RD / 2 - 1.1, x0: 0, x1: 0, y0: 0, y1: 0 }; decoPanel(); }
  $('.rdeco').onclick = () => { deco = !deco; $('.rdeco').classList.toggle('on', deco); $('.rdeco').textContent = deco ? 'Fertig' : 'Einrichten'; sel = null; if (deco) { decoPanel(); hint('Möbel antippen, ziehen, drehen und färben.'); } else panel.innerHTML = ''; };
  $('.radd').onclick = () => {
    if (o.total() >= 8) { hint('Mehr als 8 Küken werden zu viele. Hol eins raus oder zieh es um.'); return; }
    panel.innerHTML = `<div class="rh">Neues Küken</div><div class="rchips">${Object.entries(DESIGNS).map(([k, n]) => `<button data-n="${k}">${n}</button>`).join('')}</div>`;
    panel.onclick = ev => { const b = ev.target.closest('button'); if (!b || !b.dataset.n) return; const rec = { id: uid(), design: b.dataset.n }; room.chicks.push(rec); o.save(); const ch = addChick3d(rec, 0, RD / 2 - 0.3); ch.y = 0; hop(ch, (Math.random() - .5) * 1.2, RD / 2 - 1.2, 0, 0.5); panel.innerHTML = ''; };
  };
  $('.rback').onclick = () => close(null);
  $('.rtitle').textContent = room.name;
  // ---------- Betreten / Verlassen ----------
  let enter = { t0: performance.now(), dur: 1300, z0: RD / 2 + 0.9, z1: RD / 2 - 1.1, x0: 0, x1: 0, y0: 0, y1: 0 };
  const fr = o.fromRect;
  const clip = (r, k) => `inset(${r.top * (1 - k)}px ${(innerWidth - r.right) * (1 - k)}px ${(innerHeight - r.bottom) * (1 - k)}px ${r.left * (1 - k)}px round ${18 * (1 - k)}px)`;
  if (fr && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    root.style.clipPath = clip(fr, 0); root.animate([{ clipPath: clip(fr, 0) }, { clipPath: clip(fr, 1) }], { duration: 650, easing: 'cubic-bezier(.6,0,.2,1)' }).onfinish = () => { root.style.clipPath = ''; };
  }
  raf = requestAnimationFrame(frame);
  const vis = () => { if (document.hidden) { cancelAnimationFrame(raf); raf = 0; } else if (alive && !raf) { last = performance.now(); raf = requestAnimationFrame(frame); } };
  document.addEventListener('visibilitychange', vis);
  hint(night ? 'Gute Nacht. Die Küken sind müde.' : 'Wischen zum Umsehen, Boden antippen oder Joystick zum Gehen.', 3600);
  function close(out) {
    if (!alive || close.busy) return; close.busy = true; o.save();
    { let yb = Math.PI; while (yb - me.yaw > Math.PI) yb -= 2 * Math.PI; while (yb - me.yaw < -Math.PI) yb += 2 * Math.PI; enter = { t0: performance.now(), dur: 650, z0: me.z, z1: RD / 2 + 0.8, x0: me.x, x1: 0, y0: me.yaw, y1: yb }; me.goal = null; }
    const done = () => { alive = false; removeEventListener('keydown', kd); removeEventListener('keyup', kd); cancelAnimationFrame(raf); document.removeEventListener('visibilitychange', vis); removeEventListener('resize', resize); renderer.dispose(); scene.traverse(x => { if (x.geometry) x.geometry.dispose(); if (x.material) { if (x.material.map) x.material.map.dispose(); x.material.dispose(); } }); root.remove(); o.onExit(out); };
    const r = o.doorRect ? o.doorRect() : fr;
    if (r && !matchMedia('(prefers-reduced-motion: reduce)').matches) root.animate([{ clipPath: clip(r, 1) }, { clipPath: clip(r, 0) }], { duration: 560, easing: 'cubic-bezier(.6,0,.4,1)', fill: 'forwards' }).onfinish = done;
    else done();
  }
  return { close: () => close(null), takeOut: i => chicks[i] && takeOut(chicks[i]), count: () => chicks.length };
}
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// Gleiche Rechnung wie room_step im Rust-Kern (falls WebAssembly fehlt)
export function roomStepJS(s, o, w, d, dt) {
  const n = s.length / 8, m = o.length / 4, hw = w / 2, hd = d / 2;
  for (let i = 0; i < n; i++) {
    const b = i * 8; let [x, z, vx, vz, tx, tz, r, sp] = [s[b], s[b + 1], s[b + 2], s[b + 3], s[b + 4], s[b + 5], s[b + 6], s[b + 7]];
    if (sp <= 0) { s[b + 2] = 0; s[b + 3] = 0; continue; }
    const dx = tx - x, dz = tz - z, dist = Math.hypot(dx, dz), des = sp * Math.min(1, dist / (r * 3));
    let ax = dist > 1e-4 ? dx / dist * des - vx : -vx, az = dist > 1e-4 ? dz / dist * des - vz : -vz;
    for (let j = 0; j < n; j++) { if (j === i) continue; const ox = x - s[j * 8], oz = z - s[j * 8 + 1], od = Math.hypot(ox, oz), r0 = (r + s[j * 8 + 6]) * 1.6; if (od > 1e-4 && od < r0) { const k = (1 - od / r0) * Math.max(sp, 0.3) * 2.4; ax += ox / od * k - oz / od * k * 0.35; az += oz / od * k + ox / od * k * 0.35; } }
    for (let k = 0; k < m; k++) {
      const x0 = o[k * 4], z0 = o[k * 4 + 1], x1 = o[k * 4 + 2], z1 = o[k * 4 + 3], qx = Math.min(x1, Math.max(x0, x)), qz = Math.min(z1, Math.max(z0, z)), px = x - qx, pz = z - qz, pd = Math.hypot(px, pz), reach = r * 2.2;
      if (pd > 1e-4 && pd < reach) { const f = (1 - pd / reach) * Math.max(sp, 0.3) * 3, nx = px / pd, nz = pz / pd, t1x = -nz, t1z = nx, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, turn = t1x * (x - cx) + t1z * (z - cz) >= 0 ? 1 : -1; ax += nx * f + t1x * f * 0.8 * turn; az += nz * f + t1z * f * 0.8 * turn; }
    }
    const resp = Math.min(1, 5 * dt); vx += ax * resp; vz += az * resp;
    let nx = x + vx * dt, nz = z + vz * dt;
    for (let k = 0; k < m; k++) { const x0 = o[k * 4] - r, z0 = o[k * 4 + 1] - r, x1 = o[k * 4 + 2] + r, z1 = o[k * 4 + 3] + r; if (nx > x0 && nx < x1 && nz > z0 && nz < z1) { const pl = nx - x0, pr = x1 - nx, pt = nz - z0, pb = z1 - nz, mn = Math.min(pl, pr, pt, pb); if (mn === pl) { nx = x0; vx = Math.min(vx, 0); } else if (mn === pr) { nx = x1; vx = Math.max(vx, 0); } else if (mn === pt) { nz = z0; vz = Math.min(vz, 0); } else { nz = z1; vz = Math.max(vz, 0); } } }
    if (nx < -hw + r) { nx = -hw + r; vx = Math.max(vx, 0); } else if (nx > hw - r) { nx = hw - r; vx = Math.min(vx, 0); }
    if (nz < -hd + r) { nz = -hd + r; vz = Math.max(vz, 0); } else if (nz > hd - r) { nz = hd - r; vz = Math.min(vz, 0); }
    s[b] = nx; s[b + 1] = nz; s[b + 2] = vx; s[b + 3] = vz;
  }
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    if (s[i * 8 + 7] <= 0 && s[j * 8 + 7] <= 0) continue;
    const ox = s[j * 8] - s[i * 8], oz = s[j * 8 + 1] - s[i * 8 + 1], od = Math.hypot(ox, oz), rr = s[i * 8 + 6] + s[j * 8 + 6];
    if (od > 1e-4 && od < rr) { const p = (rr - od) / 2, fi = s[i * 8 + 7] > 0 ? 1 : 0, fj = s[j * 8 + 7] > 0 ? 1 : 0, t = Math.max(1, fi + fj); s[i * 8] -= ox / od * p * 2 * fi / t; s[i * 8 + 1] -= oz / od * p * 2 * fi / t; s[j * 8] += ox / od * p * 2 * fj / t; s[j * 8 + 1] += oz / od * p * 2 * fj / t; }
  }
}
