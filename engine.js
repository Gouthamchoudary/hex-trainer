/* Hex engine. Runs in a Web Worker (the page builds one from this function's source) and in Node for tests.
   Cells are r*N+c. Colour 1 = Red joins row 1 to row N. Colour 2 = Blue joins column a to column k.
   Three parts:
     1. Connection search ("H-search"): finds connections that hold even if the opponent moves first. Sound: a win it reports is a real win.
     2. Monte Carlo tree search with RAVE: estimates win chances where nothing is proven yet.
     3. explain(): turns what 1 and 2 found into plain reasons. */
function hexEngine() {
  'use strict';
  const geoms = {};
  const DIRS = [[-1, 0], [-1, 1], [0, 1], [1, 0], [1, -1], [0, -1]]; // ring order around a cell

  function geom(N) {
    if (geoms[N]) return geoms[N];
    const S = N * N, ring = new Int16Array(S * 6);
    // ring entry >=0: cell. -1: Red edge (off board), -2: Blue edge
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) for (let d = 0; d < 6; d++) {
      const a = r + DIRS[d][0], b = c + DIRS[d][1];
      ring[(r * N + c) * 6 + d] = a < 0 || a >= N ? -1 : b < 0 || b >= N ? -2 : a * N + b;
    }
    // bridges: for a cell, partner cell and the two shared cells
    const bridges = [];
    for (let i = 0; i < S; i++) {
      const r = i / N | 0, c = i % N, L = [];
      for (let d = 0; d < 6; d++) {
        const e = (d + 1) % 6, a = r + DIRS[d][0] + DIRS[e][0], b = c + DIRS[d][1] + DIRS[e][1];
        if (a >= 0 && a < N && b >= 0 && b < N) L.push([a * N + b, ring[i * 6 + d], ring[i * 6 + e]]);
      }
      bridges.push(L);
    }
    // edge number per colour: S = Red low (row 1), S+1 = Red high, or Blue col a / col k
    const edgeOf = (i, d, col) => {
      const v = ring[i * 6 + d];
      if (v >= 0) return -1;
      if (v !== -col) return -1;
      return col === 1 ? (i / N | 0) === 0 ? 0 : 1 : (i % N) === 0 ? 0 : 1;
    };
    return geoms[N] = { N, S, ring, bridges, edgeOf };
  }

  const name = (i, N) => String.fromCharCode(97 + i % N) + ((i / N | 0) + 1);

  // ---------- dead cells: no way of filling the neighbours makes the cell matter ----------
  const deadTable = new Uint8Array(729);
  for (let k = 0; k < 729; k++) {
    const s = []; let t = k; for (let i = 0; i < 6; i++) { s.push(t % 3); t = t / 3 | 0; }
    let live = false;
    for (let m = 0; m < 64 && !live; m++) {
      let alt = 0, ok = true; const f = s.map((v, i) => { const w = (m >> i & 1) + 1; if (v && v !== w) ok = false; return w; });
      if (!ok) continue;
      for (let i = 0; i < 6; i++) if (f[i] !== f[(i + 1) % 6]) alt++;
      if (alt >= 4) live = true;
    }
    deadTable[k] = live ? 0 : 1;
  }
  const P3 = [1, 3, 9, 27, 81, 243];
  function isDead(g, b, i) {
    let k = 0;
    for (let d = 0; d < 6; d++) { const v = g.ring[i * 6 + d]; k += P3[d] * (v < 0 ? -v : b[v]); }
    return deadTable[k] === 1;
  }

  // ---------- winner ----------
  function winPath(g, b, col) {
    const { N, S, ring } = g, prev = new Int16Array(S).fill(-2), q = [];
    for (let k = 0; k < N; k++) { const i = col === 1 ? k : k * N; if (b[i] === col) { prev[i] = -1; q.push(i); } }
    for (let h = 0; h < q.length; h++) {
      const i = q[h];
      if (col === 1 ? (i / N | 0) === N - 1 : i % N === N - 1) { const p = []; for (let x = i; x >= 0; x = prev[x]) p.push(x); return p; }
      for (let d = 0; d < 6; d++) { const j = ring[i * 6 + d]; if (j >= 0 && b[j] === col && prev[j] === -2) { prev[j] = i; q.push(j); } }
    }
    return null;
  }

  // ---------- distance: stones still needed if the opponent passed, counting intact bridges as joined ----------
  function distance(g, b, col) {
    const { N, S, ring, bridges, edgeOf } = g, D = new Int16Array(S + 2).fill(999), from = new Int16Array(S + 2).fill(-1), via = new Array(S + 2);
    const buckets = [[S]]; D[S] = 0;
    const relax = (i, d, f, v) => { if (d < D[i]) { D[i] = d; from[i] = f; via[i] = v; (buckets[d] || (buckets[d] = [])).push(i); } };
    const op = 3 - col;
    const edgeLinks = side => {
      const L = [];
      for (let k = 0; k < N; k++) {
        const line = side ? N - 1 : 0, i = col === 1 ? line * N + k : k * N + line;
        L.push([i, null]);
        const line2 = side ? N - 2 : 1, j = col === 1 ? line2 * N + k : k * N + line2, cs = [];
        for (let d = 0; d < 6; d++) { const v = ring[j * 6 + d]; if (v >= 0 && (col === 1 ? v / N | 0 : v % N) === line) cs.push(v); }
        if (cs.length === 2 && !b[cs[0]] && !b[cs[1]]) L.push([j, cs]);
      }
      return L;
    };
    const far = new Map(edgeLinks(1).map(x => [x[0], x[1]]));
    for (const [i, v] of edgeLinks(0)) if (b[i] !== op) buckets[0].push(-1 - i), 0;
    // seed from the near edge
    buckets[0] = [];
    for (const [i, v] of edgeLinks(0)) if (b[i] !== op) relax(i, b[i] === col ? 0 : 1, S, v);
    for (let d = 0; d < buckets.length; d++) {
      const q = buckets[d]; if (!q) continue;
      for (let h = 0; h < q.length; h++) {
        const i = q[h]; if (i >= S || D[i] !== d) continue;
        if (far.has(i)) relax(S + 1, d, i, far.get(i));
        for (let e = 0; e < 6; e++) { const j = ring[i * 6 + e]; if (j >= 0 && b[j] !== op) relax(j, d + (b[j] === col ? 0 : 1), i, null); }
        for (const [j, x, y] of bridges[i]) if (b[j] !== op && x >= 0 && y >= 0 && !b[x] && !b[y]) relax(j, d + (b[j] === col ? 0 : 1), i, [x, y]);
      }
    }
    const path = [], links = [];
    if (D[S + 1] < 999) for (let x = S + 1; x !== S && x >= 0; x = from[x]) { if (x < S) path.push(x); if (via[x]) links.push(...via[x]); }
    return { d: D[S + 1], path, links };
  }

  // ---------- connection search ----------
  const pop = x => { x -= x >>> 1 & 0x55555555; x = (x & 0x33333333) + (x >>> 2 & 0x33333333); return Math.imul(x + (x >>> 4) & 0x0f0f0f0f, 0x01010101) >>> 24; };
  const mk = (a, b, c, d) => ({ a, b, c, d, n: pop(a) + pop(b) + pop(c) + pop(d) });
  const has = (s, i) => i < 32 ? s.a >>> i & 1 : i < 64 ? s.b >>> i - 32 & 1 : i < 96 ? s.c >>> i - 64 & 1 : i < 128 ? s.d >>> i - 96 & 1 : 0;
  const bit = i => i < 32 ? mk(1 << i, 0, 0, 0) : i < 64 ? mk(0, 1 << i - 32, 0, 0) : i < 96 ? mk(0, 0, 1 << i - 64, 0) : mk(0, 0, 0, 1 << i - 96);
  const meets = (s, t) => (s.a & t.a) | (s.b & t.b) | (s.c & t.c) | (s.d & t.d);
  const union = (s, t) => mk(s.a | t.a, s.b | t.b, s.c | t.c, s.d | t.d);
  const inter = (s, t) => mk(s.a & t.a, s.b & t.b, s.c & t.c, s.d & t.d);
  const subset = (s, t) => !(s.a & ~t.a) && !(s.b & ~t.b) && !(s.c & ~t.c) && !(s.d & ~t.d);
  const cells = s => { const L = []; for (let i = 0; i < 128; i++) if (has(s, i)) L.push(i); return L; };

  function connections(g, b, col, opt) {
    opt = opt || {};
    const { N, S, ring, edgeOf } = g, maxVC = opt.maxVC || 8, maxSC = opt.maxSC || 14, maxN = opt.maxN || 30;
    const end = Date.now() + (opt.ms || 200), P = S + 2;
    const rep = new Int16Array(P).fill(-1);
    rep[S] = S; rep[S + 1] = S + 1;
    // group stones; stones touching an edge join that edge's group
    let bothEdges = false;
    const seen = new Uint8Array(S);
    for (let i = 0; i < S; i++) {
      if (!b[i]) { rep[i] = i; continue; }
      if (b[i] !== col || seen[i]) continue;
      const st = [i], grp = []; seen[i] = 1; let id = i, e0 = false, e1 = false;
      while (st.length) {
        const x = st.pop(); grp.push(x);
        for (let d = 0; d < 6; d++) {
          const y = ring[x * 6 + d];
          if (y >= 0) { if (b[y] === col && !seen[y]) { seen[y] = 1; st.push(y); } }
          else { const e = edgeOf(x, d, col); if (e === 0) e0 = true; if (e === 1) e1 = true; }
        }
      }
      if (e0 && e1) bothEdges = true;
      id = e0 ? S : e1 ? S + 1 : i;
      for (const x of grp) rep[x] = id;
    }
    const VC = new Map(), SC = new Map(), by = Array.from({ length: P }, () => []);
    const key = (x, y) => x < y ? x * P + y : y * P + x;
    const Q = []; let qmin = 0;
    const push = v => { (Q[v.c.n] || (Q[v.c.n] = [])).push(v); if (v.c.n < qmin) qmin = v.c.n; };
    const full = key(S, S + 1);
    function addVC(x, y, c, how) {
      if (c.n > maxN && key(x, y) !== full) return;
      const k = key(x, y); let L = VC.get(k); if (!L) VC.set(k, L = []);
      for (const v of L) if (subset(v.c, c)) return;
      for (let i = L.length - 1; i >= 0; i--) if (subset(c, L[i].c)) { L[i].dead = true; L.splice(i, 1); }
      if (L.length >= maxVC) { let w = 0; for (let i = 1; i < L.length; i++) if (L[i].c.n > L[w].c.n) w = i; if (L[w].c.n <= c.n) return; L[w].dead = true; L.splice(w, 1); }
      const v = { x, y, c, how, dead: false }; L.push(v); push(v);
      const T = SC.get(k); if (T) for (let i = T.length - 1; i >= 0; i--) if (subset(c, T[i].c)) T.splice(i, 1);
    }
    function addSC(x, y, c, m) {
      const k = key(x, y);
      if (c.n > maxN && k !== full) return;
      const V = VC.get(k); if (V) for (const v of V) if (subset(v.c, c)) return;
      let L = SC.get(k); if (!L) SC.set(k, L = []);
      for (const s of L) if (subset(s.c, c)) return;
      for (let i = L.length - 1; i >= 0; i--) if (subset(c, L[i].c)) L.splice(i, 1);
      const cap = k === full ? 40 : maxSC;
      if (L.length >= cap) { let w = 0; for (let i = 1; i < L.length; i++) if (L[i].c.n > L[w].c.n) w = i; if (L[w].c.n <= c.n) return; L.splice(w, 1); }
      const s = { c, m }; L.push(s);
      // OR rule: threats whose carriers share no common cell cannot all be stopped by one move
      const go = (from, I, U, depth) => {
        for (let i = from; i < L.length; i++) {
          const t = L[i]; if (!t || t === s) continue;
          const J = inter(I, t.c); if (J.n === I.n) continue;
          const W = union(U, t.c); if (W.n > maxN && k !== full) continue;
          if (!J.n) { addVC(x, y, W, 'or'); return true; }
          if (depth > 0 && go(i + 1, J, W, depth - 1)) return true;
        }
        return false;
      };
      go(0, c, c, k === full ? 5 : x >= S || y >= S ? opt.depth || 5 : 3);
    }
    const NONE = mk(0, 0, 0, 0);
    for (let i = 0; i < S; i++) if (!b[i]) for (let d = 0; d < 6; d++) {
      const j = ring[i * 6 + d]; let y = -1;
      if (j >= 0) { if (!b[j]) { if (j > i) y = j; } else if (b[j] === col) y = rep[j]; }
      else { const e = edgeOf(i, d, col); if (e >= 0) y = S + e; }
      if (y >= 0) addVC(i, y, NONE, 'adj');
    }
    let steps = 0, out = false;
    for (qmin = 0; qmin < Q.length && !out;) {
      const q = Q[qmin]; if (!q || !q.length) { qmin++; continue; }
      const v = q.pop(); if (v.dead) continue;
      if ((++steps & 15) === 0 && Date.now() > end) { out = true; break; }
      if (opt.stopOnWin) { const w = VC.get(full); if (w && w.length) break; }
      for (let side = 0; side < 2; side++) {
        const m = side ? v.y : v.x, y = side ? v.x : v.y;
        if (m >= S) continue; // never route through an edge
        const stone = b[m] === col, mb = stone ? null : bit(m), L = by[m];
        for (let i = 0, len = L.length; i < len; i++) {
          const w = L[i]; if (w.dead) continue;
          const z = w.x === m ? w.y : w.x;
          if (z === y || meets(v.c, w.c)) continue;
          if (z < S && has(v.c, z) || y < S && has(w.c, y)) continue;
          const u = union(v.c, w.c);
          if (stone) addVC(y, z, u, 'and'); else { if (y < S && z < S && u.n > 14) continue; addSC(y, z, union(u, mb), m); }
        }
        L.push(v);
        if (L.length > 60 && (steps & 63) === 0) by[m] = L.filter(t => !t.dead);
      }
    }
    const get = (x, y) => { const L = VC.get(key(x, y)); if (!L || !L.length) return null; return L.reduce((p, q) => q.c.n < p.c.n ? q : p).c; };
    const wins = (VC.get(full) || []).map(v => v.c), semis = SC.get(full) || [];
    let must = null;
    if (!bothEdges && semis.length) must = semis.reduce((p, s) => p ? inter(p, s.c) : s.c, null);
    return {
      rep, get, connected: bothEdges, win: wins.length ? wins.reduce((p, q) => q.n < p.n ? q : p) : null, semis,
      best: semis.length ? semis.reduce((p, q) => q.c.n < p.c.n ? q : p) : null, must, timeout: out, steps
    };
  }

  // what is proven for the side to move
  function status(g, b, me, ms, opt) {
    const o = Object.assign({ ms: ms / 2 }, opt), H = connections(g, b, me, o), O = connections(g, b, 3 - me, o);
    let proven = 0, moves = null;
    if (H.connected || H.win || H.semis.length) { proven = 1; }
    else if (O.connected || O.win) proven = -1;
    else if (O.must) moves = cells(O.must);
    let winMoves = null;
    if (proven === 1) {
      winMoves = [...new Set(H.semis.map(s => s.m))];
      if (H.win) { const near = cells(H.win); winMoves = winMoves.concat(near.filter(x => !winMoves.includes(x))); }
    }
    return { proven, must: moves, winMoves, mine: H, theirs: O };
  }

  // Exact solver on top of the connection search. 1 = side to move wins, -1 = loses, 0 = gave up. Used to build and check puzzles.
  function solve(g, b, me, budget, depth) {
    if (Date.now() > budget.end) return 0;
    const k = Array.prototype.join.call(b, '') + me;
    if (budget.tt.has(k)) return budget.tt.get(k);
    const st = status(g, b, me, budget.ms);
    let r = st.proven;
    if (!r && depth > 0) {
      let L = st.must || []; if (!st.must) for (let i = 0; i < g.S; i++) if (!b[i]) L.push(i);
      L = L.filter(i => !isDead(g, b, i));
      r = -1;
      for (const m of L) { b[m] = me; const v = solve(g, b, 3 - me, budget, depth - 1); b[m] = 0; if (v === -1) { r = 1; break; } if (v === 0) r = 0; }
    }
    if (r) budget.tt.set(k, r);
    return r;
  }

  // ---------- Monte Carlo tree search ----------
  let rng = (Math.random() * 4294967296) >>> 0 || 1;
  const rnd = () => { rng ^= rng << 13; rng ^= rng >>> 17; rng ^= rng << 5; return (rng >>> 0) / 4294967296; };
  let pool = null;
  function getPool(cap) {
    if (pool && pool.cap >= cap) return pool;
    return pool = { cap, v: new Float32Array(cap), w: new Float32Array(cap), rv: new Float32Array(cap), rw: new Float32Array(cap), mv: new Int16Array(cap), first: new Int32Array(cap), cnt: new Int16Array(cap) };
  }

  function Tree(g, b0, me, opt) {
    opt = opt || {};
    const { N, S, ring } = g, T = getPool(opt.cap || 1600000), { v, w, rv, rw, mv, first, cnt } = T;
    const b = new Int8Array(S), order = new Int16Array(S), stack = new Int16Array(S), seen = new Uint8Array(S), path = new Int32Array(S + 2);
    let used = 1, sims = 0;
    v[0] = w[0] = rv[0] = rw[0] = 0; first[0] = -1; cnt[0] = 0;
    const bridgeSave = (last, col) => { // reply that keeps a bridge the last move broke into
      const s = rnd() * 6 | 0;
      for (let k = 0; k < 6; k++) {
        const d = (s + k) % 6, x = ring[last * 6 + (d + 1) % 6]; if (x < 0 || b[x]) continue;
        const p = ring[last * 6 + d], q = ring[last * 6 + (d + 2) % 6];
        if ((p < 0 ? -p : b[p]) === col && (q < 0 ? -q : b[q]) === col) return x;
      }
      return -1;
    };
    function expand(n, col, last, allow) {
      if (used + S > T.cap) return;
      const start = used; let save = -1;
      if (last >= 0) save = bridgeSave(last, col);
      for (let i = 0; i < S; i++) {
        if (b[i]) continue;
        if (allow ? !allow.has(i) : isDead(g, b, i)) continue;
        const c = used++; mv[c] = i; first[c] = -1; cnt[c] = 0; v[c] = 0; w[c] = 0;
        // light prior: central, linked by a bridge to own stones, answers a broken bridge
        const r = i / N | 0, q = i % N;
        let pr = 0.5 - 0.012 * (Math.abs(r + q - N + 1) * 0.6 + Math.abs(r - q) * 0.4) * (sims < 1 ? 1.5 : 1);
        for (const [j, x, y] of g.bridges[i]) if (b[j] === col && x >= 0 && !b[x] && y >= 0 && !b[y]) { pr += 0.06; break; }
        if (i === save) pr += 0.35;
        rv[c] = 12; rw[c] = 12 * Math.max(0.05, Math.min(0.95, pr));
      }
      if (used > start) { first[n] = start; cnt[n] = used - start; }
    }
    function sim() {
      b.set(b0); let col = me, n = 0, depth = 0, last = opt.last == null ? -1 : opt.last; path[0] = 0;
      while (first[n] >= 0) {
        const f = first[n], e = f + cnt[n], lg = 0.12 * Math.log(v[n] + 1); let best = -1, bs = -1;
        for (let c = f; c < e; c++) {
          const a = v[c], m = rv[c], beta = m / (m + a + a * m * 0.004);
          const s = (a ? (1 - beta) * (w[c] / a) : 0) + beta * (rw[c] / m) + Math.sqrt(lg / (a + 1)) * 0.35;
          if (s > bs) { bs = s; best = c; }
        }
        n = best; last = mv[n]; b[last] = col; col = 3 - col; path[++depth] = n;
      }
      if (v[n] >= (opt.expandAt || 6) || n === 0) {
        expand(n, col, last, n === 0 ? opt.allow : null);
        if (n === 0 && first[0] >= 0) { return sim(); }
      }
      let k = 0; for (let i = 0; i < S; i++) if (!b[i]) order[k++] = i;
      for (let i = k - 1; i > 0; i--) { const j = rnd() * (i + 1) | 0, t = order[i]; order[i] = order[j]; order[j] = t; }
      let c2 = col;
      for (let i = 0; i < k;) {
        let m = last >= 0 ? bridgeSave(last, c2) : -1;
        if (m < 0) { while (i < k && b[order[i]]) i++; if (i >= k) break; m = order[i++]; }
        b[m] = c2; last = m; c2 = 3 - c2;
      }
      // Red connected?
      seen.fill(0); let sp = 0, red = false;
      for (let i = 0; i < N; i++) if (b[i] === 1) { seen[i] = 1; stack[sp++] = i; }
      while (sp) {
        const i = stack[--sp]; if (i >= S - N) { red = true; break; }
        for (let d = 0; d < 6; d++) { const j = ring[i * 6 + d]; if (j >= 0 && !seen[j] && b[j] === 1) { seen[j] = 1; stack[sp++] = j; } }
      }
      const win = red ? 1 : 2; let mover = 3 - me;
      for (let d = 0; d <= depth; d++) {
        const x = path[d]; v[x]++; if (mover === win) w[x]++;
        const next = 3 - mover;
        if (first[x] >= 0) { const f = first[x], e = f + cnt[x], ww = next === win ? 1 : 0; for (let c = f; c < e; c++) if (b[mv[c]] === next) { rv[c]++; rw[c] += ww; } }
        mover = next;
      }
      sims++;
    }
    return {
      run(ms, max) { const end = Date.now() + ms; while (sims < max) { sim(); if ((sims & 31) === 0 && Date.now() > end) break; } return sims; },
      get sims() { return sims; },
      list() {
        const L = []; if (first[0] < 0) return L;
        for (let c = first[0]; c < first[0] + cnt[0]; c++) L.push({ m: mv[c], v: v[c], q: v[c] ? w[c] / v[c] : 0, c });
        return L.sort((a, z) => z.v - a.v);
      },
      line(c, len) { // main line from a root child
        const L = [mv[c]];
        while (L.length < len && first[c] >= 0) { let bst = -1; for (let i = first[c]; i < first[c] + cnt[c]; i++) if (bst < 0 || v[i] > v[bst]) bst = i; if (bst < 0 || v[bst] < 12) break; L.push(mv[bst]); c = bst; }
        return L;
      }
    };
  }

  // Search averages sit close to 50%. This curve was fitted on self-play games (see tools/calibrate.js) so that 70% means about 7 wins in 10.
  const CAL = { a: 0, k: 1.7 };
  const calib = q => { q = Math.max(0.02, Math.min(0.98, q)); const z = CAL.a + CAL.k * Math.log(q / (1 - q)); return Math.max(0.02, Math.min(0.98, 1 / (1 + Math.exp(-z)))); };

  // ---------- bots ----------
  const BOTS = [
    { sims: 90, blunder: 0.22, temp: 1.1 },
    { sims: 220, blunder: 0.12, temp: 0.7 },
    { sims: 900, blunder: 0.03, temp: 0.35 },
    { sims: 14000, ms: 2500, blunder: 0, temp: 0, vc: 240 },
    { sims: 90000, ms: 6000, blunder: 0, temp: 0, vc: 900 }
  ];
  function botMove(N, board, me, level, last) {
    const g = geom(N), b = Int8Array.from(board), B = BOTS[level], n = board.filter(x => x).length;
    if (n === 0) return { m: N === 11 ? 5 * N + 5 : (S => S >> 1)(N * N) };
    if (rnd() < B.blunder) { // a believable beginner slip: a loose move near the action
      const L = []; for (let i = 0; i < g.S; i++) if (!b[i] && last >= 0 && Math.abs((i / N | 0) - (last / N | 0)) + Math.abs(i % N - last % N) <= 3) L.push(i);
      if (L.length) return { m: L[rnd() * L.length | 0] };
    }
    let allow = null, proven = 0;
    if (B.vc && n > 2) {
      const st = status(g, b, me, B.vc); proven = st.proven;
      if (st.proven === 1) { allow = new Set(st.mine.best && !st.mine.win ? st.mine.semis.slice().sort((p, q) => p.c.n - q.c.n).slice(0, 6).map(s => s.m) : st.winMoves); }
      else if (st.must) allow = new Set(st.must);
      if (allow && allow.size === 1) return { m: [...allow][0], proven };
    }
    const T = Tree(g, b, me, { allow, last, expandAt: B.sims < 1000 ? 2 : 6 });
    T.run(proven === 1 ? 700 : B.ms || 1500, B.sims);
    const L = T.list();
    if (!L.length) { const e = []; for (let i = 0; i < g.S; i++) if (!b[i]) e.push(i); return { m: e[0], proven }; }
    let pick = L[0];
    if (B.temp) { const top = L.slice(0, 6), ws = top.map(x => Math.pow(x.v / L[0].v, 1 / B.temp)); let t = rnd() * ws.reduce((p, q) => p + q, 0); for (let i = 0; i < top.length; i++) { t -= ws[i]; if (t <= 0) { pick = top[i]; break; } } }
    return { m: pick.m, proven, p: calib(pick.q) };
  }

  // ---------- explanations ----------
  // Text uses tokens the page fills in: {my} {op} {Op} {E0}/{E1} my edges, {F0}/{F1} their edges, and @cell for coordinates.
  function explain(N, board, me, m, last, ms) {
    const g = geom(N), { S, ring } = g, b = Int8Array.from(board), op = 3 - me, R = [], opt = { ms: (ms || 500) / 4 };
    const add = (k, w, t, cs, tag) => R.push({ k, w, t, cells: cs || [], tag });
    const at = i => '@' + name(i, N);
    const d0 = distance(g, b, me), o0 = distance(g, b, op), dead = isDead(g, b, m);
    const Ho = connections(g, b, op, opt), Hm = connections(g, b, me, opt);
    const a = Int8Array.from(b); a[m] = me;
    const won = winPath(g, a, me), d1 = distance(g, a, me), o1 = distance(g, a, op);
    const HmA = connections(g, a, me, opt), HoA = won ? null : connections(g, a, op, opt);
    const out = { m, reasons: R, d0: d0.d, d1: d1.d, o0: o0.d, o1: o1.d, dead };
    if (won) { add('win', 100, 'It completes {my} chain from edge to edge. Game over.', won, 'win'); return out; }
    const line = i => me === 1 ? i / N | 0 : i % N, fromEdge = i => Math.min(line(i), N - 1 - line(i)), side = i => line(i) <= N - 1 - line(i) ? 0 : 1;
    if (HmA.win) {
      const c = cells(HmA.win);
      add('win', 95, c.length <= 2 ? 'It wins by force. Only one gap is left, and it has two ways through.' : `It wins by force. Every gap left in the chain has two answers, so {op} can't break it. If {op} plays in the highlighted area, reply inside the same area.`, c, 'win');
      out.wins = c;
    } else if (!Hm.semis.length && !Hm.win && HoA && (HoA.win || HoA.semis.length)) {
      const s = HoA.win || HoA.best.c;
      if (!(Ho.win || Ho.connected)) add('loses', 94, `It leaves {op} a forced win${HoA.best && !HoA.win ? ' starting at ' + at(HoA.best.m) : ''}. The highlighted cells show how it connects.`, cells(s), 'must');
      out.loses = { cells: cells(s), key: HoA.best && !HoA.win ? HoA.best.m : -1 };
    }
    if (Hm.semis.length && !HmA.win) add('missed', 93, `A forced win was available at ${at(Hm.best.m)}, and this isn't it.`, cells(Hm.best.c), 'win');
    if (Ho.must && Ho.must.n && !Ho.win && !HmA.win && !out.loses) {
      const z = cells(Ho.must);
      if (z.includes(m)) add('must', 88, z.length === 1 ? `It is the only move. {Op} was about to connect by force, and every one of those threats runs through ${at(m)}.` : `{Op} was threatening to connect by force. Only ${z.length} cells stop every threat, and this is one of them.`, z, 'must');
    }
    if (dead) add('dead', 90, 'The cell is dead. Whoever owns it, no winning chain could ever need it, so the move gives {op} a free turn.', [m], 'dead');
    // bridge repairs and intrusions
    if (last >= 0 && b[last] === op) for (let d = 0; d < 6; d++) {
      const x = ring[last * 6 + (d + 1) % 6], p = ring[last * 6 + d], q = ring[last * 6 + (d + 2) % 6], c = v => v < 0 ? -v : b[v];
      if (x === m && c(p) === me && c(q) === me) { add('save', 80, `{Op} broke into {my} bridge at ${at(last)}. This is the other half, so the link holds.`, [p, q, last, m].filter(v => v >= 0), 'bridge'); break; }
    }
    for (let d = 0; d < 6; d++) {
      const x = ring[m * 6 + (d + 1) % 6], p = ring[m * 6 + d], q = ring[m * 6 + (d + 2) % 6], c = v => v < 0 ? -v : b[v];
      if (x >= 0 && !b[x] && c(p) === op && c(q) === op) { add('intrude', HmA.win ? 20 : 38, `It breaks into {op}'s bridge, so {op} must answer at ${at(x)}. {My} stone comes with tempo, which only helps if the stone is useful later.`, [m, x], 'tempo'); break; }
    }
    // links gained
    const links = [], cell = i => i >= S ? i : HmA.rep[i], X = HmA.rep[m];
    const targets = new Map();
    for (let i = 0; i < S; i++) if (a[i] === me && HmA.rep[i] !== X && !targets.has(HmA.rep[i])) targets.set(HmA.rep[i], i);
    targets.set(S, S); targets.set(S + 1, S + 1);
    const nameT = (t, i) => t === S ? '{E0}' : t === S + 1 ? '{E1}' : `{my} stone at ${at(i)}`;
    // merged groups by direct contact
    const touch = new Set(); let te = null;
    for (let d = 0; d < 6; d++) { const v = ring[m * 6 + d]; if (v >= 0 && b[v] === me) touch.add(Hm.rep[v]); else if (v < 0) { const e = g.edgeOf(m, d, me); if (e >= 0) touch.add(S + e), te = e; } }
    if (touch.size > 1) add('join', 62, 'It solidly joins {my} groups that were separate.', [m], 'link');
    for (const [t, i] of targets) {
      if (t === X || touch.has(t)) continue;
      const c = HmA.get(X, t); if (!c) continue;
      const cs = cells(c); let near = i;
      if (t < S) { let bd = 99; for (let j = 0; j < S; j++) if (a[j] === me && HmA.rep[j] === t) { const D = Math.max(Math.abs((j / N | 0) - (m / N | 0)), Math.abs(j % N - m % N)); if (D < bd) { bd = D; near = j; } } }
      // was it already linked before, through a touching group?
      let old = false; for (const u of touch) if (u !== t && Hm.get(u, t)) old = true;
      if (!old) links.push({ t, near, cs });
    }
    links.sort((p, q) => p.cs.length - q.cs.length);
    let nl = 0;
    for (const L of links) {
      if (nl >= 3) break;
      const edge = L.t >= S, rows = edge ? (L.t === S ? line(m) : N - 1 - line(m)) + 1 : 0;
      if (edge && L.cs.length > 26) continue;
      nl++;
      if (edge) add('edge', 60 - nl, L.cs.length <= 2 && rows === 2 ? `It is already joined to ${nameT(L.t)}. From the second row it has two ways down, and {op} can only block one.` : `It is already joined to ${nameT(L.t)} from row ${rows}. The highlighted cells are an edge template: {op} can play first anywhere in it and the stone still gets there.`, L.cs, 'edge');
      else if (L.cs.length === 2) add('bridge', 64 - nl, `It makes a bridge to ${nameT(L.t, L.near)}. Two empty cells join them, so if {op} takes one, take the other.`, [L.near, ...L.cs], 'bridge');
      else add('vlink', 52 - nl, `It is safely linked to ${nameT(L.t, L.near)}, even if {op} moves first in the highlighted cells.`, [L.near, ...L.cs], 'link');
    }
    // ladder
    for (const dir of [-1, 1]) for (const e of [0, 1]) {
      const row = e ? N - 1 - line(m) : line(m); if (row < 1 || row > 3) continue;
      const step = me === 1 ? dir : dir * N, back = m - step, k = me === 1 ? m % N : m / N | 0;
      if (k - dir < 0 || k - dir >= N || b[back] !== me) continue;
      const under = d => { for (let q = 0; q < 6; q++) { const v = ring[d * 6 + q]; if (v >= 0 && b[v] === op && (e ? N - 1 - line(v) : line(v)) === row - 1) return true; } return false; };
      if (under(back) && !HmA.get(X, S + e)) { add('ladder', 45, `It runs a ladder along row ${row + 1}. Each step forces {op} to answer underneath, but it only pays if one of {my} stones waits ahead as an escape.`, [back, m], 'ladder'); }
    }
    // race numbers
    const gain = d0.d - d1.d, block = o1.d - o0.d;
    if (!HmA.win) {
      if (block > 0 && gain > 0) add('dual', 66 + block * 3, `It does two jobs. {My} shortest route drops from ${d0.d} to ${d1.d} stones, and {op}'s grows from ${o0.d} to ${o1.d}.`, d1.path, 'both');
      else if (block > 0) add('block', 50 + block * 5, `It gets in {op}'s way. {Op} now needs ${o1.d > 90 ? 'a new route' : o1.d + ' more stones instead of ' + o0.d}.`, o0.path, 'block');
      else if (gain > 0) add('gain', 40, `It shortens {my} own route: ${d1.d} more ${d1.d === 1 ? 'stone' : 'stones'} needed instead of ${d0.d}.`, d1.path, 'route');
      else if (!R.length) add('quiet', 30, `It doesn't shorten {my} route (still ${d1.d} stones) or lengthen {op}'s (still ${o1.d}).`, d1.path, 'slow');
    }
    const n = board.filter(x => x).length, r = m / N | 0, c = m % N, mid = (N - 1) / 2;
    if (n <= 3 && Math.max(Math.abs(r - mid), Math.abs(c - mid)) <= 2) add('centre', 48, 'It holds the centre, where a stone reaches toward both edges and blocks in every direction.', [m], 'centre');
    // blocking too close
    if (last >= 0 && b[last] === op && !out.loses && block <= 0 && !HmA.win && !R.some(x => x.k === 'save')) {
      let adj = false; for (let d = 0; d < 6; d++) if (ring[m * 6 + d] === last) adj = true;
      if (adj) add('close', 42, `It touches the stone at ${at(last)}, and a touching block is easy to step around. Blocking from further away usually works better.`, [last, m], 'block');
    }
    if (last >= 0 && b[last] === op && block > 0) {
      const dr = Math.abs((last / N | 0) - r) + Math.abs(last % N - c); let adj = false; for (let d = 0; d < 6; d++) if (ring[m * 6 + d] === last) adj = true;
      if (!adj && dr <= 5) add('classic', 44, `It blocks from a distance. {Op}'s stone at ${at(last)} can't just step around it.`, [last, m], 'block');
    }
    R.sort((p, q) => q.w - p.w);
    out.path = d1.path; out.opath = o1.path;
    return out;
  }

  // ---------- full analysis of a position ----------
  async function analyze(q, tick) {
    const N = q.N, g = geom(N), b = Int8Array.from(q.board), me = q.me, op = 3 - me, ms = q.ms || 1500;
    const st = status(g, b, me, Math.max(160, ms * 0.35));
    const d = distance(g, b, me), o = distance(g, b, op);
    const base = {
      me, proven: st.proven, must: st.must, dist: d.d, odist: o.d, path: d.path, opath: o.path, links: d.links, olinks: o.links,
      myThreat: st.mine.win ? cells(st.mine.win) : st.mine.best ? cells(st.mine.best.c) : null,
      theirThreat: st.theirs.win ? cells(st.theirs.win) : st.theirs.best ? cells(st.theirs.best.c) : null,
      theirKey: st.theirs.best ? st.theirs.best.m : -1
    };
    let allow = null;
    const winners = st.proven === 1 ? new Set(st.mine.semis.map(s => s.m)) : null;
    if (st.must) allow = new Set(st.must);
    if (q.only) allow = new Set(q.only);
    else if (st.proven === 1 && st.mine.semis.length) allow = winners;
    const T = Tree(g, b, me, { allow, last: q.last });
    const report = () => {
      const L = T.list(), top = L.slice(0, 8).filter((x, i) => i < 3 || x.v > L[0].v * 0.02);
      let list = top.map(x => ({ m: x.m, v: x.v, p: winners && winners.has(x.m) ? 1 : st.proven === -1 ? 0 : calib(x.q), line: T.line(x.c, 7) }));
      if (winners && winners.size) { // shortest proven win first
        const size = {}; for (const s of st.mine.semis) size[s.m] = Math.min(size[s.m] || 99, s.c.n);
        list.sort((x, y) => (size[x.m] || 99) - (size[y.m] || 99));
      }
      const p = st.proven === 1 ? 1 : st.proven === -1 ? 0 : list.length ? list[0].p : 0.5;
      return Object.assign({ list, p, sims: T.sims }, base);
    };
    const end = Date.now() + (st.proven === 1 ? Math.min(ms * 0.3, 500) : ms * 0.65); let n = 0;
    while (Date.now() < end) {
      T.run(60, 1e9);
      if (tick) { if (await tick()) return null; if (q.live && ++n % 5 === 0) q.live(report()); }
    }
    return report();
  }

  return { geom, name, isDead, winPath, distance, connections, status, solve, Tree, botMove, explain, analyze, cells, BOTS, CAL, calib, seed: s => { rng = s >>> 0 || 1; } };
}

if (typeof module !== 'undefined') module.exports = hexEngine;
