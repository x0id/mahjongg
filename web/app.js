'use strict';

/* ------------------------------------------------------------------ *
 *  Mahjongg solitaire — a web port using KMahjongg's layouts & art.  *
 * ------------------------------------------------------------------ */

// Face ids, in libkmahjongg's order.
const FACE_IDS = [];
for (let i = 1; i <= 9; i++) FACE_IDS.push('CHARACTER_' + i);
for (let i = 1; i <= 9; i++) FACE_IDS.push('BAMBOO_' + i);
for (let i = 1; i <= 9; i++) FACE_IDS.push('ROD_' + i);
for (let i = 1; i <= 4; i++) FACE_IDS.push('SEASON_' + i);
for (let i = 1; i <= 4; i++) FACE_IDS.push('WIND_' + i);
for (let i = 1; i <= 3; i++) FACE_IDS.push('DRAGON_' + i);
for (let i = 1; i <= 4; i++) FACE_IDS.push('FLOWER_' + i);
const SEASONS = [27, 28, 29, 30];
const FLOWERS = [38, 39, 40, 41];
const matchClass = (f) => (f >= 27 && f <= 30 ? 100 : f >= 38 ? 101 : f);
const matches = (a, b) => matchClass(a) === matchClass(b);

// Default KMahjongg view angle (NW): TILE_1 has its sides on the left and
// bottom, so the face sits at the tile's top-right and higher levels shift
// up-right by the tileset's level offset. Tiles further left/down draw later.
const TILE_EL = 'TILE_1';
const TILE_SEL_EL = 'TILE_1_SEL';

/* ----------------------------- utilities ----------------------------- */

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function shuffleInPlace(arr, rnd) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
const store = {
  get(k, d) { try { const v = localStorage.getItem('mj.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('mj.' + k, JSON.stringify(v)); } catch { /* private mode / sandbox */ } },
};
const $ = (id) => document.getElementById(id);
const fmtTime = (s) => {
  s = Math.floor(s);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
};

/* ------------------------------- board ------------------------------- */

class Board {
  constructor(layout) {
    this.layout = layout;
    this.pos = layout.tiles;          // [x, y, z] in quarter-tile units; tiles span 2x2 cells
    this.n = this.pos.length;
    const { w, h, d } = layout;
    this.w = w; this.h = h; this.d = d;
    this.grid = new Int16Array(w * h * d).fill(-1);
    this.pos.forEach(([x, y, z], i) => { this.grid[(z * h + y) * w + x] = i; });
  }
  at(x, y, z) {
    if (x < 0 || y < 0 || z < 0 || x >= this.w || y >= this.h || z >= this.d) return -1;
    return this.grid[(z * this.h + y) * this.w + x];
  }
  isFree(i, alive) {
    const [x, y, z] = this.pos[i];
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++) {
        const j = this.at(x + dx, y + dy, z + 1);
        if (j >= 0 && alive[j]) return false;
      }
    let left = false, right = false;
    for (let dy = -1; dy <= 1; dy++) {
      const l = this.at(x - 2, y + dy, z), r = this.at(x + 2, y + dy, z);
      if (l >= 0 && alive[l]) left = true;
      if (r >= 0 && alive[r]) right = true;
    }
    return !(left && right);
  }
  // Assign faces so that the deal is guaranteed solvable: simulate removing
  // random pairs of free positions, then hand out matching pairs in that order.
  deal(indices, pairs, rnd) {
    for (let attempt = 0; attempt < 400; attempt++) {
      const alive = new Uint8Array(this.n);
      indices.forEach((i) => (alive[i] = 1));
      const order = [];
      let left = indices.length, ok = true;
      while (left > 0) {
        const free = indices.filter((i) => alive[i] && this.isFree(i, alive));
        if (free.length < 2) { ok = false; break; }
        const a = free[Math.floor(rnd() * free.length)];
        let b;
        do { b = free[Math.floor(rnd() * free.length)]; } while (b === a);
        alive[a] = alive[b] = 0;
        order.push(a, b);
        left -= 2;
      }
      if (!ok) continue;
      const ps = shuffleInPlace(pairs.slice(), rnd);
      const faces = new Map();
      for (let k = 0; k < ps.length; k++) {
        faces.set(order[2 * k], ps[k][0]);
        faces.set(order[2 * k + 1], ps[k][1]);
      }
      return faces;
    }
    return null;
  }
}

function makePairs(count, rnd) {
  const out = [];
  while (out.length < count) {
    const pool = [];
    for (let f = 0; f < FACE_IDS.length; f++) {
      if (matchClass(f) !== f) continue;
      pool.push([f, f], [f, f]);
    }
    const s = shuffleInPlace(SEASONS.slice(), rnd), fl = shuffleInPlace(FLOWERS.slice(), rnd);
    pool.push([s[0], s[1]], [s[2], s[3]], [fl[0], fl[1]], [fl[2], fl[3]]);
    shuffleInPlace(pool, rnd);
    out.push(...pool.slice(0, count - out.length));
  }
  return out;
}

/* ------------------------------- game -------------------------------- */

class Game {
  constructor(board, saved) {
    this.board = board;
    if (saved) {
      Object.assign(this, saved);
    } else {
      this.faces = null; this.history = []; this.redo = []; this.elapsed = 0; this.seed = 0;
    }
    this.alive = new Uint8Array(board.n).fill(1);
    for (const h of this.history) if (h.t === 'p') { this.alive[h.a] = 0; this.alive[h.b] = 0; }
  }
  static create(board, seed) {
    const g = new Game(board);
    g.seed = seed;
    const rnd = mulberry32(seed * 2654435761);
    const all = [...Array(board.n).keys()];
    const faces = board.deal(all, makePairs(board.n / 2, rnd), rnd);
    if (!faces) throw new Error('Could not deal this layout');
    g.faces = all.map((i) => faces.get(i));
    g.initialFaces = g.faces.slice();
    return g;
  }
  serialize() {
    const { seed, faces, initialFaces, history, redo, elapsed } = this;
    return { seed, faces, initialFaces, history, redo, elapsed };
  }
  get remaining() { let c = 0; for (const a of this.alive) c += a; return c; }
  isFree(i) { return this.alive[i] && this.board.isFree(i, this.alive); }
  freeTiles() { const r = []; for (let i = 0; i < this.board.n; i++) if (this.isFree(i)) r.push(i); return r; }
  availablePairs() {
    const free = this.freeTiles(), byClass = new Map(), pairs = [];
    for (const i of free) {
      const c = matchClass(this.faces[i]);
      if (!byClass.has(c)) byClass.set(c, []);
      byClass.get(c).push(i);
    }
    for (const list of byClass.values())
      for (let a = 0; a < list.length; a++)
        for (let b = a + 1; b < list.length; b++) pairs.push([list[a], list[b]]);
    return pairs;
  }
  remove(a, b) {
    this.alive[a] = this.alive[b] = 0;
    this.history.push({ t: 'p', a, b });
    this.redo = [];
  }
  undo() {
    const h = this.history.pop();
    if (!h) return null;
    if (h.t === 'p') { this.alive[h.a] = this.alive[h.b] = 1; }
    else if (h.t === 's') { const cur = this.faces; this.faces = h.prev; h.prev = cur; }
    this.redo.push(h);
    return h;
  }
  redoMove() {
    const h = this.redo.pop();
    if (!h) return null;
    if (h.t === 'p') { this.alive[h.a] = this.alive[h.b] = 0; }
    else if (h.t === 's') { const cur = this.faces; this.faces = h.prev; h.prev = cur; }
    this.history.push(h);
    return h;
  }
  // Re-deal the faces of the remaining tiles, solvably.
  shuffle() {
    const idx = [];
    for (let i = 0; i < this.board.n; i++) if (this.alive[i]) idx.push(i);
    if (idx.length < 2) return false;
    const rnd = mulberry32((Date.now() ^ (idx.length * 7919)) >>> 0);
    const byClass = new Map();
    for (const i of idx) {
      const c = matchClass(this.faces[i]);
      if (!byClass.has(c)) byClass.set(c, []);
      byClass.get(c).push(this.faces[i]);
    }
    const pairs = [];
    for (const list of byClass.values()) {
      shuffleInPlace(list, rnd);
      for (let k = 0; k + 1 < list.length; k += 2) pairs.push([list[k], list[k + 1]]);
    }
    const faces = this.board.deal(idx, pairs, rnd);
    if (!faces) return false;
    const prev = this.faces.slice();
    for (const [i, f] of faces) this.faces[i] = f;
    this.history.push({ t: 's', prev });
    this.redo = [];
    return true;
  }
}

/* ----------------------------- tileset ------------------------------- */

class Tileset {
  constructor(meta) { this.meta = meta; this.templates = new Map(); this.cache = null; }

  async load() {
    const text = await (await fetch(this.meta.file)).text();
    const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
    const host = $('svg-host');
    host.textContent = '';
    const svg = document.importNode(doc.documentElement, true);
    host.appendChild(svg);
    try {
      const rootInv = svg.getScreenCTM().inverse();
      const defs = [...svg.querySelectorAll('defs')].map((d) => d.cloneNode(true));
      for (const id of [TILE_EL, TILE_SEL_EL, ...FACE_IDS]) {
        const el = svg.querySelector('#' + id);
        if (!el) throw new Error(`Tileset is missing ${id}`);
        // Bounding box of the element in root user space.
        const bb = el.getBBox();
        const m = rootInv.multiply(el.getScreenCTM());
        const pts = [[bb.x, bb.y], [bb.x + bb.width, bb.y], [bb.x, bb.y + bb.height], [bb.x + bb.width, bb.y + bb.height]]
          .map(([x, y]) => [m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f]);
        const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
        const vb = [Math.min(...xs), Math.min(...ys), Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)];

        // Standalone SVG: root attrs + defs + the ancestor chain (for transforms) + element.
        const root = svg.cloneNode(false);
        ['width', 'height', 'viewBox', 'x', 'y', 'style'].forEach((a) => root.removeAttribute(a));
        root.setAttribute('viewBox', vb.join(' '));
        root.setAttribute('preserveAspectRatio', 'none');
        defs.forEach((d) => root.appendChild(d.cloneNode(true)));
        let parent = root;
        const chain = [];
        for (let p = el.parentNode; p && p !== svg; p = p.parentNode) chain.unshift(p);
        for (const p of chain) {
          if (p.nodeName === 'defs') continue;
          const c = p.cloneNode(false);
          c.removeAttribute('id');
          parent.appendChild(c);
          parent = c;
        }
        parent.appendChild(el.cloneNode(true));
        this.addReferences(root, svg);
        this.templates.set(id, root);
      }
    } finally {
      host.textContent = '';
    }
  }

  // Copy in every element referenced via <use href="#…"> or url(#…) that lives
  // outside <defs> in the source document (tilesets share glyphs this way).
  addReferences(root, source) {
    const XLINK = 'http://www.w3.org/1999/xlink';
    const extra = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
    root.insertBefore(extra, root.firstChild);
    const has = new Set([...root.querySelectorAll('[id]')].map((e) => e.id));
    const refsOf = (node) => {
      const ids = [];
      for (const e of [node, ...node.querySelectorAll('*')]) {
        const href = e.getAttributeNS(XLINK, 'href') || e.getAttribute('href');
        if (href && href[0] === '#') ids.push(href.slice(1));
        for (const a of e.attributes) for (const m of a.value.matchAll(/url\(\s*['"]?#([^'")\s]+)/g)) ids.push(m[1]);
      }
      return ids;
    };
    const queue = refsOf(root);
    while (queue.length) {
      const ref = queue.pop();
      if (has.has(ref)) continue;
      const src = source.querySelector(`[id="${CSS.escape(ref)}"]`);
      if (!src) continue;
      const copy = src.cloneNode(true);
      extra.appendChild(copy);
      for (const e of [copy, ...copy.querySelectorAll('[id]')]) if (e.id) has.add(e.id);
      queue.push(...refsOf(copy));
    }
  }

  // Rasterize every element at the given device-pixel sizes (cached per size).
  async rasterize(tileW, tileH, faceW, faceH) {
    const key = `${tileW}x${tileH}/${faceW}x${faceH}`;
    if (this.cache && this.cache.key === key) return this.cache;
    const ser = new XMLSerializer();
    const render = async (id, w, h) => {
      const root = this.templates.get(id);
      root.setAttribute('width', w);
      root.setAttribute('height', h);
      const url = URL.createObjectURL(new Blob([ser.serializeToString(root)], { type: 'image/svg+xml' }));
      try {
        const img = new Image();
        img.src = url;
        await img.decode();
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        c.getContext('2d').drawImage(img, 0, 0, w, h);
        return c;
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    const [tile, sel, ...faces] = await Promise.all([
      render(TILE_EL, tileW, tileH),
      render(TILE_SEL_EL, tileW, tileH),
      ...FACE_IDS.map((id) => render(id, faceW, faceH)),
    ]);
    this.cache = { key, tile, sel, faces };
    return this.cache;
  }
}

/* ------------------------------- app --------------------------------- */

const App = {
  index: null, layouts: null, board: null, game: null, tileset: null, art: null,
  settings: { layout: 'default', tileset: 'default', background: 'default', dim: false },
  selected: -1, hint: null, hintCycle: 0, fading: [], geom: null, renderToken: 0,
  timer: null, lastTick: 0, finished: false,

  async init() {
    Object.assign(this.settings, store.get('settings', {}));
    const [index, layouts] = await Promise.all([
      fetch('data/index.json').then((r) => r.json()),
      fetch('data/layouts.json').then((r) => r.json()),
    ]);
    this.index = index; this.layouts = layouts;
    if (!layouts[this.settings.layout]) this.settings.layout = 'default';
    if (!index.tilesets.some((t) => t.id === this.settings.tileset)) this.settings.tileset = 'default';
    if (!index.backgrounds.some((t) => t.id === this.settings.background)) this.settings.background = 'default';

    this.canvas = $('board');
    this.ctx = this.canvas.getContext('2d');
    this.bindUI();
    this.applyBackground();
    await this.loadTileset();

    const saved = store.get('game', null);
    if (saved && saved.layout === this.settings.layout && this.layouts[saved.layout]) {
      this.board = new Board(this.layouts[saved.layout]);
      this.game = new Game(this.board, saved.state);
      this.afterGameLoaded();
    } else {
      this.newGame();
    }
    new ResizeObserver(() => this.layoutAndDraw()).observe($('board-wrap'));
    window.addEventListener('resize', () => this.layoutAndDraw());
    this.startTimer();
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    }
  },

  /* ---------- game lifecycle ---------- */

  newGame(seed) {
    seed = seed || 1 + Math.floor(Math.random() * 999999);
    this.board = new Board(this.layouts[this.settings.layout]);
    try {
      this.game = Game.create(this.board, seed);
    } catch (e) {
      this.toast(e.message);
      return;
    }
    this.afterGameLoaded();
    this.save();
  },
  restart() {
    const g = this.game;
    g.faces = g.initialFaces.slice();
    g.history = []; g.redo = []; g.elapsed = 0;
    g.alive.fill(1);
    this.afterGameLoaded();
    this.save();
  },
  afterGameLoaded() {
    this.selected = -1; this.hint = null; this.fading = []; this.finished = this.game.remaining === 0;
    this.drawOrder = [...Array(this.board.n).keys()].sort((a, b) => {
      const [ax, ay, az] = this.board.pos[a], [bx, by, bz] = this.board.pos[b];
      return az - bz || (ay - ax) - (by - bx) || ay - by;
    });
    $('layout-name').textContent = this.board.layout.name;
    $('game-no').textContent = `Game #${this.game.seed}`;
    $('overlay').hidden = true;
    this.layoutAndDraw(true);
    this.checkState();
  },
  save() {
    store.set('game', { layout: this.settings.layout, state: this.game.serialize() });
  },

  /* ---------- timer ---------- */

  startTimer() {
    this.lastTick = performance.now();
    clearInterval(this.timer);
    this.timer = setInterval(() => this.tick(), 500);
    document.addEventListener('visibilitychange', () => { this.lastTick = performance.now(); if (document.hidden) this.save(); });
  },
  tick() {
    const now = performance.now();
    const dt = (now - this.lastTick) / 1000;
    this.lastTick = now;
    if (this.game && !this.finished && !document.hidden && $('overlay').hidden && !$('settings').open && this.game.history.length) {
      this.game.elapsed += dt;
    }
    if (this.game) $('st-time').textContent = fmtTime(this.game.elapsed);
  },

  /* ---------- assets ---------- */

  async loadTileset() {
    const meta = this.index.tilesets.find((t) => t.id === this.settings.tileset);
    $('loading').hidden = false;
    const ts = new Tileset(meta);
    try {
      await ts.load();
      this.tileset = ts;
      this.art = null;
    } catch (e) {
      console.error(e);
      this.toast('Could not load tileset: ' + e.message);
    }
    $('loading').hidden = true;
  },
  applyBackground() {
    const bg = this.index.backgrounds.find((b) => b.id === this.settings.background);
    const el = $('board-wrap');
    if (!bg || !bg.file) {
      el.style.backgroundImage = 'none';
      el.style.backgroundColor = (bg && bg.color) || '#2e5a3a';
      return;
    }
    el.style.backgroundColor = '#2e5a3a';
    el.style.backgroundImage = `url("${bg.file}")`;
    if (bg.tiled) {
      el.style.backgroundRepeat = 'repeat';
      el.style.backgroundSize = bg.tw ? `${bg.tw * 2}px ${bg.th * 2}px` : 'auto';
      el.style.backgroundPosition = '0 0';
    } else {
      el.style.backgroundRepeat = 'no-repeat';
      el.style.backgroundSize = 'cover';
      el.style.backgroundPosition = 'center';
    }
  },

  /* ---------- geometry & drawing ---------- */

  async layoutAndDraw(force) {
    if (!this.board || !this.tileset) return;
    const wrap = $('board-wrap');
    const cssW = wrap.clientWidth, cssH = wrap.clientHeight;
    if (!cssW || !cssH) return;
    const dpr = window.devicePixelRatio || 1;
    const m = this.tileset.meta;

    // Board extent in tileset units (all positions, so it doesn't jump as tiles go).
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const [x, y, z] of this.board.pos) {
      const px = (x * m.fw) / 2 + z * m.lvx, py = (y * m.fh) / 2 - z * m.lvy;
      minX = Math.min(minX, px); minY = Math.min(minY, py);
      maxX = Math.max(maxX, px + m.w); maxY = Math.max(maxY, py + m.h);
    }
    const pad = Math.max(8, Math.min(cssW, cssH) * 0.025);
    const s = Math.min((cssW - 2 * pad) / (maxX - minX), (cssH - 2 * pad) / (maxY - minY)) * dpr;

    const tileW = Math.max(1, Math.round(m.w * s)), tileH = Math.max(1, Math.round(m.h * s));
    const faceW = Math.max(1, Math.round(m.fw * s)), faceH = Math.max(1, Math.round(m.fh * s));
    const ox = (cssW * dpr - (maxX - minX) * s) / 2 - minX * s;
    const oy = (cssH * dpr - (maxY - minY) * s) / 2 - minY * s;
    const rects = this.board.pos.map(([x, y, z]) => ({
      x: Math.round(ox + ((x * m.fw) / 2 + z * m.lvx) * s),
      y: Math.round(oy + ((y * m.fh) / 2 - z * m.lvy) * s),
    }));
    this.geom = { dpr, tileW, tileH, faceW, faceH, faceDX: tileW - faceW, rects };

    if (this.canvas.width !== Math.round(cssW * dpr) || this.canvas.height !== Math.round(cssH * dpr)) {
      this.canvas.width = Math.round(cssW * dpr);
      this.canvas.height = Math.round(cssH * dpr);
    }
    const token = ++this.renderToken;
    const art = await this.tileset.rasterize(tileW, tileH, faceW, faceH);
    if (token !== this.renderToken) return;
    this.art = art;
    $('loading').hidden = true;
    this.draw();
  },

  draw() {
    const { ctx, game, geom, art } = this;
    if (!geom || !art || !game) return;
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    const now = performance.now();
    const fadeAlpha = new Map();
    this.fading = this.fading.filter((f) => now - f.t0 < 220);
    for (const f of this.fading) fadeAlpha.set(f.i, 1 - (now - f.t0) / 220);
    const hint = this.hint ? new Set(this.hint) : null;

    for (const i of this.drawOrder) {
      const visible = game.alive[i] || fadeAlpha.has(i);
      if (!visible) continue;
      const r = geom.rects[i];
      ctx.globalAlpha = game.alive[i] ? 1 : fadeAlpha.get(i);
      const sel = i === this.selected || (hint && hint.has(i)) || !game.alive[i];
      ctx.drawImage(sel ? art.sel : art.tile, r.x, r.y);
      ctx.drawImage(art.faces[game.faces[i]], r.x + geom.faceDX, r.y);
      if (this.settings.dim && game.alive[i] && !game.isFree(i)) {
        ctx.fillStyle = 'rgba(20, 30, 25, 0.38)';
        ctx.fillRect(r.x + geom.faceDX, r.y, geom.faceW, geom.faceH);
      }
    }
    ctx.globalAlpha = 1;
    if (this.fading.length) requestAnimationFrame(() => this.draw());
  },

  tileAt(clientX, clientY) {
    if (!this.geom) return -1;
    const rect = this.canvas.getBoundingClientRect();
    const x = (clientX - rect.left) * this.geom.dpr, y = (clientY - rect.top) * this.geom.dpr;
    const { tileW, tileH, rects } = this.geom;
    for (let k = this.drawOrder.length - 1; k >= 0; k--) {
      const i = this.drawOrder[k];
      if (!this.game.alive[i]) continue;
      const r = rects[i];
      if (x >= r.x && x < r.x + tileW && y >= r.y && y < r.y + tileH) return i;
    }
    return -1;
  },

  /* ---------- interaction ---------- */

  onTap(i) {
    if (this.finished || !$('overlay').hidden) return;
    this.hint = null;
    const g = this.game;
    if (i < 0) { this.selected = -1; this.draw(); return; }
    if (!g.isFree(i)) { this.toast('That tile is blocked', 900); return; }
    if (this.selected === i) { this.selected = -1; }
    else if (this.selected >= 0 && matches(g.faces[this.selected], g.faces[i])) {
      const a = this.selected;
      g.remove(a, i);
      const t0 = performance.now();
      this.fading.push({ i: a, t0 }, { i, t0 });
      this.selected = -1;
      this.save();
      this.checkState();
    } else {
      this.selected = i;
    }
    this.draw();
    this.updateStats();
  },

  undo() {
    if (!this.game.undo()) return;
    this.selected = -1; this.hint = null; this.fading = []; this.finished = false;
    $('overlay').hidden = true;
    this.save(); this.draw(); this.checkState();
  },
  redo() {
    if (!this.game.redoMove()) return;
    this.selected = -1; this.hint = null; this.fading = [];
    this.save(); this.draw(); this.checkState();
  },
  showHint() {
    const pairs = this.game.availablePairs();
    if (!pairs.length) { this.toast('No moves left'); return; }
    this.hint = pairs[this.hintCycle++ % pairs.length];
    this.selected = -1;
    this.draw();
    clearTimeout(this.hintTimer);
    this.hintTimer = setTimeout(() => { this.hint = null; this.draw(); }, 1600);
  },
  shuffle() {
    if (this.game.remaining < 2) return;
    if (!this.game.shuffle()) { this.toast('Could not shuffle'); return; }
    this.selected = -1; this.hint = null;
    $('overlay').hidden = true;
    this.save(); this.draw(); this.checkState();
    this.toast('Shuffled');
  },

  checkState() {
    this.updateStats();
    const g = this.game;
    if (g.remaining === 0) {
      this.finished = true;
      const bestKey = 'best.' + this.settings.layout;
      const best = store.get(bestKey, null);
      const isBest = best == null || g.elapsed < best;
      if (isBest) store.set(bestKey, g.elapsed);
      this.showOverlay('You won!',
        `Cleared ${this.board.layout.name} in ${fmtTime(g.elapsed)}` + (isBest ? ' — a new best time.' : ` (best ${fmtTime(best)}).`),
        [['New game', () => this.newGame(), true]]);
    } else if (!g.availablePairs().length) {
      this.showOverlay('No more moves', `${g.remaining} tiles left.`,
        [['Undo', () => this.undo()], ['Shuffle', () => this.shuffle(), true], ['New game', () => this.newGame()]]);
    }
  },
  updateStats() {
    const g = this.game;
    $('st-tiles').textContent = g.remaining;
    $('st-moves').textContent = g.availablePairs().length;
    $('st-time').textContent = fmtTime(g.elapsed);
    $('btn-undo').disabled = !g.history.length;
    $('btn-redo').disabled = !g.redo.length;
  },
  showOverlay(title, text, actions) {
    $('ov-title').textContent = title;
    $('ov-text').textContent = text;
    const box = $('ov-actions');
    box.textContent = '';
    for (const [label, fn, primary] of actions) {
      const b = document.createElement('button');
      b.textContent = label;
      if (primary) b.className = 'primary';
      b.onclick = () => { $('overlay').hidden = true; fn(); };
      box.appendChild(b);
    }
    $('overlay').hidden = false;
  },
  toast(msg, ms = 1500) {
    const t = $('toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => (t.hidden = true), ms);
  },

  bindUI() {
    this.canvas.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      this.onTap(this.tileAt(e.clientX, e.clientY));
    });
    $('btn-undo').onclick = () => this.undo();
    $('btn-redo').onclick = () => this.redo();
    $('btn-hint').onclick = () => this.showHint();
    $('btn-shuffle').onclick = () => this.shuffle();
    $('btn-new').onclick = () => this.newGame();
    $('btn-menu').onclick = () => this.openSettings();

    const fill = (sel, items, label) => {
      sel.textContent = '';
      for (const it of items) {
        const o = document.createElement('option');
        o.value = it.id; o.textContent = label(it);
        sel.appendChild(o);
      }
    };
    fill($('sel-layout'), this.index.layouts, (l) => `${l.name} (${l.count})`);
    fill($('sel-tileset'), this.index.tilesets, (t) => t.name);
    fill($('sel-background'), this.index.backgrounds, (b) => b.name);

    $('sel-layout').onchange = (e) => {
      this.settings.layout = e.target.value;
      store.set('settings', this.settings);
      this.newGame();
    };
    $('sel-tileset').onchange = async (e) => {
      this.settings.tileset = e.target.value;
      store.set('settings', this.settings);
      await this.loadTileset();
      this.layoutAndDraw(true);
    };
    $('sel-background').onchange = (e) => {
      this.settings.background = e.target.value;
      store.set('settings', this.settings);
      this.applyBackground();
    };
    $('chk-dim').onchange = (e) => {
      this.settings.dim = e.target.checked;
      store.set('settings', this.settings);
      this.draw();
    };
    $('btn-play-no').onclick = () => {
      const n = parseInt($('inp-game').value, 10);
      if (n > 0) { $('settings').close(); this.newGame(n); }
    };
    $('btn-restart').onclick = () => { $('settings').close(); this.restart(); };

    document.addEventListener('keydown', (e) => {
      if ($('settings').open) return;
      const k = e.key.toLowerCase();
      if ((e.metaKey || e.ctrlKey) && k === 'z') { e.preventDefault(); e.shiftKey ? this.redo() : this.undo(); }
      else if (e.metaKey || e.ctrlKey || e.altKey) return;
      else if (k === 'h') this.showHint();
      else if (k === 's') this.shuffle();
      else if (k === 'n') this.newGame();
      else if (k === 'escape') { this.selected = -1; this.draw(); }
    });
  },
  openSettings() {
    $('sel-layout').value = this.settings.layout;
    $('sel-tileset').value = this.settings.tileset;
    $('sel-background').value = this.settings.background;
    $('chk-dim').checked = this.settings.dim;
    $('inp-game').value = this.game ? this.game.seed : '';
    $('settings').showModal();
  },
};

App.init().catch((e) => {
  console.error(e);
  $('loading').textContent = 'Failed to start: ' + e.message;
});
