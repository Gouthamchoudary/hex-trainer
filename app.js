'use strict';
{
const E = hexEngine(), $ = s => document.querySelector(s), COL = ['', 'Red', 'Blue'];
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const BOTS = [['Beginner', 'Sees one step ahead and slips often'], ['Casual', 'Knows bridges, still makes mistakes'], ['Club', 'Solid. Punishes loose blocks'], ['Expert', 'Proves wins by force. Thinks 2 to 3 seconds'], ['Master', 'Full strength. Thinks up to 7 seconds']];

// ---------- engine workers ----------
function workerMain() {
  const E = hexEngine(); let chain = Promise.resolve(); const dead = new Set();
  const run = {
    bot: a => E.botMove(a.N, a.board, a.me, a.level, a.last),
    explain: a => E.explain(a.N, a.board, a.me, a.m, a.last, a.ms),
    proven: a => E.status(E.geom(a.N), Int8Array.from(a.board), a.me, a.ms).proven,
    analyze: (a, id) => E.analyze(a, () => new Promise(r => setTimeout(() => r(dead.has(id)), 0)))
  };
  self.onmessage = e => {
    const { id, fn, a, cancel } = e.data; if (cancel) { dead.add(cancel); return; }
    chain = chain.then(async () => {
      if (dead.has(id)) { dead.delete(id); return postMessage({ id, r: null }); }
      try { postMessage({ id, r: await run[fn](a, id) }); } catch (x) { postMessage({ id, r: null, err: String(x) }); }
      dead.delete(id);
    });
  };
}
function Engine() {
  let w = null, n = 0; const wait = new Map();
  try {
    w = new Worker(URL.createObjectURL(new Blob([hexEngine.toString() + ';(' + workerMain.toString() + ')()'], { type: 'text/javascript' })));
    w.onmessage = e => { const f = wait.get(e.data.id); wait.delete(e.data.id); if (e.data.err) console.error(e.data.err); f && f(e.data.r); };
  } catch (x) { w = null; }
  const local = { bot: a => E.botMove(a.N, a.board, a.me, a.level, a.last), explain: a => E.explain(a.N, a.board, a.me, a.m, a.last, a.ms), proven: a => E.status(E.geom(a.N), Int8Array.from(a.board), a.me, a.ms).proven, analyze: a => E.analyze(a, () => new Promise(r => setTimeout(() => r(false), 0))) };
  return {
    call(fn, a) {
      const id = ++n;
      const p = w ? new Promise(r => { wait.set(id, r); w.postMessage({ id, fn, a }); }) : new Promise(r => setTimeout(async () => r(await local[fn](a)), 20));
      p.cancel = () => w && w.postMessage({ cancel: id }); return p;
    }
  };
}
const botW = Engine(), coachW = Engine();

// ---------- saved data: this browser, plus the artifact's private store so phone and laptop match ----------
const fresh = () => ({ set: { level: 1, color: 1, swap: false, coach: 'all', confirm: matchMedia('(pointer:coarse)').matches, layout: 'auto', coords: true }, games: [], lessons: {}, puz: {}, mis: [], game: null });
let S = fresh();
try { const x = JSON.parse(localStorage.getItem('hex-trainer') || 'null'); if (x) S = Object.assign(fresh(), x, { set: Object.assign(fresh().set, x.set) }); } catch (e) {}
let cloud = null, saveT = 0, syncNote = 'Saved in this browser';
const shared = () => ({ games: S.games, lessons: S.lessons, puz: S.puz, mis: S.mis });
function merge(d) {
  if (!d) return;
  const by = (a, b, k) => { const m = new Map(); for (const x of [...(a || []), ...(b || [])]) { const o = m.get(x[k]); if (!o || (x.t2 || 0) >= (o.t2 || 0)) m.set(x[k], x); } return [...m.values()].sort((p, q) => p.t - q.t); };
  S.games = by(S.games, d.games, 't').slice(-200); S.mis = by(S.mis, d.mis, 't').slice(-60);
  for (const k in d.lessons || {}) S.lessons[k] = Math.max(S.lessons[k] || 0, d.lessons[k]);
  for (const k in d.puz || {}) if (!S.puz[k] || S.puz[k].t < d.puz[k].t) S.puz[k] = d.puz[k];
}
function save() {
  try { localStorage.setItem('hex-trainer', JSON.stringify(S)); } catch (e) {}
  if (cloud) { clearTimeout(saveT); saveT = setTimeout(pushCloud, 1500); }
}
// key order can differ in what the store returns, so compare in sorted form
const canon = v => JSON.stringify(v, (k, x) => x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort((a, b) => a[0] < b[0] ? -1 : 1)) : x);
let pushing = false, sent = '';
async function pushCloud() {
  if (pushing) { saveT = setTimeout(pushCloud, 1500); return; }
  const j = canon(shared()); if (j === sent) return; pushing = true;
  try { await cloud.set(JSON.parse(j)); sent = j; syncNote = 'Synced across your devices'; } catch (e) { syncNote = 'Couldn\'t sync just now. Saved in this browser'; }
  pushing = false;
}
(async () => {
  try {
    if (!window.claude || !claude.use) return;
    const [db, user] = await Promise.all([claude.use('db'), claude.use('user')]); if (!db || !user) return;
    const id = await user.id(); if (!id) return;
    const ref = db.doc('data/users/' + id + '/progress');
    ref.onSnapshot(s => {
      if (s.metadata && s.metadata.fromCache) return;
      if (s.exists) merge(JSON.parse(JSON.stringify(s.data())));
      if (!cloud) { cloud = ref; syncNote = 'Synced across your devices'; }
      sent = s.exists ? canon(s.data()) : ''; save();
      if (route === 'progress' || route === 'learn') show();
    }, () => {});
  } catch (e) {}
})();

// ---------- board drawing ----------
const D6 = [[-1, 0], [-1, 1], [0, 1], [1, 0], [1, -1], [0, -1]];
const XY = { flat: (r, c) => [c + r / 2, r * .8660], upright: (r, c) => [(r - c) / 2, (r + c) * .8660] };
let uid = 0;
/* o: N, b, last, lay, coords, open, ghost{m,c}, hi[], t1[], t2[], dead[], cand[{m,p}], sel, line[{m,c}], path[{cells,c}], win[] */
function draw(el, o) {
  const N = o.N, f = XY[o.lay || 'flat'], S2 = N * N, id = 'g' + ++uid, R = .5774, cls = {};
  const put = (L, k) => (L || []).forEach(i => cls[i] = (cls[i] || '') + ' ' + k); put(o.dead, 'dead'); put(o.t1, 't1'); put(o.t2, 't2'); put(o.hi, 'hi');
  const hex = (x, y, s) => 'M' + [0, 1, 2, 3, 4, 5].map(k => { const a = Math.PI / 6 + k * Math.PI / 3; return (x + s * R * Math.cos(a)).toFixed(3) + ' ' + (y + s * R * Math.sin(a)).toFixed(3); }).join('L') + 'Z';
  let edges = '', cs = '', st = '', tx = '', x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  const small = N > 7 ? .34 : .3;
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
    const i = r * N + c, [x, y] = f(r, c);
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    D6.forEach(([a, b]) => {
      const p = r + a, q = c + b, red = p < 0 || p >= N; if (!red && q >= 0 && q < N) return;
      const [u, v] = f(p, q), t = Math.atan2(v - y, u - x), P = s => [(x + 1.32 * R * Math.cos(t + s)).toFixed(3), (y + 1.32 * R * Math.sin(t + s)).toFixed(3)];
      edges += `<path d="M${P(-.52)}L${P(.52)}" stroke="var(--${red ? 'red' : 'blue'})"/>`;
    });
    cs += `<path class="c${cls[i] || ''}" d="${hex(x, y, 1)}" data-i="${i}"/>`;
    const v = o.b[i];
    if (v) {
      const k = v === 1 ? 'red' : 'blue';
      st += `<g pointer-events="none"><ellipse cx="${x + .05}" cy="${y + .08}" rx=".41" ry=".4" fill="#0004"/><circle cx="${x}" cy="${y}" r=".41" fill="var(--${k})"/><path d="M${x - .27} ${y - .1}A.29 .29 0 0 1 ${x + .02} ${y - .29}" fill="none" stroke="#fff9" stroke-width=".075" stroke-linecap="round"/>` + (o.last === i ? `<circle cx="${x}" cy="${y}" r=".14" fill="#fff"/>` : '') + '</g>';
    }
  }
  const at = i => f(i / N | 0, i % N);
  (o.path || []).forEach(p => p.cells.forEach(i => { if (!o.b[i]) { const [x, y] = at(i); st += `<circle cx="${x}" cy="${y}" r=".2" fill="none" stroke="var(--${p.c === 1 ? 'red' : 'blue'})" stroke-width=".09" pointer-events="none"/>`; } }));
  (o.cand || []).forEach((q, k) => { if (o.b[q.m]) return; const [x, y] = at(q.m); st += `<g pointer-events="none"><path d="${hex(x, y, .9)}" fill="var(--good)" opacity="${k === (o.sel || 0) ? 1 : .22}"/><text x="${x}" y="${y + .13}" text-anchor="middle" font-size=".38" font-weight="700" fill="${k === (o.sel || 0) ? 'var(--panel)' : 'var(--ink)'}">${Math.round(q.p * 100)}</text></g>`; });
  (o.line || []).forEach((q, k) => { if (o.b[q.m] || !k) return; const [x, y] = at(q.m); st += `<g pointer-events="none"><circle cx="${x}" cy="${y}" r=".34" fill="var(--panel)" stroke="var(--${q.c === 1 ? 'red' : 'blue'})" stroke-width=".07"/><text x="${x}" y="${y + .13}" text-anchor="middle" font-size=".36" font-weight="700" fill="var(--ink)">${k + 1}</text></g>`; });
  (o.win || []).forEach(i => { const [x, y] = at(i); st += `<circle cx="${x}" cy="${y}" r=".2" fill="none" stroke="#fff" stroke-width=".09" pointer-events="none"/>`; });
  if (o.ghost) { const [x, y] = at(o.ghost.m), k = o.ghost.c === 1 ? 'red' : 'blue'; st += `<g pointer-events="none"><circle cx="${x}" cy="${y}" r=".41" fill="var(--${k})" opacity=".5"/><circle cx="${x}" cy="${y}" r=".47" fill="none" stroke="var(--ink)" stroke-width=".08" stroke-dasharray=".16 .1"/></g>`; }
  if (o.coords !== false) for (let k = 0; k < N; k++) {
    const A = f(-1, k), B = f(k, -1), a0 = f(0, k), b0 = f(k, 0), off = o.lay === 'upright' && k > 8 ? .3 : .16;
    tx += `<text x="${A[0] * (1 + off) - a0[0] * off}" y="${A[1] * (1 + off) - a0[1] * off + .12}">${String.fromCharCode(97 + k)}</text><text x="${B[0] * (1 + off) - b0[0] * off}" y="${B[1] * (1 + off) - b0[1] * off + .12}">${k + 1}</text>`;
  }
  const corners = [f(0, 0), f(0, N - 1), f(N - 1, N - 1), f(N - 1, 0)], m = o.coords !== false ? 1.32 : .85;
  const vb = [x0 - m, y0 - m, x1 - x0 + 2 * m - (o.lay === 'upright' ? .3 : .45), y1 - y0 + 2 * m - .3];
  el.innerHTML = `<svg viewBox="${vb.map(v => v.toFixed(2)).join(' ')}" class="${o.open ? 'open' : ''}" role="img" aria-label="Hex board, ${N} by ${N}"><path d="M${corners.map(p => p.join(' ')).join('L')}Z" fill="var(--tray)" stroke="var(--tray)" stroke-width="1.72" stroke-linejoin="round"/><g stroke-width=".2" stroke-linecap="round" fill="none">${edges}</g>${cs}${st}<g font-size="${small}" font-weight="600" text-anchor="middle" fill="var(--ink)">${tx}</g></svg>`;
  return el.firstChild;
}
const hit = (el, fn) => el.addEventListener('click', e => { const i = e.target.dataset && e.target.dataset.i; if (i != null) fn(+i); });

// text tokens from the engine's explanations
let layNow = 'flat';
function words(t, mover, you) {
  const op = 3 - mover, edge = (c, e) => 'the ' + (layNow === 'flat' ? (c === 1 ? ['top', 'bottom'] : ['left', 'right']) : (c === 1 ? ['upper-left', 'lower-right'] : ['upper-right', 'lower-left']))[e] + ' edge';
  const my = mover === you ? 'your' : COL[mover] + '\'s', cap = s => s[0].toUpperCase() + s.slice(1);
  return esc(t).replace(/\{my\}/g, esc(my)).replace(/\{My\}/g, esc(cap(my))).replace(/\{[oO]p\}/g, COL[op]).replace(/\{E(\d)\}/g, (_, e) => edge(mover, +e)).replace(/@([a-k]\d+)/g, '<b>$1</b>');
}
const pct = p => p >= .995 ? 'Wins' : p <= .005 ? 'Loses' : Math.round(p * 100) + '%';
const nm = i => E.name(i, 11);

// ---------- game ----------
let G = null, view = null, mark = {}, layers = {}, ghost = -1, panel = null, busy = '';
function newGame(o, moves) {
  if (G) G.gone = true;
  G = { N: 11, moves: moves || [], human: o.human, level: o.level, swapOn: o.swap, swapped: !!o.swapped, res: o.res || null, hints: o.hints || 0, an: [], anP: [], ex: {}, alt: {}, t: o.t || Date.now(), logged: o.logged || {}, rev: false };
  view = null; mark = {}; ghost = -1; panel = null; busy = ''; layers = {}; persist(); step();
}
function persist() { S.game = { moves: G.moves, human: G.human, level: G.level, swap: G.swapOn, swapped: G.swapped, res: G.res, hints: G.hints, t: G.t, logged: G.logged }; save(); }
const board = k => { const b = new Array(121).fill(0); for (let i = 0; i < k; i++) b[G.moves[i]] = i % 2 ? 2 : 1; return b; };
const colorAt = k => k % 2 ? 2 : 1, now = () => view == null ? G.moves.length : view;
const mine = c => G.human === 0 || G.human === c;

function ensure(k, ms) { // analysis of the position after k moves
  if (G.anP[k]) return G.anP[k];
  const g = G, p = coachW.call('analyze', { N: 11, board: board(k), me: colorAt(k), last: k ? G.moves[k - 1] : -1, ms });
  g.anP[k] = p.then(r => { if (g.anP[k] && r) g.an[k] = r; return r; }); g.anP[k].cancel = p.cancel; return g.anP[k];
}
async function reasons(k, m) { // why move m in position k
  const key = k + ':' + m; if (G.ex[key]) return G.ex[key];
  const g = G, r = await coachW.call('explain', { N: 11, board: board(k), me: colorAt(k), m, last: k ? G.moves[k - 1] : -1, ms: 500 });
  if (r) g.ex[key] = r; return r;
}
function verdict(i) { // move i judged by the positions before and after it
  const a = G.an[i], z = G.an[i + 1]; if (!a) return null;
  let after, won = G.res && G.res.path && i === G.moves.length - 1;
  if (won) after = 1; else if (!z) return null; else after = 1 - z.p;
  const best = a.list[0], same = best && best.m === G.moves[i], ref = a.p === 1 || a.p === 0 || G.alt[i] == null ? a.p : G.alt[i]; let loss = same ? 0 : Math.max(0, ref - after);
  if (a.p === 1 && after > .9 && after < 1 && !same) loss = Math.min(loss, .05);
  const c = same || loss <= .025 ? 'best' : loss <= .07 ? 'good' : loss <= .14 ? 'loose' : loss <= .28 ? 'mistake' : 'blunder';
  return { c, loss, before: Math.max(ref, same ? after : 0), after: same ? Math.max(after, a.p) : after, best, i, m: G.moves[i] };
}
const VT = { best: 'Best move', good: 'Good move', loose: 'A little loose', mistake: 'Mistake', blunder: 'Blunder' };

async function step() { // move the game on from its current state
  render(); const g = G, n = G.moves.length; if (G.res) return;
  const c = colorAt(n);
  if (mine(c)) { ensure(n, 1700).then(() => { if (g === G && G.moves.length === n) render(); }); return; }
  busy = COL[c] + ' is thinking'; render(); const t = Date.now();
  if (n === 1 && G.swapOn && !G.swapped && wantsSwap(G.moves[0])) {
    await new Promise(r => setTimeout(r, 700)); if (g !== G || G.moves.length !== n) return;
    G.swapped = true; G.human = 3 - G.human; busy = '';
    panel = { h: 'The bot swapped', html: `<p>${nm(G.moves[0])} is a strong opening, so the bot took it. You are now <b>${COL[G.human]}</b> and it's your move. To avoid this, open with something more balanced, such as a3 or c2.</p>` };
    persist(); return step();
  }
  let r;
  if (n === 0 && G.swapOn) r = { m: ['a3', 'a4', 'a10', 'c2', 'c10', 'a11'].map(s => (+s.slice(1) - 1) * 11 + s.charCodeAt(0) - 97)[Math.random() * 6 | 0] };
  else r = await botW.call('bot', { N: 11, board: board(n), me: c, level: G.level, last: n ? G.moves[n - 1] : -1 });
  const wait = 450 - (Date.now() - t); if (wait > 0) await new Promise(q => setTimeout(q, wait));
  if (g !== G || G.moves.length !== n || G.res) return;
  busy = ''; if (r) { place(r.m); }
}
function wantsSwap(m) { const r = m / 11 | 0, c = m % 11, bal = [22, 33, 44, 55, 66, 77, 99, 110, 13, 101].flatMap(i => [i, 120 - i]);
  if (bal.includes(m)) return Math.random() < .5; if ((r === 0 && c < 10) || (r === 10 && c > 0)) return false; if (m === 88 || m === 32 || m === 11 || m === 109) return false; return r > 0 && r < 10 && !(r === 1 && c < 2) && !(r === 9 && c > 8); }
function place(m) {
  const i = G.moves.length, c = colorAt(i), human = mine(c); if (G.res) return;
  if (!G.anP[i] && human) ensure(i, 900);
  G.moves.push(m); view = null; mark = {}; ghost = -1; hintN = 0; if (human) panel = null;
  const p = E.winPath(E.geom(11), board(i + 1), c); if (p) finish({ win: c, path: p });
  persist();
  if (human && S.set.coach !== 'off' && !G.res) judge(i);
  step();
}
async function judge(i) {
  const g = G, only = S.set.coach === 'mistakes'; if (!only) panel = { h: 'Checking ' + nm(G.moves[i]), html: '<p class="muted">Comparing it with the best move.</p>', wait: true }, render();
  const v = await fullVerdict(i, 900); if (g !== G || !v || G.moves[i] !== v.m || G.moves.length > i + 2) return;
  note(v);
  if (only && !['mistake', 'blunder'].includes(v.c)) { if (panel && panel.wait) panel = null; return render(); }
  if (view != null || (panel && !panel.wait)) return;
  panel = Object.assign(vPanel(v), { live: true }); mark = v.mark || {}; render();
}
async function fullVerdict(i, ms) {
  const g = G; await ensure(i, ms); if (g !== G) return null;
  if (!(G.res && G.res.path && i === G.moves.length - 1)) await ensure(i + 1, ms);
  if (g !== G) return null; let v = verdict(i); if (!v) return null;
  if (v.loss > .025 && v.before < 1 && v.best && G.alt[i] == null) { // measure the best move the same way as the one played, so the comparison is fair
    const b = board(i), c = colorAt(i); b[v.best.m] = c; const r = await coachW.call('analyze', { N: 11, board: b, me: 3 - c, last: v.best.m, ms }); if (g !== G) return null;
    if (r) { g.alt[i] = 1 - r.p; v = verdict(i); }
  }
  v.ex = await reasons(i, v.m); if (g !== G) return null;
  if (v.loss > .07 && v.best) v.bx = await reasons(i, v.best.m);
  return g === G ? v : null;
}
function note(v) { // remember what went wrong, for Progress and personal puzzles
  if (G.logged[v.i] || !mine(colorAt(v.i))) return;
  const tag = v.bx && v.bx.reasons[0] ? v.bx.reasons[0].tag : null;
  G.logged[v.i] = { l: +v.loss.toFixed(3), g: tag };
  if (v.loss > .2 && v.best) {
    const ok = G.an[v.i].list.filter(x => x.p >= G.an[v.i].p - .04).map(x => x.m);
    S.mis.push({ t: Date.now(), b: board(v.i).join(''), me: colorAt(v.i), last: v.i ? G.moves[v.i - 1] : -1, w: ok, m: v.best.m, you: v.m, tag }); S.mis = S.mis.slice(-60);
  }
  persist();
}
const why = (ex, mover, key, n) => ex && ex.reasons.length ? `<ul class="why">${ex.reasons.slice(0, n || 3).map((r, k) => `<li><button data-why="${key}:${k}" aria-pressed="${mark.key === key + ':' + k}">${words(r.t, mover, G.human)}</button></li>`).join('')}</ul>` : '';
function vPanel(v) {
  const c = colorAt(v.i), bad = v.loss > .07 && v.best, e = {}; e['m' + v.i] = v.ex; if (v.bx) e['b' + v.i] = v.bx; panelEx = Object.assign(panelEx, e);
  const chance = v.loss > .025 ? `Win chance ${pct(v.before)} → ${pct(v.after)}` : `Win chance ${pct(v.after)}`;
  if (!mark.key && v.ex && v.ex.reasons[0]) v.mark = { key: 'm' + v.i + ':0', hi: v.ex.reasons[0].cells };
  return { get html() {
    return (bad ? `<p><b>You played ${nm(v.m)}.</b></p>` : '') + why(v.ex, c, 'm' + v.i, bad ? 2 : 3) + (bad ? `<p><b>Better was ${nm(v.best.m)}</b>, because:</p>${why(v.bx, c, 'b' + v.i, 3)}` : '') +
      `<div class="row">${bad && !G.res && view == null ? '<button data-do="takeback" class="pri">Take it back</button>' : ''}${bad ? `<button data-do="see" data-k="${v.i}">See ${nm(v.best.m)} on the board</button>` : ''}</div>`;
  }, h: `<span class="v-${v.c}">${VT[v.c]}</span>`, sub: `${nm(v.m)}. ${chance}` };
}
let panelEx = {}, hintN = 0;

function finish(r) {
  G.res = r; busy = ''; panel = null; persist();
  if (G.human && !G.saved) { G.saved = true;
    const L = Object.values(G.logged), avg = L.length ? L.reduce((s, x) => s + x.l, 0) / L.length : null;
    S.games = S.games.filter(x => x.t !== G.t); S.games.push({ t: G.t, t2: Date.now(), lv: G.level, won: r.win === G.human ? 1 : 0, n: G.moves.length, avg: avg == null ? null : +avg.toFixed(3), h: G.hints, tags: L.filter(x => x.l > .07 && x.g).map(x => x.g) }); save(); }
}
function undo() {
  if (!G.moves.length) return; let k = G.moves.length - 1; if (G.human) while (k > 0 && !mine(colorAt(k))) k--;
  if (G.human && !mine(colorAt(k))) return;
  if (G.swapped && k < 1) { G.swapped = false; G.human = 3 - G.human; k = 0; if (!mine(1)) return newGame({ human: G.human, level: G.level, swap: true }); }
  cut(k);
}
function cut(k) {
  const old = G; for (const p of G.anP.slice(k + 1)) p && p.cancel && p.cancel();
  G = Object.assign({}, old, { moves: old.moves.slice(0, k), an: old.an.slice(0, k + 1), anP: old.anP.slice(0, k + 1), res: null, saved: false, rev: false, ex: {}, alt: Object.fromEntries(Object.entries(old.alt).filter(([i]) => +i < k)), logged: Object.fromEntries(Object.entries(old.logged).filter(([i]) => +i < k)) });
  if (!G.an[k]) G.anP.length = k;
  if (old.res) G.t = Date.now();
  view = null; mark = {}; panel = null; ghost = -1; busy = ''; hintN = 0; persist(); step();
}
async function bestSpot() {
  const g = G, k = now(); if (G.res && k === G.moves.length) return; if (view == null) G.hints++;
  panel = { h: 'Looking for the best spot', html: '<p class="muted">Playing out thousands of games from here.</p>' }; mark = {}; render();
  const a = await ensure(k, 1700); if (g !== G || now() !== k || !a) return;
  await pick(0, k);
}
async function pick(s, k) {
  const g = G, a = G.an[k], c = colorAt(k), q = a.list[s]; if (!q) return;
  const ex = await reasons(k, q.m); if (g !== G || now() !== k) return; panelEx['c' + s] = ex;
  mark = { cand: a.list, sel: s, line: q.line.map((m, i) => ({ m, c: i % 2 ? 3 - c : c })), key: 'c' + s + ':0', hi: ex.reasons[0] ? ex.reasons[0].cells : [], showLine: false };
  const head = a.proven === 1 ? `${nm(a.list[0].m)} wins by force` : a.proven === -1 ? `${COL[3 - c]} has a forced win` : `Best spot: ${nm(a.list[0].m)}`;
  const sub = a.proven === 1 ? 'Proven, not estimated' : a.proven === -1 ? 'No move saves it against perfect play, but these resist longest' : `${pct(a.list[0].p)} chance to win for ${COL[c]}, from ${a.sims.toLocaleString()} simulated games`;
  panel = { h: head, sub, get html() {
    return `<div class="cands">${a.list.slice(0, 5).map((x, i) => `<button data-cand="${i}" aria-pressed="${i === s}"><b>${nm(x.m)}</b><i><b style="width:${x.p * 100}%"></b></i><span>${pct(x.p)}</span></button>`).join('')}</div><p><b>Why ${nm(q.m)}?</b></p>${why(ex, c, 'c' + s, 4)}${s && a.list[0].p - q.p > .02 ? `<p class="muted">It gives up about ${Math.round((a.list[0].p - q.p) * 100)} points compared with ${nm(a.list[0].m)}.</p>` : ''}<div class="row"><button data-do="line">${mark.showLine ? 'Hide' : 'Show'} likely next moves</button></div>`;
  } }; render();
}
const HQ = { win: 'You can win by force. Look for a move after which every gap has two answers.', must: 'You are under threat. Find where all of their winning routes overlap.', bridge: 'Look for a bridge: one you can make, or one that was just broken.', edge: 'Think about the edge. Which spot is already safely joined to it?', block: 'Block, but from a distance. Where do their routes meet?', both: 'One stone can shorten your route and lengthen theirs. Where do the two routes cross?', ladder: 'A ladder is in the air. Is there an escape stone ahead?', route: 'Find your shortest route and fix its weakest link.', link: 'Two of your groups want to be one.', centre: 'The middle reaches both edges.', tempo: 'There is a forcing move that leaves you a useful stone.' };
async function hint() {
  const g = G, k = now(); if (G.res) return; hintN++; if (hintN === 1) G.hints++; if (hintN > 2) return bestSpot();
  panel = { h: 'Thinking of a hint', html: '' }; mark = {}; render();
  const a = await ensure(k, 1700); if (g !== G || !a || !a.list.length) return; const ex = await reasons(k, a.list[0].m); if (g !== G || now() !== k) return;
  const tag = a.proven === 1 ? 'win' : ex.reasons[0] ? ex.reasons[0].tag : 'route';
  if (hintN === 1) panel = { h: 'Hint', sub: '1 of 3', html: `<p>${HQ[tag] || HQ.route}</p><div class="row"><button data-do="hint">Narrow it down</button></div>` };
  else {
    const m = a.list[0].m, set = a.list.slice(0, 3).map(x => x.m), r = m / 11 | 0, c = m % 11, b = board(k);
    for (let i = 0; i < 121 && set.length < 5; i++) if (!b[i] && !set.includes(i) && Math.abs((i / 11 | 0) - r) + Math.abs(i % 11 - c) === 2) set.push(i);
    mark = { hi: set }; panel = { h: 'Hint', sub: '2 of 3', html: '<p>The best move is one of the highlighted cells. Imagine the reply to each before you choose.</p><div class="row"><button data-do="best">Show me the answer</button></div>' };
  }
  render();
}
async function whyBot() {
  const g = G; let i = now() - 1; while (i >= 0 && mine(colorAt(i))) i--; if (i < 0) return;
  panel = { h: 'Reading ' + nm(G.moves[i]), html: '' }; render(); const ex = await reasons(i, G.moves[i]); if (g !== G) return; panelEx['w'] = ex;
  mark = ex.reasons[0] ? { key: 'w:0', hi: ex.reasons[0].cells } : {};
  panel = { h: `Why ${COL[colorAt(i)]} played ${nm(G.moves[i])}`, get html() { return why(ex, colorAt(i), 'w', 4) || '<p>Nothing special. It may simply be a weak move.</p>'; } }; render();
}
// ---------- review ----------
async function review() {
  const g = G, n = G.moves.length; view = n; panel = { h: 'Reviewing the game', html: '<p class="muted">Starting</p>' }; render();
  for (let k = 0; k <= n; k++) {
    if (k === n && G.res && G.res.path) break; if (g !== G) return;
    if (!G.an[k]) { G.anP[k] = null; await ensure(k, 550); }
    if (g !== G) return; panel = { h: 'Reviewing the game', html: `<p>Position ${k + 1} of ${n + 1}</p><i class="meter off" style="background:linear-gradient(90deg,var(--ink) ${100 * k / n}%,var(--line) 0)"></i>` }; render();
  }
  G.rev = true; let worst = null;
  for (let i = 0; i < n; i++) { const v = verdict(i); let v0 = v; if (v && mine(colorAt(i))) { if (v.loss > .07) { v0 = await fullVerdict(i, 500); if (g !== G) return; if (!v0) continue; note(v0); } else if (!G.logged[i]) G.logged[i] = { l: +v.loss.toFixed(3), g: null }; if (!worst || v0.loss > worst.loss) worst = v0; } }
  if (G.human && G.res) { G.saved = false; const r = G.res; finish(r); }
  if (worst && worst.loss > .07) return go(worst.i + 1, worst.loss > .14 ? 'This was the turning point.' : 'This was your costliest move.');
  panel = { h: 'Clean game', html: '<p>No move cost you much. Step through with the arrows to see why your moves worked.</p>' }; render();
}
async function go(k, lead) {
  const g = G; k = Math.max(0, Math.min(G.moves.length, k)); view = k === G.moves.length && !G.rev ? null : k; mark = {}; ghost = -1; panel = null; render();
  if (!k || !G.an[k - 1]) { panel = { h: k ? 'Move ' + k : 'Start of the game', html: '<p class="muted">Use the arrows to step through.</p>' }; return render(); }
  const v = await fullVerdict(k - 1, 550); if (g !== G || now() !== k) return; if (!v) return;
  const p = vPanel(v), mv = colorAt(k - 1); mark = v.mark || {};
  panel = { h: `<small>Move ${k}, ${COL[mv]}${lead ? '. ' + lead : ''}</small>` + p.h, sub: p.sub, get html() { return mine(mv) ? p.html : p.html.replace('You played', COL[mv] + ' played'); } }; render();
}
function graph() {
  const el = $('#graph'); el.hidden = !G.rev; if (!G.rev) return;
  const n = G.moves.length, me = G.human || 1, W = 340, H = 110, pt = []; const bad = [];
  for (let k = 0; k <= n; k++) { const a = G.an[k]; let p = a ? (colorAt(k) === me ? a.p : 1 - a.p) : G.res && k === n ? (G.res.win === me ? 1 : 0) : .5; pt.push([4 + k / Math.max(1, n) * (W - 8), 6 + (1 - p) * (H - 12)]); }
  for (let i = 0; i < n; i++) { const v = verdict(i); if (v && mine(colorAt(i)) && v.loss > .14) bad.push(i + 1); }
  const k = now();
  el.className = 'card g'; el.innerHTML = `<h3>${G.human ? 'Your' : 'Red\'s'} win chance</h3><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Win chance by move"><path d="M4 ${H / 2}H${W - 4}" stroke="var(--line)" vector-effect="non-scaling-stroke"/><path d="M${pt.map(p => p.map(v => v.toFixed(1)).join(' ')).join('L')}" fill="none" stroke="var(--${me === 1 ? 'red' : 'blue'})" stroke-width="3" vector-effect="non-scaling-stroke" stroke-linejoin="round"/><path d="M${pt[k][0]} 0V${H}" stroke="var(--ink)" stroke-width="1.5" vector-effect="non-scaling-stroke"/></svg><div class="row">${bad.length ? '<span class="muted" style="align-self:center">Costly moves</span>' + bad.slice(0, 6).map(i => `<button data-go="${i}">${i}. ${nm(G.moves[i - 1])}</button>`).join('') : '<span class="muted">No costly moves.</span>'}</div>`;
  el.querySelector('svg').onclick = e => { const r = e.currentTarget.getBoundingClientRect(); go(Math.round((e.clientX - r.left) / r.width * n)); };
}
// ---------- play screen ----------
function layout() {
  if (S.set.layout !== 'auto') return S.set.layout; const w = Math.min(innerWidth - 24, 1200) - (innerWidth > 900 ? 396 : 0), h = innerHeight - (innerWidth > 900 ? 270 : 210);
  return Math.min(w / 17.5, h / 11) >= Math.min(w / 12.4, h / 19.6) ? 'flat' : 'upright';
}
function render() {
  if (route !== 'play' || !G) return;
  const k = now(), b = board(k), c = colorAt(k), a = G.an[k], live = view == null, over = G.res && k === G.moves.length; layNow = layout();
  const g = E.geom(11), o = { N: 11, b, last: k ? G.moves[k - 1] : -1, lay: layNow, coords: S.set.coords, open: live && !over && mine(c), hi: mark.hi, cand: mark.showLine ? null : mark.cand, sel: mark.sel, line: mark.showLine ? mark.line : null, t1: [], t2: [], path: [] };
  if (mark.showLine) o.hi = [mark.line[0].m];
  if (ghost >= 0) o.ghost = { m: ghost, c };
  const you = G.human || c, B = Int8Array.from(b);
  for (const [key, col] of [['mine', you], ['theirs', 3 - you]]) if (layers[key] && !over) { const H = conn(B, col, k), s = H.win || (H.best && H.best.c); layers[key + 'none'] = !s; if (s) o[col === 1 ? 't1' : 't2'] = E.cells(s); }
  if (layers.routes && !over) o.path = [1, 2].map(q => ({ c: q, cells: E.distance(g, B, q).path }));
  if (layers.dead) o.dead = b.map((v, i) => !v && E.isDead(g, B, i) ? i : -1).filter(i => i >= 0);
  if (over && G.res.path) o.win = G.res.path;
  draw($('#board'), o);
  // status line
  const red = over ? (G.res.win === 1 ? 1 : 0) : a ? (c === 1 ? a.p : 1 - a.p) : null, showBar = red != null && (S.set.coach !== 'off' || G.rev || over);
  const say = over ? (G.res.resign ? `${COL[3 - G.res.win]} resigned. ` : '') + (G.human ? (G.res.win === G.human ? 'You win' : COL[G.res.win] + ' wins') : COL[G.res.win] + ' wins') : ghost >= 0 ? `Tap ${nm(ghost)} again to place` : busy || (!live ? `After move ${k} of ${G.moves.length}` : G.human ? `Your move. You are ${COL[c]}` : `${COL[c]} to move`);
  $('#bar').innerHTML = `<div class="top"><span>${say}</span><span class="muted">${over || !showBar ? '' : red >= .995 || red <= .005 ? COL[red > .5 ? 1 : 2] + ' has a forced win' : `Red ${Math.round(red * 100)}%, Blue ${100 - Math.round(red * 100)}%`}</span></div><div class="meter ${showBar ? '' : 'off'}"><i style="width:${(red == null ? .5 : red) * 100}%"></i></div>`;
  // coach card
  let P = panel;
  if (!P) {
    if (over) { const w = !G.human || G.res.win === G.human; P = { h: w ? 'Well played' : 'Lost this one', html: `<p>${w ? 'See which moves made the difference.' : 'This is where the learning is. The review finds the move that cost the most.'}</p><div class="row"><button class="pri" data-do="review">Review the game</button><button data-do="new">New game</button></div>` }; }
    else if (live && G.swapOn && !G.swapped && k === 1 && mine(c) && G.human) P = { h: 'Swap or play?', html: `<p>You may take over Red's opening at <b>${nm(G.moves[0])}</b>. Swap if you would rather have that stone than face it.${a ? ` The engine gives Red about ${Math.round((1 - a.p) * 100)}%, so ${a.p < .48 ? 'swapping looks right' : a.p > .52 ? 'keeping Blue looks right' : 'it is close to even'}.` : ''}</p><div class="row"><button class="pri" data-do="swap">Swap and be Red</button></div>` };
    else if (!k) P = { h: G.human === 0 ? 'Study board' : `You are ${COL[G.human]}`, html: `<p>${G.human === 0 ? 'Play both sides and ask for the best spot at any point.' : `Join the two ${COL[G.human].toLowerCase()} edges before ${COL[3 - G.human]} joins theirs. ${G.swapOn && G.human === 1 ? 'Swap is on, so don\'t open too strongly.' : ''}`}</p><p class="muted">After each move I'll tell you how good it was and why.</p>` };
    else { const dY = E.distance(g, B, you).d, dT = E.distance(g, B, 3 - you).d; P = { h: busy ? 'Coach' : 'Your plan', html: `<p>${G.human ? 'You need' : COL[you] + ' needs'} <b>${dY}</b> more ${dY === 1 ? 'stone' : 'stones'} on the shortest route, and ${COL[3 - you]} needs <b>${dT}</b>, counting bridges as joined. ${dT < dY ? 'You\'re behind in the race, so look for a block that also helps you.' : dT > dY ? 'You\'re ahead. Fix your weakest link.' : 'The race is level. A move that does two jobs decides it.'}</p>` }; }
  }
  $('#coach').innerHTML = `<h2>${P.h}${P.sub ? `<small>${P.sub}</small>` : ''}</h2>${P.html}`;
  const botMoved = G.human && G.moves.slice(0, k).some((_, i) => !mine(colorAt(i))), my = !over && mine(c) && !busy;
  $('.table').classList.toggle('tall', layNow === 'upright' && innerWidth <= 600);
  const btn = (slot, attr, t, off, pri) => `<button data-s="${slot}" ${attr} ${off ? 'disabled' : ''} ${pri ? 'class="pri"' : ''}>${t}</button>`;
  $('#acts').innerHTML = (view != null ? [[1, `data-go="${k - 1}"`, 'Back', !k], [2, `data-go="${k + 1}"`, 'Forward', k >= G.moves.length], [3, 'data-do="best"', 'Best spot', over], [4, 'data-do="from"', 'Play on', over], [5, 'data-do="live"', G.res ? 'End' : 'Resume'], [6, 'data-do="new"', layNow === 'upright' && innerWidth <= 600 ? 'New' : 'New game']]
    : [[1, 'data-do="best"', 'Best spot', !my, 1], [3, 'data-do="hint"', 'Hint', !my], [4, 'data-do="why"', 'Why that?', !botMoved], [2, 'data-do="undo"', 'Undo', !G.moves.length], [5, 'data-do="menu"', 'More'], [6, 'data-do="new"', layNow === 'upright' && innerWidth <= 600 ? 'New' : 'New game']]).map(x => btn(...x)).join('');
  $('#layers').innerHTML = [['theirs', 'Their threat'], ['mine', 'My connection'], ['routes', 'Shortest routes'], ['dead', 'Dead cells']].map(([q, t]) => `<button data-layer="${q}" aria-pressed="${!!layers[q]}">${t}${layers[q] && layers[q + 'none'] ? ': none yet' : ''}</button>`).join('');
  graph();
}
let cc = {};
function conn(B, col, k) { const key = col + B.join(''); return cc.key === key ? cc.v : cc['o' + col] && cc['o' + col].key === key ? cc['o' + col].v : (cc['o' + col] = { key, v: E.connections(E.geom(11), B, col, { ms: 250 }) }).v; }
hit($('#board'), i => {
  if (!G || G.res || view != null || busy) return; const n = G.moves.length; if (!mine(colorAt(n)) || G.moves.includes(i)) return;
  if (S.set.confirm && ghost !== i) { ghost = i; return render(); }
  place(i);
});
document.addEventListener('keydown', e => {
  if (route !== 'play' || !G || $('#dlg').open || /INPUT|SELECT/.test(e.target.tagName)) return;
  if (view != null) { if (e.key === 'ArrowLeft') go(view - 1); if (e.key === 'ArrowRight') go(view + 1); return; }
  const d = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[e.key];
  if (d && !G.res && mine(colorAt(G.moves.length)) && !busy) { e.preventDefault(); const s = ghost < 0 ? 60 : ghost, r = Math.max(0, Math.min(10, (s / 11 | 0) + (ghost < 0 ? 0 : d[0]))), c = Math.max(0, Math.min(10, s % 11 + (ghost < 0 ? 0 : d[1]))); ghost = r * 11 + c; render(); }
  else if (e.key === 'Enter' && ghost >= 0 && !G.moves.includes(ghost) && e.target === document.body) place(ghost);
  else if (e.key === 'Escape') { ghost = -1; render(); }
});
const DO = {
  best: bestSpot, hint, why: whyBot, undo, review, new: () => newDlg(), menu: () => menuDlg(),
  swap() { G.swapped = true; G.human = 3 - G.human; panel = { h: 'You swapped', html: '<p>You are Red now, and Blue moves next.</p>' }; persist(); step(); },
  takeback() { undo(); }, live() { view = null; mark = {}; panel = null; render(); },
  from() { const k = now(); if (G.human && !mine(colorAt(k))) G.human = colorAt(k); cut(k); },
  see(el) { const k = +el.dataset.k, v = verdict(k); if (!v) return; view = k; pick(0, k); },
  line() { mark.showLine = !mark.showLine; render(); }
};
$('#v-play').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
  if (d.do) { DO[d.do](b); } else if (d.go) go(+d.go); else if (d.cand) pick(+d.cand, now());
  else if (d.layer) { layers[d.layer] = !layers[d.layer]; render(); }
  else if (d.why) { const [p, k] = d.why.split(':'), ex = panelEx[p]; if (ex) { mark = Object.assign({}, mark, { key: d.why, hi: ex.reasons[+k].cells, showLine: false }); render(); } }
});
// ---------- dialogs ----------
const dlg = $('#dlg');
const radio = (n, L, v) => L.map(([x, t, s]) => `<label><input type="radio" name="${n}" id="${n}-${x}" value="${x}" ${String(x) === String(v) ? 'checked' : ''}><b>${t}</b>${s ? `<small>${s}</small>` : ''}</label>`).join('');
function newDlg() {
  const s = S.set;
  dlg.innerHTML = `<form method="dialog"><h2>New game</h2><fieldset><legend>Opponent</legend><div class="opts">${radio('level', [...BOTS.map((b, i) => [i, b[0], b[1]]), [-1, 'Study board', 'Play both sides yourself, with full analysis']], s.level)}</div></fieldset><fieldset><legend>You play</legend><div class="opts h">${radio('color', [[1, 'Red', 'first'], [2, 'Blue', 'second'], [0, 'Random']], s.color)}</div></fieldset><label class="chk"><input type="checkbox" id="swap" ${s.swap ? 'checked' : ''}><span>Swap rule: the second player may take the first stone</span></label><div class="row"><button class="pri" value="ok">Start</button><button value="no">Cancel</button></div></form>`;
  dlg.onclose = () => { if (dlg.returnValue !== 'ok') return; const f = dlg.querySelector('form'); s.level = +f.level.value; s.color = +f.color.value; s.swap = f.querySelector('#swap').checked; location.hash = '#play'; newGame({ human: s.level < 0 ? 0 : s.color || 1 + (Math.random() * 2 | 0), level: Math.max(0, s.level), swap: s.level >= 0 && s.swap }); };
  dlg.returnValue = ''; dlg.showModal();
}
function menuDlg() {
  const s = S.set;
  dlg.innerHTML = `<form method="dialog"><h2>Settings</h2><fieldset><legend>Coach comments</legend><div class="opts h">${radio('coach', [['all', 'Every move'], ['mistakes', 'Mistakes'], ['off', 'Off']], s.coach)}</div></fieldset><fieldset><legend>Board shape</legend><div class="opts h">${radio('lay', [['auto', 'Automatic'], ['flat', 'Wide'], ['upright', 'Tall']], s.layout)}</div></fieldset><div><label class="chk"><input type="checkbox" id="conf" ${s.confirm ? 'checked' : ''}><span>Tap twice to place a stone</span></label><label class="chk"><input type="checkbox" id="coords" ${s.coords ? 'checked' : ''}><span>Show coordinates</span></label></div><div class="row"><button class="pri" value="ok">Done</button><button value="resign" ${G.res || !G.human || !G.moves.length ? 'disabled' : ''}>Resign</button><button value="review" ${G.moves.length > 1 && !busy ? '' : 'disabled'}>Review so far</button></div></form>`;
  dlg.onclose = () => { const f = dlg.querySelector('form'), v = dlg.returnValue; if (!v) return; s.coach = f.coach.value; s.layout = f.lay.value; s.confirm = f.querySelector('#conf').checked; s.coords = f.querySelector('#coords').checked; save(); if (v === 'resign') { finish({ win: 3 - G.human, resign: true }); } if (v === 'review') return review(); render(); };
  dlg.returnValue = ''; dlg.showModal();
}
// ---------- small practice board used by lessons and puzzles ----------
const ids = (s, N) => (s || '').split(',').filter(Boolean).map(x => (+x.slice(1) - 1) * N + x.charCodeAt(0) - 97);
function mini(el, o) { // plays a position out: you are o.me, side to move o.turn
  const N = o.N, g = E.geom(N), b = o.b.slice(); let turn = o.turn, last = o.last == null ? -1 : o.last, over = false, dead = false, gh = -1;
  const paint = x => { if (!dead) draw(el, Object.assign({ N, b, last, lay: o.lay || 'flat', open: !over && turn === o.me, coords: N < 11 || S.set.coords, ghost: gh >= 0 ? { m: gh, c: o.me } : null }, x)); };
  const put = m => { b[m] = turn; last = m; const p = E.winPath(g, b, turn); if (p) { over = true; paint({ win: p }); o.done(turn === o.me); return; } turn = 3 - turn; paint(); if (turn !== o.me) bot(); };
  const bot = async () => { const [r] = await Promise.all([botW.call('bot', { N, board: b, me: turn, level: 3, last }), new Promise(q => setTimeout(q, 450))]); if (!dead && r) put(r.m); };
  el.onclick = e => { const i = e.target.dataset && e.target.dataset.i; if (i == null || over || dead || turn !== o.me || b[i]) return; if (S.set.confirm && N > 8 && gh !== +i) { gh = +i; return paint(); } gh = -1; put(+i); };
  paint(); if (turn !== o.me) bot(); return () => { dead = true; };
}
// ---------- learn ----------
let L = null, stopMini = null;
const nextLesson = () => LESSONS.find(l => (S.lessons[l.id] || 0) < l.steps.length);
function learn() {
  const el = $('#v-learn');
  if (!L) { const nx = nextLesson();
    el.innerHTML = `<div class="intro"><h1>Learn Hex</h1><p>${LESSONS.length} short lessons, each with positions you solve on the board. Take them in order: each one builds on the last.</p></div><div class="lessons">${LESSONS.map((l, i) => { const d = (S.lessons[l.id] || 0) >= l.steps.length; return `<a href="#lesson-${l.id}"><span class="badge ${d ? 'done' : l === nx ? 'now' : ''}" aria-label="${d ? 'Done' : 'Lesson ' + (i + 1)}">${d ? '✓' : i + 1}</span><span><h3>${l.name}</h3><span class="muted">${l.sub}</span></span></a>`; }).join('')}</div>`; return; }
  const l = L.l, s = l.steps[L.k], N = s.N, b = new Array(N * N).fill(0); ids(s.r, N).forEach(i => b[i] = 1); ids(s.b, N).forEach(i => b[i] = 2);
  const T = s.task, solved = !T || L.ok, lastStep = L.k === l.steps.length - 1, nx = LESSONS[LESSONS.indexOf(l) + 1];
  el.innerHTML = `<div class="two"><div class="board" id="lb"></div><div class="card lesson"><div class="steps">${l.steps.map((_, i) => `<i class="${i <= L.k ? 'on' : ''}"></i>`).join('')}</div><h2>${l.name}</h2><p>${s.t}</p><p id="lm" aria-live="polite">${T && !L.ok ? `<span class="muted">${T.play ? `You are ${COL[s.me]}. ${T.first === s.me ? 'Your move.' : COL[T.first] + ' moves first.'}` : 'Tap a cell on the board.'}</span>` : ''}</p><div class="row"><button class="pri" id="ln" ${solved ? '' : 'hidden'}>${lastStep ? 'Finish lesson' : 'Continue'}</button>${L.k ? '<button id="lp">Back</button>' : ''}${T ? '<button id="lr">Start over</button><button id="ls">Show me</button>' : ''}<a class="btn" href="#learn">All lessons</a></div></div></div>`;
  const bd = $('#lb'), base = { N, b, hi: ids(s.hi, N), last: s.last ? ids(s.last, N)[0] : -1, lay: 'flat', coords: N < 11 || S.set.coords }; layNow = 'flat';
  if (N === 11 && innerWidth < 600) base.lay = 'upright';
  if (stopMini) stopMini(); stopMini = null;
  const ok = () => { L.ok = true; $('#lm').innerHTML = `<span class="ok">${T.yes}</span>`; $('#ln').hidden = false; };
  if (T && T.play && !L.ok) stopMini = mini(bd, { N, b, me: s.me, turn: T.first, done: w => { if (w) ok(); else $('#lm').innerHTML = '<span class="no">They got through this time. Start over and answer inside the gap they attack.</span>'; } });
  else { draw(bd, Object.assign({ open: T && !L.ok }, base));
    bd.onclick = e => { const i = e.target.dataset && e.target.dataset.i; if (i == null || !T || L.ok || b[i]) return; const right = ids(T.tap, N).includes(+i), c = b.slice(); c[i] = s.me; draw(bd, Object.assign({}, base, { b: T.check === 'dead' ? b : c, last: +i, hi: right ? [+i] : [], open: !right })); if (right) ok(); else $('#lm').innerHTML = `<span class="no">${T.no}</span>`; }; }
  $('#ln').onclick = () => { S.lessons[l.id] = Math.max(S.lessons[l.id] || 0, L.k + 1); save(); if (lastStep) { location.hash = nx ? '#lesson-' + nx.id : '#learn'; } else { L.k++; L.ok = false; learn(); } };
  if ($('#lp')) $('#lp').onclick = () => { L.k--; L.ok = false; learn(); };
  if ($('#lr')) $('#lr').onclick = () => { L.ok = false; learn(); };
  if ($('#ls')) $('#ls').onclick = () => {
    if (T.tap) { draw(bd, Object.assign({}, base, { hi: ids(T.tap, N) })); $('#lm').innerHTML = `<span class="ok">${T.yes}</span>`; L.ok = true; $('#ln').hidden = false; }
    else { $('#lm').innerHTML = '<span class="muted">Whenever Blue plays in a gap, answer in the same gap. The highlighted cells are the gaps.</span>'; const H = E.connections(E.geom(N), Int8Array.from(b), s.me, { ms: 300 }); if (stopMini) stopMini(); draw(bd, Object.assign({}, base, { hi: H.win ? E.cells(H.win) : [] })); }
  };
}
// ---------- puzzles ----------
const TIERS = ['Warm-up', 'Steady', 'Tricky', 'Hard'], DAY = 864e5;
let P = null;
const due = p => { const s = S.puz[p.id]; return s && !s.ok && Date.now() > s.t + DAY / 2; };
const asPuzzle = m => ({ id: 'm' + m.t, b: m.b, me: m.me, last: m.last, w: m.w, m: m.m, you: m.you, own: 1 });
const nextPuzzle = tier => { const L = PUZZLES.filter(p => tier == null || p.lv === tier); return L.find(due) || L.find(p => !S.puz[p.id]) || L.find(p => !S.puz[p.id].ok) || L[Math.random() * L.length | 0]; };
function puzzles() {
  const el = $('#v-puzzles');
  if (!P) { const own = S.mis.map(asPuzzle).filter(p => !(S.puz[p.id] && S.puz[p.id].ok)), done = PUZZLES.filter(p => S.puz[p.id] && S.puz[p.id].ok).length;
    el.innerHTML = `<div class="intro"><h1>Win by force</h1><p>In every position you can force a win if you find the right stone. ${done ? `You have solved ${done} of ${PUZZLES.length}.` : `There are ${PUZZLES.length}, sorted from easy to hard.`} Ones you miss come back later.</p></div><div class="lessons">${own.length ? `<a href="#puzzle-own"><span class="badge now">${own.length}</span><span><h3>Your own mistakes</h3><span class="muted">Positions from your games where a move cost you a lot</span></span></a>` : ''}${TIERS.map((t, i) => { const a = PUZZLES.filter(p => p.lv === i), d = a.filter(p => S.puz[p.id] && S.puz[p.id].ok).length; return `<a href="#puzzle-${i}"><span class="badge ${d === a.length ? 'done' : ''}">${d}</span><span><h3>${t}</h3><span class="muted">${d} of ${a.length} solved</span></span></a>`; }).join('')}</div>${own.length ? '' : '<p class="muted" style="margin-top:16px">When a move in a game costs you a lot, the position is saved here so you can try it again.</p>'}`; return; }
  const p = P.p, b = [...p.b].map(Number); layNow = layout();
  el.innerHTML = `<div class="two"><div class="board" id="pb"></div><div class="card lesson"><h2>${p.own ? 'Your own mistake' : TIERS[p.lv]}: ${COL[p.me]} to move</h2><p id="pm" aria-live="polite">${p.own ? `You played <b>${nm(p.you)}</b> here. Find something better.` : p.only ? 'Only the right move wins. Everything else loses.' : 'Find a move that wins by force.'}</p><div id="px"></div><div class="row"><button class="pri" id="pn" hidden>Next puzzle</button><button id="ph">Hint</button><button id="ps">Show me</button><button id="po" hidden>Play it out</button><a class="btn" href="#puzzles">All puzzles</a></div></div></div>`;
  const bd = $('#pb'), base = { N: 11, b, last: p.last, lay: layNow, coords: S.set.coords }; let gh = -1, over = false, tries = 0;
  if (stopMini) stopMini(); stopMini = null; draw(bd, Object.assign({ open: 1 }, base));
  const log = ok => { const s = S.puz[p.id]; if (!s || !s.done || ok && Date.now() > s.t + DAY / 2) { S.puz[p.id] = { ok: ok ? 1 : 0, t: Date.now(), done: 1 }; save(); } };
  const list = (ex, extra) => { $('#px').innerHTML = `<ul class="why">${ex.reasons.slice(0, 3).map((r, i) => `<li><button data-w="${i}" aria-pressed="${!i}">${words(r.t, p.me, p.me)}</button></li>`).join('')}</ul>`; const sh = i => draw(bd, Object.assign({}, base, extra, { hi: ex.reasons[i] ? ex.reasons[i].cells : [] })); sh(0); $('#px').onclick = e => { const q = e.target.closest('button'); if (!q) return; $('#px').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === q)); sh(+q.dataset.w); }; };
  const solved = async (m, shown) => { over = true; const c = b.slice(); c[m] = p.me; $('#pn').hidden = $('#po').hidden = false; $('#ph').hidden = $('#ps').hidden = true; $('#pm').innerHTML = shown ? `The move is <b>${nm(m)}</b>.` : `<span class="ok">${nm(m)} is right.</span>`; log(!shown && !tries);
    const me = P, ex = await coachW.call('explain', { N: 11, board: b, me: p.me, m, last: p.last, ms: 600 }); if (P === me && ex) list(ex, { b: c, last: m });
    $('#po').onclick = () => { $('#px').innerHTML = ''; $('#pm').textContent = `You are ${COL[p.me]}. Finish the job.`; stopMini = mini(bd, { N: 11, b: c, me: p.me, turn: 3 - p.me, last: m, lay: layNow, done: w => { $('#pm').innerHTML = w ? '<span class="ok">Connected. That was a full proof on the board.</span>' : '<span class="no">They broke through. The win was there, so try again and answer inside the gap they attack.</span>'; } }); }; };
  bd.onclick = async e => { const i = e.target.dataset && e.target.dataset.i; if (i == null || over || b[i]) return; const m = +i, me = P;
    if (S.set.confirm && gh !== m) { gh = m; return draw(bd, Object.assign({ open: 1, ghost: { m, c: p.me } }, base)); } gh = -1;
    if (p.w.includes(m)) return solved(m);
    const c = b.slice(); c[m] = p.me; draw(bd, Object.assign({}, base, { b: c, last: m })); $('#pm').textContent = 'Checking ' + nm(m); over = true;
    if (!p.own && await coachW.call('proven', { N: 11, board: c, me: 3 - p.me, ms: 700 }) === -1) { if (P === me) solved(m); return; }
    const ex = await coachW.call('explain', { N: 11, board: b, me: p.me, m, last: p.last, ms: 600 }); if (P !== me) return; over = false; tries++; log(false);
    const bad = ex && ex.loses; $('#pm').innerHTML = `<span class="no">Not ${nm(m)}.</span> ` + (bad ? `${COL[3 - p.me]} now connects through the highlighted cells${ex.loses.key >= 0 ? ', starting at <b>' + nm(ex.loses.key) + '</b>' : ''}.` : p.own ? 'There is a stronger move.' : 'It isn\'t a forced win. The opponent may still have a way to stop you.') + ' Try another cell.';
    draw(bd, Object.assign({ open: 1 }, base, { b, ghost: { m, c: p.me }, hi: bad ? ex.loses.cells : [] })); };
  $('#pn').onclick = () => { openPuzzle(P.tier); puzzles(); };
  $('#ps').onclick = () => { tries++; solved(p.m, true); };
  $('#ph').onclick = () => { tries++; const H = E.connections(E.geom(11), Int8Array.from(b), 3 - p.me, { ms: 300 }), must = H.must && H.must.n ? E.cells(H.must) : null, r = p.m / 11 | 0, c = p.m % 11; const near = b.map((v, i) => !v && Math.abs((i / 11 | 0) - r) <= 1 && Math.abs(i % 11 - c) <= 1 ? i : -1).filter(i => i >= 0);
    const useMust = must && must.includes(p.m) && $('#ph').dataset.n !== '1'; $('#ph').dataset.n = '1'; $('#pm').textContent = useMust ? `${COL[3 - p.me]} threatens to connect. Your move has to be in the highlighted cells.` : 'It is in this neighbourhood.'; draw(bd, Object.assign({ open: 1 }, base, { hi: useMust ? must : near })); };
}
function openPuzzle(tier) {
  const old = P && P.p.id; if (tier === 'own') { const L = S.mis.map(asPuzzle).filter(p => !(S.puz[p.id] && S.puz[p.id].ok)); const p = L.find(x => x.id !== old) || L[0]; P = p ? { p, tier } : null; if (!p) location.hash = '#puzzles'; return; }
  const t = +tier, L = PUZZLES.filter(p => p.lv === t && p.id !== old); P = { tier, p: L.find(due) || L.find(p => !S.puz[p.id]) || nextPuzzle(t) };
}
// ---------- progress ----------
const SKILL = { win: ['Missing a forced win', 'double'], must: ['Answering threats', 'must'], bridge: ['Bridges', 'bridge'], edge: ['Edge templates', 'edge'], block: ['Blocking', 'block'], both: ['Moves that do two jobs', 'think'], ladder: ['Ladders', 'ladder'], route: ['Finding the shortest route', 'goal'], link: ['Joining groups', 'bridge'], centre: ['Opening and centre', 'open'], tempo: ['Forcing moves', 'tempo'], dead: ['Dead cells', 'dead'], slow: ['Slow moves', 'think'] };
function progress() {
  const g = S.games, el = $('#v-progress'), solved = PUZZLES.filter(p => S.puz[p.id] && S.puz[p.id].ok).length, ld = LESSONS.filter(l => (S.lessons[l.id] || 0) >= l.steps.length).length, tags = {};
  g.slice(-20).forEach(x => (x.tags || []).forEach(t => tags[t] = (tags[t] || 0) + 1)); const T = Object.entries(tags).filter(x => SKILL[x[0]]).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const avgs = g.filter(x => x.avg != null).slice(-10), avg = avgs.length ? avgs.reduce((s, x) => s + x.avg, 0) / avgs.length : null;
  const rec = BOTS.map((b, i) => { const a = g.filter(x => x.lv === i); return [b[0], a.filter(x => x.won).length, a.length, a.slice(-5).filter(x => x.won && x.h <= 1).length]; });
  const up = rec.findIndex((r, i) => r[3] < 3), nx = nextLesson(), lvl = up < 0 ? 4 : up;
  const next = nx && ld < 4 ? [`Do the lesson "${nx.name}"`, 'The first lessons give you the moves every game is made of.', '#lesson-' + nx.id, 'Open lesson'] : T.length && T[0][1] >= 3 ? [`Work on: ${SKILL[T[0][0]][0].toLowerCase()}`, `It was behind ${T[0][1]} of your costly moves in recent games.`, '#lesson-' + SKILL[T[0][0]][1], 'Open lesson'] : nx && ld < LESSONS.length && g.length % 2 ? [`Do the lesson "${nx.name}"`, 'A lesson between games helps it stick.', '#lesson-' + nx.id, 'Open lesson'] : [`Beat ${BOTS[lvl][0]}`, 'Win 3 of your last 5 games against a bot, with one hint at most, to move up.', '#play', 'Go to the board'];
  el.innerHTML = `<div class="intro"><h1>Your progress</h1></div><div class="tiles"><div><b>${g.filter(x => x.won).length}/${g.length}</b>games won</div><div><b>${ld}/${LESSONS.length}</b>lessons done</div><div><b>${solved}/${PUZZLES.length}</b>puzzles solved</div><div><b>${avg == null ? '–' : (avg * 100).toFixed(1)}</b>win-chance points lost per move${avg == null ? '' : avgs.length > 1 ? ', last ' + avgs.length + ' games' : ', last game'}</div></div><div class="pair"><div class="card"><h2>Next step</h2><p><b>${next[0]}.</b> ${next[1]}</p><div><a class="btn pri" href="${next[2]}">${next[3]}</a></div></div><div class="card"><h2>What costs you most</h2>${T.length ? `<div class="lb">${T.map(([t, n]) => `<div><a href="#lesson-${SKILL[t][1]}" style="color:inherit">${SKILL[t][0]}</a><i><b style="width:${100 * n / T[0][1]}%"></b></i><span>${n}</span></div>`).join('')}</div>` : '<p class="muted">Play a game with coach comments on, or review one, and your weak spots show up here.</p>'}</div><div class="card"><h2>Against the bots</h2><div class="lb">${rec.map(r => `<div><span>${r[0]}</span><i><b style="background:var(--good);width:${r[2] ? 100 * r[1] / r[2] : 0}%"></b></i><span>${r[1]} of ${r[2]}</span></div>`).join('')}</div></div></div><div class="row" style="margin-top:16px;align-items:center"><span class="muted">${syncNote}.</span>${cloud ? '' : '<button id="mv">Move progress to another device</button>'}${installer ? '<button class="pri" id="inst">Install app</button>' : ''}</div>`;
  if ($('#mv')) $('#mv').onclick = moveDlg;
  if ($('#inst')) $('#inst').onclick = async () => { const i = installer; installer = null; await i.prompt(); show(); };
}
// ---------- moving progress by hand, for where there is no shared store ----------
let installer = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installer = e; if (route === 'progress') show(); });
const validData = d => d && Array.isArray(d.games) && Array.isArray(d.mis) && d.lessons && d.puz && d.games.every(g => [g.t, g.lv, g.won, g.n].every(Number.isFinite)) && Object.values(d.lessons).every(Number.isFinite) && Object.values(d.puz).every(p => Number.isFinite(p.t)) && d.mis.every(m => /^[012]{121}$/.test(m.b) && [m.t, m.me, m.last, m.m, m.you].every(Number.isFinite) && Array.isArray(m.w));
function moveDlg() {
  dlg.innerHTML = `<form method="dialog"><h2>Move progress</h2><p>Copy your code here, send it to yourself, then paste it on the other device. Progress is combined, so nothing is lost.</p><button type="button" class="pri" id="mc">Copy my code</button><fieldset><legend><label for="mt">Paste a code from another device</label></legend><textarea id="mt" rows="4" autocomplete="off" spellcheck="false"></textarea></fieldset><p id="mm" aria-live="polite"></p><div class="row"><button type="button" id="ma">Add this progress</button><button value="">Close</button></div></form>`;
  dlg.onclose = null; const say = (t, bad) => { $('#mm').className = bad ? 'no' : 'ok'; $('#mm').textContent = t; };
  $('#mc').onclick = async () => { const c = JSON.stringify(shared()); try { await navigator.clipboard.writeText(c); say('Copied.'); } catch (e) { $('#mt').value = c; $('#mt').select(); say('Copy the selected text below.'); } };
  $('#ma').onclick = () => { let d = null; try { d = JSON.parse($('#mt').value); } catch (e) {} let ok = false; try { ok = validData(d); } catch (e) {} if (!ok) return say('That isn\'t a complete progress code. Copy it again on the other device.', true); merge(d); save(); show(); say('Added.'); };
  dlg.showModal();
}
if ('serviceWorker' in navigator && !window.claude && /^https?:$/.test(location.protocol)) navigator.serviceWorker.register('sw.js').catch(() => {});
// ---------- routing ----------
let route = '';
function show() {
  const h = location.hash.slice(1) || 'play', [r, x] = h.split('-'); if (stopMini) { stopMini(); stopMini = null; }
  const was = route; route = r === 'lesson' ? 'learn' : r === 'puzzle' ? 'puzzles' : ['learn', 'puzzles', 'progress'].includes(r) ? r : 'play';
  for (const v of ['play', 'learn', 'puzzles', 'progress']) $('#v-' + v).hidden = v !== route;
  document.querySelectorAll('nav a').forEach(a => a.hash === '#' + route ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  if (route === 'learn') { const l = r === 'lesson' && LESSONS.find(q => q.id === x); if (!l) L = null; else if (!L || L.l !== l) L = { l, k: (S.lessons[l.id] || 0) % l.steps.length, ok: false }; learn(); }
  else if (route === 'puzzles') { if (r === 'puzzle') { if (!P || P.tier !== x) openPuzzle(x); } else P = null; puzzles(); }
  else if (route === 'progress') progress(); else render();
}
addEventListener('hashchange', () => { show(); scrollTo(0, 0); });
let rw = 0; addEventListener('resize', () => { if (innerWidth !== rw) { rw = innerWidth; render(); } });
if (S.game && S.game.moves) newGame(S.game, S.game.moves); else newGame({ human: 1, level: S.set.level, swap: false });
show();
}
