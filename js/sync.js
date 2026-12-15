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
      const sub = { path, cb, last: undefined };
      this.subs.push(sub);
      setTimeout(() => {
        const j = JSON.stringify(getAt(this._load(), path) ?? null);
        sub.last = j; cb(JSON.parse(j));
      }, 0);
      return () => { this.subs = this.subs.filter((x) => x !== sub); };
    }
    async get(path) { return clone(getAt(this._load(), path)); }
    async set(path, val) { const s = this._load(); setAt(s, path, val); this._save(s); }
    async update(obj) { const s = this._load(); for (const [p, v] of Object.entries(obj)) setAt(s, p, v); this._save(s); }
    async push(path, val) { const id = rid(); await this.set(path + '/' + id, val); return id; }
    now() { return Date.now(); }
    uid() {
      let u = sessionStorage.getItem('sq_local_uid');
      if (!u) { u = 'local-' + rid(); sessionStorage.setItem('sq_local_uid', u); }
      return u;
    }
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
    isTeacher() { const u = this.auth.currentUser; return !!(u && !u.isAnonymous); }
    on(path, cb) {
      const ref = this.db.ref(path);
      const h = (s) => cb(s.val());
      ref.on('value', h);
      return () => ref.off('value', h);
    }
    async get(path) { return (await this.db.ref(path).get()).val(); }
    set(path, v) { return this.db.ref(path).set(v === undefined ? null : v); }
    update(obj) { return this.db.ref().update(obj); }
    async push(path, v) { const r = this.db.ref(path).push(); await r.set(v); return r.key; }
    now() { return Date.now() + this.offset; }
    uid() { return this.auth.currentUser ? this.auth.currentUser.uid : null; }
  }

  window.SQ = window.SQ || {};
  window.SQ.rid = rid;
  window.SQ.createSync = function () {
    const cfg = window.SQ_FIREBASE_CONFIG;
    const forceLocal = /[?&]local=1/.test(location.search);
    if (!forceLocal && cfg && cfg.apiKey && window.firebase) return new FirebaseSync(cfg);
    return new LocalSync();
  };
})();
