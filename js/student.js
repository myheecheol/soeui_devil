/* 소의스플랜 · 학생 화면 (디벗) */
(function () {
  const S = SQ.createSync();
  const R = SQ.RULES;
  const esc = SQ.esc;
  const Q = SQ.Q;
  const $ = (s) => document.querySelector(s);
  const store = S.mode === 'local' ? sessionStorage : localStorage;

  let G = {}, P = {}, A = {}, DEAL = {};
  let me = null;                 // 내 플레이어 id
  let lastKey = '';
  let lastPieces = null, lastStatus = null, lastNoticeT = 0;
  let pick = { c: null, bet: 1 };  // 퀴즈 선택 (다시 그려도 유지)
  let vote = { v: null, inv: null, n: 0 };
  let fbet = { pick: null, n: 1 };
  let tradeOpen = false;
  let unsubs = [];

  const now = () => S.now();
  const meP = () => (me && P[me]) || null;
  const isPrison = () => meP() && meP().status === 'prison';

  // ================= 시작 · 로그인 =================
  async function boot() {
    try { await S.init(); } catch (e) { $('#main').innerHTML = `<div class="card red-t">연결 실패: ${esc(e.message)}<br>인터넷 연결을 확인하고 새로고침하세요.</div>`; return; }
    S.on('players', (v) => { P = v || {}; afterData(); });
    S.on('game', (v) => { G = v || {}; afterData(); });
    S.on('answers', (v) => { A = v || {}; afterData(); });
    S.on('deal', (v) => { DEAL = v || {}; afterData(); });
    me = store.getItem('sq_me');
    if (me) listenMine();
    setInterval(tick, 250);
  }
  function listenMine() {
    unsubs.forEach((u) => u()); unsubs = [];
    unsubs.push(S.on('notice/' + me, (n) => {
      if (!n || n.t <= lastNoticeT) return;
      const first = lastNoticeT === 0 && now() - n.t > 8000;
      lastNoticeT = n.t;
      if (!first) toast(n.msg, n.kind);
    }));
  }

  function afterData() {
    if (me && Object.keys(P).length && !P[me]) { me = null; store.removeItem('sq_me'); }
    const p = meP();
    if (p) {
      if (lastPieces !== null && p.pieces !== lastPieces && p.status === lastStatus) (p.pieces > lastPieces ? SQ.sfx.gain : SQ.sfx.loss)();
      if (lastStatus && lastStatus !== p.status) {
        if (p.status === 'prison') { SQ.sfx.prison(); overlay('⛓ 감옥', '피스가 모두 사라졌어요. 감옥 미션으로 탈출하세요!', 3000, 'red-t'); }
        else { SQ.sfx.revive(); overlay('✦ 부활', '피스 1개로 돌아왔어요!', 2500, 'green-t'); }
      }
      lastPieces = p.pieces; lastStatus = p.status;
    }
    renderHead(); renderBar(); render();
  }

  async function login(pid) {
    const code = $('#code').value.trim();
    if (!/^\d{3}$/.test(code)) { $('#lgErr').textContent = '코드 3자리를 입력하세요.'; return; }
    try {
      if (S.mode === 'local') {
        const real = await S.get('secrets/codes/' + pid);
        if (String(real) !== code) throw new Error('code');
      }
      await S.set('claims/' + pid, { uid: S.uid(), code, t: now() }, true); // 틀린 코드는 규칙이 거부함 → 빨간 안내 없이 처리
      me = pid; store.setItem('sq_me', pid); listenMine(); lastKey = '';
      SQ.sfx.open(); afterData();
    } catch (e) {
      $('#lgErr').textContent = '코드가 맞지 않아요. 플레이어 카드를 다시 확인하세요.';
    }
  }

  // ================= 공통 UI =================
  function toast(msg, kind = '') {
    const d = document.createElement('div');
    d.className = 'toast ' + kind; d.style.fontSize = '1rem'; d.textContent = msg;
    $('#toasts').appendChild(d);
    setTimeout(() => d.remove(), 4500);
  }
  function overlay(big, sub, ms, cls = '') {
    $('#overlay').innerHTML = `<div class="overlay" data-act="closeOverlay"><div class="msg"><div class="big ${cls}" style="font-size:3.2rem">${esc(big)}</div><div style="font-size:1.1rem;margin-top:10px;padding:0 20px">${esc(sub)}</div></div></div>`;
    setTimeout(() => { $('#overlay').innerHTML = ''; }, ms);
  }
  function renderHead() {
    const p = meP();
    if (!p) { $('#head').innerHTML = `<div class="logo" style="font-size:1.2rem">소의<b>스</b><i>플랜</i></div>`; return; }
    $('#head').innerHTML = `<div class="who"><b>${esc(p.name)}</b><span class="gold-t">${SQ.marks(p)}</span><small>${esc(p.team)}모둠 · ${esc(SQ.phaseName(G.phase || 'lobby'))}</small></div>
      <span class="timer-s" id="tm"></span>
      ${p.status === 'prison' ? '<span class="badge red">⛓ 감옥</span>' : ''}${SQ.hex(p.pieces, (p.pieces ? '' : 'zero') + '')}`;
  }
  function renderBar() {
    const p = meP(); const bar = $('#bar');
    const btns = [];
    if (p && G.trading && p.status !== 'prison') btns.push(`<button class="gold" data-act="toggleTrade">🤝 거래 · 구원</button>`);
    if (p && G.offer && G.offer.open && p.status !== 'prison' && !(G.offer.acc || {})[me]) btns.push(`<button class="primary" data-act="acceptOffer">😈 제안 수락 (−${G.offer.cost})</button>`);
    bar.innerHTML = btns.join('');
    bar.classList.toggle('hidden', !btns.length);
  }

  // ================= 화면 고르기 =================
  function inRevival() { return G.revival && (G.revival.part || []).includes(me); }
  function screen() {
    if (!me || !meP()) return 'login';
    const ph = G.phase || 'lobby';
    const prison = isPrison();
    if (ph === 'lobby') return 'lobby';
    if (ph === 'awards') return 'awards';
    if (ph === 'sideB') return 'quiz';
    if (ph === 'revival') return inRevival() ? (G.revival.mode === 'magic' ? 'revMagic' : (G.revival.done ? 'wait' : 'quiz')) : (prison ? 'prison' : 'wait');
    if (prison && ph === 'sideA' && G.sideA && G.sideA.state === 'play' && !saDone()) return 'sideA'; // 감옥에서도 모둠 1등이면 부활
    if (prison) return ph === 'mm3' ? 'mm3' : 'prison';
    if (ph === 'mm1') return 'quiz';
    return ph; // sideA, mm2, mm3, final
  }

  function viewKey(sc) {
    const p = meP() || {};
    const z = G.quiz || {};
    const parts = [sc, G.phase, p.status, p.prisonCount, tradeOpen, JSON.stringify(G.offer && G.offer.open)];
    if (sc === 'quiz') parts.push(z.key, z.qi, z.state, JSON.stringify(myAns()), JSON.stringify(pick), p.pieces);
    if (sc === 'mm2') parts.push(JSON.stringify(G.mm2), JSON.stringify(DEAL[me]));
    if (sc === 'mm3') parts.push(JSON.stringify(G.mm3), JSON.stringify(vote), JSON.stringify(mm3Mine()), JSON.stringify(teamSub()));
    if (sc === 'final') parts.push(JSON.stringify(G.final), JSON.stringify(fbet), JSON.stringify((A.final_bet || {})[me]));
    if (sc === 'awards' || sc === 'lobby' || sc === 'wait') parts.push(JSON.stringify(P));
    if (sc === 'revMagic') parts.push(JSON.stringify(G.revival), JSON.stringify(rmState()), rmUI.sel, rmUI.msg);
    if (sc === 'login') parts.push(Object.keys(P).join());
    if (sc === 'sideA') parts.push(JSON.stringify(G.sideA), JSON.stringify(saState()), saUI.msg);
    return parts.join('|');
  }

  function render() {
    const sc = screen();
    const key = viewKey(sc);
    if (key === lastKey) return;
    lastKey = key;
    // 입력 중인 글은 보존
    const keep = {}; document.querySelectorAll('#main [data-keep]').forEach((el) => { keep[el.id] = el.value; });
    let html = (V[sc] || V.wait)();
    if (tradeOpen && meP() && G.trading && !isPrison()) html = tradeView() + html;
    $('#main').innerHTML = html;
    for (const [id, v] of Object.entries(keep)) { const el = document.getElementById(id); if (el && !el.value) el.value = v; }
    if (sc === 'prison') prison.mount();
    else prison.unmount();
  }

  // ================= 화면들 =================
  function myAns() { const z = G.quiz; if (!z || z.qi < 0) return null; return (A[`${z.key}_${z.qi}`] || {})[me] || null; }
  const qById = (key, id) => ({ mm1: Q().hiddenMedia, sideB: Q().social, revival: Q().survival }[key] || []).find((q) => q.id === id);

  const V = {};
  V.login = () => {
    const byTeam = {};
    for (const [id, p] of Object.entries(P)) (byTeam[p.team] = byTeam[p.team] || []).push([id, p]);
    if (!Object.keys(P).length) return `<div class="card"><h2>잠시만요!</h2><p class="dim">선생님이 아직 게임을 준비하고 있어요.</p></div>`;
    return `<div class="card"><h2>플레이어 접속</h2><p class="dim">내 이름을 누르고, 플레이어 카드의 <b>접속 코드 3자리</b>를 입력하세요.</p>
      ${Object.keys(byTeam).sort().map((t) => `<h3 style="margin-top:12px">${esc(t)}모둠</h3><div class="name-grid">${byTeam[t].map(([id, p]) => `<button data-act="pickName" data-arg="${id}">${esc(p.name)}</button>`).join('')}</div>`).join('')}
      <div id="codeBox" class="col hidden" style="margin-top:16px"><b id="codeWho"></b><input id="code" inputmode="numeric" maxlength="3" placeholder="접속 코드 3자리"><button class="primary" data-act="doLogin">입장</button><div id="lgErr" class="red-t"></div></div></div>`;
  };
  V.lobby = () => `<div class="card" style="text-align:center"><div class="logo" style="font-size:2.4rem">소의<b>스</b><i>플랜</i></div>
      <p style="font-size:1.2rem">입장 완료! 선생님 화면을 보세요.</p>${SQ.hex(meP().pieces, 'big')}<p class="dim">시작 피스</p></div>
    <div class="card"><b class="gold-t">생존 규칙</b><ul style="line-height:1.8;padding-left:18px;margin:8px 0 0">
      <li>피스는 <b>점수이자 목숨</b>. 0개가 되면 <span class="red-t">감옥</span>.</li>
      <li>감옥 탈출: 어려운 문제 <b>${R.prisonNeedFirst}연속 정답</b> (두 번째부터 ${R.prisonNeedAgain}연속). 틀리면 처음부터 + ${R.prisonLock}초 잠금.</li>
      <li>부활하면 피스는 <b>언제나 1개</b>. 부활 표식 ✦이 붙어요.</li>
      <li>거래 시간에는 친구에게 피스를 주거나(최대 ${R.tradeMax}개), 감옥의 친구를 구원(${R.rescueCost}개)할 수 있어요.</li>
      <li>강요·협박은 반칙! 선생님이 되돌립니다.</li></ul></div>`;
  V.wait = () => `<div class="card" style="text-align:center"><p style="font-size:1.2rem">선생님 화면을 보세요 👀</p><p class="dim">${esc(SQ.phaseName(G.phase))}</p></div>`;

  V.quiz = () => {
    const z = G.quiz || {}; const p = meP();
    const title = SQ.phaseName(G.phase);
    if (z.state === 'ready' || z.qi < 0 || !z.qids) return `<div class="card"><h2>${esc(title)}</h2><p class="dim">곧 첫 문제가 나옵니다. 화면을 보세요!</p></div>`;
    if (z.state === 'end') return `<div class="card"><h2>${esc(title)}</h2><p>끝! 결과는 선생님 화면에서 확인하세요.</p></div>`;
    const q = qById(z.key, z.qids[z.qi]); if (!q) return V.wait();
    const mine = myAns();
    const part = (z.part || []).includes(me);
    const head = `<div class="row"><span class="badge">${z.qi + 1} / ${z.qids.length}</span>${q.devil ? '<span class="devil-tag">DEVIL ×2</span>' : ''}${q.type === 'majority' ? '<span class="badge gold">다수결 · 소수 쪽 −1</span>' : ''}</div><div class="q-text">${esc(q.text)}</div>`;
    if (!part) return `<div class="card">${head}<p class="dim">이 문제는 관전만 할 수 있어요.</p></div>`;
    if (z.state === 'reveal') {
      let res;
      if (!mine) res = '<p class="red-t">제출하지 않았어요.</p>';
      else if (q.type === 'majority') res = `<p>내 선택: <b>${esc(q.choices[mine.c])}</b> — 결과는 선생님 화면에서!</p>`;
      else res = mine.c === q.answer ? `<p class="green-t" style="font-size:1.4rem">⭕ 정답! ${z.key === 'mm1' ? '+' + mine.bet * (q.devil ? 2 : 1) : ''}</p>` : `<p class="red-t" style="font-size:1.4rem">❌ 오답 ${z.key === 'mm1' ? '−' + mine.bet * (q.devil ? 2 : 1) : ''}</p><p>정답: <b>${esc(q.choices[q.answer])}</b></p>`;
      return `<div class="card">${head}${res}</div>`;
    }
    if (z.state === 'closed') return `<div class="card">${head}<p class="gold-t">⏳ 마감! ${mine ? '제출 완료 — ' + esc(q.choices[mine.c]) + (mine.bet && z.key === 'mm1' && q.type !== 'majority' ? ` / 베팅 ${mine.bet}` : '') : '제출하지 못했어요.'}</p></div>`;
    // open
    if (pick.q !== z.key + z.qi) pick = { q: z.key + z.qi, c: mine ? mine.c : null, bet: mine ? mine.bet || 1 : 1 };
    const maxBet = Math.max(1, Math.min(3, p.pieces));
    const betUI = (z.key === 'mm1' && q.type !== 'majority') ? `<div><b>베팅</b> <span class="dim">(${q.devil ? '데블 문제: 결과 2배!' : '맞히면 +, 틀리면 −'})</span><div class="row bet-row" style="margin-top:6px">${[1, 2, 3].map((n) => `<button class="${pick.bet === n ? 'sel' : ''}" data-act="bet" data-arg="${n}" ${n > maxBet ? 'disabled' : ''}>${n}</button>`).join('')}</div></div>` : '';
    return `<div class="card col">${head}
      <div class="s-choices">${q.choices.map((c, i) => `<button class="${pick.c === i ? 'sel' : ''}" data-act="choose" data-arg="${i}">${esc(c)}</button>`).join('')}</div>
      ${betUI}
      <button class="primary" data-act="submitQuiz" ${pick.c === null ? 'disabled' : ''}>${mine ? '다시 제출' : '제출'}</button>
      ${mine ? `<p class="green-t">✔ 제출됨: ${esc(q.choices[mine.c])}${betUI ? ' / 베팅 ' + mine.bet : ''} (마감 전까지 바꿀 수 있어요)</p>` : ''}</div>`;
  };

  // ----- 쌓기나무 세기 (사이드 A) -----
  const saUI = { msg: '' };
  const saLSKey = () => `sq_sa_${(G.sideA || {}).seed}_${me}`;
  function saState() {
    const z = G.sideA || {}; if (!z.seed) return null;
    try { return JSON.parse(localStorage.getItem(saLSKey())) || { i: 0, score: 0, marks: [] }; } catch (e) { return { i: 0, score: 0, marks: [] }; }
  }
  const saDone = () => { const s = saState(); return !!(s && s.i >= SQ.mg.CUBE_COUNT); };
  V.sideA = () => {
    const z = G.sideA || {}; const done = z.done || {};
    const t = meP().team;
    const head = `<h2 style="margin:0">🧊 쌓기나무 세기</h2>`;
    const won = done[t] ? `<p class="green-t">🏆 우리 모둠 1등: ${esc((P[done[t]] || {}).name)}</p>` : '';
    if (!z.seed || z.state === 'ready') return `<div class="card col">${head}<p>쌓기나무가 모두 몇 개인지 세는 게임이에요. 보이지 않는 아래쪽 쌓기나무도 세야 해요!</p>
      <p>모둠에서 <b>많이 맞히고 빨리 푼 사람</b>이 모둠 1등 → <b class="gold-t">+${R.sideAReward}피스</b>${isPrison() ? ' (감옥에서는 부활)' : ''}</p><p class="dim">선생님이 시작하면 문제가 나와요.</p>${won}</div>`;
    const s = saState(); const pz = SQ.mg.cubePuzzles(z.seed);
    const marks = `<div class="row" style="gap:6px;justify-content:center">${pz.map((_, i) => `<span class="badge ${s.marks[i] === 1 ? 'green' : s.marks[i] === 0 ? 'red' : ''}">${i + 1}</span>`).join('')}</div>`;
    if (s.i >= pz.length || z.state === 'end') {
      const ans = z.state === 'end' ? `<div class="card" style="background:var(--panel2)"><b>정답</b><div class="row" style="gap:10px;flex-wrap:wrap;margin-top:6px">${pz.map((p, i) => `<span>${i + 1}번: <b>${p.total}개</b></span>`).join('')}</div></div>` : '';
      return `<div class="card col">${head}${marks}<p style="font-size:1.3rem;text-align:center">${s.i >= pz.length ? '끝! ' : '마감! '}<b class="gold-t">${s.score} / ${pz.length}</b> 맞혔어요</p>${z.state === 'end' ? '' : '<p class="dim" style="text-align:center">결과는 선생님 화면에서!</p>'}${ans}${won}</div>`;
    }
    const p = pz[s.i];
    return `<div class="card col">${head}${marks}
      <p style="text-align:center;margin:4px 0"><b>${s.i + 1}번</b> · 쌓기나무는 모두 몇 개일까요?</p>
      ${SQ.mg.cubeSVG(p.grid, 320)}
      <div class="row"><input id="saAns" data-keep inputmode="numeric" maxlength="3" placeholder="개수" style="flex:1;text-align:center;font-size:1.5rem"><button class="primary" data-act="saSubmit">제출</button></div>
      ${saUI.msg}<p class="dim" style="margin:0">한 번 낸 답은 고칠 수 없어요. 빈 칸 아래에는 쌓기나무가 없어요.</p></div>`;
  };
  function saSubmit() {
    const z = G.sideA || {}; if (z.state !== 'play') return;
    const el = $('#saAns'); const v = Number(el && el.value);
    if (!el || el.value.trim() === '' || !Number.isFinite(v)) return toast('개수를 숫자로 입력하세요.', 'red');
    const s = saState(); const pz = SQ.mg.cubePuzzles(z.seed); if (s.i >= pz.length) return;
    const ok = v === pz[s.i].total;
    s.marks[s.i] = ok ? 1 : 0; s.score += ok ? 1 : 0; s.i++;
    localStorage.setItem(saLSKey(), JSON.stringify(s));
    S.set(`answers/sa${z.seed}/${me}`, { score: s.score, done: s.i, t: now() - (z.startAt || now()) });
    saUI.msg = ok ? '<p class="green-t" style="margin:0">⭕ 정답!</p>' : '<p class="red-t" style="margin:0">❌ 아쉬워요!</p>';
    (ok ? SQ.sfx.gain : SQ.sfx.loss)();
    el.value = '';
    render();
  }

  // ----- 마방진 (패자부활전) -----
  const rmUI = { sel: -1, msg: '' };
  const rmLSKey = () => `sq_rm_${((G.revival || {}).ms || {}).seed}_${me}`;
  function rmState() {
    const ms = (G.revival || {}).ms; if (!ms) return null;
    let s = null; try { s = JSON.parse(localStorage.getItem(rmLSKey())); } catch (e) { s = null; }
    if (!s) { const pz = SQ.mg.magicPuzzles(ms.seed); s = { i: 0, cells: pz[0].given.map((r) => r.slice()) }; }
    return s;
  }
  function rmSave(s) { localStorage.setItem(rmLSKey(), JSON.stringify(s)); }
  V.revMagic = () => {
    const z = G.revival || {}; const ms = z.ms;
    const head = `<h2 style="margin:0">🔥 패자부활전 · 마방진</h2>`;
    const win = (z.winners || []).includes(me) ? `<p class="green-t" style="font-size:1.3rem">🏆 통과! ${isPrison() ? '' : '+' + R.revivalReward}</p>` : '';
    if (!ms) return `<div class="card col">${head}<p>빈칸에 수를 넣어 <b>가로·세로·대각선</b> 세 수의 합이 모두 같게 만드세요. 3문제를 많이, 빨리 푼 ${R.revivalWinners}명이 승리!</p><p class="dim">선생님이 시작하면 문제가 나와요.</p>${win}</div>`;
    const pz = SQ.mg.magicPuzzles(ms.seed); const s = rmState();
    const prog = `<div class="row" style="gap:6px;justify-content:center">${pz.map((_, i) => `<span class="badge ${i < s.i ? 'green' : ''}">${i + 1}</span>`).join('')}</div>`;
    if (s.i >= pz.length) return `<div class="card col">${head}${prog}<p style="font-size:1.3rem;text-align:center" class="gold-t">3문제 모두 완성! 🎉</p><p class="dim" style="text-align:center">결과는 선생님 화면에서!</p>${win}</div>`;
    if (ms.state === 'end' || z.done) return `<div class="card col">${head}${prog}<p style="text-align:center">마감! ${s.i}문제 완성</p>${win}</div>`;
    const p = pz[s.i]; const m = s.cells;
    const used = new Set(m.flat().filter(Boolean));
    const sum = (a) => a.every(Boolean) ? a.reduce((x, y) => x + y, 0) : '';
    const sc = (v) => `<div style="display:flex;align-items:center;justify-content:center;color:${v === '' ? 'var(--dim)' : v === p.target ? 'var(--green, #4ade80)' : 'var(--red2)'};font-weight:700">${v === '' ? '·' : v}</div>`;
    let grid = '';
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        const k = r * 3 + c; const giv = p.given[r][c];
        grid += `<button style="height:72px;font-size:2rem;font-weight:800;${giv ? 'background:var(--panel2);color:var(--gold);opacity:1;cursor:default' : ''}${rmUI.sel === k ? ';outline:3px solid var(--gold)' : ''}" ${giv ? 'disabled' : `data-act="rmCell" data-arg="${k}"`}>${m[r][c] || ''}</button>`;
      }
      grid += sc(sum(m[r]));
    }
    for (let c = 0; c < 3; c++) grid += sc(sum(m.map((row) => row[c])));
    grid += sc(sum([m[0][0], m[1][1], m[2][2]]));
    const pad = p.nums.map((n) => `<button style="font-size:1.4rem;padding:10px 0" data-act="rmNum" data-arg="${n}" class="${used.has(n) ? 'ghost' : ''}">${n}</button>`).join('');
    return `<div class="card col">${head}${prog}
      <p style="text-align:center;margin:4px 0"><b>${s.i + 1}번</b> · ${p.nums[0]}~${p.nums[p.nums.length - 1]}을 한 번씩 · 합 <b class="gold-t">${p.target}</b></p>
      <div style="display:grid;grid-template-columns:repeat(3,1fr) 44px;gap:6px;max-width:330px;margin:0 auto;width:100%">${grid}</div>
      <p class="dim" style="margin:0;text-align:center;font-size:.85rem">오른쪽·아래 숫자는 줄의 합 (마지막은 대각선)</p>
      <div style="display:grid;grid-template-columns:repeat(5,1fr);gap:6px">${pad}<button data-act="rmNum" data-arg="0" style="font-size:1.3rem" title="지우기">⌫</button></div>
      ${rmUI.msg}${win}</div>`;
  };
  function rmPut(n) {
    const ms = (G.revival || {}).ms; if (!ms || ms.state !== 'play' || rmUI.sel < 0) return;
    const pz = SQ.mg.magicPuzzles(ms.seed); const s = rmState(); const p = pz[s.i]; if (!p) return;
    const r = Math.floor(rmUI.sel / 3), c = rmUI.sel % 3; if (p.given[r][c]) return;
    if (n) for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) if (s.cells[y][x] === n && !p.given[y][x]) s.cells[y][x] = 0; // 이미 쓴 수는 옮김
    s.cells[r][c] = n; rmUI.msg = '';
    // 다음 빈칸으로 자동 이동
    if (n) { const next = s.cells.flat().findIndex((v, k) => !v && k > rmUI.sel); rmUI.sel = next >= 0 ? next : s.cells.flat().findIndex((v) => !v); }
    if (s.cells.flat().every(Boolean)) {
      if (SQ.mg.magicOK(s.cells, p)) {
        s.i++; rmUI.sel = -1;
        if (pz[s.i]) s.cells = pz[s.i].given.map((row) => row.slice());
        S.set(`answers/rm${ms.seed}/${me}`, { solved: s.i, t: now() - (ms.startAt || now()) });
        rmUI.msg = '<p class="green-t" style="margin:0;text-align:center">⭕ 완성!</p>'; SQ.sfx.gain();
      } else { rmUI.msg = '<p class="red-t" style="margin:0;text-align:center">합이 모두 같지 않아요. 다시 바꿔 보세요!</p>'; }
    }
    rmSave(s); render();
  }

  V.mm2 = () => {
    const z = G.mm2 || {}; const c = DEAL[me];
    if (z.state === 'ready' || !c) return `<div class="card"><h2>🤫 침묵의 연합</h2><p class="dim">${z.state === 'ready' || !z.state ? '곧 비밀 조각 카드가 나눠집니다. 지금부터 말하면 안 돼요!' : '이번 판에는 카드를 받지 못했어요.'}</p></div>`;
    const team = (z.teams || []).findIndex((t) => t.m.includes(me));
    const fragText = c.joker ? '🃏 JOKER' : Q().telepathy[c.s][c.f];
    const cardHtml = `<div class="frag ${c.joker ? 'joker' : ''}">${esc(fragText)}</div>
      <div class="row" style="justify-content:space-between"><span>내 연합 번호</span><span class="big-num" style="font-size:2.6rem">${c.no}</span></div>
      ${c.joker ? '<p class="gold-t">조커는 어떤 문장의 빈 조각이든 대신할 수 있어요. 어느 연합에 들어갈지는 당신의 선택!</p>' : '<p class="dim">말하지 말고 카드를 보여 주세요. 같은 문장의 조각 3개를 모으세요.</p>'}`;
    if (team >= 0) return `<div class="card col"><h2>🤫 침묵의 연합</h2>${cardHtml}<p class="green-t" style="font-size:1.3rem">🔗 연합 완성! ${team + 1}등</p></div>`;
    if (z.state === 'done') return `<div class="card col"><h2>🤫 침묵의 연합</h2>${cardHtml}<p class="red-t">연합을 완성하지 못했어요.</p></div>`;
    return `<div class="card col"><h2>🤫 침묵의 연합</h2>${cardHtml}
      <div class="card" style="background:var(--panel2)"><b>연합 제출</b> <span class="dim">— 문장 순서대로 세 사람의 연합 번호 (내 번호 포함)</span>
      <div class="row" style="margin-top:8px">${[0, 1, 2].map((i) => `<input id="no${i}" data-keep inputmode="numeric" maxlength="2" placeholder="${i + 1}번째" style="flex:1;text-align:center;font-size:1.3rem">`).join('')}</div>
      <button class="primary" style="width:100%;margin-top:10px" data-act="submitMm2">연합 제출</button></div></div>`;
  };

  function mm3Key(kind) { return `mm3_${(G.mm3 || {}).round || 0}_${kind}`; }
  function mm3Mine() { return (A[mm3Key('vote')] || {})[me] || null; }
  function teamSub() {
    const subs = A[mm3Key('sub')] || {}; let best = null;
    for (const [pid, s] of Object.entries(subs)) if (P[pid] && String(P[pid].team) === String(meP().team) && (!best || best.t < s.t)) best = { ...s, by: pid };
    return best;
  }
  V.mm3 = () => {
    const z = G.mm3 || {}; const h = Q().headlines[z.hi || 0] || {};
    const prisonNote = isPrison() ? '<p class="red-t">⛓ 감옥에 있어서 보상·투자는 받을 수 없지만, 모둠을 돕고 투표는 할 수 있어요.</p>' : '';
    const topic = `<div class="card"><span class="badge">${(z.round || 0) + 1}라운드</span><p style="font-size:1.15rem;font-weight:700">${esc(h.topic)}</p><p>독자: <b class="gold-t">${esc(h.reader)}</b></p></div>`;
    if (z.state === 'ready' || !z.state) return `<div class="card"><h2>📰 헤드라인 전쟁</h2><p class="dim">곧 기삿거리가 공개됩니다.</p>${prisonNote}</div>`;
    if (z.state === 'write') {
      const ts = teamSub();
      return topic + `<div class="card col"><b>우리 모둠 표제·부제</b><p class="dim" style="margin:0">독자가 관심을 가질 만한 말로, 핵심을 짧게! 모둠에서 한 사람이 써도 되고, 마지막에 제출한 것이 올라가요.</p>
        <input id="hTitle" data-keep maxlength="40" placeholder="표제 (40자 이내)">
        <input id="hSub" data-keep maxlength="60" placeholder="부제 (60자 이내)">
        <button class="primary" data-act="submitHeadline">제출</button>
        ${ts ? `<div class="headline"><div class="t">${esc(ts.title)}</div><div class="s">${esc(ts.sub)}</div></div><p class="green-t" style="margin:0">✔ ${esc((P[ts.by] || {}).name)}이(가) 제출한 내용</p>` : ''}${prisonNote}</div>`;
    }
    const entries = z.entries || [];
    const myLb = (entries.find((e) => String(e.team) === String(meP().team)) || {}).lb;
    if (z.state === 'vote') {
      const mine = mm3Mine();
      if (vote.r !== z.round) vote = { r: z.round, v: mine ? mine.v : null, inv: mine ? mine.inv : null, n: mine ? mine.n : 0 };
      const maxInv = isPrison() ? 0 : Math.max(0, Math.min(R.investMax, meP().pieces - 1));
      return topic + `<div class="card col"><b>1) 가장 매력적인 제목에 투표</b> <span class="dim">(우리 모둠 ${myLb || '-'} 제외)</span>
        ${entries.map((e) => `<button class="${vote.v === e.lb ? 'sel' : ''}" style="text-align:left" data-act="vote" data-arg="${e.lb}" ${e.lb === myLb ? 'disabled' : ''}><b>${e.lb}</b> ${esc(e.title)}<br><small class="dim">${esc(e.sub)}</small></button>`).join('')}
        <b style="margin-top:8px">2) 투자 <span class="dim">(우승할 것 같은 제목에 피스 0~${maxInv}개 · 우리 모둠도 가능)</span></b>
        <div class="row">${entries.map((e) => `<button class="mini ${vote.inv === e.lb ? 'sel' : ''}" data-act="inv" data-arg="${e.lb}" ${maxInv ? '' : 'disabled'}>${e.lb}</button>`).join('')}</div>
        <div class="row bet-row">${Array.from({ length: maxInv + 1 }, (_, n) => `<button class="${vote.n === n ? 'sel' : ''}" data-act="invN" data-arg="${n}">${n}</button>`).join('')}</div>
        <button class="primary" data-act="submitVote" ${!vote.v ? 'disabled' : ''}>${mine ? '다시 제출' : '제출'}</button>
        ${mine ? `<p class="green-t">✔ 투표 ${esc(mine.v)}${mine.n ? ` · 투자 ${esc(mine.inv)}에 ${mine.n}개` : ''}</p>` : ''}</div>`;
    }
    const w = z.winners || [];
    return topic + `<div class="card"><h3>결과</h3>${entries.map((e) => `<div class="headline ${w.includes(e.lb) ? 'win' : ''}" style="margin-bottom:8px"><span class="lb">${e.lb} · ${e.team}모둠 · ${(z.tally || {})[e.lb] || 0}표</span><div class="t">${esc(e.title)}</div><div class="s">${esc(e.sub)}</div></div>`).join('')}</div>`;
  };

  V.final = () => {
    const z = G.final || {}; const nm = (id) => (P[id] || {}).name || '?';
    const vs = `<div class="row" style="justify-content:center;font-size:1.5rem;font-weight:900"><span>${esc(nm(z.a))}</span><span class="red-t">VS</span><span>${esc(nm(z.b))}</span></div>`;
    if (me === z.a || me === z.b) return `<div class="card col" style="text-align:center"><h2>⚔ 당신은 결승 진출자!</h2>${vs}<p>선생님 컴퓨터 앞으로 나오세요.</p>${z.state === 'done' ? `<p class="gold-t" style="font-size:1.5rem">👑 ${esc(nm(z.winner))} 우승</p>` : ''}</div>`;
    const mine = (A.final_bet || {})[me];
    if (z.state === 'bet') {
      const maxB = Math.max(1, Math.min(R.finalBetMax, meP().pieces));
      return `<div class="card col"><h2>⚔ 결승 승자 예측</h2>${vs}
        <div class="row">${['a', 'b'].map((k) => `<button class="grow ${fbet.pick === k ? 'sel' : ''}" style="font-size:1.2rem" data-act="fpick" data-arg="${k}">${esc(nm(z[k]))}</button>`).join('')}</div>
        <div class="row bet-row">${Array.from({ length: maxB }, (_, i) => i + 1).map((n) => `<button class="${fbet.n === n ? 'sel' : ''}" data-act="fn" data-arg="${n}">${n}</button>`).join('')}</div>
        <button class="primary" data-act="submitFinal" ${!fbet.pick ? 'disabled' : ''}>${mine ? '다시 제출' : '예측 제출'}</button>
        ${mine ? `<p class="green-t">✔ ${esc(nm(z[mine.pick]))}에게 ${mine.n}개</p>` : ''}</div>`;
    }
    const board = z.wall ? (() => { const w = { ...z.wall, walls: z.wall.walls || {}, pieces: z.wall.pieces || [] }; const s = w.phase === 'over' ? w.score : SQ.mg.wallScore(w);
      return `<div class="row" style="justify-content:space-around;font-size:1.1rem"><span><span style="color:#ff4d6d">●</span> ${esc(nm(z.a))} <b>${s.a}</b>칸</span><span><span style="color:#f3c969">●</span> ${esc(nm(z.b))} <b>${s.b}</b>칸</span></div>${SQ.mg.wallSVG(w, { px: 360 })}`; })() : '';
    return `<div class="card col" style="text-align:center"><h2>⚔ 결승</h2>${vs}${board}
      ${mine ? `<p>내 예측: <b>${esc(nm(z[mine.pick]))}</b> · ${mine.n}개</p>` : ''}
      ${z.state === 'done' ? `<p class="gold-t" style="font-size:1.6rem">👑 ${esc(nm(z.winner))} 우승!</p>` : '<p class="dim">선생님 화면을 보세요.</p>'}</div>`;
  };

  V.awards = () => {
    const list = SQ.ranked(P); const champ = G.final && G.final.winner;
    const ordered = champ && P[champ] ? [list.find((p) => p.id === champ), ...list.filter((p) => p.id !== champ)] : list;
    const rank = ordered.findIndex((p) => p.id === me) + 1; const p = meP();
    return `<div class="card" style="text-align:center"><h2>소의스플랜 종료</h2>
      <div class="big-num">${rank}위</div>${SQ.hex(p.pieces, 'big')}<p>${p.status === 'prison' ? '감옥에서 끝났지만, 끝까지 도전했어요!' : '🎉 생존 성공!'}</p></div>`;
  };

  // ----- 거래 -----
  function tradeView() {
    const others = Object.entries(P).filter(([id]) => id !== me).sort((a, b) => a[1].name.localeCompare(b[1].name, 'ko'));
    return `<div class="card col" style="border-color:var(--gold)"><div class="row"><h3 class="grow" style="margin:0">🤝 거래 · 구원</h3><button class="mini" data-act="toggleTrade">닫기</button></div>
      <select id="trTo" data-keep>${others.map(([id, p]) => `<option value="${id}">${esc(p.name)} (${p.team}모둠)${p.status === 'prison' ? ' ⛓감옥' : ''}</option>`).join('')}</select>
      <div class="row"><button class="grow" data-act="give" data-arg="1">피스 1개 주기</button><button class="grow" data-act="give" data-arg="2">피스 2개 주기</button></div>
      <button class="gold" data-act="rescue">⛓ 구원하기 (내 피스 ${R.rescueCost}개 → 친구 1개로 부활)</button>
      <p class="dim" style="margin:0">피스는 최소 1개를 남겨야 해요. 모든 거래는 TV에 공개됩니다.</p></div>`;
  }

  // ================= 감옥 미션 =================
  const prison = (() => {
    let mounted = false; let st = null; let busy = false;
    const KEY = () => 'sq_prison_' + me;
    const need = () => ((meP().prisonCount || 1) >= 2 ? R.prisonNeedAgain : R.prisonNeedFirst);
    const load = () => { try { return JSON.parse(localStorage.getItem(KEY())) || {}; } catch (e) { return {}; } };
    const save = () => localStorage.setItem(KEY(), JSON.stringify(st));
    function pickQ() {
      const all = Q().prison || [];
      let pool = all.filter((q) => !(st.used || []).includes(q.id));
      if (!pool.length) { st.used = []; pool = all; }
      const q = pool[Math.floor(Math.random() * pool.length)];
      st.used = [...(st.used || []), q.id]; st.qid = q.id; st.deadline = now() + R.prisonTime * 1000; save();
    }
    function report() { S.set(`answers/prison/${me}`, { streak: st.streak, need: need(), t: now() }); }
    function mount() {
      if (mounted && document.getElementById('pz')) return;
      mounted = true;
      st = load();
      if (st.round !== meP().prisonCount) { st = { round: meP().prisonCount, streak: 0, used: st.used || [], lockUntil: 0 }; pickQ(); report(); }
      if (!st.qid || !(Q().prison || []).some((q) => q.id === st.qid)) pickQ();
      draw();
    }
    function unmount() { mounted = false; }
    function draw(msg = '') {
      const box = document.getElementById('pz'); if (!box) return;
      const q = (Q().prison || []).find((x) => x.id === st.qid);
      const n = need();
      const locked = st.lockUntil > now();
      const done = st.streak >= n;
      box.innerHTML = `<div class="row"><h2 class="grow" style="margin:0">⛓ 감옥 미션</h2><span class="badge red">${st.streak} / ${n} 연속</span></div>
        <div class="streak">${Array.from({ length: n }, (_, i) => `<span class="${i < st.streak ? 'on' : ''}"></span>`).join('')}</div>
        <p class="dim" style="margin:0">답을 직접 입력! 문제당 ${R.prisonTime}초 · 틀리거나 시간 초과면 처음부터 + ${R.prisonLock}초 잠금 · 탈출하면 피스 1개로 부활</p>
        ${msg}
        ${done ? '<p class="gold-t" style="font-size:1.3rem">탈출 요청 중… 잠시만요!</p>'
          : locked ? `<div class="card" style="text-align:center"><div class="dim">잠금 해제까지</div><div class="big-num" id="pzLock">${Math.ceil((st.lockUntil - now()) / 1000)}</div></div>`
          : `<div class="row"><span class="badge">${esc(q.subject)}</span><span class="grow"></span><span class="timer-s" id="pzTime"></span></div>
             <div class="q-text" style="font-size:1.3rem">${esc(q.text)}</div>
             <input id="pzIn" autocomplete="off" placeholder="정답 입력" style="font-size:1.3rem">
             <button class="primary" data-act="pzSubmit">제출</button>`}`;
      const inp = document.getElementById('pzIn');
      if (inp) { inp.focus(); inp.onkeydown = (e) => { if (e.key === 'Enter') submit(); }; }
    }
    function wrong(q, why) {
      st.streak = 0; st.lockUntil = now() + R.prisonLock * 1000; pickQ(); report();
      SQ.sfx.loss();
      draw(`<p class="red-t">${why} 정답: <b>${esc(q.answers[0])}</b> — 연속 기록이 0이 되었어요.</p>`);
    }
    function submit() {
      if (busy || !isPrison()) return;
      const inp = document.getElementById('pzIn'); if (!inp) return;
      const q = (Q().prison || []).find((x) => x.id === st.qid);
      const v = SQ.norm(inp.value); if (!v) return;
      if (now() > st.deadline) return wrong(q, '⏰ 시간 초과!');
      if (q.answers.some((a) => SQ.norm(a) === v)) {
        st.streak++; SQ.sfx.gain();
        if (st.streak >= need()) {
          save(); report(); draw();
          busy = true;
          S.push('inbox', { pid: me, type: 'escape', streak: st.streak, t: now() }).finally(() => { setTimeout(() => { busy = false; }, 3000); });
          return;
        }
        pickQ(); report(); draw('<p class="green-t">⭕ 정답!</p>');
      } else wrong(q, '❌ 오답!');
    }
    function tick() {
      if (!mounted || !st) return;
      const lockEl = document.getElementById('pzLock');
      if (lockEl) { const r = Math.ceil((st.lockUntil - now()) / 1000); if (r <= 0) { pickQ(); draw(); } else lockEl.textContent = r; return; }
      const tEl = document.getElementById('pzTime');
      if (tEl && st.streak < need()) {
        const r = Math.ceil((st.deadline - now()) / 1000);
        tEl.textContent = Math.max(0, r) + '초';
        if (r <= 0) wrong((Q().prison || []).find((x) => x.id === st.qid), '⏰ 시간 초과!');
      }
    }
    return { mount, unmount, submit, tick };
  })();
  V.prison = () => {
    const ph = G.phase;
    const extra = ph === 'sideA' ? `<div class="card"><b>🧊 사이드매치 진행 중</b><p class="dim" style="margin:4px 0 0">쌓기나무 세기에서 모둠 1등을 해도 부활할 수 있어요. 선생님이 게임을 시작하면 자동으로 문제가 나와요.</p></div>` : '';
    return `<div class="card prison-box col" id="pz"></div>${extra}`;
  };

  // ================= 버튼 동작 =================
  let pendingName = null;
  const ACT = {
    pickName: (id) => { pendingName = id; $('#codeBox').classList.remove('hidden'); $('#codeWho').textContent = P[id].name + ' 님의 접속 코드'; $('#code').value = ''; $('#code').focus(); $('#code').onkeydown = (e) => { if (e.key === 'Enter') login(pendingName); }; },
    doLogin: () => pendingName && login(pendingName),
    closeOverlay: () => { $('#overlay').innerHTML = ''; },
    choose: (i) => { pick.c = Number(i); render(); },
    bet: (n) => { pick.bet = Number(n); render(); },
    submitQuiz: () => {
      const z = G.quiz; if (!z || z.state !== 'open' || pick.c === null) return;
      const q = qById(z.key, z.qids[z.qi]);
      const bet = z.key === 'mm1' && q.type !== 'majority' ? Math.max(1, Math.min(3, pick.bet, meP().pieces)) : 0;
      S.set(`answers/${z.key}_${z.qi}/${me}`, { c: pick.c, bet, t: now() - (z.openAt || now()) });
      SQ.sfx.open();
    },
    submitMm2: () => {
      const nos = [0, 1, 2].map((i) => Number(($('#no' + i) || {}).value));
      if (nos.some((n) => !n)) return toast('연합 번호 세 개를 모두 입력하세요.', 'red');
      S.push('inbox', { pid: me, type: 'mm2', nos, t: now() });
      toast('제출했어요. 결과를 기다리세요…');
    },
    submitHeadline: () => {
      const title = $('#hTitle').value.trim(), sub = $('#hSub').value.trim();
      if (!title) return toast('표제를 써 주세요.', 'red');
      S.set(`answers/${mm3Key('sub')}/${me}`, { title, sub, t: now() });
      toast('제출 완료!', 'green');
    },
    vote: (lb) => { vote.v = lb; render(); },
    inv: (lb) => { vote.inv = vote.inv === lb ? null : lb; if (!vote.inv) vote.n = 0; else if (!vote.n) vote.n = 1; render(); },
    invN: (n) => { vote.n = Number(n); if (!vote.n) vote.inv = null; render(); },
    submitVote: () => {
      if (!vote.v || G.mm3.state !== 'vote') return;
      S.set(`answers/${mm3Key('vote')}/${me}`, { v: vote.v, inv: vote.inv || '', n: vote.inv ? vote.n : 0, t: now() });
      SQ.sfx.open();
    },
    fpick: (k) => { fbet.pick = k; render(); },
    fn: (n) => { fbet.n = Number(n); render(); },
    submitFinal: () => {
      if (!fbet.pick || G.final.state !== 'bet') return;
      S.set(`answers/final_bet/${me}`, { pick: fbet.pick, n: fbet.n, t: now() });
      SQ.sfx.open();
    },
    toggleTrade: () => { tradeOpen = !tradeOpen; lastKey = ''; render(); window.scrollTo(0, 0); },
    give: (n) => { const to = $('#trTo').value; if (!confirm(`${P[to].name}에게 피스 ${n}개를 줄까요?`)) return; S.push('inbox', { pid: me, type: 'give', to, n: Number(n), t: now() }); },
    rescue: () => { const to = $('#trTo').value; if (!confirm(`피스 ${R.rescueCost}개를 내고 ${P[to].name}을(를) 구원할까요?`)) return; S.push('inbox', { pid: me, type: 'rescue', to, t: now() }); },
    acceptOffer: () => { if (!G.offer || !confirm(`데블의 제안: "${G.offer.text}"\n피스 ${G.offer.cost}개를 내고 수락할까요?`)) return; S.push('inbox', { pid: me, type: 'offer', id: G.offer.id, t: now() }); },
    pzSubmit: () => prison.submit(),
    saSubmit: () => saSubmit(),
    rmCell: (k) => { rmUI.sel = Number(k); render(); },
    rmNum: (n) => rmPut(Number(n)),
  };
  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-act]'); if (!el || el.disabled) return;
    const f = ACT[el.dataset.act]; if (f) f(el.dataset.arg, el);
  });

  function tick() {
    const el = document.getElementById('tm');
    if (el) {
      if (G.timerEnd) { const r = Math.max(0, Math.ceil((G.timerEnd - now()) / 1000)); el.textContent = `${Math.floor(r / 60)}:${String(r % 60).padStart(2, '0')}`; el.style.color = r <= 5 ? 'var(--red2)' : ''; }
      else el.textContent = '';
    }
    prison.tick();
  }

  boot();
})();
