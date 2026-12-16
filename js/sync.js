/* 소의스플랜 동기화 계층
 * - FirebaseSync: 실제 수업용 (firebase-config.js에 설정값이 있을 때)
 * - LocalSync   : 같은 브라우저의 탭끼리 연동 (시연·테스트·비상 모드)
 * 두 클래스는 같은 함수(on/get/set/update/push/now)를 가진다.
 */
(function () {
  function getAt(obj, path) {
    if (!path) return obj;
    return path.split('/').reduce((o, k) => (o == null ? undefined : o[k]), obj);
  }
  function setAt(obj, path, val) {
    const ks = path.split('/');
    let o = obj;
    for (let i = 0; i < ks.length - 1; i++) {
      if (typeof o[ks[i]] !== 'object' || o[ks[i]] === null) o[ks[i]] = {};
      o = o[ks[i]];
    }
    const last = ks[ks.length - 1];
    if (val === null || val === undefined) delete o[last];
    else o[last] = JSON.parse(JSON.stringify(val));
  }
  function clone(v) { return v === undefined ? null : JSON.parse(JSON.stringify(v)); }
  // 클래스 접두어: '/로 시작하는 경로'는 절대 경로, 나머지는 현재 클래스(classes/{코드}/) 아래
  const Base = { useClass(c) { this.cls = c || null; this.base = c ? 'classes/' + c + '/' : ''; }, p(path) { path = String(path); return path[0] === '/' ? path.slice(1) : (this.base || '') + path; } };
  function rid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

  class LocalSync {
    constructor() {
      this.mode = 'local';
      this.KEY = 'sq_state_v1';
      this.subs = [];
      this.bc = 'BroadcastChannel' in window ? new BroadcastChannel('sq_sync') : null;
      if (this.bc) this.bc.onmessage = () => this._emit();
      window.addEventListener('storage', (e) => { if (e.key === this.KEY) this._emit(); });
    }
    async init() { return true; }
    async teacherLogin() {}
    isTeacher() { return true; }
    _load() { try { return JSON.parse(localStorage.getItem(this.KEY)) || {}; } catch (e) { return {}; } }
    _save(s) {
      localStorage.setItem(this.KEY, JSON.stringify(s));
      if (this.bc) this.bc.postMessage(1);
      this._emit();
    }
    _emit() {
      const s = this._load();
      for (const sub of this.subs.slice()) {
        const j = JSON.stringify(getAt(s, sub.path) ?? null);
        if (j !== sub.last) { sub.last = j; sub.cb(JSON.parse(j)); }
      }
    }
    on(path, cb) {
      path = this.p(path);
      const sub = { path, cb, last: undefined };
      this.subs.push(sub);
      setTimeout(() => {
        const j = JSON.stringify(getAt(this._load(), path) ?? null);
        sub.last = j; cb(JSON.parse(j));
      }, 0);
      return () => { this.subs = this.subs.filter((x) => x !== sub); };
    }
    async get(path) { return clone(getAt(this._load(), this.p(path))); }
    async set(path, val) { const s = this._load(); setAt(s, this.p(path), val); this._save(s); }
    async update(obj) { const s = this._load(); for (const [p, v] of Object.entries(obj)) setAt(s, this.p(p), v); this._save(s); }
    async push(path, val) { const id = rid(); await this.set(path + '/' + id, val); return id; }
    now() { return Date.now(); }
    uid() {
      let u = sessionStorage.getItem('sq_local_uid');
      if (!u) { u = 'local-' + rid(); sessionStorage.setItem('sq_local_uid', u); }
      return u;
    }
  }

  function showWriteError(e, what) {
    console.error('저장 실패', what, e);
    let el = document.getElementById('sq-write-err');
    if (!el) {
      el = document.createElement('div');
      el.id = 'sq-write-err';
      el.style.cssText = 'position:fixed;left:50%;top:12px;transform:translateX(-50%);z-index:9999;max-width:92vw;' +
        'background:#b3132b;color:#fff;padding:12px 18px;border-radius:10px;font:600 15px/1.45 sans-serif;' +
        'box-shadow:0 6px 24px rgba(0,0,0,.5);cursor:pointer;white-space:pre-line';
      el.onclick = () => el.remove();
      document.body.appendChild(el);
    }
    const denied = /permission/i.test((e && (e.code || e.message)) || '');
    el.textContent = denied
      ? '⚠ 저장이 거부되었습니다 (권한 없음)\n교사 화면이라면: 이 클래스를 만든 선생님 계정으로 로그인했는지, Firebase 규칙을 새 버전으로 바꿨는지 확인하세요.\n(눌러서 닫기)'
      : '⚠ 저장하지 못했습니다: ' + ((e && e.message) || e) + '\n(눌러서 닫기)';
  }

  class FirebaseSync {
    constructor(cfg) {
      this.mode = 'firebase';
      firebase.initializeApp(cfg);
      this.db = firebase.database();
      this.auth = firebase.auth();
      this.offset = 0;
    }
    async init(opts = {}) {
      this.db.ref('.info/serverTimeOffset').on('value', (s) => { this.offset = s.val() || 0; });
      await new Promise((r) => { const u = this.auth.onAuthStateChanged(() => { u(); r(); }); });
      if (!opts.teacher && !this.auth.currentUser) await this.auth.signInAnonymously();
      return true;
    }
    async teacherLogin(email, pw) { await this.auth.signInWithEmailAndPassword(email, pw); }
    async teacherSignup(email, pw) { await this.auth.createUserWithEmailAndPassword(email, pw); }
    async logout() { await this.auth.signOut(); }
    isTeacher() { const u = this.auth.currentUser; return !!(u && !u.isAnonymous); }
    on(path, cb) {
      const ref = this.db.ref(this.p(path));
      const h = (s) => cb(s.val());
      ref.on('value', h);
      return () => ref.off('value', h);
    }
    async get(path) { return (await this.db.ref(this.p(path)).get()).val(); }
    // 저장이 거부되면(규칙의 교사 이메일 불일치 등) 화면에 빨간 안내를 띄움
    _w(p, what) {
      return p.catch((e) => {
        showWriteError(e, what);
        throw e;
      });
    }
    set(path, v, quiet) { const p = this.db.ref(this.p(path)).set(v === undefined ? null : v); return quiet ? p : this._w(p, path); }
    update(obj) { const o = {}; for (const [k, v] of Object.entries(obj)) o[this.p(k)] = v; return this._w(this.db.ref().update(o), Object.keys(obj)[0] || ''); }
    async push(path, v) { const r = this.db.ref(this.p(path)).push(); await this._w(r.set(v), path); return r.key; }
    now() { return Date.now() + this.offset; }
    uid() { return this.auth.currentUser ? this.auth.currentUser.uid : null; }
  }

  window.SQ = window.SQ || {};
  window.SQ.rid = rid;
  Object.assign(LocalSync.prototype, Base);
  Object.assign(FirebaseSync.prototype, Base);
  window.SQ.createSync = function () {
    const cfg = window.SQ_FIREBASE_CONFIG;
    const forceLocal = /[?&]local=1/.test(location.search);
    if (!forceLocal && cfg && cfg.apiKey && window.firebase) return new FirebaseSync(cfg);
    return new LocalSync();
  };
})();
