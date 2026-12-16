/* 소의스플랜 공통 규칙·도구 */
(function () {
  const SQ = (window.SQ = window.SQ || {});

  // ===== 규칙 숫자 (여기만 바꾸면 전체에 반영) =====
  SQ.RULES = {
    startPieces: 5,
    revivePieces: 1,          // 부활은 항상 1개
    prisonNeedFirst: 5,       // 첫 감옥: 5문제 연속
    prisonNeedAgain: 7,       // 두 번째 감옥부터: 7문제 연속
    prisonTime: 40,           // 문항당 40초
    prisonLock: 30,           // 틀리면 30초 잠금
    tradeMax: 2,              // 거래 1회 최대 2개
    rescueCost: 2,            // 구원 비용 2개 (1개는 몸값으로 사라짐)
    mm1Time: 25, sideBTime: 20, revivalTime: 30,
    sideBCount: 8, sideBTop: 5, revivalCount: 5, revivalWinners: 3,
    mm2Reward: [3, 2, 1], mm3Reward: 2, sideAReward: 2, revivalReward: 2,
    mm3WriteTime: 240, investMax: 2, finalBetMax: 2,
    mm4Count: 6, mm4Time: 30, mm4Cap: 3,         // 데블의 판돈: 6라운드, 30초, 맞히면 최대 건 돈의 3배까지 가져감
    ladderMult: [1, 1.5, 2, 3, 4, 6], ladderTime: 40, sideCMinutes: 6, // 데블의 사다리: 칸별 배수, 문제당 40초
  };

  SQ.PHASES = [
    { id: 'lobby', name: '오프닝', short: '오프닝', time: '0:00' },
    { id: 'mm1', name: '메인매치 1 · 히든 매체', short: '메인 1', time: '0:10' },
    { id: 'sideA', name: '사이드매치 A · 쌓기나무 데스매치', short: '사이드 A', time: '0:25' },
    { id: 'mm2', name: '메인매치 2 · 침묵의 연합', short: '메인 2', time: '0:35' },
    { id: 'sideB', name: '사이드매치 B · 세계 서바이벌', short: '사이드 B', time: '0:50' },
    { id: 'mm3', name: '메인매치 3 · 헤드라인 전쟁', short: '메인 3', time: '1:00' },
    { id: 'mm4', name: '메인매치 4 · 데블의 판돈', short: '메인 4', time: '1:25' },
    { id: 'sideC', name: '사이드매치 C · 데블의 사다리', short: '사이드 C', time: '1:37' },
    { id: 'revival', name: '패자부활전', short: '부활전', time: '1:45' },
    { id: 'final', name: '결승 · 울타리 땅따먹기', short: '결승', time: '1:55' },
    { id: 'awards', name: '시상', short: '시상', time: '2:10' },
  ];
  SQ.phaseName = (id) => (SQ.PHASES.find((p) => p.id === id) || { name: id }).name;


  SQ.esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  SQ.norm = (s) => String(s ?? '').replace(/\s+/g, '').toLowerCase();
  SQ.shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  SQ.LABELS = 'ABCDEFGH';

  SQ.Q = () => window.SQ_QUESTIONS || SQ.SAMPLE_Q;

  // 순위: 피스 많은 순 → 부활 적은 순 → 이름
  SQ.ranked = (players) => Object.entries(players || {})
    .map(([id, p]) => ({ id, ...p }))
    .sort((a, b) => (b.pieces - a.pieces) || ((a.revives || 0) - (b.revives || 0)) || a.name.localeCompare(b.name, 'ko'));

  SQ.marks = (p) => (p.revives ? ' ' + '✦'.repeat(p.revives) : '');

  SQ.hex = (n, cls = '') => `<span class="hex ${cls}">${n}</span>`;

  // ===== 효과음 (Web Audio로 직접 생성) =====
  let ctx = null;
  SQ.soundOn = true;
  function tone(freq, dur, type = 'sine', when = 0, vol = 0.18) {
    if (!SQ.soundOn) return;
    try {
      ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
      const t = ctx.currentTime + when;
      const o = ctx.createOscillator(); const g = ctx.createGain();
      o.type = type; o.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.connect(g); g.connect(ctx.destination); o.start(t); o.stop(t + dur + 0.02);
    } catch (e) { /* 소리 없이 진행 */ }
  }
  SQ.sfx = {
    tick: () => tone(880, 0.06, 'square', 0, 0.06),
    gain: () => { tone(660, 0.12, 'triangle'); tone(990, 0.18, 'triangle', 0.1); },
    loss: () => { tone(300, 0.15, 'sawtooth', 0, 0.12); tone(220, 0.25, 'sawtooth', 0.12, 0.12); },
    prison: () => { [392, 330, 262, 196].forEach((f, i) => tone(f, 0.35, 'sawtooth', i * 0.22, 0.14)); },
    revive: () => { [262, 330, 392, 523, 784].forEach((f, i) => tone(f, 0.25, 'triangle', i * 0.1)); },
    reveal: () => { tone(110, 0.6, 'sine', 0, 0.25); tone(220, 0.5, 'triangle', 0.15); },
    win: () => { [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, 0.3, 'triangle', i * 0.14)); },
    open: () => { tone(440, 0.1, 'square', 0, 0.08); tone(660, 0.1, 'square', 0.1, 0.08); },
  };

  // ===== 문제은행이 없을 때 쓰는 최소 예시 =====
  SQ.SAMPLE_Q = {
    hiddenMedia: [
      { id: 'hm1', type: 'answer', text: '문자 언어를 기반으로 하는 매체는?', choices: ['인쇄 매체', '음성 매체', '영상 매체'], answer: 0, devil: false },
      { id: 'hm2', type: 'majority', text: '숙제를 깜빡한 이유를 선생님께 설명해야 할 때', choices: ['음성 언어', '문자 언어'], devil: false },
      { id: 'hm3', type: 'answer', text: '인물의 표정과 행동을 직접 보여 줄 수 있다.', choices: ['인쇄 매체', '음성 매체', '영상 매체'], answer: 2, devil: true },
    ],
    telepathy: [
      ['글자로 기록한 내용은', '시간이 지나도', '다시 확인할 수 있어요.'],
      ['말하는 느낌을 잘 전달하려면', '목소리의 크기나 높낮이를', '조절해요.'],
      ['인쇄 매체에서는', '글과 함께 그림이나 사진을', '활용할 수 있어요.'],
      ['음성 매체에서는', '효과음이나 음악으로', '분위기를 나타낼 수 있어요.'],
      ['영상 매체에서는', '자막으로', '중요한 내용을 강조할 수 있어요.'],
      ['독자를 고려해 글을 쓰려면', '독자의 관심과 수준에 맞는', '내용과 표현을 골라요.'],
      ['기사문의 전문은', '본문의 내용을', '간추려 앞에 쓴 글이에요.'],
    ],
    social: [
      { id: 'so1', text: '세계에서 면적이 가장 넓은 대륙은?', choices: ['아프리카', '아시아', '유럽', '남아메리카'], answer: 1 },
    ],
    survival: [
      { id: 'sv1', text: '3/4 ÷ 3/8 의 값은?', choices: ['1/2', '2', '9/32', '3'], answer: 1 },
    ],
    prison: [
      { id: 'pr1', subject: '수학', text: '사탕 35개를 형과 동생이 3 : 2로 나누어 가지면 형은 몇 개?', answers: ['21', '21개'] },
      { id: 'pr2', subject: '국어', text: '신문 기사의 제목을 두 글자로 무엇이라고 할까요?', answers: ['표제'] },
    ],
    headlines: [
      { topic: '전교생이 참여하는 학교 환경 정화 시간에 학생들이 낡은 게시판을 새로 꾸미고 중앙 현관을 반짝반짝하게 단장한 일', reader: '우리 학교 선생님들' },
    ],
  };
})();
