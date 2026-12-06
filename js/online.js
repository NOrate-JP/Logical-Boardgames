// =========================================================
//  オンライン（Firebase 匿名ログイン + Realtime Database）
//  ゲーム状態は JSON 文字列で1か所に保存し、トランザクションで更新します。
// =========================================================
import { firebaseConfig, DB_ROOT } from './firebase-config.js';
import { createGame, applyAction, normalize } from './rules.js';

const V = '10.12.2';
export const onlineAvailable = !!firebaseConfig.apiKey && !firebaseConfig.apiKey.startsWith('YOUR');

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export class Online {
  constructor() { this.ready = null; this.code = null; this.unsub = null; }

  init() {
    if (this.ready) return this.ready;
    this.ready = (async () => {
      const appM = await import(`https://www.gstatic.com/firebasejs/${V}/firebase-app.js`);
      const authM = await import(`https://www.gstatic.com/firebasejs/${V}/firebase-auth.js`);
      const dbM = await import(`https://www.gstatic.com/firebasejs/${V}/firebase-database.js`);
      this.f = { ...dbM };
      const app = appM.initializeApp(firebaseConfig, 'tagiron');
      const auth = authM.getAuth(app);
      await authM.signInAnonymously(auth);
      this.uid = auth.currentUser.uid;
      this.db = dbM.getDatabase(app);
      this.offset = 0;
      dbM.onValue(dbM.ref(this.db, '.info/serverTimeOffset'), snap => { this.offset = snap.val() || 0; });
      return this.uid;
    })();
    return this.ready;
  }

  // サーバー時刻に合わせた現在時刻（宣言の早さの計測用）
  now() { return Date.now() + (this.offset || 0); }

  roomRef(code, sub = '') { return this.f.ref(this.db, `${DB_ROOT}/rooms/${code}${sub ? '/' + sub : ''}`); }

  async createRoom(name, settings) {
    await this.init();
    const { get, set } = this.f;
    let code;
    for (let i = 0; i < 20; i++) {
      code = Array.from({ length: 4 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('');
      const snap = await get(this.roomRef(code));
      const v = snap.val();
      // 1日以上前の部屋は上書きしてよい
      if (!v || Date.now() - (v.createdAt || 0) > 86400000) break;
    }
    await set(this.roomRef(code), {
      host: this.uid, createdAt: Date.now(), status: 'lobby', settings,
      players: { [this.uid]: { name, joinedAt: Date.now() } },
    });
    await this._enter(code);
    return code;
  }

  async joinRoom(code, name) {
    await this.init();
    const { get, set } = this.f;
    code = code.toUpperCase();
    const snap = await get(this.roomRef(code));
    const room = snap.val();
    if (!room) throw new Error('ルームが見つかりません');
    const member = room.players && room.players[this.uid];
    let inGame = false;
    if (room.game) { try { inGame = JSON.parse(room.game).players.some(p => p.id === this.uid); } catch (e) {} }
    if (room.status !== 'lobby' && !inGame) throw new Error('ゲームが進行中です');
    if (!member && Object.keys(room.players || {}).length >= 4) throw new Error('満員です（最大4人）');
    await set(this.roomRef(code, `players/${this.uid}`), { name, joinedAt: member ? member.joinedAt : Date.now() });
    await this._enter(code);
    return code;
  }

  async _enter(code) {
    this.code = code;
    localStorage.setItem('tagiron_room', code);
    const { onDisconnect } = this.f;
    onDisconnect(this.roomRef(code, `players/${this.uid}/online`)).set(false);
    await this.f.set(this.roomRef(code, `players/${this.uid}/online`), true);
  }

  watch(cb) {
    const { onValue } = this.f;
    if (this.unsub) this.unsub();
    this.unsub = onValue(this.roomRef(this.code), snap => {
      const room = snap.val();
      let game = null;
      if (room && room.game) { try { game = normalize(JSON.parse(room.game)); } catch (e) {} }
      cb(room, game);
    });
  }

  hostOf(room) {
    const ps = Object.entries(room.players || {}).filter(([, p]) => p.online !== false);
    if (room.players && room.players[room.host] && room.players[room.host].online !== false) return room.host;
    ps.sort((a, b) => a[1].joinedAt - b[1].joinedAt);
    return ps.length ? ps[0][0] : room.host;
  }

  async start(room) {
    const players = Object.entries(room.players || {})
      .filter(([, p]) => p.online !== false)
      .sort((a, b) => a[1].joinedAt - b[1].joinedAt)
      .map(([id, p]) => ({ id, name: p.name }));
    if (players.length < 2) throw new Error('2人以上必要です');
    if (players.length > 4) throw new Error('最大4人です');
    const game = createGame(players, { rule2pWrong: room.settings?.rule2pWrong, now: this.now() + 1500 });
    game.gameId = Date.now().toString(36);
    await this.f.update(this.roomRef(this.code), { status: 'playing', game: JSON.stringify(game) });
  }

  async act(action) {
    const { runTransaction } = this.f;
    let error = null;
    const res = await runTransaction(this.roomRef(this.code, 'game'), cur => {
      if (cur === null) return cur;
      const s = normalize(JSON.parse(cur));
      const r = applyAction(s, action);
      if (r.error) { error = r.error; return; } // abort
      error = null;
      return JSON.stringify(r.state);
    });
    if (error) throw new Error(error);
    return res.committed;
  }

  async backToLobby() {
    await this.f.update(this.roomRef(this.code), { status: 'lobby', game: null });
  }

  async leave() {
    if (!this.code) return;
    try {
      if (this.unsub) this.unsub();
      this.unsub = null;
      await this.f.remove(this.roomRef(this.code, `players/${this.uid}`));
    } catch (e) {}
    localStorage.removeItem('tagiron_room');
    this.code = null;
  }
}
