/* 소의스플랜 · 교사 진행 화면 */
(function () {
  const S = SQ.createSync();
  const R = SQ.RULES;
  const esc = SQ.esc;
  const Q = SQ.Q;
  const $ = (s) => document.querySelector(s);

  let G = {}, P = {}, A = {}, L = {}, CL = {}, DEAL = {};
  let loaded = { players: false };
  let pendingBox = null;
  const handled = new Set();
  const flashes = {};
  let toolsTab = 'players';
  let lastCtlKey = '';
  let lastSec = null;

  // ================= 시작 =================
  async function boot() {
    $('#modeBadge').textContent = S.mode === 'firebase' ? '온라인 연동' : '로컬 모드';
    $('#modeBadge').className = 'badge ' + (S.mode === 'firebase' ? 'green' : 'gold');
    await S.init({ teacher: true });
    if (S.mode === 'firebase' && !S.isTeacher()) {
      $('#login').classList.remove('hidden');
      const go = async (fn, label) => {
        const email = $('#lgEmail').value.trim(), pw = $('#lgPw').value;
        if (!email || !pw) { $('#lgErr').textContent = '이메일과 비밀번호를 입력하세요.'; return; }
        try { await fn(email, pw); $('#login').classList.add('hidden'); pickClass(); }
        catch (e) { $('#lgErr').textContent = label + ' 실패: ' + authMsg(e); }
      };
      $('#lgBtn').onclick = () => go((e, p) => S.teacherLogin(e, p), '로그인');
      $('#lgSignup').onclick = () => go((e, p) => S.teacherSignup(e, p), '계정 만들기');
      $('#lgPw').onkeydown = (e) => { if (e.key === 'Enter') $('#lgBtn').click(); };
      return;
    }
    pickClass();
  }
  function authMsg(e) {
    const c = (e && e.code) || '';
    return ({ 'auth/invalid-credential': '이메일 또는 비밀번호가 맞지 않아요.', 'auth/wrong-password': '비밀번호가 맞지 않아요.', 'auth/user-not-found': '없는 계정이에요. [교사 계정 만들기]를 누르세요.',
      'auth/email-already-in-use': '이미 있는 계정이에요. [로그인]을 누르세요.', 'auth/weak-password': '비밀번호는 6자 이상이어야 해요.', 'auth/invalid-email': '이메일 형식이 아니에요.' })[c] || (e && e.message) || String(e);
  }

  // ================= 클래스 고르기 · 만들기 =================
  const myUid = () => (S.mode === 'firebase' ? S.uid() : 'local-teacher');
  const urlClass = () => (new URLSearchParams(location.search).get('c') || '').toUpperCase();
  function setUrlClass(c) {
    const q = new URLSearchParams(location.search);
    if (c) q.set('c', c); else q.delete('c');
    history.replaceState(null, '', location.pathname + (q.toString() ? '?' + q : ''));
  }
  function newCode() {
    const A2 = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 헷갈리는 0·O·1·I 제외
    let s = ''; for (let i = 0; i < 6; i++) s += A2[Math.floor(Math.random() * A2.length)];
    return s;
  }
  let CLS = null; // { code, name }
  async function pickClass() {
    const c = urlClass();
    if (c) {
      const meta = await S.get('/classes/' + c + '/meta').catch(() => null);
      if (meta && meta.owner === myUid()) return enterClass(c, meta);
      if (meta) toast('다른 선생님의 클래스예요. 내 클래스를 고르세요.', 'red');
      setUrlClass('');
    }
    showClassPick();
  }
  async function showClassPick(msg) {
    const box = $('#classPick'); box.classList.remove('hidden');
    const mine = (await S.get('/teachers/' + myUid() + '/classes').catch(() => null)) || {};
    const list = Object.entries(mine).sort((a, b) => (b[1].t || 0) - (a[1].t || 0));
    box.innerHTML = `<div class="card col" style="width:min(560px,92vw)">
      <h2 style="margin:0">내 클래스</h2>
      ${list.length ? `<div class="col">${list.map(([code, m]) => `<div class="row" style="gap:8px"><button class="grow" style="text-align:left;font-size:1.1rem" data-cls="${code}"><b>${esc(m.name)}</b> <span class="dim">· 코드 ${code}</span></button><button class="mini" data-clsdel="${code}" title="목록에서 지우기">✕</button></div>`).join('')}</div>` : '<p class="dim">아직 만든 클래스가 없어요.</p>'}
      <hr style="width:100%;border-color:#333">
      <b>새 클래스 만들기</b>
      <input id="ncName" placeholder="클래스 이름 (예: 6학년 2반)" maxlength="30">
      <button class="primary" id="ncBtn">만들기</button>
      <div id="ncErr" class="red-t">${msg ? esc(msg) : ''}</div>
      ${S.mode === 'firebase' ? '<button class="mini" id="lgOut" style="align-self:flex-end">로그아웃</button>' : ''}</div>`;
    box.querySelectorAll('[data-cls]').forEach((b) => { b.onclick = async () => {
      const code = b.dataset.cls; const meta = await S.get('/classes/' + code + '/meta').catch(() => null);
      if (!meta) return showClassPick('이 클래스를 찾을 수 없어요.');
      enterClass(code, meta);
    }; });
    box.querySelectorAll('[data-clsdel]').forEach((b) => { b.onclick = async () => {
      if (!confirm(`'${mine[b.dataset.clsdel].name}'을(를) 내 목록에서 지울까요?\n(게임 기록은 남지만 다시 열 수 없게 됩니다)`)) return;
      await S.set('/teachers/' + myUid() + '/classes/' + b.dataset.clsdel, null); showClassPick();
    }; });
    $('#ncBtn').onclick = createClass;
    $('#ncName').onkeydown = (e) => { if (e.key === 'Enter') createClass(); };
    if ($('#lgOut')) $('#lgOut').onclick = async () => { await S.logout(); location.reload(); };
  }
  async function createClass() {
    const name = $('#ncName').value.trim();
    if (!name) { $('#ncErr').textContent = '클래스 이름을 쓰세요.'; return; }
    $('#ncBtn').disabled = true;
    try {
      let code = '';
      for (let i = 0; i < 8; i++) { const c = newCode(); if (!(await S.get('/classes/' + c + '/meta'))) { code = c; break; } }
      if (!code) throw new Error('코드를 만들지 못했어요. 다시 눌러 주세요.');
      const meta = { owner: myUid(), name, createdAt: now() };
      await S.set('/classes/' + code + '/meta', meta, true);
      await S.set('/teachers/' + myUid() + '/classes/' + code, { name, t: now() }, true);
      enterClass(code, meta);
    } catch (e) {
      $('#ncBtn').disabled = false;
      $('#ncErr').textContent = /permission/i.test(e.code || e.message || '') ? '만들 권한이 없어요. Firebase 규칙을 새 버전(설치방법.md)으로 바꿨는지 확인하세요.' : '실패: ' + (e.message || e);
    }
  }
  function enterClass(code, meta) {
    CLS = { code, name: meta.name };
    S.useClass(code); setUrlClass(code);
    $('#classPick').classList.add('hidden');
    const cb = $('#classBadge'); cb.style.display = ''; cb.textContent = `${meta.name} · ${code}`;
    cb.onclick = () => { if (confirm('다른 클래스로 바꿀까요? (지금 클래스의 진행 상황은 그대로 저장돼요)')) { setUrlClass(''); location.reload(); } };
    document.title = `${meta.name} · 소의스플랜`;
    S.set('/teachers/' + myUid() + '/classes/' + code + '/t', now(), true).catch(() => {});
    start();
  }

  function start() {
    S.on('game', (v) => { G = v || {}; render(); });
    S.on('players', (v) => {
      const old = P; P = v || {}; loaded.players = true;
      for (const id in P) {
        if (old[id] && old[id].pieces !== P[id].pieces) {
          flashes[id] = P[id].pieces > old[id].pieces ? 'flash-up' : 'flash-down';
          setTimeout(() => { delete flashes[id]; renderBoard(); }, 1600);
        }
      }
      if (pendingBox) { const b = pendingBox; pendingBox = null; processInbox(b); }
      if (!Object.keys(P).length && !RE) openRoster();
      render();
    });
    S.on('answers', (v) => { A = v || {}; renderStage(); renderBoard(); });
    S.on('log', (v) => { L = v || {}; if ($('#tools').open && toolsTab === 'log') renderTools(); renderStage(); });
    S.on('claims', (v) => { CL = v || {}; renderStage(); });
    S.on('deal', (v) => { DEAL = v || {}; renderStage(); });
    S.on('inbox', (v) => processInbox(v || {}));
    setInterval(tick, 250);
    document.addEventListener('keydown', (e) => {
      if (e.target.matches('input,textarea,select')) return;
      if (e.key === 'h' || e.key === 'H') document.body.classList.toggle('hide-controls');
    });
  }

  // ================= 공통 도구 =================
  const now = () => S.now();
  const ids = () => Object.keys(P);
  const isPrison = (id) => P[id] && P[id].status === 'prison';
  const aliveIds = () => ids().filter((id) => !isPrison(id));
  const prisonIds = () => ids().filter(isPrison);
  const nm = (id) => (P[id] ? P[id].name : '?');
  const teams = () => { const t = {}; for (const id of ids()) (t[P[id].team] = t[P[id].team] || []).push(id); return t; };

  function setGame(patch) {
    const u = {};
    for (const [k, v] of Object.entries(patch)) u['game/' + k] = v;
    Object.assign(G, patch);
    return S.update(u);
  }

  function toast(msg, kind = '') {
    const d = document.createElement('div');
    d.className = 'toast ' + kind; d.textContent = msg;
    $('#toasts').appendChild(d);
    setTimeout(() => d.remove(), 4200);
  }
  function overlay(big, sub = '', ms = 2600, cls = '') {
    $('#overlay').innerHTML = `<div class="overlay" data-act="closeOverlay"><div class="msg"><div class="big ${cls}">${esc(big)}</div><div style="font-size:1.6rem;margin-top:10px">${esc(sub)}</div></div></div>`;
    if (ms) setTimeout(() => { $('#overlay').innerHTML = ''; }, ms);
  }
  function notice(pid, msg, kind = '') { return S.set('notice/' + pid, { msg, kind, t: now() }); }

  /* 피스 변동 처리 (모든 변동은 여기만 거친다)
   * item: { pid, delta, reason } | { pid, kind:'revive', reason } | { pid, kind:'prison', reason }
   * 감옥에 있는 학생은 force가 없으면 피스가 늘거나 줄지 않는다(부활만 가능). */
  function changes(items, grp) {
    const u = {}; const ev = [];
    for (const it of items) {
      const p = P[it.pid]; if (!p) continue;
      const before = p.pieces;
      if (it.kind === 'revive') {
        if (p.status !== 'prison') continue;
        p.status = 'alive'; p.pieces = R.revivePieces; p.revives = (p.revives || 0) + 1;
        ev.push(['revive', it.pid]);
      } else if (it.kind === 'prison') {
        if (p.status === 'prison') continue;
        p.pieces = 0; p.status = 'prison'; p.prisonCount = (p.prisonCount || 0) + 1;
        ev.push(['prison', it.pid]);
      } else {
        if (p.status === 'prison' && !it.force) continue;
        if (!it.delta) continue;
        p.pieces = Math.max(0, p.pieces + it.delta);
        if (p.pieces === 0 && p.status !== 'prison') {
          p.status = 'prison'; p.prisonCount = (p.prisonCount || 0) + 1; ev.push(['prison', it.pid]);
        } else if (p.pieces > 0 && p.status === 'prison') {
          p.status = 'alive';
        }
      }
      u['players/' + it.pid] = { ...p };
      const entry = { t: now(), pid: it.pid, delta: p.pieces - before, reason: it.reason || '', after: p.pieces, kind: it.kind || 'delta' };
      if (grp) entry.grp = grp;
      u['log/' + SQ.rid()] = entry;
    }
    if (Object.keys(u).length) S.update(u);
    for (const [type, pid] of ev) {
      if (type === 'prison') { toast(`⛓ ${nm(pid)} 감옥행!`, 'red'); SQ.sfx.prison(); notice(pid, '피스가 0개가 되어 감옥에 들어왔어요. 감옥 미션으로 탈출하세요!', 'red'); }
      if (type === 'revive') { toast(`✦ ${nm(pid)} 부활!`, 'green'); SQ.sfx.revive(); }
    }
  }

  // ================= 학생 요청 처리 =================
  function processInbox(box) {
    if (!loaded.players) { pendingBox = box; return; }
    const keys = Object.keys(box).sort((a, b) => (box[a].t || 0) - (box[b].t || 0));
    const u = {};
    for (const k of keys) {
      if (handled.has(k)) continue;
      handled.add(k);
      try { handle(box[k]); } catch (e) { console.error(e); }
      u['inbox/' + k] = null;
    }
    if (Object.keys(u).length) S.update(u);
  }

  function handle(m) {
    const me = P[m.pid]; if (!me) return;
    if (m.type === 'give' || m.type === 'rescue') return handleTrade(m);
    if (m.type === 'escape') {
      if (!isPrison(m.pid)) return;
      changes([{ pid: m.pid, kind: 'revive', reason: '감옥 미션 탈출' }]);
      notice(m.pid, '감옥 미션 성공! 피스 1개로 부활했어요.', 'green');
      overlay('✦ 탈출 성공', `${me.name} — 감옥 미션 ${m.streak}연속 정답`, 2500, 'green-t');
      return;
    }
    if (m.type === 'mm2') return handleMm2(m);
    if (m.type === 'ladStart' || m.type === 'ladEnd') return handleLadder(m);
    if (m.type === 'offer') {
      const o = G.offer;
      if (!o || !o.open || o.id !== m.id || isPrison(m.pid) || (o.acc && o.acc[m.pid])) return;
      if (me.pieces - o.cost < 1) { notice(m.pid, '피스가 부족해서 제안을 받아들일 수 없어요.', 'red'); return; }
      changes([{ pid: m.pid, delta: -o.cost, reason: '데블의 제안 수락' }]);
      S.set('game/offer/acc/' + m.pid, true);
      notice(m.pid, `데블의 제안을 수락했어요 (−${o.cost})`, 'gold');
      toast(`😈 ${me.name} 제안 수락`);
    }
  }

  function handleTrade(m) {
    const from = P[m.pid], to = P[m.to];
    if (!G.trading) return notice(m.pid, '지금은 거래 시간이 아니에요.', 'red');
    if (!to || m.to === m.pid) return;
    if (isPrison(m.pid)) return notice(m.pid, '감옥에서는 거래할 수 없어요.', 'red');
    const grp = SQ.rid();
    if (m.type === 'give') {
      const n = Math.max(1, Math.min(R.tradeMax, m.n | 0));
      if (isPrison(m.to)) return notice(m.pid, '감옥에 있는 친구에게는 [구원]만 할 수 있어요.', 'red');
      if (from.pieces - n < 1) return notice(m.pid, '피스는 최소 1개를 남겨야 해요.', 'red');
      changes([{ pid: m.pid, delta: -n, reason: `거래: ${to.name}에게 줌` }, { pid: m.to, delta: n, reason: `거래: ${from.name}에게 받음` }], grp);
      notice(m.pid, `${to.name}에게 피스 ${n}개를 줬어요.`); notice(m.to, `${from.name}에게서 피스 ${n}개를 받았어요!`, 'green');
      toast(`🤝 ${from.name} → ${to.name} 피스 ${n}`); SQ.sfx.gain();
    } else {
      if (!isPrison(m.to)) return notice(m.pid, '그 친구는 감옥에 있지 않아요.', 'red');
      if (from.pieces - R.rescueCost < 1) return notice(m.pid, `구원하려면 피스가 ${R.rescueCost + 1}개 이상 있어야 해요.`, 'red');
      changes([{ pid: m.pid, delta: -R.rescueCost, reason: `구원: ${to.name}` }, { pid: m.to, kind: 'revive', reason: `${from.name}의 구원` }], grp);
      notice(m.pid, `${to.name}을(를) 구원했어요 (−${R.rescueCost})`); notice(m.to, `${from.name}이(가) 당신을 구원했어요! 피스 1개로 부활`, 'green');
      overlay('🕊 구원', `${from.name} → ${to.name}`, 2500, 'gold-t');
    }
  }

  // ================= 퀴즈 엔진 (메인1 · 사이드B · 부활전) =================
  const QUIZ = {
    mm1: { list: () => Q().hiddenMedia, time: R.mm1Time, bet: true },
    sideB: { list: () => Q().social, time: R.sideBTime },
    revival: { list: () => Q().survival, time: R.revivalTime },
    mm4: { list: () => Q().devilPot || [], time: R.mm4Time },
  };
  const qById = (key, id) => QUIZ[key].list().find((q) => q.id === id);
  const curQ = () => (G.quiz && G.quiz.qi >= 0 ? qById(G.quiz.key, G.quiz.qids[G.quiz.qi]) : null);
  const ansOf = (key, qi) => A[`${key}_${qi}`] || {};

  function setupQuiz(key) {
    let list = QUIZ[key].list();
    let qids = list.map((q) => q.id);
    if (key === 'sideB') qids = SQ.shuffle(qids).slice(0, R.sideBCount);
    if (key === 'revival') qids = SQ.shuffle(qids).slice(0, R.revivalCount);
    if (key === 'mm4') qids = SQ.shuffle(qids).slice(0, R.mm4Count);
    return { key, qids, qi: -1, state: 'ready', settled: {}, part: [] };
  }
  function quizParticipants(key) {
    if (key === 'mm1' || key === 'mm4') return aliveIds();
    if (key === 'sideB') return ids();
    if (key === 'revival') return (G.revival && G.revival.part) || [];
    return [];
  }

  const ACT = {};
  ACT.qOpen = () => {
    const z = G.quiz; if (!z) return;
    if (z.qi + 1 >= z.qids.length) return;
    const qi = z.qi + 1;
    if (z.key === 'mm4') { // 판돈: 과목만 보고 먼저 베팅
      const devil = qi + 1 === z.qids.length;
      setGame({ quiz: { ...z, qi, state: 'bet', part: quizParticipants(z.key) }, timerEnd: now() + 25 * 1000 });
      overlay(devil ? '😈 데블 라운드' : `판돈 ${qi + 1}라운드`, devil ? '최소 베팅 = 내 피스의 절반! 남은 잭팟은 데블이 가져간다' : '과목을 보고 피스를 거세요', 2200, 'red-t');
      SQ.sfx.open(); return;
    }
    setGame({ quiz: { ...z, qi, state: 'open', part: quizParticipants(z.key), openAt: now() }, timerEnd: now() + QUIZ[z.key].time * 1000 });
    SQ.sfx.open();
  };
  ACT.qClose = () => { if (G.quiz && G.quiz.state === 'open') setGame({ quiz: { ...G.quiz, state: 'closed' }, timerEnd: 0 }); };
  ACT.qReveal = () => {
    const z = G.quiz; if (!z || z.qi < 0) return;
    if (z.key === 'mm1' && !(z.settled || {})[z.qi]) settleMm1(z.qi);
    let extra = {};
    if (z.key === 'mm4' && !(z.settled || {})[z.qi]) extra = settleMm4(z.qi);
    setGame({ quiz: { ...z, ...extra, state: 'reveal', settled: { ...(z.settled || {}), [z.qi]: true } }, timerEnd: 0 });
    SQ.sfx.reveal();
  };
  // 마감한 문제를 다시 열기 (이미 낸 답은 그대로, 시간만 새로)
  ACT.qReopen = () => {
    const z = G.quiz; if (!z || z.qi < 0 || !['closed', 'reveal'].includes(z.state)) return;
    if ((z.key === 'mm1' || z.key === 'mm4') && (z.settled || {})[z.qi]) return toast('정답 공개 때 이미 정산되어 다시 열 수 없어요.', 'red');
    setGame({ quiz: { ...z, state: 'open', openAt: now() }, timerEnd: now() + QUIZ[z.key].time * 1000 });
    toast('문제를 다시 열었어요.', 'green'); SQ.sfx.open();
  };
  // 세계 서바이벌을 실수로 [결과 정산]했을 때: 정산을 취소하고 이어서 풀기
  ACT.qUnend = () => {
    const z = G.quiz; if (!z || z.state !== 'end' || z.key !== 'sideB') return;
    if (!confirm('세계 서바이벌 정산을 취소하고 이어서 풀까요?\n정산 때 받은 +2와 부활이 취소됩니다.')) return;
    const u = {}; const ps = {};
    const es = Object.entries(L).filter(([, e]) => !e.undone && String(e.reason || '').startsWith('세계 서바이벌'));
    for (const [k, e] of es) {
      const p = ps[e.pid] || (P[e.pid] ? { ...P[e.pid] } : null); if (!p) continue;
      const before = p.pieces;
      if (e.kind === 'revive') { p.status = 'prison'; p.pieces = 0; p.revives = Math.max(0, (p.revives || 0) - 1); }
      else { p.pieces = Math.max(0, p.pieces - (e.delta || 0)); if (p.pieces === 0) p.status = 'prison'; }
      ps[e.pid] = p;
      u['log/' + k + '/undone'] = true;
      u['log/' + SQ.rid()] = { t: now(), pid: e.pid, delta: p.pieces - before, reason: '세계 서바이벌 정산 취소', after: p.pieces, kind: e.kind === 'revive' ? 'prison' : 'delta' };
    }
    for (const [pid, p] of Object.entries(ps)) { u['players/' + pid] = p; P[pid] = p; }
    u['game/quiz'] = { ...z, state: 'reveal' }; u['game/sideBResult'] = null;
    G.quiz = u['game/quiz'];
    S.update(u);
    toast(`정산 취소: ${Object.keys(ps).length}명 되돌림. [다음 문제]로 이어서 하세요.`, 'green');
  };
  ACT.qEnd = () => {
    const z = G.quiz; if (!z) return;
    const left = z.qids.length - (z.qi + 1);
    if ((left > 0 || z.state === 'open') && !confirm(`아직 ${left > 0 ? left + '문항이 남았어요' : '이 문제가 열려 있어요'}. 지금 결과를 정산하고 끝낼까요?`)) return;
    if (z.key === 'sideB') settleSideB();
    if (z.key === 'revival') settleRevivalApp();
    setGame({ quiz: { ...G.quiz, state: 'end' }, timerEnd: 0 });
  };

  function settleMm1(qi) {
    const z = G.quiz; const q = qById('mm1', z.qids[qi]); const ans = ansOf('mm1', qi);
    const part = (z.part || []).filter((id) => P[id] && !isPrison(id));
    const items = [];
    const tag = `히든 매체 ${qi + 1}번`;
    if (q.type === 'majority') {
      const cnt = q.choices.map(() => 0);
      for (const id of part) if (ans[id]) cnt[ans[id].c]++;
      const used = cnt.map((c, i) => [c, i]).filter(([c]) => c > 0);
      const min = Math.min(...used.map(([c]) => c));
      const tie = used.length < 2 || used.every(([c]) => c === min);
      for (const id of part) {
        if (!ans[id]) { items.push({ pid: id, delta: -1, reason: tag + ' 무응답' }); continue; }
        if (!tie && cnt[ans[id].c] === min) items.push({ pid: id, delta: -1, reason: tag + ' 소수파' });
      }
    } else {
      const mult = q.devil ? 2 : 1;
      for (const id of part) {
        const a = ans[id];
        if (!a) { items.push({ pid: id, delta: -1, reason: tag + ' 무응답' }); continue; }
        const bet = Math.max(1, Math.min(3, a.bet | 0));
        items.push({ pid: id, delta: (a.c === q.answer ? 1 : -1) * bet * mult, reason: tag + (a.c === q.answer ? ' 정답' : ' 오답') + (q.devil ? ' (데블 2배)' : '') });
      }
    }
    changes(items);
  }

  // ================= 메인매치 4 · 데블의 판돈 =================
  /* 틀리거나 답하지 않은 사람의 판돈은 모두 '판'에 쌓이고(이전 잭팟 포함),
   * 맞힌 사람이 건 만큼의 비율로 나눠 가진다(최대 건 돈의 mm4Cap배). 남은 판돈은 다음 라운드 잭팟.
   * 마지막(데블) 라운드: 최소 베팅 = 내 피스의 절반, 남은 잭팟은 데블이 가져간다. */
  const mm4Devil = (qi) => G.quiz && qi === G.quiz.qids.length - 1;
  function mm4Stake(pid, qi) {
    const p = P[pid]; if (!p || p.pieces < 1) return 0;
    const min = mm4Devil(qi) ? Math.ceil(p.pieces / 2) : 1;
    const b = (A['mm4b_' + qi] || {})[pid];
    return Math.max(min, Math.min(p.pieces, (b && b.n) | 0));
  }
  ACT.qShow = () => {
    const z = G.quiz; if (!z || z.key !== 'mm4' || z.state !== 'bet') return;
    setGame({ quiz: { ...z, state: 'open', openAt: now() }, timerEnd: now() + QUIZ.mm4.time * 1000 });
    SQ.sfx.reveal();
  };
  function settleMm4(qi) {
    const z = G.quiz; const q = qById('mm4', z.qids[qi]); const ans = ansOf('mm4', qi);
    const part = (z.part || []).filter((id) => P[id] && !isPrison(id));
    const tag = `데블의 판돈 ${qi + 1}R`;
    let pot = z.jackpot || 0; const win = []; const items = []; const d = {};
    for (const id of part) {
      const s = mm4Stake(id, qi); if (!s) continue;
      const a = ans[id];
      if (a && a.c === q.answer) win.push([id, s]);
      else { pot += s; d[id] = -s; items.push({ pid: id, delta: -s, reason: tag + (a ? ' 오답' : ' 무응답') + ` (판돈 ${s})` }); }
    }
    const tw = win.reduce((x, [, s]) => x + s, 0);
    let dist = 0;
    for (const [id, s] of win) {
      const g = tw ? Math.min(Math.floor((pot * s) / tw), s * R.mm4Cap) : 0;
      dist += g; d[id] = g;
      if (g) items.push({ pid: id, delta: g, reason: tag + ` 정답 (판돈 ${s} → +${g})` });
    }
    const left = pot - dist;
    changes(items);
    const last = mm4Devil(qi);
    const res = { pot, w: win.length, l: part.length - win.length, next: last ? 0 : left, devil: last ? left : 0, d };
    return { jackpot: last ? 0 : left, res: { ...(z.res || {}), [qi]: res } };
  }
  function mm4Stage() {
    const z = G.quiz || {};
    const jp = z.jackpot || 0;
    const rules = `<div class="card" style="font-size:1.25rem;line-height:1.8;max-width:1100px">
      ① 매 라운드 <b>과목만 보고</b> 먼저 피스를 겁니다. <b class="red-t">1개부터 올인까지!</b> (베팅 안 하면 1개를 건 것으로)<br>
      ② 문제가 공개되면 30초 안에 답을 고릅니다. 문제는 <b>꽤 어렵습니다.</b><br>
      ③ 틀리거나 답하지 않은 사람의 판돈은 모두 <b class="gold-t">판</b>에 쌓이고, 맞힌 사람들이 <b>건 만큼의 비율로</b> 나눠 가집니다. (최대 건 돈의 ${R.mm4Cap}배)<br>
      ④ 다 못 나눈 판돈은 <b>잭팟</b>으로 다음 라운드에 넘어갑니다.<br>
      ⑤ 마지막은 <b class="red-t">데블 라운드</b>: 최소 베팅이 내 피스의 <b>절반</b>, 남은 잭팟은 데블이 가져갑니다.</div>`;
    const head = `<div class="row"><div class="stage-title grow">🎲 데블의 판돈</div><span class="badge gold" style="font-size:1.3rem;padding:8px 16px">잭팟 ${jp}</span></div>`;
    if (!z.qids || z.qi < 0) return head + rules;
    const q = curQ(); const devil = mm4Devil(z.qi);
    const bets = A['mm4b_' + z.qi] || {};
    const part = z.part || [];
    if (z.state === 'bet') {
      const nb = part.filter((id) => bets[id]).length;
      const total = part.reduce((x, id) => x + mm4Stake(id, z.qi), 0);
      const allin = part.filter((id) => P[id] && mm4Stake(id, z.qi) === P[id].pieces).length;
      return head + `<div style="text-align:center;margin-top:4vh">
        <div class="stage-sub" style="font-size:1.6rem">${devil ? '<span class="devil-tag">DEVIL ROUND</span> ' : ''}${z.qi + 1} / ${z.qids.length} 라운드</div>
        <div style="font-size:5rem;font-weight:900" class="${devil ? 'red-t' : 'gold-t'}">${esc(q.subject || '?')}</div>
        <div class="stage-sub">과목만 보고 피스를 거세요${devil ? ' · <b class="red-t">최소 베팅 = 내 피스의 절반</b>' : ''}</div>
        <div class="row" style="justify-content:center;gap:40px;margin-top:20px;font-size:1.5rem">
          <div><div class="big-num">${nb} / ${part.length}</div><div class="dim">베팅 완료</div></div>
          <div><div class="big-num">${total}</div><div class="dim">걸린 피스</div></div>
          <div><div class="big-num red-t">${allin}</div><div class="dim">올인</div></div></div></div>`;
    }
    let html = head + quizStage('데블의 판돈', '');
    const r = (z.res || {})[z.qi];
    if (z.state === 'reveal' && r) {
      const top = Object.entries(r.d).sort((a, b) => b[1] - a[1]);
      const fmt = ([id, v]) => `${esc(nm(id))} <b class="${v > 0 ? 'green-t' : 'red-t'}">${v > 0 ? '+' : ''}${v}</b>`;
      html += `<div class="card" style="margin-top:12px;font-size:1.25rem"><div class="row" style="gap:28px;flex-wrap:wrap">
        <span>판 <b class="gold-t">${r.pot}</b></span><span>맞힘 <b class="green-t">${r.w}명</b></span><span>틀림 <b class="red-t">${r.l}명</b></span>
        ${r.devil ? `<span class="red-t">😈 데블이 가져감 ${r.devil}</span>` : `<span>다음 잭팟 <b class="gold-t">${r.next}</b></span>`}</div>
        <div style="margin-top:8px">최고: ${top.slice(0, 3).filter((x) => x[1] > 0).map(fmt).join(' · ') || '-'}</div>
        <div>최악: ${top.slice(-3).reverse().filter((x) => x[1] < 0).map(fmt).join(' · ') || '-'}</div></div>`;
    }
    if (z.state === 'end') {
      const net = {};
      for (const e of Object.values(L)) if (String(e.reason || '').startsWith('데블의 판돈') && !e.undone) net[e.pid] = (net[e.pid] || 0) + (e.delta || 0);
      const arr = Object.entries(net).sort((a, b) => b[1] - a[1]);
      const took = Object.values(z.res || {}).reduce((x, v) => x + (v.devil || 0), 0);
      return head + `<div class="stage-title" style="margin-top:10px">결과</div><div class="row" style="gap:30px;align-items:flex-start">
        <table style="font-size:1.25rem;flex:1"><tr><th colspan="2">🏆 가장 많이 번 사람</th></tr>${arr.slice(0, 5).map(([id, v]) => `<tr><td>${esc(nm(id))}</td><td class="green-t">${v > 0 ? '+' : ''}${v}</td></tr>`).join('')}</table>
        <table style="font-size:1.25rem;flex:1"><tr><th colspan="2">💀 가장 많이 잃은 사람</th></tr>${arr.slice(-5).reverse().map(([id, v]) => `<tr><td>${esc(nm(id))}${isPrison(id) ? ' ⛓' : ''}</td><td class="red-t">${v}</td></tr>`).join('')}</table></div>
        <p class="red-t" style="font-size:1.3rem">😈 데블이 가져간 피스: ${took}개</p>`;
    }
    return html;
  }

  // ================= 사이드매치 C · 데블의 사다리 =================
  /* 판돈(1개~올인)을 걸고 고난도 주관식을 한 칸씩 오른다. 칸마다 배수가 커지고 언제든 멈추고 받을 수 있다.
   * 틀리거나 시간이 지나면 추락 → 판돈을 모두 잃는다. 피스 정산은 교사 화면만 한다. */
  const ladKey = () => 'lad' + ((G.sideC && G.sideC.seed) || 0);
  ACT.sideCStart = () => {
    if (G.sideC && G.sideC.state === 'play' && !confirm('사다리를 처음부터 다시 시작할까요? (이미 정산된 피스는 그대로)')) return;
    setGame({ sideC: { state: 'play', seed: 1 + Math.floor(Math.random() * 1e9), startAt: now() }, ladder: null, timerEnd: now() + R.sideCMinutes * 60 * 1000 });
    overlay('데블의 사다리', '판돈을 걸고 올라가라. 떨어지면 전부 잃는다', 2500, 'red-t');
  };
  ACT.sideCEnd = () => {
    const z = G.sideC; if (!z || z.state !== 'play') return;
    const prog = A[ladKey()] || {};
    for (const [pid, e] of Object.entries(G.ladder || {})) if (e.st === 'climb') handleLadder({ pid, type: 'ladEnd', seed: z.seed, k: (prog[pid] || {}).k || 0 });
    setGame({ sideC: { ...z, state: 'end' }, timerEnd: 0 }); SQ.sfx.reveal();
  };
  function handleLadder(m) {
    const z = G.sideC || {}; const lad = G.ladder || {}; const e = lad[m.pid];
    if (m.type === 'ladStart') {
      if (G.phase !== 'sideC' || z.state !== 'play' || m.seed !== z.seed) return notice(m.pid, '지금은 사다리에 오를 수 없어요.', 'red');
      if (isPrison(m.pid)) return notice(m.pid, '감옥에서는 참가할 수 없어요.', 'red');
      if (e) return;
      const stake = m.stake | 0;
      if (stake < 1 || stake > P[m.pid].pieces) return notice(m.pid, '판돈이 올바르지 않아요.', 'red');
      const ent = { stake, st: 'climb', t: now(), allin: stake === P[m.pid].pieces };
      G.ladder = { ...lad, [m.pid]: ent };
      S.set('game/ladder/' + m.pid, ent);
      toast(`🪜 ${nm(m.pid)} 판돈 ${stake}${stake === P[m.pid].pieces ? ' (올인!)' : ''}`);
      return;
    }
    // ladEnd
    if (!e || e.st !== 'climb' || m.seed !== z.seed) return;
    const M = R.ladderMult; const k = Math.max(0, Math.min(M.length - 1, m.k | 0));
    let delta, st;
    if (m.fail) { delta = -Math.min(e.stake, P[m.pid].pieces); st = 'fail'; }
    else { delta = Math.floor(e.stake * M[k]) - e.stake; st = 'win'; }
    if (delta) changes([{ pid: m.pid, delta, reason: m.fail ? `데블의 사다리 추락 (${k}칸, 판돈 ${e.stake})` : `데블의 사다리 ${k}칸 ×${M[k]} (판돈 ${e.stake})` }]);
    const ent = { ...e, st, k, d: delta };
    G.ladder = { ...lad, [m.pid]: ent };
    S.set('game/ladder/' + m.pid, ent);
    if (m.fail) { toast(`💀 ${nm(m.pid)} 추락! −${-delta}`, 'red'); }
    else if (k >= M.length - 1) { overlay('🪜 꼭대기 도달!', `${nm(m.pid)} ×${M[k]} → +${delta}`, 3000, 'gold-t'); SQ.sfx.win(); }
    else toast(`💰 ${nm(m.pid)} ${k}칸에서 멈춤 +${delta}`, 'green');
  }
  function sideCStage() {
    const z = G.sideC || {}; const M = R.ladderMult; const lad = G.ladder || {}; const prog = A[ladKey()] || {};
    const steps = M.slice(1).map((m, i) => `<div style="flex:1;text-align:center;padding:10px 0;border-radius:10px;background:rgba(243,201,105,${0.08 + i * 0.07});font-weight:800;font-size:1.4rem">${i + 1}칸<br><span class="gold-t">×${m}</span></div>`).join('');
    const head = `<div class="stage-title">🪜 데블의 사다리</div>
      <div class="stage-sub" style="line-height:1.8">피스를 <b>1개부터 올인까지</b> 걸고, 디벗에 나오는 <b>어려운 주관식</b>을 한 문제씩 풀며 올라가세요. (문제당 ${R.ladderTime}초)<br>
      맞힐 때마다 배수가 커지고, <b>언제든 멈추고</b> 받을 수 있어요. <b class="red-t">한 번이라도 틀리거나 시간이 지나면 추락 → 판돈을 모두 잃어요.</b></div>
      <div class="row" style="gap:8px;margin:10px 0 16px">${steps}</div>`;
    if (z.state !== 'play' && z.state !== 'end') return head + '<p class="dim" style="font-size:1.2rem">한 사람당 한 번만 도전할 수 있어요. 예) 판돈 4개로 3칸 성공 후 멈추면 4×3 = 12개 → +8</p>';
    const rows = Object.keys(P).filter((id) => lad[id]).map((id) => {
      const e = lad[id]; const k = e.st === 'climb' ? ((prog[id] || {}).k || 0) : e.k;
      const status = e.st === 'climb' ? `<span class="gold-t">오르는 중 ${k}칸</span>` : e.st === 'win' ? `<span class="green-t">${e.k}칸 성공 +${e.d}</span>` : `<span class="red-t">추락 ${e.d}</span>`;
      return { id, e, html: `<tr><td>${esc(nm(id))}</td><td>${e.stake}${e.allin ? ' 🔥' : ''}</td><td>${status}</td></tr>` };
    });
    const devil = Object.values(lad).filter((e) => e.st === 'fail').reduce((x, e) => x - e.d, 0);
    const paid = Object.values(lad).filter((e) => e.st === 'win').reduce((x, e) => x + e.d, 0);
    const waiting = aliveIds().filter((id) => !lad[id]).length;
    return head + `<div class="row" style="gap:30px;font-size:1.3rem;margin-bottom:8px"><span>도전 ${rows.length}명</span><span class="dim">아직 안 건 사람 ${waiting}명</span><span class="green-t">지급 +${paid}</span><span class="red-t">😈 데블 수입 ${devil}</span></div>
      <table style="font-size:1.2rem"><tr><th>이름</th><th>판돈</th><th>상태</th></tr>${rows.map((r) => r.html).join('')}</table>`;
  }

  function quizScores(key) {
    const z = G.quiz; const sc = {};
    z.qids.forEach((qid, qi) => {
      const q = qById(key, qid); const ans = ansOf(key, qi);
      for (const [id, a] of Object.entries(ans)) {
        sc[id] = sc[id] || { id, cnt: 0, time: 0 };
        if (a.c === q.answer) { sc[id].cnt++; sc[id].time += a.t || 0; }
      }
    });
    return Object.values(sc).sort((a, b) => (b.cnt - a.cnt) || (a.time - b.time));
  }

  function settleSideB() {
    const sc = quizScores('sideB');
    const total = G.quiz.qids.length;
    const aliveSc = sc.filter((s) => P[s.id] && !isPrison(s.id) && s.cnt > 0);
    const cut = aliveSc.length ? aliveSc[Math.min(R.sideBTop, aliveSc.length) - 1].cnt : Infinity;
    const items = [];
    for (const s of aliveSc) if (s.cnt >= cut) items.push({ pid: s.id, delta: R.sideAReward, reason: `세계 서바이벌 상위 (${s.cnt}/${total})` });
    for (const s of sc) if (isPrison(s.id) && s.cnt === total) items.push({ pid: s.id, kind: 'revive', reason: `세계 서바이벌 ${total}문항 전부 정답` });
    changes(items);
    setGame({ sideBResult: sc.slice(0, 12).map((s) => ({ id: s.id, cnt: s.cnt })) });
  }

  function settleRevivalApp() {
    const part = new Set(G.revival.part || []);
    const sc = quizScores('revival').filter((s) => part.has(s.id) && s.cnt > 0).slice(0, R.revivalWinners);
    payRevival(sc.map((s) => s.id));
  }
  function payRevival(winners) {
    const items = winners.map((id) => isPrison(id)
      ? { pid: id, kind: 'revive', reason: '패자부활전 승리' }
      : { pid: id, delta: R.revivalReward, reason: '패자부활전 승리' });
    changes(items);
    setGame({ revival: { ...G.revival, winners, done: true } });
    SQ.sfx.win();
    overlay('패자부활전 결과', winners.map(nm).join(' · ') || '승자 없음', 3500, 'gold-t');
  }

  // ================= 단계 이동 =================
  function enterPhase(id) {
    const patch = { phase: id, timerEnd: 0 };
    if (id === 'mm1' && (!G.quiz || G.quiz.key !== 'mm1')) patch.quiz = setupQuiz('mm1');
    if (id === 'sideB') { if (!G.quiz || G.quiz.key !== 'sideB') patch.quiz = setupQuiz('sideB'); patch.trading = true; }
    if (id === 'revival' && !G.revival) {
      const bottom = SQ.ranked(P).filter((p) => p.status !== 'prison').slice(-6).map((p) => p.id);
      patch.revival = { part: [...prisonIds(), ...bottom], mode: 'app', winners: [] };
    }
    if (id === 'revival' && (!G.quiz || G.quiz.key !== 'revival')) patch.quiz = setupQuiz('revival');
    if (id === 'mm2' && !G.mm2) patch.mm2 = { state: 'ready', teams: [] };
    if (id === 'mm3' && !G.mm3) patch.mm3 = { round: 0, hi: 0, state: 'ready' };
    if (id === 'sideA' && !G.sideA) patch.sideA = { done: {}, state: 'ready' };
    if (id === 'mm4' && (!G.quiz || G.quiz.key !== 'mm4')) patch.quiz = { ...setupQuiz('mm4'), jackpot: 0, res: {} };
    if (id === 'sideC' && !G.sideC) patch.sideC = { state: 'ready' };
    if (id === 'final' && !G.final) {
      const top = SQ.ranked(P).filter((p) => p.status !== 'prison');
      patch.final = { a: top[0] && top[0].id, b: top[1] && top[1].id, state: 'ready' };
    }
    if (id !== 'sideB' && G.phase === 'sideB') patch.trading = false;
    setGame(patch);
    SQ.sfx.reveal();
  }
  ACT.phase = (id) => enterPhase(id);
  ACT.phaseStep = (d) => {
    const i = SQ.PHASES.findIndex((p) => p.id === (G.phase || 'lobby'));
    const n = SQ.PHASES[Math.max(0, Math.min(SQ.PHASES.length - 1, i + Number(d)))];
    enterPhase(n.id);
  };
  ACT.trading = () => { setGame({ trading: !G.trading }); toast(G.trading ? '🤝 거래 시간 시작' : '거래 시간 종료'); };
  ACT.timer = (sec) => setGame({ timerEnd: Number(sec) ? now() + Number(sec) * 1000 : 0 });
  ACT.closeOverlay = () => { $('#overlay').innerHTML = ''; };
  ACT.sound = () => { SQ.soundOn = !SQ.soundOn; toast(SQ.soundOn ? '🔊 소리 켬' : '🔇 소리 끔'); render(true); };
  ACT.hideCtl = () => document.body.classList.add('hide-controls');

  // ----- 사이드 A -----
  function payTeamWinner(team, pid) {
    if (!pid || (G.sideA.done || {})[team]) return;
    changes([isPrison(pid) ? { pid, kind: 'revive', reason: '쌓기나무 데스매치 모둠 1등' } : { pid, delta: R.sideAReward, reason: '쌓기나무 데스매치 모둠 1등' }]);
    G.sideA = { ...G.sideA, done: { ...(G.sideA.done || {}), [team]: pid } };
    toast(`🧊 ${team}모둠 1등: ${nm(pid)}`, 'green'); SQ.sfx.gain();
  }
  ACT.sideAWin = (team) => {
    const sel = document.getElementById('sa_' + team); if (!sel || !sel.value) return;
    payTeamWinner(team, sel.value);
    setGame({ sideA: G.sideA });
  };
  // 쌓기나무 세기: 많이 맞힌 순 → 같으면 빨리 끝낸 순
  const saKey = () => 'sa' + ((G.sideA && G.sideA.seed) || 0);
  function saRank(memberIds) {
    const res = A[saKey()] || {};
    return memberIds.map((id) => ({ id, ...(res[id] || { score: 0, done: 0, t: 1e12 }) }))
      .sort((x, y) => y.score - x.score || x.t - y.t);
  }
  ACT.sideAStart = () => {
    if (G.sideA && G.sideA.state === 'play' && !confirm('새 문제로 다시 시작할까요? 지금까지 기록은 사라집니다.')) return;
    setGame({ sideA: { ...G.sideA, state: 'play', seed: 1 + Math.floor(Math.random() * 1e9), startAt: now() }, timerEnd: now() + 4 * 60 * 1000 });
    overlay('쌓기나무 세기', '디벗을 보세요! 많이 맞히고 빨리 푸는 사람이 모둠 1등', 2500, 'gold-t');
  };
  ACT.sideAEnd = () => { if (G.sideA.state === 'play') { setGame({ sideA: { ...G.sideA, state: 'end' }, timerEnd: 0 }); SQ.sfx.reveal(); } };
  ACT.sideAAuto = () => {
    const T = teams();
    for (const t of Object.keys(T).sort()) {
      const top = saRank(T[t])[0];
      if (top && top.score > 0) payTeamWinner(t, top.id);
    }
    setGame({ sideA: G.sideA });
  };

  // ----- 메인 2 : 침묵의 연합 -----
  ACT.mm2Deal = () => {
    if (G.mm2 && G.mm2.state !== 'ready' && !confirm('조각 카드를 다시 나눌까요? 지금까지 완성한 연합은 사라집니다.')) return;
    const pool = SQ.shuffle(aliveIds());
    const sentences = Q().telepathy;
    const k = Math.min(7, Math.floor(pool.length / 3), sentences.length);
    const sids = SQ.shuffle(sentences.map((_, i) => i)).slice(0, k);
    const nos = SQ.shuffle(Array.from({ length: 90 }, (_, i) => i + 10));
    const deal = {};
    pool.forEach((pid, i) => {
      deal[pid] = i < k * 3 ? { s: sids[Math.floor(i / 3)], f: i % 3, no: nos[i] } : { joker: true, no: nos[i] };
    });
    S.set('deal', deal);
    setGame({ mm2: { state: 'open', k, sids, teams: [] }, timerEnd: now() + 7 * 60 * 1000 });
    overlay('침묵의 연합', '지금부터 말하지 마세요. 조각을 확인하세요!', 2500, 'gold-t');
  };
  function handleMm2(m) {
    const z = G.mm2;
    if (G.phase !== 'mm2' || !z || z.state !== 'open') return notice(m.pid, '지금은 제출할 수 없어요.', 'red');
    const byNo = {}; for (const [pid, c] of Object.entries(DEAL)) byNo[c.no] = pid;
    const mem = (m.nos || []).map((n) => byNo[Number(n)]);
    const fail = (why) => notice(m.pid, '연합 실패: ' + why, 'red');
    if (mem.length !== 3 || mem.some((x) => !x)) return fail('없는 연합 번호가 있어요.');
    if (new Set(mem).size !== 3) return fail('같은 번호를 두 번 썼어요.');
    if (!mem.includes(m.pid)) return fail('내 번호도 들어가야 해요.');
    const used = new Set((z.teams || []).flatMap((t) => t.m));
    if (mem.some((x) => used.has(x))) return fail('이미 연합을 완성한 친구가 있어요.');
    const cards = mem.map((x) => DEAL[x]);
    const real = cards.filter((c) => !c.joker);
    if (real.length < 2) return fail('조커는 한 장만 쓸 수 있어요.');
    const s = real[0].s;
    if (real.some((c) => c.s !== s)) return fail('서로 다른 문장의 조각이 섞였어요.');
    if (cards.some((c, i) => !c.joker && c.f !== i)) return fail('조각의 순서가 틀렸어요.');
    const teamsArr = [...(z.teams || []), { m: mem, s, t: now() }];
    G.mm2 = { ...z, teams: teamsArr };
    S.set('game/mm2/teams', teamsArr);
    const rank = teamsArr.length;
    mem.forEach((x) => notice(x, `연합 완성! ${rank}등으로 들어왔어요.`, 'green'));
    toast(`🔗 ${rank}등 연합 완성: ${mem.map(nm).join(' · ')}`, 'green'); SQ.sfx.gain();
  }
  ACT.mm2Settle = () => {
    const z = G.mm2; if (!z || z.state === 'done') return;
    const items = [];
    const done = new Set();
    (z.teams || []).forEach((t, i) => {
      const r = i + 1;
      t.m.forEach((pid) => {
        done.add(pid);
        if (r <= 3) items.push({ pid, delta: R.mm2Reward[r - 1], reason: `침묵의 연합 ${r}등` });
        else if (r >= z.k - 1) items.push({ pid, delta: -1, reason: `침묵의 연합 ${r}등 (하위)` });
      });
    });
    for (const pid of Object.keys(DEAL)) if (!done.has(pid)) items.push({ pid, delta: -1, reason: '침묵의 연합 미완성' });
    changes(items);
    setGame({ mm2: { ...z, state: 'done' }, timerEnd: 0 });
    SQ.sfx.reveal();
  };

  // ----- 메인 3 : 헤드라인 전쟁 -----
  const mm3Key = (kind) => `mm3_${G.mm3.round}_${kind}`;
  ACT.mm3Topic = () => setGame({ mm3: { ...G.mm3, hi: ((G.mm3.hi || 0) + 1) % Q().headlines.length } });
  ACT.mm3Write = () => { setGame({ mm3: { ...G.mm3, state: 'write' }, timerEnd: now() + R.mm3WriteTime * 1000 }); SQ.sfx.open(); };
  function latestByTeam() {
    const subs = A[mm3Key('sub')] || {}; const out = {};
    for (const [pid, s] of Object.entries(subs)) {
      const tm = P[pid] && P[pid].team; if (!tm) continue;
      if (!out[tm] || out[tm].t < s.t) out[tm] = { ...s, by: pid };
    }
    return out;
  }
  ACT.mm3Vote = () => {
    const lt = latestByTeam();
    const entries = SQ.shuffle(Object.keys(lt)).map((tm, i) => ({ lb: SQ.LABELS[i], team: tm, title: lt[tm].title || '', sub: lt[tm].sub || '' }));
    if (!entries.length) return toast('제출된 제목이 없어요.', 'red');
    setGame({ mm3: { ...G.mm3, state: 'vote', entries }, timerEnd: now() + 90 * 1000 });
    SQ.sfx.open();
  };
  ACT.mm3Reveal = () => {
    const z = G.mm3; if (z.state !== 'vote') return;
    const votes = A[mm3Key('vote')] || {};
    const tally = {}; z.entries.forEach((e) => { tally[e.lb] = 0; });
    const teamOfLb = {}; z.entries.forEach((e) => { teamOfLb[e.lb] = String(e.team); });
    for (const [pid, v] of Object.entries(votes)) {
      if (!P[pid] || !v.v || !(v.v in tally)) continue;
      if (teamOfLb[v.v] === String(P[pid].team)) continue; // 자기 모둠 표는 무효
      tally[v.v]++;
    }
    const max = Math.max(...Object.values(tally));
    const winners = max > 0 ? Object.keys(tally).filter((k) => tally[k] === max) : [];
    const winTeams = new Set(winners.map((lb) => teamOfLb[lb]));
    const items = [];
    for (const pid of ids()) if (winTeams.has(String(P[pid].team))) items.push({ pid, delta: R.mm3Reward, reason: '헤드라인 전쟁 우승 모둠' });
    for (const [pid, v] of Object.entries(votes)) {
      const n = Math.max(0, Math.min(R.investMax, v.n | 0));
      if (!n || !v.inv) continue;
      items.push({ pid, delta: winners.includes(v.inv) ? n : -n, reason: '헤드라인 투자 ' + (winners.includes(v.inv) ? '적중' : '실패') });
    }
    changes(items);
    setGame({ mm3: { ...z, state: 'reveal', tally, winners }, timerEnd: 0 });
    SQ.sfx.win();
  };
  ACT.mm3Next = () => setGame({ mm3: { round: (G.mm3.round || 0) + 1, hi: ((G.mm3.hi || 0) + 1) % Q().headlines.length, state: 'ready' } });

  // ----- 부활전 -----
  ACT.revMode = (mode) => { if (!G.revival.done) setGame({ revival: { ...G.revival, mode, winners: [], ms: null } }); };
  // 마방진: 많이 푼 순 → 같으면 빨리 푼 순
  const rmKey = () => 'rm' + (((G.revival || {}).ms || {}).seed || 0);
  function rmRank() {
    const res = A[rmKey()] || {};
    return ((G.revival || {}).part || []).map((id) => ({ id, ...(res[id] || { solved: 0, t: 1e12 }) }))
      .sort((x, y) => y.solved - x.solved || x.t - y.t);
  }
  ACT.revMagicStart = () => {
    const z = G.revival;
    if (z.ms && !confirm('새 문제로 다시 시작할까요? 지금까지 기록은 사라집니다.')) return;
    setGame({ revival: { ...z, ms: { seed: 1 + Math.floor(Math.random() * 1e9), startAt: now(), state: 'play' } }, timerEnd: now() + 5 * 60 * 1000 });
    overlay('마방진', '가로·세로·대각선의 합이 모두 같게! 디벗을 보세요', 2500, 'gold-t');
  };
  ACT.revMagicEnd = () => { const z = G.revival; if (z.ms && z.ms.state === 'play') setGame({ revival: { ...z, ms: { ...z.ms, state: 'end' } }, timerEnd: 0 }); };
  ACT.revMagicSettle = () => {
    const z = G.revival; if (z.done) return;
    const w = rmRank().filter((r) => r.solved > 0).slice(0, R.revivalWinners).map((r) => r.id);
    if (z.ms && z.ms.state === 'play') G.revival = { ...z, ms: { ...z.ms, state: 'end' } };
    payRevival(w);
  };
  ACT.revPick = (pid) => {
    const w = (G.revival.winners || []).slice();
    const i = w.indexOf(pid);
    if (i >= 0) w.splice(i, 1); else if (w.length < R.revivalWinners) w.push(pid);
    setGame({ revival: { ...G.revival, winners: w } });
  };
  ACT.revSettleManual = () => { if (!G.revival.done) payRevival(G.revival.winners || []); };
  ACT.revRefresh = () => {
    const bottom = SQ.ranked(P).filter((p) => p.status !== 'prison').slice(-6).map((p) => p.id);
    setGame({ revival: { ...G.revival, part: [...prisonIds(), ...bottom] } });
  };

  // ----- 결승 -----
  ACT.finalSet = () => {
    const a = $('#fa').value, b = $('#fb').value;
    if (a === b) return toast('서로 다른 두 명을 골라 주세요.', 'red');
    setGame({ final: { ...G.final, a, b } });
  };
  ACT.finalBet = () => { setGame({ final: { ...G.final, state: 'bet' }, timerEnd: now() + 60 * 1000 }); SQ.sfx.open(); };
  ACT.finalPlay = () => {
    wallUI = { sel: null, dest: null }; wallHist = [];
    setGame({ final: { ...G.final, state: 'play', wall: SQ.mg.wallNew() }, timerEnd: 0 });
    overlay('결승전', `${nm(G.final.a)} VS ${nm(G.final.b)}`, 3000, 'gold-t');
  };
  // ----- 울타리 땅따먹기 (TV에서 두 사람이 번갈아 조작) -----
  let wallUI = { sel: null, dest: null };
  let wallHist = [];
  const wallSt = () => { const w = (G.final || {}).wall; if (!w) return null; return { ...w, walls: w.walls || {}, pieces: w.pieces || [] }; };
  function wallCommit(n) {
    wallHist.push(wallSt());
    wallUI = { sel: null, dest: null };
    setGame({ final: { ...G.final, wall: n } });
    SQ.sfx.tick();
    if (n.phase === 'over') {
      const s = n.score; const w = s.a === s.b ? '' : s.a > s.b ? G.final.a : G.final.b;
      overlay(w ? `${nm(w)} 승리!` : '동점!', `${nm(G.final.a)} ${s.a}칸 : ${s.b}칸 ${nm(G.final.b)}`, 4000, 'gold-t');
      SQ.sfx.win();
    }
  }
  ACT.wallCell = (arg) => {
    const st = wallSt(); if (!st || G.final.state !== 'play' || st.phase === 'over') return;
    const [r, c] = arg.split(',').map(Number);
    if (st.phase === 'place') { const n = SQ.mg.wallPlace(st, r, c); if (n) wallCommit(n); return; }
    const pi = st.pieces.findIndex((p) => p.r === r && p.c === c);
    if (pi >= 0 && st.pieces[pi].o === st.turn) {
      if (wallUI.sel === pi) { // 고른 말을 한 번 더 누르면 제자리(0칸), 또 누르면 취소
        const stay = SQ.mg.wallReach(st, pi).some(([y, x]) => y === r && x === c);
        wallUI.dest = wallUI.dest || !stay ? null : [r, c]; return renderStage();
      }
      if (!SQ.mg.wallReach(st, pi).length) return toast('이 말은 움직일 수 없어요.', 'red');
      wallUI = { sel: pi, dest: null }; return renderStage();
    }
    if (wallUI.sel !== null && SQ.mg.wallReach(st, wallUI.sel).some(([y, x]) => y === r && x === c)) { wallUI.dest = [r, c]; renderStage(); }
  };
  ACT.wallEdge = (arg) => {
    const st = wallSt(); if (!st || wallUI.sel === null || !wallUI.dest) return;
    const [t, r, c] = arg.split(',');
    const n = SQ.mg.wallMove(st, wallUI.sel, wallUI.dest[0], wallUI.dest[1], [t, Number(r), Number(c)]);
    if (n) wallCommit(n);
  };
  ACT.wallRestart = () => { if (confirm('판을 처음부터 다시 시작할까요?')) ACT.finalPlay(); };
  ACT.wallUndo = () => {
    if (wallUI.sel !== null) { wallUI = { sel: null, dest: null }; return renderStage(); }
    const prev = wallHist.pop(); if (!prev) return toast('되돌릴 수 없어요.');
    setGame({ final: { ...G.final, wall: prev } });
  };
  function wallBoard() {
    const st = wallSt(); if (!st) return '';
    const col = { a: 'var(--red2)', b: 'var(--gold)' };
    const who = st.turn === 'a' ? G.final.a : G.final.b;
    const live = SQ.mg.wallScore(st);
    let msg;
    if (st.phase === 'over') msg = `<b class="gold-t">끝! ${nm(G.final.a)} ${st.score.a}칸 : ${st.score.b}칸 ${nm(G.final.b)}</b>`;
    else if (st.phase === 'place') msg = `<b style="color:${col[st.turn]}">${esc(nm(who))}</b> — 빈 칸을 눌러 말을 하나 놓으세요 (남은 말 ${st.placeLeft[st.turn]}개)`;
    else if (wallUI.sel === null) msg = `<b style="color:${col[st.turn]}">${esc(nm(who))}</b> 차례 — 움직일 내 말을 누르세요`;
    else if (!wallUI.dest) msg = `<b style="color:${col[st.turn]}">${esc(nm(who))}</b> — 초록 칸 중 갈 곳을 누르세요 (그 말을 한 번 더 누르면 제자리)`;
    else msg = `<b style="color:${col[st.turn]}">${esc(nm(who))}</b> — 흰 막대 중 울타리를 세울 곳을 누르세요`;
    const opts = { interactive: st.phase !== 'over', px: 620, sel: wallUI.sel };
    if (wallUI.sel !== null) {
      opts.reach = SQ.mg.wallReach(st, wallUI.sel);
      if (wallUI.dest) { opts.dest = wallUI.dest; opts.edges = SQ.mg.wallEdgesFree(st, wallUI.dest[0], wallUI.dest[1]); }
    }
    const side = (k) => `<div class="card" style="text-align:center;min-width:170px;${st.turn === k && st.phase !== 'over' ? `border-color:${col[k]}` : ''}"><div style="color:${col[k]};font-size:2.2rem">●</div><b style="font-size:1.6rem">${esc(nm(G.final[k]))}</b><div class="big-num" style="font-size:2.6rem">${st.phase === 'over' ? st.score[k] : live[k]}</div><div class="dim">확보한 칸</div></div>`;
    return `<p style="text-align:center;font-size:1.35rem;margin:10px 0">${msg}</p>
      <div class="row" style="justify-content:center;align-items:center;gap:20px">${side('a')}<div style="flex:0 1 620px">${SQ.mg.wallSVG(st, opts)}</div>${side('b')}</div>`;
  }
  ACT.finalWin = (side) => {
    const z = G.final; if (z.state === 'done') return;
    const winner = z[side];
    const bets = A.final_bet || {};
    const items = [];
    for (const [pid, b] of Object.entries(bets)) {
      if (pid === z.a || pid === z.b) continue;
      const n = Math.max(1, Math.min(R.finalBetMax, b.n | 0));
      items.push({ pid, delta: b.pick === side ? n : -n, reason: '결승 예측 ' + (b.pick === side ? '적중' : '실패') });
    }
    changes(items);
    setGame({ final: { ...z, state: 'done', winner } });
    SQ.sfx.win();
    overlay('👑 ' + nm(winner), '소의스플랜 최종 우승!', 6000, 'gold-t');
  };

  // ----- 데블의 제안 -----
  ACT.offerOpen = () => {
    const text = $('#ofText').value.trim(); const cost = Math.max(1, Math.min(3, Number($('#ofCost').value) || 1));
    if (!text) return;
    setGame({ offer: { id: SQ.rid(), text, cost, open: true, acc: {} } });
    $('#tools').close(); SQ.sfx.reveal();
  };
  ACT.offerClose = () => G.offer && setGame({ offer: { ...G.offer, open: false } });
  ACT.offerClear = () => setGame({ offer: null });

  // ----- 피스 관리 -----
  ACT.adj = (arg) => { const [pid, d] = arg.split('|'); changes([{ pid, delta: Number(d), reason: '교사 조정', force: true }]); };
  ACT.toPrison = (pid) => changes([{ pid, kind: 'prison', reason: '교사 조정' }]);
  ACT.revive = (pid) => changes([{ pid, kind: 'revive', reason: '교사 조정' }]);
  // ----- 데블의 세금: 생존자 전원에게서 일괄 징수 -----
  function taxSuggest() { // 생존자 하위 3명이 감옥에 갈 만큼
    const al = aliveIds().map((id) => P[id].pieces).sort((a, b) => a - b);
    return al.length ? al[Math.min(2, al.length - 1)] : 1;
  }
  function taxPreview(n) {
    n = Math.max(1, Number(n) | 0);
    const out = aliveIds().filter((id) => P[id].pieces <= n);
    const rest = aliveIds().filter((id) => P[id].pieces > n).map((id) => P[id].pieces - n);
    return `<p style="margin:4px 0">감옥행 <b class="red-t">${out.length}명</b>${out.length ? ': ' + out.map((id) => esc(nm(id)) + `(${P[id].pieces})`).join(', ') : ''}<br>
      <span class="dim">남는 사람 ${rest.length}명 · 피스 ${rest.length ? Math.min(...rest) + '~' + Math.max(...rest) : '-'}개</span></p>`;
  }
  window.__taxPreview = taxPreview;
  function taxApply(items, label) {
    if (!items.length) return;
    const goPrison = items.filter((it) => P[it.pid].pieces + it.delta <= 0).length;
    if (!confirm(`${label}\n${items.length}명에게서 걷고, ${goPrison}명이 감옥에 갑니다. 진행할까요?`)) return;
    changes(items, 'tax' + SQ.rid());
    $('#tools').close();
    SQ.sfx.prison();
    overlay('💀 데블의 세금', `${label} · 감옥행 ${goPrison}명`, 4000, 'red-t');
  }
  ACT.taxRun = () => {
    const n = Math.max(1, Number($('#taxN').value) | 0);
    taxApply(aliveIds().map((pid) => ({ pid, delta: -n, reason: `데블의 세금 −${n}` })), `생존자 모두 피스 ${n}개 납부`);
  };
  ACT.taxHalf = () => {
    taxApply(aliveIds().map((pid) => ({ pid, delta: -(P[pid].pieces - Math.floor(P[pid].pieces / 2)), reason: '데블의 세금 (절반)' })), '생존자 모두 피스 절반 납부');
  };

  ACT.undo = (grp) => {
    const es = Object.entries(L).filter(([, e]) => e.grp === grp && !e.undone);
    if (!es.length) return;
    const items = es.filter(([, e]) => e.delta).map(([, e]) => ({ pid: e.pid, delta: -e.delta, reason: '거래 되돌리기', force: true }));
    const u = {}; es.forEach(([k]) => { u['log/' + k + '/undone'] = true; });
    S.update(u); changes(items);
  };

  // ----- 설정 -----
  // ----- 명단 등록 화면 (클래스마다) -----
  let RE = null; // [{ name, team }]
  const reTeams = () => Math.max(1, Math.min(8, Number(($('#reT') || {}).value) || 6));
  function openRoster() {
    RE = Object.keys(P).length ? ids().map((id) => ({ name: P[id].name, team: P[id].team })) : [];
    renderRoster(); $('#tools').open && $('#tools').close();
  }
  function reSummary() {
    const cnt = {}; RE.forEach((r) => { cnt[r.team] = (cnt[r.team] || 0) + 1; });
    const empty = RE.filter((r) => !String(r.name).trim()).length;
    return `총 <b class="gold-t">${RE.length}명</b> · ${Object.keys(cnt).sort((a, b) => a - b).map((t) => `${t}모둠 ${cnt[t]}명`).join(' · ') || '-'}${empty ? ` · <span class="red-t">이름 빈칸 ${empty}개</span>` : ''}`;
  }
  function renderRoster() {
    const box = $('#rosterPage'); box.classList.remove('hidden');
    const has = Object.keys(P).length;
    const T = Number(box.dataset.t) || 6;
    const teamOpts = (v) => Array.from({ length: 8 }, (_, i) => `<option value="${i + 1}" ${Number(v) === i + 1 ? 'selected' : ''}>${i + 1}모둠</option>`).join('');
    box.innerHTML = `<div class="card col" style="width:min(820px,94vw);gap:14px">
      <div class="row"><h2 class="grow" style="margin:0">👥 명단 등록 · ${esc(CLS ? CLS.name : '')}</h2>${has ? '<button class="mini" data-act="reClose">닫기 ✕</button>' : ''}</div>
      <p class="dim" style="margin:0">학생 <b>이름이나 번호</b>와 <b>모둠</b>을 정하세요. 저장하면 학생마다 접속 코드 3자리가 만들어지고, 플레이어 카드로 인쇄할 수 있어요.<br>개인정보가 걱정되면 실명 대신 <b>번호</b>(예: 7번)나 별명을 쓰세요.</p>
      <div class="card col" style="background:var(--panel2);gap:8px">
        <b>① 빠르게 채우기</b>
        <div class="row" style="flex-wrap:wrap;gap:8px">학생 <input id="reN" type="number" min="2" max="60" value="${RE.length || 22}" style="width:80px">명 · 모둠 <input id="reT" type="number" min="1" max="8" value="${T}" style="width:70px">개
          <button data-act="reFill">번호로 채우기 (1번, 2번…)</button><button data-act="reTeams">지금 명단을 모둠 수대로 고르게 나누기</button></div>
        <details><summary>엑셀·한글에서 이름 붙여넣기</summary>
          <p class="dim" style="margin:6px 0">한 줄에 한 명. "이름" 만 쓰면 모둠은 위의 모둠 수대로 고르게 나눠요. "이름, 모둠번호" 또는 엑셀의 두 칸(이름·모둠)을 그대로 붙여넣어도 돼요.</p>
          <textarea id="rePaste" rows="6" placeholder="김하늘, 1&#10;이바다, 1&#10;박구름, 2"></textarea>
          <button data-act="rePaste" style="margin-top:6px">붙여넣은 명단으로 바꾸기</button></details>
      </div>
      <div><b>② 확인·수정</b> <span id="reSum" style="margin-left:8px">${reSummary()}</span></div>
      <div style="max-height:46vh;overflow:auto;border:1px solid #333;border-radius:10px">
        <table style="width:100%"><tr><th style="width:50px">#</th><th>이름 또는 번호</th><th style="width:130px">모둠</th><th style="width:50px"></th></tr>
        ${RE.map((r, i) => `<tr><td class="dim">${i + 1}</td><td><input data-ri="${i}" data-rf="name" value="${esc(r.name)}" maxlength="12" style="width:100%"></td><td><select data-ri="${i}" data-rf="team">${teamOpts(r.team)}</select></td><td><button class="mini" data-act="reDel" data-arg="${i}">✕</button></td></tr>`).join('') || '<tr><td colspan="4" class="dim" style="text-align:center;padding:20px">위에서 채우거나 아래 [+ 학생 추가]를 누르세요.</td></tr>'}
        </table></div>
      <div class="row"><button data-act="reAdd">+ 학생 추가</button><span class="grow"></span>
        <button class="primary" data-act="reSave" style="font-size:1.15rem">${has ? '명단 저장 · 새 게임' : '명단 저장하고 시작'}</button></div>
      ${has ? '<p class="red-t" style="margin:0">⚠ 다시 저장하면 이 클래스의 피스·기록이 모두 처음으로 돌아가고 접속 코드도 새로 만들어져요.</p>' : ''}
    </div>`;
  }
  document.addEventListener('input', (e) => {
    const el = e.target; if (!RE || el.dataset.ri === undefined) return;
    const r = RE[Number(el.dataset.ri)]; if (!r) return;
    r[el.dataset.rf] = el.dataset.rf === 'team' ? Number(el.value) : el.value;
    $('#reSum').innerHTML = reSummary();
  });
  document.addEventListener('change', (e) => { if (e.target.id === 'reT') $('#rosterPage').dataset.t = e.target.value; });
  const balance = (n, t) => Array.from({ length: n }, (_, i) => Math.floor((i * t) / n) + 1);
  ACT.reFill = () => {
    const n = Math.max(2, Math.min(60, Number($('#reN').value) || 22)); const t = reTeams();
    if (RE.length && !confirm(`지금 명단을 지우고 1번~${n}번으로 채울까요?`)) return;
    const tm = balance(n, t); RE = tm.map((team, i) => ({ name: `${i + 1}번`, team })); renderRoster();
  };
  ACT.reTeams = () => { const tm = balance(RE.length, reTeams()); RE.forEach((r, i) => { r.team = tm[i]; }); renderRoster(); };
  ACT.rePaste = () => {
    const lines = $('#rePaste').value.split('\n').map((l) => l.trim()).filter(Boolean);
    if (!lines.length) return toast('붙여넣은 내용이 없어요.', 'red');
    const rows = lines.map((l) => { const [a, b] = l.split(/\t|,/).map((x) => (x || '').trim()); return { name: a, team: Number(b) || 0 }; });
    const tm = balance(rows.length, reTeams());
    rows.forEach((r, i) => { if (!(r.team >= 1 && r.team <= 8)) r.team = tm[i]; });
    RE = rows; renderRoster();
  };
  ACT.reAdd = () => { RE.push({ name: `${RE.length + 1}번`, team: RE.length ? RE[RE.length - 1].team : 1 }); renderRoster(); const ins = document.querySelectorAll('#rosterPage [data-rf=name]'); const last = ins[ins.length - 1]; if (last) { last.focus(); last.select(); } };
  ACT.reDel = (i) => { RE.splice(Number(i), 1); renderRoster(); };
  ACT.reClose = () => { RE = null; $('#rosterPage').classList.add('hidden'); };
  ACT.reOpen = () => openRoster();
  ACT.reSave = async () => {
    const rows = RE.map((r) => ({ name: String(r.name).trim(), team: Number(r.team) || 1 }));
    if (rows.length < 2) return toast('학생을 2명 이상 등록하세요.', 'red');
    if (rows.some((r) => !r.name)) return toast('이름(또는 번호)이 빈 칸이 있어요.', 'red');
    const dup = rows.map((r) => r.name).filter((n, i, a) => a.indexOf(n) !== i);
    if (dup.length) return toast(`같은 이름이 있어요: ${[...new Set(dup)].join(', ')} — 구별되게 바꿔 주세요.`, 'red');
    const has = Object.keys(P).length;
    if (!confirm(has ? `학생 ${rows.length}명으로 게임을 새로 시작할까요?\n모든 피스·기록이 초기화되고 접속 코드도 새로 만들어집니다.` : `학생 ${rows.length}명으로 저장할까요?`)) return;
    await applyRosterList(rows);
    RE = null; $('#rosterPage').classList.add('hidden');
    if (confirm('명단을 저장했어요. 학생별 접속 코드가 적힌 플레이어 카드를 지금 인쇄할까요?')) ACT.printCards();
  };
  async function applyRosterList(rows) {
    const players = {}; const codes = {};
    const pool = SQ.shuffle(Array.from({ length: 900 }, (_, i) => String(i + 100)));
    rows.forEach((r, i) => {
      const id = 'p' + String(i + 1).padStart(2, '0');
      players[id] = { name: r.name, team: r.team, pieces: R.startPieces, status: 'alive', revives: 0, prisonCount: 0 };
      codes[id] = pool[i];
    });
    handled.clear();
    await S.update({ game: { phase: 'lobby', trading: false, timerEnd: 0 }, players, 'secrets/codes': codes, claims: null, answers: null, inbox: null, log: null, deal: null, notice: null });
    toast('명단을 저장했어요.', 'green');
  }
  ACT.resetGame = async () => {
    if (!confirm('명단은 그대로 두고 피스·진행 상황만 처음으로 되돌릴까요?')) return;
    const u = { game: { phase: 'lobby', trading: false, timerEnd: 0 }, answers: null, inbox: null, log: null, deal: null, notice: null };
    for (const id of ids()) u['players/' + id] = { ...P[id], pieces: R.startPieces, status: 'alive', revives: 0, prisonCount: 0 };
    handled.clear();
    await S.update(u); toast('처음 상태로 되돌렸어요.');
  };
  ACT.printCards = async () => {
    const codes = (await S.get('secrets/codes')) || {};
    const url = studentUrl();
    const cards = Object.entries(P).map(([id, p]) => `
      <div class="pc"><div class="h">소의<b>스</b>플랜 <span>${esc(CLS ? CLS.name + " · 클래스 " + CLS.code : "PLAYER")}</span></div>
      <div class="n">${esc(p.name)}</div><div class="t">${esc(p.team)}모둠</div>
      <div class="c">접속 코드 <strong>${esc(codes[id] || '---')}</strong></div>
      <div class="u">${esc(url)}</div>
      <ul><li>시작 피스 ${R.startPieces}개 · 피스는 점수이자 목숨</li><li>피스 0개 → 감옥 (탈출 미션 ${R.prisonNeedFirst}연속 정답)</li><li>부활은 언제나 피스 1개</li><li>코드는 다른 친구에게 보여 주지 마세요</li></ul></div>`).join('');
    const w = window.open('', '_blank');
    w.document.write(`<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><title>플레이어 카드</title><style>
      body{font-family:'Malgun Gothic',sans-serif;margin:10mm}
      .wrap{display:grid;grid-template-columns:repeat(3,1fr);gap:6mm}
      .pc{border:2px solid #111;border-radius:4mm;padding:4mm;break-inside:avoid;height:80mm}
      .h{font-weight:900;border-bottom:1px solid #999;padding-bottom:2mm}.h b{color:#c0142a}.h span{float:right;font-size:9pt;color:#777}
      .n{font-size:20pt;font-weight:900;margin-top:3mm}.t{color:#555}.c{margin:3mm 0;font-size:12pt}.c strong{font-size:20pt;letter-spacing:2px}
      .u{font-size:8pt;color:#555;word-break:break-all}ul{font-size:9pt;padding-left:4mm;margin:2mm 0}
      </style></head><body><div class="wrap">${cards}</div><script>window.print()<\/script></body></html>`);
    w.document.close();
  };

  ACT.tools = (tab) => { if (tab) toolsTab = tab; renderTools(); $('#tools').showModal(); };
  ACT.tab = (t) => { toolsTab = t; renderTools(); };
  ACT.closeTools = () => $('#tools').close();

  function studentUrl() {
    // host.html, host(확장자 없는 주소) 어느 쪽으로 열어도 같은 폴더의 학생 주소를 보여 줌
    const dir = location.origin + location.pathname.replace(/[^/]*$/, '');
    const c = CLS ? CLS.code : '';
    return S.mode === 'local' ? dir + 'index.html?local=1' + (c ? '&c=' + c : '') : dir + (c ? '?c=' + c : '');
  }

  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-act]'); if (!el) return;
    const f = ACT[el.dataset.act]; if (f) f(el.dataset.arg, el);
  });

  // ================= 타이머 =================
  function tick() {
    const el = $('#timer');
    if (!G.timerEnd) { el.textContent = ''; el.className = 'timer'; lastSec = null; return; }
    const r = Math.max(0, Math.ceil((G.timerEnd - now()) / 1000));
    el.textContent = `${Math.floor(r / 60)}:${String(r % 60).padStart(2, '0')}`;
    el.className = 'timer' + (r <= 5 ? ' warn' : '');
    if (r !== lastSec && r <= 5 && r > 0) SQ.sfx.tick();
    lastSec = r;
    if (r === 0 && G.quiz && G.quiz.state === 'open' && ['mm1', 'sideB', 'mm4'].includes(G.phase)) ACT.qClose();
    if (r === 0 && G.phase === 'sideC' && G.sideC && G.sideC.state === 'play') ACT.sideCEnd();
    if (r === 0 && G.phase === 'revival' && (G.revival || {}).mode !== 'magic' && G.quiz && G.quiz.state === 'open') ACT.qClose();
    if (r === 0 && G.phase === 'sideA' && G.sideA && G.sideA.state === 'play') ACT.sideAEnd();
    if (r === 0 && G.phase === 'revival' && G.revival && G.revival.ms && G.revival.ms.state === 'play') ACT.revMagicEnd();
  }

  // ================= 화면 그리기 =================
  function render(force) {
    $('#phaseName').textContent = SQ.phaseName(G.phase || 'lobby') + (G.trading ? '  · 🤝 거래 시간' : '');
    renderStage(); renderBoard(); renderControls(force);
  }

  function renderBoard() {
    const list = SQ.ranked(P);
    const pr = A.prison || {};
    const rows = list.map((p, i) => {
      const prison = p.status === 'prison';
      const st = prison && pr[p.id] ? ` <small class="red-t">${pr[p.id].streak || 0}/${pr[p.id].need || R.prisonNeedFirst}</small>` : '';
      return `<div class="prow ${prison ? 'prison' : ''} ${flashes[p.id] || ''}">
        <span class="rk">${prison ? '⛓' : i + 1}</span>
        <span class="nm">${esc(p.name)} <small>${esc(p.team)}모둠</small><span class="gold-t">${SQ.marks(p)}</span>${st}</span>
        ${SQ.hex(p.pieces, p.pieces ? '' : 'zero')}</div>`;
    }).join('');
    const alive = list.filter((p) => p.status !== 'prison').length;
    $('#board').innerHTML = `<h3><span>피스 순위</span><span>생존 ${alive} · 감옥 ${list.length - alive}</span></h3>${rows || '<p class="dim">[설정]에서 명단을 적용하세요.</p>'}`;
  }

  function renderControls(force) {
    const key = JSON.stringify([G, Object.keys(P).length, SQ.soundOn]);
    if (!force && key === lastCtlKey) return;
    lastCtlKey = key;
    const ph = G.phase || 'lobby';
    const opts = SQ.PHASES.map((p) => `<option value="${p.id}" ${p.id === ph ? 'selected' : ''}>${p.time} ${p.short}</option>`).join('');
    const H = PH[ph] || {};
    $('#controls').innerHTML = `
      <button data-act="phaseStep" data-arg="-1">◀</button>
      <select style="width:auto" onchange="this.dataset.v=this.value" id="phaseSel">${opts}</select>
      <button data-act="phaseStep" data-arg="1">▶</button>
      <span class="sep"></span>
      ${H.controls ? H.controls() : ''}
      <span class="grow"></span>
      <button class="mini ${G.trading ? 'gold' : ''}" data-act="trading">🤝 거래 ${G.trading ? 'ON' : 'OFF'}</button>
      <button class="mini" data-act="timer" data-arg="60">⏱1분</button>
      <button class="mini" data-act="timer" data-arg="180">⏱3분</button>
      <button class="mini" data-act="timer" data-arg="0">⏱끔</button>
      <button class="mini" data-act="tools" data-arg="offer">😈 제안</button>
      <button class="mini" data-act="tools" data-arg="players">⚙ 관리</button>
      <button class="mini" data-act="sound">${SQ.soundOn ? '🔊' : '🔇'}</button>
      <button class="mini ghost" data-act="hideCtl" title="H키로 다시 보이기">숨김</button>`;
    $('#phaseSel').onchange = (e) => enterPhase(e.target.value);
  }

  function renderStage() {
    const ph = G.phase || 'lobby';
    const H = PH[ph] || {};
    let html = H.stage ? H.stage() : '';
    if (G.offer) {
      const acc = Object.keys(G.offer.acc || {}).map(nm);
      html = `<div class="card" style="border-color:var(--red);margin-bottom:18px">
        <div class="row"><span class="devil-tag">데블의 제안</span><b style="font-size:1.5rem">${esc(G.offer.text)}</b><span class="badge red">비용 ${G.offer.cost}피스</span>${G.offer.open ? '<span class="badge gold">수락 받는 중</span>' : '<span class="badge">마감</span>'}</div>
        <div class="dim" style="margin-top:8px">수락: ${acc.length ? esc(acc.join(', ')) : '아직 없음'}</div></div>` + html;
    }
    if (G.trading) {
      const recent = Object.values(L).filter((e) => e.grp && e.delta).sort((a, b) => b.t - a.t).slice(0, 6);
      html += `<div class="card" style="margin-top:18px"><b>🤝 거래 시간</b> <span class="dim">— 디벗의 [거래] 버튼으로 피스를 주거나(최대 ${R.tradeMax}개) 감옥의 친구를 구원(비용 ${R.rescueCost}개)할 수 있어요. 강요는 반칙!</span>
        <div class="dim" style="margin-top:6px">${recent.map((e) => `${esc(nm(e.pid))} ${e.delta > 0 ? '+' : ''}${e.delta} (${esc(e.reason)})`).join(' · ') || '아직 거래 없음'}</div></div>`;
    }
    $('#stage').innerHTML = html;
  }

  // ----- 단계별 무대 -----
  function quizStage(title, sub) {
    const z = G.quiz;
    if (!z || z.qi < 0) return `<div class="stage-title">${esc(title)}</div><div class="stage-sub">${sub}</div>`;
    const q = curQ(); if (!q) return '문제를 찾을 수 없어요.';
    const ans = ansOf(z.key, z.qi);
    const part = z.part || [];
    const answered = Object.keys(ans).length;
    const show = z.state === 'reveal';
    const cnt = q.choices.map((_, i) => Object.values(ans).filter((a) => a.c === i).length);
    const tot = Math.max(1, answered);
    let minority = -1;
    if (show && q.type === 'majority') {
      const used = cnt.map((c, i) => [c, i]).filter(([c]) => c > 0);
      const mn = Math.min(...used.map(([c]) => c));
      if (used.length > 1 && !used.every(([c]) => c === mn)) minority = cnt.indexOf(mn);
    }
    const ch = q.choices.map((c, i) => {
      let cls = '';
      if (show && q.type !== 'majority') cls = i === q.answer ? 'correct' : 'wrong';
      if (show && q.type === 'majority') cls = i === minority ? 'wrong' : 'correct';
      return `<div class="choice ${cls}">${esc(c)}${show ? `<span class="cnt">${cnt[i]}명</span>` : ''}<div class="bar" style="width:${show ? (cnt[i] / tot) * 100 : 0}%"></div></div>`;
    }).join('');
    const tagline = q.type === 'majority'
      ? '<span class="badge gold">다수결 문제 · 정답 없음! 소수 쪽이 −1</span>'
      : (z.key === 'mm1' ? '<span class="badge">정답 문제 · 맞히면 +베팅, 틀리면 −베팅</span>' : '');
    return `<div class="row"><span class="badge">${esc(title)} ${z.qi + 1} / ${z.qids.length}</span>${q.devil ? '<span class="devil-tag">DEVIL ×2</span>' : ''}${tagline}
      <span class="grow"></span><span class="dim">제출 ${answered} / ${part.length}</span></div>
      <div class="q-text">${esc(q.text)}</div><div class="choices">${ch}</div>
      ${show && q.type === 'majority' && minority < 0 ? '<p class="gold-t" style="font-size:1.3rem">동점! 아무도 잃지 않아요.</p>' : ''}
      ${z.state === 'closed' ? '<p class="gold-t" style="font-size:1.4rem;margin-top:20px">⏳ 제출 마감 — 정답 공개를 기다리세요</p>' : ''}`;
  }

  const PH = {
    lobby: {
      stage: () => {
        const total = ids().length; const joined = ids().filter((id) => CL[id]).length;
        const grid = ids().map((id) => `<span class="badge ${CL[id] ? 'green' : ''}" style="font-size:1rem;padding:6px 12px">${esc(nm(id))}</span>`).join(' ');
        return `<div style="text-align:center;margin-top:3vh">
          <div class="logo" style="font-size:6rem">소의<b>스</b><i>플랜</i></div>
          <div class="stage-sub" style="font-size:1.6rem">피스는 점수이자 목숨이다. 끝까지 살아남아라.</div>
          <div class="card" style="display:inline-block;margin:10px auto 20px;font-size:1.4rem">디벗 접속 주소<br><b class="gold-t" style="font-size:1.6rem;word-break:break-all">${esc(studentUrl())}</b></div>
          <div class="big-num">${joined} / ${total}</div><div class="dim">접속한 플레이어</div>
          <div style="margin-top:20px;line-height:2.4">${grid}</div></div>`;
      },
      controls: () => `<span class="dim">학생 접속을 확인한 뒤 ▶ 로 메인매치 1을 시작하세요.</span>`,
    },
    mm1: {
      stage: () => quizStage('히든 매체', `질문을 보고 답을 고르고, 피스 1~3개를 몰래 베팅하세요.<br>정답 문제: 맞히면 +베팅, 틀리면 −베팅 · 다수결 문제: 소수 쪽 −1 · 무응답 −1 · <span class="red-t">DEVIL 문제는 2배</span>`),
      controls: () => quizControls(),
    },
    sideA: {
      stage: () => {
        const T = teams(); const z = G.sideA || {}; const done = z.done || {};
        const sample = [[3, 2, 1], [2, 1, 0], [1, 0, 0]]; // 예시 그림 (실제 문제는 TV에 보이지 않음)
        const head = `<div class="row" style="align-items:center;gap:24px"><div style="width:220px">${SQ.mg.cubeSVG(sample, 220)}</div>
          <div class="grow"><div class="stage-title">🧊 쌓기나무 세기</div>
          <div class="stage-sub" style="margin:0">디벗에 나오는 쌓기나무 <b class="gold-t">${SQ.mg.CUBE_COUNT}문제</b>의 개수를 세어 입력하세요. 보이지 않는 아래쪽 쌓기나무도 세야 해요!<br>
          한 번 낸 답은 고칠 수 없어요. 많이 맞힌 순 → 같으면 빨리 끝낸 순으로 <b>모둠 1등 +${R.sideAReward}피스</b> (감옥에 있으면 부활)</div></div></div>`;
        const cards = Object.keys(T).sort().map((t) => {
          const rows = saRank(T[t]).map((r, i) => `<div class="row" style="justify-content:space-between;${i === 0 && r.score ? 'color:var(--gold)' : ''}"><span>${esc(nm(r.id))}${isPrison(r.id) ? ' ⛓' : ''}</span><span>${r.done ? `${r.score}/${SQ.mg.CUBE_COUNT}${r.done >= SQ.mg.CUBE_COUNT ? ' ✔' : ''}` : '<span class="dim">-</span>'}</span></div>`).join('');
          return `<div class="slot ${done[t] ? 'done' : ''}"><div class="rank">${t}모둠 ${done[t] ? `🏆 ${esc(nm(done[t]))}` : ''}</div><div style="font-size:1.1rem;line-height:1.7">${rows}</div></div>`;
        }).join('');
        return head + `<div class="grid-cards" style="margin-top:14px">${cards}</div>`;
      },
      controls: () => {
        const T = teams(); const z = G.sideA || {}; const done = z.done || {};
        const st = z.state || 'ready';
        const main = `<button class="${st === 'ready' ? 'primary' : ''}" data-act="sideAStart">${st === 'ready' ? '🧊 게임 시작' : '새 문제로 다시'}</button>
          <button class="${st === 'play' ? 'primary' : ''}" data-act="sideAEnd" ${st !== 'play' ? 'disabled' : ''}>마감</button>
          <button class="gold" data-act="sideAAuto" ${st !== 'end' ? 'disabled' : ''}>모둠 1등 자동 지급</button><span class="sep"></span>`;
        return main + Object.keys(T).sort().map((t) => done[t] ? `<span class="badge green">${t}모둠 ✓</span>` :
          `<select id="sa_${t}" style="width:auto"><option value="">${t}모둠 직접 선택</option>${T[t].map((id) => `<option value="${id}">${esc(nm(id))}</option>`).join('')}</select><button class="mini gold" data-act="sideAWin" data-arg="${t}">지급</button>`).join(' ');
      },
    },
    mm2: {
      stage: () => {
        const z = G.mm2 || {};
        if (z.state === 'ready' || !z.state) return `<div class="stage-title">🤫 침묵의 연합</div><div class="stage-sub" style="font-size:1.5rem;line-height:1.8">
          모두에게 <b class="gold-t">비밀 조각 카드</b>가 한 장씩 갑니다. 조각 3개를 이으면 5단원에서 배운 문장이 완성돼요.<br>
          <b class="red-t">말하지 말고</b> 카드를 보여 주며 같은 문장의 친구를 찾으세요. 셋이 모이면 문장 순서대로 <b>연합 번호</b>를 입력해 제출!<br>
          1등 연합 +3 · 2등 +2 · 3등 +1 · 마지막 두 연합과 완성 못 한 사람 −1<br><span class="gold-t">🃏 조커 카드가 한 장 숨어 있다. 조커는 어떤 빈 조각이든 대신할 수 있다…</span></div>`;
        const tel = Q().telepathy;
        const teamsArr = z.teams || [];
        const slots = [];
        for (let i = 0; i < z.k; i++) {
          const t = teamsArr[i];
          slots.push(t ? `<div class="slot done"><div class="rank">${i + 1}등 ${i < 3 ? '+' + R.mm2Reward[i] : (i + 1 >= z.k - 1 ? '−1' : '')}</div><div style="font-size:1.25rem;font-weight:700;margin:6px 0">${esc(tel[t.s].join(' '))}</div><div class="dim">${t.m.map((x) => esc(nm(x)) + (DEAL[x] && DEAL[x].joker ? '🃏' : '')).join(' · ')}</div></div>`
            : `<div class="slot"><div class="rank dim">${i + 1}등</div><div class="dim" style="font-size:1.5rem">? ? ?</div></div>`);
        }
        const left = Object.keys(DEAL).filter((pid) => !teamsArr.some((t) => t.m.includes(pid)));
        return `<div class="row"><div class="stage-title grow">🤫 침묵의 연합</div><span class="badge">완성 ${teamsArr.length} / ${z.k}</span></div>
          <div class="grid-cards">${slots.join('')}</div>
          ${z.state === 'done' ? `<p class="red-t" style="font-size:1.2rem">미완성 −1: ${left.map((x) => esc(nm(x))).join(', ') || '없음'}</p>` : `<p class="dim" style="font-size:1.2rem">아직 연합을 찾지 못한 사람 ${left.length}명</p>`}`;
      },
      controls: () => {
        const z = G.mm2 || {};
        return `<button class="${z.state === 'ready' ? 'primary' : ''}" data-act="mm2Deal">🃏 조각 카드 나누기</button>
          <button class="gold" data-act="mm2Settle" ${z.state !== 'open' ? 'disabled' : ''}>마감·정산</button>`;
      },
    },
    sideB: {
      stage: () => {
        const z = G.quiz;
        if (z && z.state === 'end') {
          const res = G.sideBResult || [];
          return `<div class="stage-title">🌏 세계 서바이벌 결과</div><table style="font-size:1.3rem">${res.map((r, i) => `<tr><td>${i + 1}</td><td>${esc(nm(r.id))}${isPrison(r.id) ? ' ⛓' : ''}</td><td class="gold-t">${r.cnt} / ${z.qids.length}</td></tr>`).join('')}</table>
          <p class="dim">상위 ${R.sideBTop}명 +${R.sideAReward} · 감옥에서 전부 맞힌 사람은 부활</p>`;
        }
        return quizStage('세계 서바이벌', `6학년 사회 ${R.sideBCount}문항! 상위 ${R.sideBTop}명 +${R.sideAReward}피스.<br><span class="red-t">감옥에 있는 사람은 ${R.sideBCount}문항을 전부 맞혀야 부활</span> · 지금은 거래 시간도 열려 있어요.`);
      },
      controls: () => quizControls(),
    },
    mm3: {
      stage: () => {
        const z = G.mm3 || {}; const h = Q().headlines[z.hi || 0] || {};
        const head = `<div class="row"><span class="badge">헤드라인 전쟁 · ${(z.round || 0) + 1}라운드</span></div>
          <div class="card" style="margin:12px 0"><div class="dim">기삿거리</div><div style="font-size:1.6rem;font-weight:700">${esc(h.topic)}</div>
          <div style="margin-top:10px;font-size:1.4rem">독자: <b class="gold-t">${esc(h.reader)}</b></div></div>`;
        if (z.state === 'ready') return `<div class="stage-title">📰 헤드라인 전쟁</div><div class="stage-sub" style="line-height:1.8">모둠이 함께 독자를 생각하며 <b>표제와 부제</b>를 지어 디벗으로 제출 → 모두가 익명으로 투표(자기 모둠 제외)<br>투표하면서 우승할 것 같은 모둠에 피스 0~${R.investMax}개 <b class="gold-t">투자</b> · 우승 모둠 전원 +${R.mm3Reward} · 투자 적중하면 건 만큼 더 받고, 빗나가면 잃어요</div>` + head;
        if (z.state === 'write') {
          const lt = latestByTeam();
          return head + `<div class="grid-cards">${Object.keys(teams()).sort().map((t) => `<div class="slot ${lt[t] ? 'done' : ''}"><div class="rank">${t}모둠</div>${lt[t] ? '✅ 제출 완료' : '<span class="dim">작성 중…</span>'}</div>`).join('')}</div>`;
        }
        const tally = z.tally || {};
        const votes = A[mm3Key('vote')] || {};
        return head + `<div class="row" style="margin-bottom:10px"><span class="dim">투표 ${Object.keys(votes).length}명</span></div>
          <div class="grid-cards" style="grid-template-columns:repeat(auto-fill,minmax(380px,1fr))">${(z.entries || []).map((e) => `
          <div class="headline ${(z.winners || []).includes(e.lb) ? 'win' : ''}"><span class="lb">${e.lb}${z.state === 'reveal' ? ` · ${e.team}모둠 · ${tally[e.lb] || 0}표` : ''}</span>
          <div class="t">${esc(e.title)}</div><div class="s">${esc(e.sub)}</div></div>`).join('')}</div>`;
      },
      controls: () => {
        const z = G.mm3 || {};
        return `<button class="mini" data-act="mm3Topic" ${z.state !== 'ready' ? 'disabled' : ''}>기삿거리 바꾸기</button>
          <button class="${z.state === 'ready' ? 'primary' : ''}" data-act="mm3Write" ${z.state !== 'ready' ? 'disabled' : ''}>✍ 작성 시작</button>
          <button class="${z.state === 'write' ? 'primary' : ''}" data-act="mm3Vote" ${z.state !== 'write' ? 'disabled' : ''}>🗳 투표·투자 시작</button>
          <button class="${z.state === 'vote' ? 'gold' : ''}" data-act="mm3Reveal" ${z.state !== 'vote' ? 'disabled' : ''}>결과 공개</button>
          <button data-act="mm3Next" ${z.state !== 'reveal' ? 'disabled' : ''}>다음 라운드</button>`;
      },
    },
    mm4: { stage: () => mm4Stage(), controls: () => quizControls() },
    sideC: {
      stage: () => sideCStage(),
      controls: () => {
        const z = G.sideC || {}; const st = z.state || 'ready';
        return `<button class="${st === 'ready' ? 'primary' : ''}" data-act="sideCStart">${st === 'ready' ? '🪜 사다리 시작' : '처음부터 다시'}</button>
          <button class="${st === 'play' ? 'primary' : ''}" data-act="sideCEnd" ${st !== 'play' ? 'disabled' : ''}>마감</button>
          <span class="dim">마감하면 오르던 사람은 그 칸에서 자동으로 멈추고 받아요.</span>`;
      },
    },
    revival: {
      stage: () => {
        const z = G.revival || {}; const w = z.winners || [];
        const part = (z.part || []).map((id) => `<span class="badge ${isPrison(id) ? 'red' : ''}" style="font-size:1.05rem;padding:6px 12px">${w.includes(id) ? '🏆 ' : ''}${esc(nm(id))}${isPrison(id) ? ' ⛓' : ''}</span>`).join(' ');
        const intro = `<div class="stage-title">🔥 패자부활전</div><div class="stage-sub">감옥의 모든 사람 + 생존자 하위 6명 참가. 선착순 ${R.revivalWinners}명: 감옥이면 <b>피스 1개로 부활</b>, 생존자면 +${R.revivalReward}</div>
          <div style="line-height:2.4;margin-bottom:16px">${part}</div>`;
        if (z.mode === 'magic') {
          const res = z.ms ? rmRank() : [];
          const rows = res.map((r, i) => `<tr style="${i < R.revivalWinners && r.solved ? 'color:var(--gold)' : ''}"><td>${i + 1}</td><td>${esc(nm(r.id))}${isPrison(r.id) ? ' ⛓' : ''}</td><td>${'◆'.repeat(r.solved)}${'◇'.repeat(SQ.mg.MAGIC_COUNT - r.solved)}</td><td class="dim">${r.solved ? (r.t / 1000).toFixed(1) + '초' : ''}</td></tr>`).join('');
          return intro + `<div class="row" style="align-items:flex-start;gap:24px">
            <div class="card" style="font-size:1.3rem;line-height:1.8;max-width:520px"><b class="gold-t">🔢 마방진</b><br>빈칸에 수를 넣어 <b>가로·세로·대각선</b> 세 수의 합이 모두 같게 만드세요.<br>
            1번: 1~9, 합 15 (힌트 많음) · 2번: 1~9, 합 15 · 3번: 2~10, 합 18<br>많이 푼 순 → 빨리 푼 순으로 ${R.revivalWinners}명!</div>
            ${z.ms ? `<table style="font-size:1.25rem;flex:1">${rows}</table>` : ''}</div>`;
        }
        if (G.quiz && G.quiz.state === 'end') return intro;
        return intro + quizStage('수학 서바이벌', `6학년 수학 ${R.revivalCount}문항 — 많이 맞히고 빨리 푼 순서로 ${R.revivalWinners}명`);
      },
      controls: () => {
        const z = G.revival || {};
        const mode = `<button class="mini ${z.mode !== 'magic' ? 'sel' : ''}" data-act="revMode" data-arg="app">수학 퀴즈</button><button class="mini ${z.mode === 'magic' ? 'sel' : ''}" data-act="revMode" data-arg="magic">마방진</button><button class="mini" data-act="revRefresh">참가자 다시 뽑기</button><span class="sep"></span>`;
        if (z.mode === 'magic') {
          if (z.done) return mode + '<span class="badge green">정산 완료</span>';
          const st = z.ms ? z.ms.state : 'ready';
          return mode + `<button class="${st === 'ready' ? 'primary' : ''}" data-act="revMagicStart">${z.ms ? '새 문제로 다시' : '🔢 마방진 시작'}</button>
            <button data-act="revMagicEnd" ${st !== 'play' ? 'disabled' : ''}>마감</button>
            <button class="gold" data-act="revMagicSettle" ${!z.ms ? 'disabled' : ''}>상위 ${R.revivalWinners}명 정산</button>`;
        }
        return mode + (z.done ? '<span class="badge green">정산 완료</span>' : quizControls());
      },
    },
    final: {
      stage: () => {
        const z = G.final || {};
        const bets = A.final_bet || {};
        const ca = Object.values(bets).filter((b) => b.pick === 'a').length, cb = Object.values(bets).filter((b) => b.pick === 'b').length;
        const side = (k, c) => `<div class="card" style="flex:1;text-align:center;${z.winner === z[k] ? 'border-color:var(--gold)' : ''}"><div class="dim">${k === 'a' ? 'A' : 'B'}</div><div style="font-size:3rem;font-weight:900">${esc(nm(z[k]))}</div>${SQ.hex(P[z[k]] ? P[z[k]].pieces : 0, 'big')}<div class="dim" style="margin-top:8px">예측 ${c}명</div></div>`;
        const rules = `<div class="card" style="margin-top:16px;font-size:1.2rem;line-height:1.8"><b class="gold-t">🧱 울타리 땅따먹기 규칙</b><br>
          ① 7×7 판에 각자 말 2개로 시작, 번갈아 1개씩 2개를 더 놓아요.<br>
          ② 내 차례: 내 말 하나를 가로·세로로 <b>0~2칸</b> 움직이고, 도착한 칸의 한 변에 <b>울타리</b>를 세워요. (울타리와 말은 지나갈 수 없음)<br>
          ③ 모든 구역이 한 사람의 말만 품게 되면 끝! <b>내 말만 있는 구역의 칸 수</b>가 더 많은 사람이 우승.</div>`;
        if ((z.state === 'play' || z.state === 'done') && z.wall) {
          return `<div class="row"><div class="stage-title grow">⚔ 결승 · 울타리 땅따먹기</div><span class="dim">예측 ${esc(nm(z.a))} ${ca}명 · ${esc(nm(z.b))} ${cb}명</span></div>${wallBoard()}
            ${z.state === 'done' ? `<div style="text-align:center;font-size:3rem;margin-top:12px" class="gold-t">👑 ${esc(nm(z.winner))} 우승!</div>` : ''}`;
        }
        return `<div class="stage-title">⚔ 결승 · 울타리 땅따먹기</div><div class="stage-sub">피스 상위 2명의 1:1 대결. 나머지는 디벗으로 승자를 예측하고 피스 1~${R.finalBetMax}개를 걸어요 (적중하면 건 만큼 더, 빗나가면 잃음)</div>
          <div class="row" style="align-items:stretch">${side('a', ca)}<div style="align-self:center;font-size:3rem;font-weight:900" class="red-t">VS</div>${side('b', cb)}</div>${rules}
          ${z.state === 'done' ? `<div style="text-align:center;font-size:3rem;margin-top:20px" class="gold-t">👑 ${esc(nm(z.winner))} 우승!</div>` : ''}`;
      },
      controls: () => {
        const z = G.final || {};
        const al = SQ.ranked(P).filter((p) => p.status !== 'prison');
        const sel = (id, v) => `<select id="${id}" style="width:auto">${al.map((p) => `<option value="${p.id}" ${p.id === v ? 'selected' : ''}>${esc(p.name)} (${p.pieces})</option>`).join('')}</select>`;
        return `${z.state === 'ready' ? `${sel('fa', z.a)} ${sel('fb', z.b)} <button class="mini" data-act="finalSet">결승 진출자 변경</button>` : ''}
          <button class="${z.state === 'ready' ? 'primary' : ''}" data-act="finalBet" ${z.state !== 'ready' ? 'disabled' : ''}>예측 베팅 시작</button>
          <button class="${z.state === 'bet' ? 'primary' : ''}" data-act="finalPlay" ${z.state !== 'bet' ? 'disabled' : ''}>대결 시작</button>
          <button class="mini" data-act="wallUndo" ${z.state !== 'play' ? 'disabled' : ''}>↩ 되돌리기</button>
          <button class="mini" data-act="wallRestart" ${z.state !== 'play' ? 'disabled' : ''}>새 판</button>
          <span class="sep"></span>
          <button class="gold" data-act="finalWin" data-arg="a" ${z.state !== 'play' ? 'disabled' : ''}>${esc(nm(z.a))} 우승 확정</button>
          <button class="gold" data-act="finalWin" data-arg="b" ${z.state !== 'play' ? 'disabled' : ''}>${esc(nm(z.b))} 우승 확정</button>`;
      },
    },
    awards: {
      stage: () => {
        const list = SQ.ranked(P); const champ = G.final && G.final.winner;
        const others = list.filter((p) => p.id !== champ);
        const ordered = champ && P[champ] ? [{ id: champ, ...P[champ] }, ...others] : list;
        const alive = list.filter((p) => p.status !== 'prison').length;
        return `<div style="text-align:center"><div class="stage-sub">소의스플랜 최종 결과</div>
          ${champ ? `<div style="font-size:4.5rem;font-weight:900" class="gold-t">👑 ${esc(nm(champ))}</div>` : ''}
          <div class="dim" style="font-size:1.3rem">생존자 ${alive}명 / ${list.length}명</div></div>
          <div class="grid-cards" style="margin-top:18px">${ordered.slice(0, 10).map((p, i) => `<div class="slot ${i < 3 ? 'done' : ''}"><div class="rank">${i + 1}위</div><b style="font-size:1.4rem">${esc(p.name)}</b> ${SQ.hex(p.pieces, p.pieces ? '' : 'zero')}<span class="gold-t">${SQ.marks(p)}</span></div>`).join('')}</div>
          <div class="card" style="margin-top:20px;font-size:1.2rem;line-height:1.9"><b class="gold-t">오늘 지킨 5단원 핵심</b><br>
          · 문자 언어는 기록이 남아 다시 확인할 수 있고, 음성 언어는 목소리의 크기·높낮이로 느낌을 전해요.<br>
          · 인쇄 매체는 글·그림·사진, 음성 매체는 소리·음악, 영상 매체는 영상·자막·소리를 함께 써요.<br>
          · 글을 쓸 때는 독자의 관심과 수준을 생각해 내용과 표현을 골라요.<br>
          · 기사문은 표제·부제·전문·본문으로 이루어지고, 사실을 객관적이고 간결하게 전해요.</div>`;
      },
      controls: () => `<span class="dim">수고했어요!</span>`,
    },
  };

  function quizControls() {
    const z = G.quiz; if (!z) return '';
    const last = z.qi + 1 >= z.qids.length;
    const st = z.state;
    const m4 = z.key === 'mm4';
    const settledNow = (z.key === 'mm1' || m4) && (z.settled || {})[z.qi];
    return `<span class="badge">${z.qi + 1} / ${z.qids.length}</span>
      <button class="${st === 'ready' || st === 'reveal' ? 'primary' : ''}" data-act="qOpen" ${(st === 'open' || st === 'closed' || st === 'end' || st === 'bet' || last && st !== 'ready') ? 'disabled' : ''}>${m4 ? (z.qi < 0 ? '1라운드 베팅' : '다음 라운드 베팅') : (z.qi < 0 ? '첫 문제' : '다음 문제')}</button>
      ${m4 ? `<button class="${st === 'bet' ? 'primary' : ''}" data-act="qShow" ${st !== 'bet' ? 'disabled' : ''}>🎲 문제 공개</button>` : ''}
      <button data-act="qClose" ${st !== 'open' ? 'disabled' : ''}>마감</button>
      <button class="${st === 'closed' ? 'gold' : ''}" data-act="qReveal" ${(st !== 'open' && st !== 'closed') ? 'disabled' : ''}>${m4 ? '정답 공개 · 정산' : '정답 공개'}</button>
      <button class="mini" data-act="qReopen" ${(st !== 'closed' && st !== 'reveal') || settledNow ? 'disabled' : ''}>↺ 다시 열기</button>
      ${z.key !== 'mm1' ? `<button class="${last && st === 'reveal' ? 'gold' : ''}" data-act="qEnd" ${(st === 'end' || z.qi < 0 || st === 'bet') ? 'disabled' : ''}>${m4 ? '결과 보기' : '결과 정산'}</button>` : ''}
      ${z.key === 'sideB' && st === 'end' ? `<button class="primary" data-act="qUnend">↩ 정산 취소 · 이어서 풀기</button>` : ''}`;
  }

  // ----- 관리 창 -----
  function renderTools() {
    const b = $('#toolsBody');
    if (toolsTab === 'players') {
      b.innerHTML = `<table><tr><th>이름</th><th>모둠</th><th>피스</th><th>상태</th><th>접속</th><th></th></tr>${SQ.ranked(P).map((p) => `
        <tr><td>${esc(p.name)}<span class="gold-t">${SQ.marks(p)}</span></td><td>${esc(p.team)}</td><td>${p.pieces}</td>
        <td>${p.status === 'prison' ? `<span class="red-t">감옥 (${p.prisonCount}회)</span>` : '생존'}</td><td>${CL[p.id] ? '✅' : ''}</td>
        <td><button class="mini" data-act="adj" data-arg="${p.id}|-1">−1</button> <button class="mini" data-act="adj" data-arg="${p.id}|1">+1</button>
        ${p.status === 'prison' ? `<button class="mini" data-act="revive" data-arg="${p.id}">부활</button>` : `<button class="mini" data-act="toPrison" data-arg="${p.id}">감옥</button>`}</td></tr>`).join('')}</table>`;
    } else if (toolsTab === 'log') {
      const es = Object.entries(L).sort((a, b) => b[1].t - a[1].t).slice(0, 200);
      const seen = new Set();
      b.innerHTML = `<div class="log"><table>${es.map(([, e]) => {
        let undo = '';
        if (e.grp && !seen.has(e.grp)) { seen.add(e.grp); undo = e.undone ? '<span class="dim">되돌림</span>' : `<button class="mini" data-act="undo" data-arg="${e.grp}">되돌리기</button>`; }
        return `<tr><td class="dim">${new Date(e.t).toLocaleTimeString('ko-KR')}</td><td>${esc(nm(e.pid))}</td><td class="${e.delta > 0 ? 'green-t' : e.delta < 0 ? 'red-t' : ''}">${e.kind === 'revive' ? '부활' : e.kind === 'prison' ? '감옥' : (e.delta > 0 ? '+' : '') + e.delta}</td><td>→ ${e.after}</td><td>${esc(e.reason)}</td><td>${undo}</td></tr>`;
      }).join('')}</table></div>`;
    } else if (toolsTab === 'offer') {
      b.innerHTML = `<div class="col"><p class="dim">돌발 이벤트! 수락한 학생은 즉시 비용을 내고, 보상은 [피스 관리]에서 직접 주면 됩니다.</p>
        <input id="ofText" placeholder="예) 1피스를 내면, 다음 문제를 맞힐 때 +3을 더 준다" value="1피스를 내면, 다음 문제를 맞힐 때 +3을 더 준다">
        <label class="row">비용 <input id="ofCost" type="number" min="1" max="3" value="1" style="width:80px"></label>
        <div class="row"><button class="primary" data-act="offerOpen">제안 띄우기</button><button data-act="offerClose">수락 마감</button><button data-act="offerClear">제안 지우기</button></div>
        ${G.offer ? `<p>수락한 사람: ${Object.keys(G.offer.acc || {}).map((x) => esc(nm(x))).join(', ') || '없음'}</p>` : ''}</div>
        <div class="card col" style="margin-top:16px;border-color:var(--red)"><b class="red-t" style="font-size:1.2rem">💀 데블의 세금</b>
        <p class="dim" style="margin:0">살아 있는 모든 사람에게서 피스를 한꺼번에 걷습니다. 감옥에 있는 사람은 제외. 0개가 되면 감옥행. [기록]에서 한 번에 되돌릴 수 있어요.</p>
        <label class="row">한 사람당 <input id="taxN" type="number" min="1" max="99" value="${taxSuggest()}" style="width:90px" oninput="document.getElementById('taxPv').innerHTML=window.__taxPreview(this.value)"> 개</label>
        <div id="taxPv">${taxPreview(taxSuggest())}</div>
        <div class="row"><button class="primary" data-act="taxRun">모두에게서 걷기</button><button data-act="taxHalf">모두 절반으로 (내림)</button></div></div>`;
    } else {
      b.innerHTML = `<div class="col">
        <p style="font-size:1.1rem">클래스: <b>${esc(CLS ? CLS.name : '')}</b> · 클래스 코드 <b class="gold-t" style="font-size:1.4rem;letter-spacing:2px">${esc(CLS ? CLS.code : '')}</b></p>
        <p>학생 접속 주소: <b class="gold-t">${esc(studentUrl())}</b> <span class="badge">${S.mode === 'firebase' ? '온라인 연동' : '로컬 모드 — 같은 컴퓨터 탭끼리만 연동'}</span><br><span class="dim">이 주소로 들어오면 클래스 코드 없이 바로 이 클래스로 들어와요. 주소 없이 들어온 학생은 클래스 코드를 입력하면 돼요.</span></p>
        <p>학생 ${Object.keys(P).length}명 · ${[...new Set(Object.values(P).map((p) => p.team))].length}모둠</p>
        <div class="row"><button class="primary" data-act="reOpen">👥 명단 등록·수정</button>
        <button data-act="printCards">🖨 플레이어 카드 인쇄</button>
        <button data-act="resetGame">진행만 처음으로</button></div>
        <p class="dim">단축키: H = 아래 조작 막대 숨기기/보이기</p></div>`;
    }
  }

  boot();
})();
