/* 소의스플랜 · 앱 안의 미니게임 엔진
 *  1) 쌓기나무 세기  (사이드매치 A)
 *  2) 마방진        (패자부활전)
 *  3) 울타리 땅따먹기 (결승, TV에서 2인 대결)
 */
(function () {
  const mg = {};

  // 같은 seed면 모든 디벗에 같은 문제가 나오도록 하는 난수
  mg.rng = function (seed) {
    let a = (seed >>> 0) || 1;
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  const ri = (rnd, lo, hi) => lo + Math.floor(rnd() * (hi - lo + 1));

  // ================= 1) 쌓기나무 세기 =================
  // 뒤(왼쪽 위)일수록 높게 쌓아서 모든 기둥의 윗면이 보이게 만든다 → 답이 하나로 정해짐
  const CUBE_LEVELS = [
    { n: 3, h: 3 }, { n: 3, h: 4 }, { n: 4, h: 3 },
    { n: 4, h: 4 }, { n: 4, h: 5 }, { n: 5, h: 5 },
  ];
  mg.CUBE_COUNT = CUBE_LEVELS.length;
  mg.cubePuzzles = function (seed) {
    const rnd = mg.rng(seed);
    return CUBE_LEVELS.map(({ n, h }) => {
      let grid, total;
      do {
        grid = [];
        for (let r = 0; r < n; r++) {
          grid.push([]);
          for (let c = 0; c < n; c++) {
            const cap = Math.min(r ? grid[r - 1][c] : h, c ? grid[r][c - 1] : h);
            // 높은 쪽으로 치우치게 뽑되 가끔 0(빈 칸)도 나오게
            const v = r === 0 && c === 0 ? h : Math.max(0, cap - (rnd() < 0.55 ? 0 : ri(rnd, 1, 2)));
            grid[r].push(v);
          }
        }
        total = grid.flat().reduce((a, b) => a + b, 0);
      } while (total < n * 2 || grid.flat().filter((v) => v === 0).length > n);
      return { grid, total };
    });
  };
  mg.cubeSVG = function (grid, px = 300) {
    const n = grid.length;
    const maxH = Math.max(...grid.flat(), 1);
    const s = 30, a = s * 0.866, b = s * 0.5;
    const faces = [];
    const cells = [];
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) cells.push([r, c]);
    cells.sort((p, q) => p[0] + p[1] - (q[0] + q[1]));
    let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
    const poly = (pts, fill) => {
      for (const [x, y] of pts) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
      faces.push(`<polygon points="${pts.map((p) => p.map((v) => v.toFixed(1)).join(',')).join(' ')}" fill="${fill}"/>`);
    };
    for (const [r, c] of cells) {
      for (let z = 0; z < grid[r][c]; z++) {
        const X = (c - r) * a, Y = (c + r) * b - (z + 1) * s;
        poly([[X, Y], [X + a, Y + b], [X, Y + 2 * b], [X - a, Y + b]], '#f3d27a');
        poly([[X - a, Y + b], [X, Y + 2 * b], [X, Y + 2 * b + s], [X - a, Y + b + s]], '#c9962f');
        poly([[X, Y + 2 * b], [X + a, Y + b], [X + a, Y + b + s], [X, Y + 2 * b + s]], '#8a5d14');
      }
    }
    // 바닥 판
    const fl = [[0, 0], [0, n], [n, n], [n, 0]].map(([r, c]) => [(c - r) * a, (c + r) * b]);
    const floor = `<polygon points="${fl.map((p) => p.join(',')).join(' ')}" fill="rgba(255,255,255,.06)" stroke="rgba(255,255,255,.25)" stroke-width="1"/>`;
    for (const [x, y] of fl) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
    minY = Math.min(minY, -maxH * s);
    const pad = 8;
    const vb = `${(minX - pad).toFixed(0)} ${(minY - pad).toFixed(0)} ${(maxX - minX + pad * 2).toFixed(0)} ${(maxY - minY + pad * 2).toFixed(0)}`;
    return `<svg viewBox="${vb}" style="width:100%;max-width:${px}px;display:block;margin:0 auto" stroke="#1a1206" stroke-width="1.2" stroke-linejoin="round">${floor}${faces.join('')}</svg>`;
  };

  // ================= 2) 마방진 =================
  const BASE = [[2, 7, 6], [9, 5, 1], [4, 3, 8]]; // 가로·세로·대각선 합 15
  function variant(k) {
    let m = BASE.map((r) => r.slice());
    const rot = (x) => x[0].map((_, c) => x.map((row) => row[c]).reverse());
    for (let i = 0; i < k % 4; i++) m = rot(m);
    if (k >= 4) m = m.map((r) => r.slice().reverse());
    return m;
  }
  // 문제 3개: 힌트 4칸 → 힌트 2칸 → 2~10으로 만드는 합 18 마방진(힌트 2칸)
  mg.MAGIC_COUNT = 3;
  mg.magicPuzzles = function (seed) {
    const rnd = mg.rng(seed + 7);
    const pick = () => variant(ri(rnd, 0, 7));
    const p1 = pick(), p2 = pick(), p3 = pick().map((r) => r.map((v) => v + 1));
    const corner = [[0, 0], [0, 2], [2, 0], [2, 2]][ri(rnd, 0, 3)];
    const edgeNext = ([r, c]) => (rnd() < 0.5 ? [r, 1] : [1, c]); // 그 모서리 바로 옆 칸 → 답이 하나
    const g = (m, cells) => m.map((row, r) => row.map((v, c) => (cells.some(([y, x]) => y === r && x === c) ? v : 0)));
    const c2 = [[0, 0], [0, 2], [2, 0], [2, 2]][ri(rnd, 0, 3)];
    const c3 = [[0, 0], [0, 2], [2, 0], [2, 2]][ri(rnd, 0, 3)];
    return [
      { nums: [1, 2, 3, 4, 5, 6, 7, 8, 9], target: 15, given: g(p1, [[1, 1], corner, edgeNext(corner), [2 - corner[0], 1]]) },
      { nums: [1, 2, 3, 4, 5, 6, 7, 8, 9], target: 15, given: g(p2, [c2, edgeNext(c2)]) },
      { nums: [2, 3, 4, 5, 6, 7, 8, 9, 10], target: 18, given: g(p3, [c3, edgeNext(c3)]) },
    ];
  };
  mg.magicOK = function (cells, pz) {
    const f = cells.flat();
    if (f.some((v) => !v)) return false;
    if ([...f].sort((x, y) => x - y).join() !== pz.nums.join()) return false;
    const T = pz.target, m = cells;
    const lines = [...m, ...[0, 1, 2].map((c) => m.map((r) => r[c])), [m[0][0], m[1][1], m[2][2]], [m[0][2], m[1][1], m[2][0]]];
    return lines.every((l) => l[0] + l[1] + l[2] === T);
  };

  // ================= 3) 울타리 땅따먹기 =================
  /* 규칙
   * - 7×7 판. 각자 말 2개를 놓고 시작하고, 처음에 번갈아 2개씩 더 놓는다(총 4개).
   * - 내 차례: 내 말 하나를 0~2칸(가로·세로) 움직이고, 도착한 칸의 네 변 중 한 곳에 울타리를 세운다.
   *   말은 울타리와 다른 말을 지나갈 수 없다.
   * - 모든 구역이 한 사람의 말만 품게 되면 끝. 내 말만 있는 구역의 칸 수가 내 점수.
   */
  const N = 7;
  mg.WALL_N = N;
  const wk = (t, r, c) => `${t}${r}_${c}`; // h: (r,c) 아래쪽 변, v: (r,c) 오른쪽 변
  function blocked(st, r, c, dr, dc) {
    const W = st.walls || {};
    if (dr === 1) return !!W[wk('h', r, c)];
    if (dr === -1) return !!W[wk('h', r - 1, c)];
    if (dc === 1) return !!W[wk('v', r, c)];
    return !!W[wk('v', r, c - 1)];
  }
  const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const inB = (r, c) => r >= 0 && c >= 0 && r < N && c < N;
  const occ = (st, r, c) => (st.pieces || []).findIndex((p) => p.r === r && p.c === c);

  mg.wallNew = function () {
    return {
      phase: 'place', turn: 'a', placeLeft: { a: 2, b: 2 },
      pieces: [{ o: 'a', r: 1, c: 1 }, { o: 'a', r: 5, c: 5 }, { o: 'b', r: 1, c: 5 }, { o: 'b', r: 5, c: 1 }],
      walls: {}, moves: 0,
    };
  };
  mg.wallEdgesFree = function (st, r, c) {
    const out = []; const W = st.walls || {};
    if (r < N - 1 && !W[wk('h', r, c)]) out.push(['h', r, c]);
    if (r > 0 && !W[wk('h', r - 1, c)]) out.push(['h', r - 1, c]);
    if (c < N - 1 && !W[wk('v', r, c)]) out.push(['v', r, c]);
    if (c > 0 && !W[wk('v', r, c - 1)]) out.push(['v', r, c - 1]);
    return out;
  };
  // 말 i가 갈 수 있는 칸 (0~2칸, 도착해서 울타리를 세울 변이 있어야 함)
  mg.wallReach = function (st, i) {
    const p = st.pieces[i];
    const seen = new Map([[p.r * N + p.c, 0]]);
    const q = [[p.r, p.c, 0]];
    while (q.length) {
      const [r, c, d] = q.shift();
      if (d === 2) continue;
      for (const [dr, dc] of DIRS) {
        const y = r + dr, x = c + dc;
        if (!inB(y, x) || blocked(st, r, c, dr, dc) || occ(st, y, x) >= 0 || seen.has(y * N + x)) continue;
        seen.set(y * N + x, d + 1); q.push([y, x, d + 1]);
      }
    }
    return [...seen.keys()].map((k) => [Math.floor(k / N), k % N]).filter(([r, c]) => mg.wallEdgesFree(st, r, c).length);
  };
  mg.wallCanMove = (st, who) => st.pieces.some((p, i) => p.o === who && mg.wallReach(st, i).length);
  mg.wallRegions = function (st) {
    const id = Array(N * N).fill(-1); const regs = [];
    for (let s = 0; s < N * N; s++) {
      if (id[s] >= 0) continue;
      const reg = { cells: 0, a: 0, b: 0 }; const q = [s]; id[s] = regs.length;
      while (q.length) {
        const k = q.pop(); const r = Math.floor(k / N), c = k % N;
        reg.cells++;
        const pi = occ(st, r, c); if (pi >= 0) reg[st.pieces[pi].o]++;
        for (const [dr, dc] of DIRS) {
          const y = r + dr, x = c + dc;
          if (!inB(y, x) || blocked(st, r, c, dr, dc) || id[y * N + x] >= 0) continue;
          id[y * N + x] = regs.length; q.push(y * N + x);
        }
      }
      regs.push(reg);
    }
    return { id, regs };
  };
  mg.wallScore = function (st) {
    const { regs } = mg.wallRegions(st);
    const sc = { a: 0, b: 0 };
    let mixed = false;
    for (const g of regs) {
      if (g.a && g.b) mixed = true;
      else if (g.a) sc.a += g.cells;
      else if (g.b) sc.b += g.cells;
    }
    return { ...sc, over: !mixed };
  };
  // 행동 적용 (새 상태를 돌려줌, 잘못된 행동이면 null)
  mg.wallPlace = function (st, r, c) {
    if (st.phase !== 'place' || !inB(r, c) || occ(st, r, c) >= 0) return null;
    const n = JSON.parse(JSON.stringify(st));
    n.pieces.push({ o: n.turn, r, c });
    n.placeLeft[n.turn]--;
    const other = n.turn === 'a' ? 'b' : 'a';
    if (n.placeLeft[other] > 0) n.turn = other;
    else if (n.placeLeft[n.turn] <= 0) { n.phase = "move"; n.turn = "b"; } // A가 먼저 놓았으니 움직이기는 B부터
    return n;
  };
  mg.wallMove = function (st, i, r, c, edge) {
    if (st.phase !== 'move' || !st.pieces[i] || st.pieces[i].o !== st.turn) return null;
    if (!mg.wallReach(st, i).some(([y, x]) => y === r && x === c)) return null;
    const n = JSON.parse(JSON.stringify(st));
    n.walls = n.walls || {};
    n.pieces[i].r = r; n.pieces[i].c = c;
    if (!mg.wallEdgesFree(n, r, c).some((e) => e.join() === edge.join())) return null;
    n.walls[wk(edge[0], edge[1], edge[2])] = n.turn;
    n.moves++;
    const sc = mg.wallScore(n);
    if (sc.over) { n.phase = 'over'; n.score = { a: sc.a, b: sc.b }; return n; }
    const other = n.turn === 'a' ? 'b' : 'a';
    if (mg.wallCanMove(n, other)) n.turn = other;
    else if (!mg.wallCanMove(n, n.turn)) { n.phase = 'over'; n.score = { a: sc.a, b: sc.b }; }
    return n;
  };
  mg.wallKey = wk;

  /* 판 그리기. opts: { sel, dest, reach:[[r,c]], edges:[[t,r,c]], interactive, px } */
  mg.wallSVG = function (st, opts = {}) {
    const cs = 60, P = 14, W = N * cs + P * 2;
    const reach = new Set((opts.reach || []).map(([r, c]) => r + ',' + c));
    const { id, regs } = mg.wallRegions(st);
    const owner = (k) => { const g = regs[id[k]]; return g.a && !g.b ? 'a' : g.b && !g.a ? 'b' : ''; };
    const col = { a: '#ff4d6d', b: '#f3c969' };
    const out = [];
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      const x = P + c * cs, y = P + r * cs; const o = owner(r * N + c);
      const isReach = reach.has(r + ',' + c);
      const isDest = opts.dest && opts.dest[0] === r && opts.dest[1] === c;
      const fill = isDest ? 'rgba(120,220,160,.45)' : isReach ? 'rgba(120,220,160,.2)' : o ? (o === 'a' ? 'rgba(255,77,109,.13)' : 'rgba(243,201,105,.13)') : 'rgba(255,255,255,.035)';
      out.push(`<rect x="${x + 2}" y="${y + 2}" width="${cs - 4}" height="${cs - 4}" rx="6" fill="${fill}" ${opts.interactive ? `data-act="wallCell" data-arg="${r},${c}" style="cursor:pointer"` : ''}/>`);
    }
    for (const [k, who] of Object.entries(st.walls || {})) {
      const t = k[0]; const [r, c] = k.slice(1).split('_').map(Number);
      const x1 = t === 'h' ? P + c * cs + 3 : P + (c + 1) * cs, y1 = t === 'h' ? P + (r + 1) * cs : P + r * cs + 3;
      const x2 = t === 'h' ? x1 + cs - 6 : x1, y2 = t === 'h' ? y1 : y1 + cs - 6;
      out.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${col[who] || '#fff'}" stroke-width="7" stroke-linecap="round"/>`);
    }
    st.pieces.forEach((p, i) => {
      const cx = P + p.c * cs + cs / 2, cy = P + p.r * cs + cs / 2;
      const sel = opts.sel === i;
      out.push(`<circle cx="${cx}" cy="${cy}" r="${cs * 0.3}" fill="${col[p.o]}" stroke="${sel ? '#fff' : '#111'}" stroke-width="${sel ? 5 : 2}" ${opts.interactive ? `data-act="wallCell" data-arg="${p.r},${p.c}" style="cursor:pointer"` : ''}/>`);
    });
    for (const [t, r, c] of opts.edges || []) {
      const x = t === 'h' ? P + c * cs + cs / 2 : P + (c + 1) * cs, y = t === 'h' ? P + (r + 1) * cs : P + r * cs + cs / 2;
      out.push(`<g data-act="wallEdge" data-arg="${t},${r},${c}" style="cursor:pointer"><rect x="${t === 'h' ? x - cs / 2 + 4 : x - 10}" y="${t === 'h' ? y - 10 : y - cs / 2 + 4}" width="${t === 'h' ? cs - 8 : 20}" height="${t === 'h' ? 20 : cs - 8}" rx="6" fill="rgba(255,255,255,.85)"/></g>`);
    }
    return `<svg viewBox="0 0 ${W} ${W}" style="width:100%;max-width:${opts.px || 560}px;display:block;margin:0 auto;background:#0d0d12;border:2px solid #333;border-radius:14px">${out.join('')}</svg>`;
  };

  window.SQ = window.SQ || {};
  window.SQ.mg = mg;
})();
