// Mines positions with one to three winning moves, every other move proven to lose.
// Usage: node tools/make-puzzles.js seed seconds [find]   (one JSON puzzle per line)
const E = require('../engine.js')(), g = E.geom(11), end = Date.now() + 1000 * process.argv[3];
E.seed(+process.argv[2] * 104729 + 7);
const stat = {}; const count = k => stat[k] = (stat[k] || 0) + 1;

function tryPuzzle(b, me, last, n, s) {
  if (!s.theirs.must || s.theirs.win) return count('no threat'), false;
  const must = E.cells(s.theirs.must), wins = [], keys = new Set(s.mine.semis.map(x => x.m));
  if (must.length < 3) return count('must<3'), false;
  for (const x of must) {
    if (!keys.has(x)) {
      b[x] = me; const r = E.solve(g, b, 3 - me, { end: Date.now() + 1500, ms: 70, tt: new Map() }, 3); b[x] = 0;
      if (r === 1) continue;
      if (!r) return count('unsolved'), false;
    }
    wins.push(x);
    if (wins.length > 3) return count('many wins'), false;
  }
  if (!wins.length || must.length < 2 * wins.length) return count('too easy'), false;
  const m = s.mine.semis.filter(x => wins.includes(x.m)).sort((p, q) => p.c.n - q.c.n)[0];
  if (!m) return count('odd'), false;
  const x = E.explain(11, b, me, m.m, last, 300);
  console.log(JSON.stringify({ b: Array.from(b).join(''), me, wins, m: m.m, last, n, must: must.length, size: m.c.n, tags: x.reasons.map(r => r.k), d: x.d0, o: x.o0 }));
  count('kept'); return true;
}

// 'find' mode: few moves win by force right away; the rest are not proven either way
function findPuzzle(b, me, last, n, s) {
  if (s.mine.best.c.n < 7) return count('short'), false;
  const wins = [];
  for (let i = 0; i < 121; i++) if (!b[i]) { b[i] = me; const p = E.connections(g, b, me, { ms: 60 }).win; b[i] = 0; if (p) wins.push(i); if (wins.length > 3) return count('many wins'), false; }
  const m = s.mine.semis.filter(x => wins.includes(x.m)).sort((p, q) => p.c.n - q.c.n)[0];
  if (!m) return count('odd'), false;
  const x = E.explain(11, b, me, m.m, last, 300);
  console.log(JSON.stringify({ b: Array.from(b).join(''), me, wins, m: m.m, last, n, must: 0, size: m.c.n, tags: x.reasons.map(r => r.k), d: x.d0, o: x.o0 }));
  count('kept'); return true;
}

while (Date.now() < end) {
  const b = new Int8Array(121); let me = 1, last = -1, n = 0, got = 0; count('games');
  while (Date.now() < end && n < 60 && got < 2) {
    if (n > 9) {
      const s = E.status(g, b, me, 110);
      if (s.mine.connected || s.theirs.connected || s.mine.win) break;
      if (s.proven === 1) { if (process.argv[4] === 'find' ? findPuzzle(b, me, last, n, s) : tryPuzzle(b, me, last, n, s)) got += process.argv[4] ? 2 : 1; }
    }
    const T = E.Tree(g, b, me, { last, cap: 400000 }); T.run(1e5, 700);
    const L = T.list(), p = L[Math.random() < 0.3 ? Math.min(L.length - 1, 1 + (Math.random() * 3 | 0)) : 0];
    b[p.m] = me; last = p.m; me = 3 - me; n++;
  }
}
console.error(JSON.stringify(stat));
