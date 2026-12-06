// =========================================================
//  ローポリ3Dテーブル（Three.js）
// =========================================================
import * as THREE from 'three';
import { tileNum, tileColor, cardText, CARD_BY_ID } from './rules.js';

const FONT = '"M PLUS Rounded 1c", "Hiragino Maru Gothic ProN", "Yu Gothic", sans-serif';
const TILE_W = 0.72, TILE_H = 1.0, TILE_D = 0.26;
const CARD_W = 2.3, CARD_H = 1.4;
const SEAT_COLORS = [0xe9573f, 0x3b7dd8, 0x37b26c, 0xf2b134];
const TEXT_COL = { r: '#e8231e', b: '#1f6fd6', y: '#f5d300' };
const YELLOW = '#f8e71c';
const ease = t => t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;

// ---- テクスチャ作成 ----
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
const texCache = new Map();
function rrect(g, x, y, w, h, r) { g.beginPath(); g.roundRect(x, y, w, h, r); }

// もくもく雲（吹き出しのしっぽ付き）
function cloud(g, cx, cy, R, color) {
  g.fillStyle = color;
  const bumps = 9;
  g.beginPath();
  for (let i = 0; i < bumps; i++) {
    const a = (i / bumps) * Math.PI * 2;
    g.moveTo(cx + Math.cos(a) * R * 0.62 + R * 0.42, cy + Math.sin(a) * R * 0.62);
    g.arc(cx + Math.cos(a) * R * 0.62, cy + Math.sin(a) * R * 0.62, R * 0.42, 0, Math.PI * 2);
  }
  g.fill();
  g.beginPath(); g.arc(cx, cy, R * 0.75, 0, Math.PI * 2); g.fill();
  // しっぽ
  g.beginPath(); g.moveTo(cx - R * 0.55, cy + R * 0.55); g.lineTo(cx - R * 1.05, cy + R * 1.15); g.lineTo(cx - R * 0.05, cy + R * 0.8); g.closePath(); g.fill();
}

function tileFrontTex(n, c) {
  const k = 'tile' + n + c;
  if (texCache.has(k)) return texCache.get(k);
  const t = canvasTex(256, 356, (g, w, h) => {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#1c1c1c'; rrect(g, 10, 10, w - 20, h - 20, 34); g.fill();
    cloud(g, w / 2 + 6, h / 2 - 6, 88, TEXT_COL[c]);
    g.font = `900 132px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 10; g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineJoin = 'round';
    g.strokeText(String(n), w / 2 + 6, h / 2 - 2);
    g.fillStyle = c === 'y' ? '#1c1c1c' : '#ffffff';
    g.fillText(String(n), w / 2 + 6, h / 2 - 2);
    if (n === 6 || n === 9) { g.fillRect(w / 2 - 22, h / 2 + 48, 56, 9); }
  });
  texCache.set(k, t); return t;
}
function tileBackTex() {
  if (texCache.has('back')) return texCache.get('back');
  const t = canvasTex(256, 356, (g, w, h) => {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#1c1c1c'; rrect(g, 10, 10, w - 20, h - 20, 34); g.fill();
    cloud(g, w / 2 + 6, h / 2 - 30, 64, '#ffffff');
    g.fillStyle = '#ffffff'; g.font = `900 30px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('TAGIRON', w / 2, h - 70);
  });
  texCache.set('back', t); return t;
}
function wrapText(g, text, maxW) {
  const lines = []; let cur = '';
  // 括弧の始まりで改行しやすくする
  for (const ch of text) {
    if ((g.measureText(cur + ch).width > maxW && cur) || (ch === '（' && cur.length > 4) || ch === '\n') { lines.push(cur); cur = ch === '\n' ? '' : ch; }
    else cur += ch;
  }
  if (cur) lines.push(cur);
  return lines;
}
export function cardFaceText(cardId) {
  const c = CARD_BY_ID[cardId];
  let txt = c.text;
  if (c.opts) txt += '\n（どちらかひとつ選ぶ）';
  if (c.shared) txt = '［共有情報カード］\n' + txt;
  return txt;
}
function drawCardFrame(g, w, h) {
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#1c1c1c'; rrect(g, 6, 6, w - 12, h - 12, 26); g.fill();
  g.fillStyle = YELLOW; rrect(g, 20, 20, w - 40, h - 40, 16); g.fill();
}
function cardTex(cardId) {
  const k = 'card' + cardId;
  if (texCache.has(k)) return texCache.get(k);
  const t = canvasTex(640, 390, (g, w, h) => {
    drawCardFrame(g, w, h);
    g.fillStyle = '#1c1c1c'; g.textAlign = 'center'; g.textBaseline = 'middle';
    let size = 60, lines;
    const paras = cardFaceText(cardId).split('\n');
    do {
      g.font = `700 ${size}px ${FONT}`;
      lines = paras.flatMap(p => wrapText(g, p, w - 90));
      size -= 2;
    } while (lines.length * size * 1.3 > h - 80 && size > 28);
    const lh = (size + 2) * 1.3, y0 = h / 2 - (lines.length - 1) * lh / 2;
    lines.forEach((l, i) => g.fillText(l, w / 2, y0 + i * lh));
  });
  texCache.set(k, t); return t;
}
function squiggle(g, x, y, len, rot) {
  g.save(); g.translate(x, y); g.rotate(rot);
  g.strokeStyle = '#1c1c1c'; g.lineWidth = 5; g.lineCap = 'round';
  for (let r = 0; r < 3; r++) {
    g.beginPath();
    for (let i = 0; i <= len; i += 4) { const yy = r * 13 + Math.sin(i / 7) * 5; i ? g.lineTo(i, yy) : g.moveTo(i, yy); }
    g.stroke();
  }
  g.restore();
}
function cardBackTex() {
  if (texCache.has('cback')) return texCache.get('cback');
  const t = canvasTex(640, 390, (g, w, h) => {
    drawCardFrame(g, w, h);
    g.fillStyle = '#1c1c1c'; g.font = `900 92px "Dela Gothic One", ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('TAGIRON', w / 2, h / 2 + 4);
    squiggle(g, 70, 70, 70, 0.5);
    squiggle(g, w - 150, h - 110, 70, 0.5);
  });
  texCache.set('cback', t); return t;
}
// ついたての外側（中央向き）：ロゴ＋タイルのシルエット
function screenTex() {
  if (texCache.has('screen')) return texCache.get('screen');
  const t = canvasTex(512, 250, (g, w, h) => {
    g.fillStyle = '#1c1c1c'; g.fillRect(0, 0, w, h);
    g.fillStyle = YELLOW; g.fillRect(10, 10, w - 20, h - 20);
    g.fillStyle = '#1c1c1c'; g.font = `900 60px "Dela Gothic One", ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('TAGIRON', w / 2, 66);
    squiggle(g, 40, 30, 50, 0.4); squiggle(g, w - 95, 80, 50, 0.4);
    for (let i = 0; i < 5; i++) {
      const x = w / 2 + (i - 2) * 66 - 24;
      g.fillStyle = '#1c1c1c'; rrect(g, x, 130, 50, 80, 8); g.fill();
      cloud(g, x + 26, 166, 15, '#ffffff');
    }
  });
  texCache.set('screen', t); return t;
}
function screenPlainTex() {
  if (texCache.has('screenP')) return texCache.get('screenP');
  const t = canvasTex(256, 128, (g, w, h) => { g.fillStyle = '#1c1c1c'; g.fillRect(0, 0, w, h); g.fillStyle = YELLOW; g.fillRect(8, 8, w - 16, h - 16); });
  texCache.set('screenP', t); return t;
}
function labelTex(text, color) {
  return canvasTex(512, 128, (g, w, h) => {
    g.fillStyle = 'rgba(20,20,30,0.78)';
    const r = 40; g.beginPath(); g.roundRect(8, 14, w - 16, h - 28, r); g.fill();
    g.fillStyle = color; g.beginPath(); g.arc(58, h / 2, 20, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#fff'; g.font = `800 52px ${FONT}`; g.textAlign = 'left'; g.textBaseline = 'middle';
    let s = text; while (g.measureText(s).width > w - 120 && s.length > 1) s = s.slice(0, -1);
    g.fillText(s, 92, h / 2 + 2);
  });
}

const flat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.85, metalness: 0.0, ...extra });

export class Scene3D {
  constructor(container, overlay) {
    this.container = container;
    this.overlay = overlay;
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x1b1a2e);
    this.scene.fog = new THREE.Fog(0x1b1a2e, 34, 75);
    this.camera = new THREE.PerspectiveCamera(42, 1, 0.1, 200);
    this.camYaw = 0; this.camDist = 1; this.targetYaw = 0;
    this.camCfg = { h: 16.5, z: 13.6, lookZ: 0.0, off: 0.05 };

    this.tweens = [];
    this.bubbles = [];
    this.clickables = [];
    this.cardMeshes = new Map();   // cardId -> mesh
    this.seats = [];               // {playerId, angle, group, tiles:[], pawn, label, screen}
    this.centerTiles = [];
    this.onCardClick = null;
    this.cardsEnabled = false;
    this.hovered = null;
    this.clock = new THREE.Clock();

    this._buildRoom();
    this._bindInput();
    this.resize();
    window.addEventListener('resize', () => this.resize());
    this.renderer.setAnimationLoop(() => this._tick());
  }

  // ---------------- 部屋・テーブル ----------------
  _buildRoom() {
    const s = this.scene;
    s.add(new THREE.HemisphereLight(0xfff1dc, 0x2a2440, 0.75));
    const lamp = new THREE.DirectionalLight(0xffe6c0, 1.6);
    lamp.position.set(4, 16, 6);
    lamp.castShadow = true;
    lamp.shadow.mapSize.set(2048, 2048);
    Object.assign(lamp.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, near: 1, far: 40 });
    lamp.shadow.bias = -0.0008;
    s.add(lamp);
    const warm = new THREE.PointLight(0xffb070, 0.8, 30);
    warm.position.set(0, 7, 0); s.add(warm);

    // 床（ローポリの凸凹）
    const fg = new THREE.CircleGeometry(40, 24);
    const fp = fg.attributes.position;
    for (let i = 0; i < fp.count; i++) fp.setZ(i, (Math.random() - 0.5) * 0.25);
    fg.computeVertexNormals();
    const floor = new THREE.Mesh(fg, flat(0x3d2f3a));
    floor.rotation.x = -Math.PI / 2; floor.position.y = -3.2; floor.receiveShadow = true;
    s.add(floor);

    // テーブル（八角形）
    const tbl = new THREE.Group();
    const top = new THREE.Mesh(new THREE.CylinderGeometry(6.6, 6.6, 0.5, 8), flat(0x8a5a35));
    top.position.y = -0.25; top.receiveShadow = true; top.castShadow = true; top.rotation.y = Math.PI / 8;
    tbl.add(top);
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(6.75, 6.75, 0.18, 8), flat(0x6b3f22));
    rim.position.y = -0.04; rim.rotation.y = Math.PI / 8; tbl.add(rim);
    const felt = new THREE.Mesh(new THREE.CylinderGeometry(5.9, 5.9, 0.06, 8), flat(0x2f6b52));
    felt.position.y = 0.0; felt.receiveShadow = true; felt.rotation.y = Math.PI / 8;
    tbl.add(felt);
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 1.3, 3, 6), flat(0x5a361f));
    leg.position.y = -1.7; leg.castShadow = true; tbl.add(leg);
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.6, 0.3, 6), flat(0x4a2c18));
    foot.position.y = -3.1; tbl.add(foot);
    s.add(tbl);

    // 遠景の飾り（ローポリの本棚/観葉植物っぽいもの）
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + 0.3;
      const r = 17 + Math.random() * 4;
      const h = 3 + Math.random() * 5;
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.0, 1.4 + Math.random(), h, 5), flat(i % 2 ? 0x2f5a46 : 0x4b3b5e));
      m.position.set(Math.sin(a) * r, -3.2 + h / 2, Math.cos(a) * r);
      s.add(m);
    }
    // ランプシェード
    const shade = new THREE.Mesh(new THREE.ConeGeometry(1.6, 1.2, 6, 1, true), flat(0xf4d39a, { side: THREE.DoubleSide, emissive: 0x6b4a1a, emissiveIntensity: 0.5 }));
    shade.position.set(0, 19, 0); s.add(shade);
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 8, 4), flat(0x111111));
    cord.position.set(0, 23.5, 0); s.add(cord);

    this.dynamic = new THREE.Group();
    s.add(this.dynamic);

    // 山札・捨て札
    this.deckGroup = new THREE.Group();
    this.deckGroup.position.set(-4.3, 0.05, 3.1);
    this.dynamic.add(this.deckGroup);
    this.discardPos = new THREE.Vector3(4.3, 0.05, 3.1);
  }

  resize() {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    const a = w / h;
    this.camera.aspect = a;
    // 縦長画面：画角を広げ、テーブルの横幅が収まる距離まで引く
    this.camera.fov = a < 1 ? 60 : 42;
    const hf = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * a);
    const visW = 2 * 21.4 * Math.tan(hf / 2);
    this.camDist = Math.max(1, (this.needW || 11) / visW);
    this.camera.setViewOffset(w, h, 0, h * (a < 1 ? 0.07 : this.camCfg.off), w, h);
    this.camera.updateProjectionMatrix();
  }

  _bindInput() {
    const el = this.renderer.domElement;
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    let down = null;
    el.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY, yaw: this.targetYaw }; });
    el.addEventListener('pointermove', e => {
      this._setPointer(e);
      if (down && e.buttons) {
        const dx = (e.clientX - down.x) / el.clientWidth;
        this.targetYaw = Math.max(-0.9, Math.min(0.9, down.yaw - dx * 2.2));
      } else this._hover();
    });
    el.addEventListener('pointerup', e => {
      if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 8) {
        this._setPointer(e);
        const hit = this._pick();
        if (hit && this.cardsEnabled && this.onCardClick) this.onCardClick(hit.userData.cardId);
      }
      down = null;
    });
    el.addEventListener('dblclick', () => { this.targetYaw = 0; });
  }
  _setPointer(e) {
    const r = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((e.clientX - r.left) / r.width) * 2 - 1;
    this.pointer.y = -((e.clientY - r.top) / r.height) * 2 + 1;
  }
  _pick() {
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects([...this.cardMeshes.values()], false);
    return hits.length ? hits[0].object : null;
  }
  _hover() {
    const h = this.cardsEnabled ? this._pick() : null;
    if (h !== this.hovered) {
      this.hovered = h;
      this.renderer.domElement.style.cursor = h ? 'pointer' : 'grab';
    }
  }

  // ---------------- トゥイーン ----------------
  tween(obj, to, dur = 0.5, delay = 0, onDone) {
    const from = {};
    for (const k in to) from[k] = k.split('.').reduce((o, p) => o[p], obj);
    this.tweens.push({ obj, to, from, dur, t: -delay, onDone });
  }
  _tick() {
    const dt = Math.min(this.clock.getDelta(), 0.05);
    const time = this.clock.elapsedTime;
    // トゥイーン
    for (const tw of this.tweens) {
      tw.t += dt;
      const p = Math.max(0, Math.min(1, tw.t / tw.dur));
      const e = ease(p);
      for (const k in tw.to) {
        const path = k.split('.');
        const last = path.pop();
        const o = path.reduce((o, p) => o[p], tw.obj);
        o[last] = tw.from[k] + (tw.to[k] - tw.from[k]) * e;
      }
      if (p >= 1) { tw.done = true; tw.onDone && tw.onDone(); }
    }
    this.tweens = this.tweens.filter(t => !t.done);

    // カメラ
    this.camYaw += (this.targetYaw - this.camYaw) * Math.min(1, dt * 6);
    const d = this.camDist;
    const cc = this.camCfg;
    const base = new THREE.Vector3(0, cc.h * d, cc.z * d);
    base.applyAxisAngle(new THREE.Vector3(0, 1, 0), this.camYaw);
    this.camera.position.copy(base);
    const look = new THREE.Vector3(0, 0, cc.lookZ).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.camYaw);
    this.camera.lookAt(look);

    // 手番のコマを弾ませる
    for (const s of this.seats) {
      if (!s.pawn) continue;
      const active = s.playerId === this.activeId;
      s.pawn.position.y = s.pawnBaseY + (active ? Math.abs(Math.sin(time * 3)) * 0.35 : 0);
      s.pawn.rotation.y = Math.PI + (active ? Math.sin(time * 1.5) * 0.2 : 0);
      if (s.ring) { s.ring.visible = active; s.ring.rotation.z = time; }
    }
    if (this.myRing) { this.myRing.visible = this.activeId === this.myId; this.myRing.material.opacity = 0.5 + Math.sin(time * 4) * 0.3; }

    // カードのホバー
    for (const m of this.cardMeshes.values()) {
      if (m.userData.busy) continue;
      const target = (m === this.hovered && this.cardsEnabled) ? 0.35 : (m.userData.selected ? 0.25 : 0.06);
      m.position.y += (target - m.position.y) * Math.min(1, dt * 10);
    }
    if (this.idleSpin) {
      for (const t of this.idleSpin) { t.rotation.y += dt * t.userData.spin; t.position.y = t.userData.baseY + Math.sin(time + t.userData.phase) * 0.3; }
    }

    this.renderer.render(this.scene, this.camera);
    this._updateBubbles(dt);
  }

  // ---------------- 吹き出し（HTML） ----------------
  bubble(playerId, html, cls = '', dur = 4.5) {
    const seat = this.seats.find(s => s.playerId === playerId);
    if (!seat) return;
    const el = document.createElement('div');
    el.className = 'bubble ' + cls;
    el.innerHTML = html;
    this.overlay.appendChild(el);
    const same = this.bubbles.filter(b => b.seat === seat);
    same.forEach(b => b.life = Math.min(b.life, 0.3));
    this.bubbles.push({ el, seat, life: dur });
  }
  _updateBubbles(dt) {
    const w = this.renderer.domElement.clientWidth, h = this.renderer.domElement.clientHeight;
    for (const b of this.bubbles) {
      b.life -= dt;
      const p = b.seat.anchor.clone();
      b.seat.group.localToWorld(p);
      p.project(this.camera);
      const bw = b.el.offsetWidth || 120, bh = b.el.offsetHeight || 50;
      const x = Math.max(bw / 2 + 6, Math.min(w - bw / 2 - 6, (p.x * 0.5 + 0.5) * w));
      const y = Math.max(bh + 56, Math.min(h - 200, (-p.y * 0.5 + 0.5) * h));
      b.el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
      b.el.style.opacity = b.life < 0.4 ? Math.max(0, b.life / 0.4) : 1;
      if (b.life <= 0) b.el.remove();
    }
    this.bubbles = this.bubbles.filter(b => b.life > 0);
  }

  // ---------------- タイトル画面の演出 ----------------
  showIdle() {
    this.clearGame();
    this.idleSpin = [];
    for (let i = 0; i < 10; i++) {
      const id = Math.floor(Math.random() * 20);
      const t = this._makeTile(tileNum(id), tileColor(id), true);
      const a = (i / 10) * Math.PI * 2;
      t.position.set(Math.sin(a) * 3.6, 0, Math.cos(a) * 3.6);
      t.userData.baseY = 1.4 + Math.random() * 0.6; t.userData.spin = 0.5 + Math.random(); t.userData.phase = Math.random() * 6;
      t.scale.setScalar(1.3);
      this.dynamic.add(t); this.idleSpin.push(t);
    }
    this.activeId = null;
    this.needW = 10; this.resize();
  }

  clearGame() {
    for (const c of [...this.dynamic.children]) if (c !== this.deckGroup) this.dynamic.remove(c);
    this.deckGroup.clear();
    this.cardMeshes.clear();
    this.seats = []; this.centerTiles = []; this.idleSpin = null;
    this.bubbles.forEach(b => b.el.remove()); this.bubbles = [];
    this.myRing = null; this.built = false;
  }

  // ---------------- 部品 ----------------
  _makeTile(n, c, faceUp) {
    const front = new THREE.MeshStandardMaterial({ map: tileFrontTex(n, c), roughness: 0.6 });
    const back = new THREE.MeshStandardMaterial({ map: tileBackTex(), roughness: 0.6 });
    const side = flat(0x1c1c1c);
    // BoxGeometry 面順: +x,-x,+y,-y,+z,-z
    const m = new THREE.Mesh(new THREE.BoxGeometry(TILE_W, TILE_H, TILE_D), [side, side, side, side, faceUp ? front : back, faceUp ? back : front]);
    m.castShadow = true; m.receiveShadow = true;
    m.userData.front = front;
    const g = new THREE.Group(); g.add(m); m.position.y = TILE_H / 2;
    g.userData.mesh = m;
    return g;
  }
  _makePawn(color) {
    const g = new THREE.Group();
    const mat = flat(color);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.1, 0.4, 7), mat); base.position.y = 0.2;
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.8, 1.8, 7), mat); body.position.y = 1.3;
    const head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.6, 0), mat); head.position.y = 2.6;
    const eyeM = flat(0x111111);
    const e1 = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.18, 0.05), eyeM); e1.position.set(-0.18, 2.68, 0.55);
    const e2 = e1.clone(); e2.position.x = 0.18;
    [base, body, head].forEach(m => { m.castShadow = true; });
    g.add(base, body, head, e1, e2);
    return g;
  }
  _makeCard(cardId) {
    const e = flat(0xf4f4f0);
    const mats = [e, e, new THREE.MeshStandardMaterial({ map: cardTex(cardId), roughness: 0.7 }),
      new THREE.MeshStandardMaterial({ map: cardBackTex() }), e, e];
    const m = new THREE.Mesh(new THREE.BoxGeometry(CARD_W, 0.05, CARD_H), mats);
    m.castShadow = true; m.receiveShadow = true;
    m.userData.cardId = cardId;
    return m;
  }

  // ---------------- ゲームの構築 ----------------
  // seatOrder: 自分から時計回りの playerId 配列
  build(state, myId) {
    this.clearGame();
    this.myId = myId;
    this.needW = state.players.length === 2 ? 9.5 : state.players.length === 3 ? 13 : 15;
    this.resize();
    const order = state.players.map(p => p.id);
    const myIdx = Math.max(0, order.indexOf(myId));
    const rel = order.map((_, i) => order[(myIdx + i) % order.length]);
    const n = order.length;
    // 手番は時計回り（自分の左隣が次）
    const angles = n === 2 ? [0, Math.PI] : n === 3 ? [0, -Math.PI * 2 / 3, Math.PI * 2 / 3] : [0, -Math.PI / 2, Math.PI, Math.PI / 2];
    rel.forEach((pid, i) => {
      const a = angles[i];
      const p = state.players.find(x => x.id === pid);
      const color = SEAT_COLORS[order.indexOf(pid) % 4];
      const g = new THREE.Group();
      g.rotation.y = a;
      this.dynamic.add(g);
      const seat = { playerId: pid, angle: a, group: g, tiles: [], color };
      // 台座（タイルラック）
      const rack = new THREE.Mesh(new THREE.BoxGeometry(state.handSize * 0.86 + 0.4, 0.12, 0.6), flat(0x5b3a22));
      rack.position.set(0, 0.06, 5.0); rack.receiveShadow = true; rack.castShadow = true; g.add(rack);
      // ついたて
      const scr = new THREE.Group();
      const edgeM = flat(0x1c1c1c);
      const plainM = new THREE.MeshStandardMaterial({ map: screenPlainTex(), roughness: 0.8 });
      const logoM = new THREE.MeshStandardMaterial({ map: screenTex(), roughness: 0.8 });
      for (let k = -1; k <= 1; k++) {
        // 面順 +x,-x,+y,-y,+z(持ち主側),-z(中央側)
        const pan = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.78, 0.06), [edgeM, edgeM, edgeM, edgeM, plainM, k === 0 ? logoM : plainM]);
        pan.position.set(k * 1.55, 0.39, k === 0 ? 0 : 0.25);
        pan.rotation.y = -k * 0.32;
        pan.castShadow = true; scr.add(pan);
      }
      scr.position.set(0, 0, 4.15);
      g.add(scr); seat.screen = scr;
      // タイル
      const tilesG = new THREE.Group(); tilesG.position.set(0, 0.12, 5.0); g.add(tilesG);
      seat.tilesG = tilesG;
      const hand = state.hands[pid];
      const mine = pid === myId;
      hand.forEach((id, k) => {
        const t = this._makeTile(tileNum(id), tileColor(id), true);
        t.position.x = (k - (hand.length - 1) / 2) * 0.86;
        t.rotation.x = mine ? -0.18 : 0;
        if (!mine) t.position.z = 0; // 相手：表は相手側（外向き）＝こちらからは裏
        tilesG.add(t); seat.tiles.push(t);
        // 位置番号
        if (mine) {
          const num = new THREE.Sprite(new THREE.SpriteMaterial({ map: canvasTex(64, 64, (gg) => { gg.fillStyle = '#fff'; gg.font = `800 44px ${FONT}`; gg.textAlign = 'center'; gg.textBaseline = 'middle'; gg.fillText(String(k + 1), 32, 34); }), transparent: true }));
          num.scale.set(0.3, 0.3, 1); num.position.set(t.position.x, 0.12, 0.55); tilesG.add(num);
        }
      });
      if (!mine) {
        const pawn = this._makePawn(color);
        pawn.position.set(0, -0.2, 7.7);
        pawn.scale.setScalar(0.95);
        g.add(pawn);
        seat.pawn = pawn; seat.pawnBaseY = -0.2;
        const lbl = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTex(p.name, '#' + color.toString(16).padStart(6, '0')), transparent: true, depthTest: false }));
        lbl.scale.set(3.2, 0.8, 1); lbl.position.set(0, 3.25, 7.7); lbl.renderOrder = 10;
        g.add(lbl); seat.label = lbl;
        const ring = new THREE.Mesh(new THREE.TorusGeometry(1.3, 0.08, 4, 12), new THREE.MeshBasicMaterial({ color: 0xffe08a }));
        ring.rotation.x = Math.PI / 2; ring.position.set(0, 0.05, 7.7); g.add(ring); seat.ring = ring;
        seat.anchor = new THREE.Vector3(0, 3.5, 7.7);
      } else {
        const ring = new THREE.Mesh(new THREE.RingGeometry(2.6, 2.8, 8), new THREE.MeshBasicMaterial({ color: 0xffe08a, transparent: true, side: THREE.DoubleSide }));
        ring.rotation.x = -Math.PI / 2; ring.position.set(0, 0.04, 5.0); g.add(ring); this.myRing = ring;
        seat.anchor = new THREE.Vector3(0, 1.6, 4.3);
      }
      this.seats.push(seat);
    });

    // 中央タイル（3-4人戦）
    if (state.center && state.center.length) {
      const cg = new THREE.Group(); cg.position.set(0, 0.03, -2.55); this.dynamic.add(cg);
      const pad = new THREE.Mesh(new THREE.BoxGeometry(state.center.length * 0.86 + 0.5, 0.06, 1.4), flat(0x24533f));
      pad.receiveShadow = true; cg.add(pad);
      state.center.forEach((id, k) => {
        const t = this._makeTile(tileNum(id), tileColor(id), false);
        t.rotation.x = -Math.PI / 2; // 寝かせて裏向き
        t.userData.mesh.position.y = 0; // 中心で回転させる
        t.position.set((k - (state.center.length - 1) / 2) * 0.86, 0.04 + TILE_D / 2, 0);
        cg.add(t); this.centerTiles.push(t);
      });
    }
    this.built = true;
    this.fieldIds = [];
    this.deckCount = -1;
  }

  // 状態の同期（差分アニメーション）
  sync(state, myId) {
    if (!this.built) this.build(state, myId);
    this.activeId = state.phase === 'ended' ? null : state.players[state.turn]?.id;

    // 脱落・正解マーク
    for (const s of this.seats) {
      const st = state.status[s.playerId];
      if (s.pawn) s.pawn.children.slice(0, 3).forEach(m => m.material.color.setHex(st === 'lost' ? 0x666666 : s.color));
    }

    // 山札の厚み
    if (this.deckCount !== state.deck.length) {
      this.deckCount = state.deck.length;
      this.deckGroup.clear();
      const cnt = state.deck.length;
      if (cnt > 0) {
        const pile = new THREE.Mesh(new THREE.BoxGeometry(CARD_W, 0.04 * cnt + 0.02, CARD_H), [flat(0xf0f0ea), flat(0xf0f0ea), new THREE.MeshStandardMaterial({ map: cardBackTex() }), flat(0xf0f0ea), flat(0xf0f0ea), flat(0xf0f0ea)]);
        pile.position.y = (0.04 * cnt) / 2; pile.castShadow = true; pile.rotation.y = 0.06;
        this.deckGroup.add(pile);
      }
    }

    // 場のカード
    const slotPos = i => new THREE.Vector3((i % 3 - 1) * 2.5, 0.06, i < 3 ? -0.65 : 0.95);
    const newIds = state.field;
    for (const [id, m] of [...this.cardMeshes]) {
      if (!newIds.includes(id)) {
        // 捨て札へ
        this.cardMeshes.delete(id);
        m.userData.busy = true;
        this.tween(m.position, { y: 1.6 }, 0.35);
        this.tween(m.position, { x: this.discardPos.x, z: this.discardPos.z }, 0.6, 0.3);
        this.tween(m.rotation, { y: Math.random() - 0.5 }, 0.6, 0.3);
        this.tween(m.position, { y: 0.05 + (state.discard.length) * 0.012 }, 0.3, 0.9, () => { m.userData.busy = false; });
        this.discardMeshes = this.discardMeshes || [];
        this.discardMeshes.push(m);
        if (this.discardMeshes.length > 8) this.dynamic.remove(this.discardMeshes.shift());
      }
    }
    newIds.forEach((id, i) => {
      let m = this.cardMeshes.get(id);
      const target = slotPos(i);
      if (!m) {
        m = this._makeCard(id);
        this.dynamic.add(m);
        this.cardMeshes.set(id, m);
        if (this.fieldIds.length === 0) {
          m.position.copy(target); m.position.y = 0.06;
        } else {
          // 山札から配る（裏→表に返す）
          m.position.set(this.deckGroup.position.x, 0.6, this.deckGroup.position.z);
          m.rotation.z = Math.PI;
          m.userData.busy = true;
          this.tween(m.position, { x: target.x, z: target.z, y: 1.2 }, 0.55, 0.5);
          this.tween(m.rotation, { z: 0 }, 0.45, 0.75);
          this.tween(m.position, { y: 0.06 }, 0.3, 1.1, () => { m.userData.busy = false; });
        }
      } else if (!m.userData.busy) {
        this.tween(m.position, { x: target.x, z: target.z }, 0.3);
      }
    });
    this.fieldIds = [...newIds];
  }

  setCardsEnabled(on) { this.cardsEnabled = on; if (!on) this.hovered = null; }
  setSelectedCard(cardId) { for (const m of this.cardMeshes.values()) m.userData.selected = m.userData.cardId === cardId; }

  // 質問カードを質問者の方へ持ち上げる演出
  flashAsk(playerId) {
    const seat = this.seats.find(s => s.playerId === playerId);
    if (seat && seat.pawn) {
      const p = seat.pawn;
      this.tween(p.scale, { x: 1.15, y: 1.15, z: 1.15 }, 0.15, 0, () => this.tween(p.scale, { x: 0.95, y: 0.95, z: 0.95 }, 0.25));
    }
  }

  // 終了時：ついたてを倒して全員のタイルを公開
  revealAll(state) {
    for (const s of this.seats) {
      this.tween(s.screen.rotation, { x: Math.PI / 2 * 0.95 }, 0.6);
      this.tween(s.screen.position, { y: -0.05 }, 0.6);
      if (s.playerId !== this.myId) {
        s.tiles.forEach((t, k) => {
          // 自分側に表を向ける（グループ回転の逆方向へ180度）
          this.tween(t.rotation, { y: Math.PI, x: -0.2 }, 0.6, 0.2 + k * 0.12);
          this.tween(t.position, { y: 0.0 }, 0.6, 0.2 + k * 0.12);
        });
      }
    }
    this.centerTiles.forEach((t, k) => {
      this.tween(t.position, { y: 0.8 }, 0.3, 0.3 + k * 0.15);
      this.tween(t.rotation, { x: -Math.PI / 2 + Math.PI }, 0.5, 0.4 + k * 0.15);
      this.tween(t.position, { y: 0.04 + TILE_D / 2 }, 0.3, 0.9 + k * 0.15);
    });
  }
}
