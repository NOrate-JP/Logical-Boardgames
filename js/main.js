// =========================================================
//  TAGIRON ONLINE  メイン（画面・入力・進行）
// =========================================================
import { Scene3D } from './scene3d.js';
import * as R from './rules.js';
import { cpuDecide } from './cpu.js';
import { Online, onlineAvailable } from './online.js';

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const SEAT_CSS = ['#e9573f', '#3b7dd8', '#37b26c', '#f2b134'];

// ---------------- 効果音（WebAudio） ----------------
const Sfx = {
  ctx: null,
  on: true,
  beep(freq = 440, dur = 0.08, type = 'square', vol = 0.06, when = 0) {
    if (!this.on) return;
    try {
      this.ctx = this.ctx || new (window.AudioContext || window.webkitAudioContext)();
      const t = this.ctx.currentTime + when;
      const o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.type = type; o.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(this.ctx.destination); o.start(t); o.stop(t + dur + 0.02);
    } catch (e) {}
  },
  card() { this.beep(660, 0.05, 'triangle', 0.08); this.beep(990, 0.06, 'triangle', 0.06, 0.05); },
  answer() { this.beep(523, 0.08, 'sine', 0.1); this.beep(784, 0.1, 'sine', 0.08, 0.08); },
  turn() { this.beep(880, 0.1, 'sine', 0.08); this.beep(1175, 0.15, 'sine', 0.08, 0.1); },
  bad() { this.beep(220, 0.25, 'sawtooth', 0.06); this.beep(160, 0.3, 'sawtooth', 0.06, 0.15); },
  win() { [523, 659, 784, 1047].forEach((f, i) => this.beep(f, 0.18, 'triangle', 0.09, i * 0.12)); },
  click() { this.beep(1200, 0.03, 'square', 0.03); },
};

// ---------------- 状態 ----------------
const scene = new Scene3D($('stage'), $('overlay'));
const online = new Online();
let mode = null;        // 'cpu' | 'online'
let state = null;
let myId = null;
let room = null;
let memo = {};          // { "pos-num-col": 'x'|'o' }
let assistOn = false;
let cpuTimer = null;
let lastGameId = null;
let shownEnd = false;

// ---------------- 画面切り替え ----------------
function show(screen) {
  for (const id of ['title', 'lobby']) $(id).classList.toggle('hidden', id !== screen);
  $('hud').classList.toggle('hidden', screen !== 'hud');
}
function toast(msg, ms = 2200) {
  const t = $('toast'); t.textContent = msg; t.classList.remove('hidden');
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.add('hidden'), ms);
}
function openModal(html, onMount) {
  $('modalBox').innerHTML = html; $('modal').classList.remove('hidden');
  onMount && onMount($('modalBox'));
}
function closeModal() { $('modal').classList.add('hidden'); $('modalBox').innerHTML = ''; }
$('modal').addEventListener('click', e => { if (e.target.id === 'modal' && !$('modal').dataset.lock) closeModal(); });

// ---------------- タイトル ----------------
$('nameInput').value = localStorage.getItem('tagiron_name') || '';
$('rule2p').value = localStorage.getItem('tagiron_rule2p') || 'continue';
const myName = () => ($('nameInput').value.trim() || 'プレイヤー').slice(0, 10);
$('nameInput').addEventListener('change', () => localStorage.setItem('tagiron_name', $('nameInput').value.trim()));
$('rule2p').addEventListener('change', () => localStorage.setItem('tagiron_rule2p', $('rule2p').value));
if (!onlineAvailable) {
  $('onlineNote').textContent = '※ js/firebase-config.js に Firebase の設定を入れるとオンライン対戦が使えます';
  $('btnCreate').disabled = true; $('btnJoin').disabled = true;
}

$('btnCpu').onclick = () => { Sfx.click(); startCpu($('cpuLevel').value); };
$('btnCreate').onclick = async () => {
  Sfx.click();
  try {
    $('btnCreate').disabled = true;
    await online.createRoom(myName(), { rule2pWrong: $('rule2p').value });
    enterOnline();
  } catch (e) { toast('作成失敗: ' + e.message); }
  finally { $('btnCreate').disabled = false; }
};
$('btnJoin').onclick = async () => {
  Sfx.click();
  const code = $('codeInput').value.trim().toUpperCase();
  if (code.length !== 4) return toast('4文字のルームコードを入力してね');
  try { await online.joinRoom(code, myName()); enterOnline(); }
  catch (e) { toast(e.message); }
};
$('btnRules').onclick = showRules;
$('btnHelp').onclick = showRules;

// URL ?room=XXXX で参加欄を埋める
const qsRoom = new URLSearchParams(location.search).get('room');
if (qsRoom) $('codeInput').value = qsRoom.toUpperCase();

// ---------------- CPU 対戦 ----------------
function startCpu(level) {
  mode = 'cpu';
  myId = 'me';
  const lvName = { easy: 'よわい', normal: 'ふつう', hard: 'つよい' }[level];
  const s = R.createGame([
    { id: 'me', name: myName() },
    { id: 'cpu', name: `CPU(${lvName})`, cpu: true, level },
  ], { rule2pWrong: $('rule2p').value });
  s.gameId = Date.now().toString(36);
  beginGame(s);
}

function beginGame(s) {
  state = null; shownEnd = false;
  lastGameId = s.gameId;
  memo = JSON.parse(localStorage.getItem('tagiron_memo_' + s.gameId) || '{}');
  show('hud');
  $('roomInfo').classList.toggle('hidden', mode !== 'online');
  if (mode === 'online') $('roomInfo').textContent = 'ROOM ' + online.code;
  $('logList').innerHTML = '';
  scene.build(s, myId);
  onState(s, true);
}

function dispatch(action) {
  if (!state) return;
  if (action.type === 'guess') action.at = nowMs();
  if (mode === 'cpu') {
    const r = R.applyAction(state, action);
    if (r.error) return toast(r.error);
    onState(r.state);
  } else {
    online.act(action).catch(e => toast(e.message));
  }
}

function maybeCpu() {
  clearTimeout(cpuTimer);
  if (mode !== 'cpu' || !state || state.phase === 'ended') return;
  const cur = R.currentPlayer(state);
  if (!cur.cpu) return;
  cpuTimer = setTimeout(() => {
    const a = cpuDecide(state, cur.id);
    delete a.info;
    const r = R.applyAction(state, a);
    if (!r.error) onState(r.state);
  }, 1800 + Math.random() * 900);
}

// ---------------- オンライン ----------------
function enterOnline() {
  mode = 'online';
  myId = online.uid;
  show('lobby');
  $('lobbyCode').textContent = online.code;
  online.watch((r, game) => {
    room = r;
    if (!r) { toast('ルームが削除されました'); backToTitle(); return; }
    if (r.status === 'playing' && game) {
      if (game.gameId !== lastGameId || !state) beginGame(game);
      else onState(game);
    } else {
      if (state) { state = null; lastGameId = null; closeModal(); }
      show('lobby');
      renderLobby();
    }
  });
}
function renderLobby() {
  const host = online.hostOf(room);
  const ps = Object.entries(room.players || {}).sort((a, b) => a[1].joinedAt - b[1].joinedAt);
  $('lobbyPlayers').innerHTML = ps.map(([id, p], i) => `<li><span class="dot" style="background:${SEAT_CSS[i % 4]}"></span>${esc(p.name)}${id === myId ? '（あなた）' : ''}
    <span class="tag">${id === host ? 'ホスト' : ''}${p.online === false ? ' 切断中' : ''}</span></li>`).join('');
  const n = ps.filter(([, p]) => p.online !== false).length;
  const isHost = host === myId;
  $('btnStart').style.display = isHost ? '' : 'none';
  $('btnStart').disabled = n < 2 || n > 4;
  const rule = room.settings?.rule2pWrong === 'lose' ? '外れたら負け' : '外れても続行';
  $('lobbyInfo').textContent = (isHost ? `${n}人で開始できます（2〜4人）` : 'ホストの開始を待っています…') + ` ／ 2人戦の宣言ミス：${rule}`;
}
$('btnStart').onclick = async () => { try { await online.start(room); } catch (e) { toast(e.message); } };
$('btnLeaveLobby').onclick = async () => { await online.leave(); backToTitle(); };

function backToTitle() {
  clearTimeout(cpuTimer);
  mode = null; state = null; room = null; lastGameId = null;
  closeModal();
  $('logPanel').classList.add('hidden');
  show('title');
  scene.showIdle();
}
$('btnExit').onclick = () => {
  openModal(`<h2>退出しますか？</h2><p class="note">${mode === 'online' ? 'オンライン対戦中に抜けると、他の人の進行が止まることがあります。' : ''}</p>
    <div class="btns"><button class="btn ghost" id="mNo">戻る</button><button class="btn warn" id="mYes">退出</button></div>`, b => {
    b.querySelector('#mNo').onclick = closeModal;
    b.querySelector('#mYes').onclick = async () => { if (mode === 'online') await online.leave(); backToTitle(); };
  });
};

const nowMs = () => (mode === 'online' ? online.now() : Date.now());
const fmtTime = ms => { const t = Math.floor(ms / 1000); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
const fmtTimeFine = ms => `${fmtTime(ms)}.${String(Math.floor(ms % 1000 / 10)).padStart(2, '0')}`;

// 3-4人戦の経過タイマー
setInterval(() => {
  if (!state || state.players.length < 3 || state.phase === 'ended') return;
  const el = document.getElementById('timerInfo');
  if (el) el.textContent = '⏱ ' + fmtTime(Math.max(0, nowMs() - state.startedAt));
}, 250);

// ---------------- 状態更新 ----------------
function pname(id) {
  const p = R.playerById(state, id);
  if (!p) return '?';
  return id === myId ? 'あなた' : p.name;
}
function pcolor(id) { return SEAT_CSS[state.players.findIndex(p => p.id === id) % 4]; }

function onState(s, initial = false) {
  const prev = state;
  state = R.normalize(s);
  const prevLen = initial || !prev ? 0 : prev.log.length;
  const newEntries = state.log.slice(prevLen);
  scene.sync(state, myId);
  if (!initial) newEntries.forEach((e, i) => setTimeout(() => announce(e), i * 600));
  renderLog();
  renderHUD();
  if (prev && R.currentPlayer(prev)?.id !== myId && R.currentPlayer(state)?.id === myId && state.phase !== 'ended') Sfx.turn();
  if (state.phase === 'ended' && !shownEnd) {
    shownEnd = true;
    setTimeout(() => { scene.revealAll(state); showResult(); }, initial ? 300 : 1600);
  }
  maybeCpu();
}

function announce(e) {
  if (e.t === 'q') {
    Sfx.card();
    scene.flashAsk(e.by);
    scene.bubble(e.by, `<small>${esc(pname(e.by))}の質問</small>${esc(R.cardText(e.card, e.opt))}`, 'q', 3.2);
    setTimeout(() => {
      Sfx.answer();
      for (const [pid, ans] of Object.entries(e.ans)) {
        scene.bubble(pid, `<small>${esc(pname(pid))}の答え</small>${esc(R.formatAnswer(e.card, ans))}`, 'big', 5);
      }
    }, 1300);
  } else if (e.t === 'g') {
    const target = state.players.length === 2 ? 'のタイル' : '中央のタイル';
    scene.bubble(e.by, `🎯 宣言！`, 'q', 1.6);
    setTimeout(() => {
      const multi = state.players.length >= 3;
      if (e.ok) { Sfx.win(); scene.bubble(e.by, multi ? `${e.rank}位！<small>${fmtTimeFine(e.ms)}</small>` : `正解！`, 'good big', 4.5); }
      else { Sfx.bad(); scene.bubble(e.by, multi ? `ハズレ…脱落` : `ハズレ…`, 'bad big', 4); }
      if (multi && e.ok) toast(`${pname(e.by)}が${e.rank}位で正解！（${fmtTimeFine(e.ms)}）`);
    }, 1400);
  } else if (e.t === 'p') {
    scene.bubble(e.by, 'パス', '', 2);
  }
}

function renderHUD() {
  const s = state;
  const cur = R.currentPlayer(s);
  const myTurn = cur && cur.id === myId && s.phase !== 'ended';
  const meActive = s.status[myId] === 'active' || (s.phase === 'final' && s.finalFor === myId);
  // ターン表示
  if (s.phase === 'ended') $('turnInfo').innerHTML = 'ゲーム終了';
  else $('turnInfo').innerHTML = `<span class="who" style="background:${pcolor(cur.id)}">${esc(cur.id === myId ? 'あなた' : cur.name)}</span>の番 <span style="opacity:.6;font-size:12px">${s.turnNo}巡目</span>`;
  $('deckInfo').textContent = `山札 ${s.deck.length}`;
  const multi = s.players.length >= 3;
  $('timerInfo').classList.toggle('hidden', !multi);
  $('rankInfo').classList.toggle('hidden', !multi || !s.ranks.length);
  $('rankInfo').innerHTML = s.ranks.map((r, i) => `<span class="rk"><b>${i + 1}位</b> <span style="color:${pcolor(r.id)}">${esc(pname(r.id))}</span> ${fmtTimeFine(r.ms)}</span>`).join('');
  if (multi && s.phase === 'ended') $('timerInfo').textContent = '終了';

  // バナー
  let banner = '';
  if (s.phase === 'ended') banner = '';
  else if (s.phase === 'final') banner = s.finalFor === myId ? '先手が正解！最後の宣言チャンス（宣言のみ）' : `${pname(s.finalFor)}の最後の宣言待ち…`;
  else if (s.players.length >= 3 && s.status[myId] === 'won') { const r = s.ranks.findIndex(x => x.id === myId) + 1; banner = `${r}位で正解！ほかの人が終わるまで回答を続けます`; }
  else if (s.players.length >= 3 && s.status[myId] === 'lost') banner = '宣言失敗…回答だけ続けます';
  else if (s.field.length === 0 && s.phase === 'play') banner = '質問カードが尽きました（宣言かパス）';
  $('banner').textContent = banner;
  $('banner').classList.toggle('hidden', !banner);

  // アクション
  const canAsk = myTurn && s.phase === 'play' && s.field.length > 0;
  scene.setCardsEnabled(canAsk);
  let msg;
  if (s.phase === 'ended') msg = '結果を確認しよう';
  else if (myTurn && s.phase === 'final') msg = '宣言してください';
  else if (canAsk) msg = 'あなたの番！質問カードを選ぶか、宣言しよう';
  else if (myTurn) msg = '宣言するかパスしてください';
  else msg = `${esc(cur.name)}が考え中…` + (s.players.length >= 3 && s.status[myId] === 'active' ? '（宣言はいつでもOK！）' : '');
  $('actionMsg').innerHTML = msg;

  $('cardStrip').innerHTML = s.field.map(id => {
    const c = R.CARD_BY_ID[id];
    return `<div class="qcard ${canAsk ? '' : 'disabled'}" data-id="${id}">${c.shared ? '<span class="shared">共有情報カード</span>' : ''}${esc(c.text)}${c.opts ? '<span class="sub">どちらかひとつ選ぶ</span>' : ''}</div>`;
  }).join('');
  $('cardStrip').querySelectorAll('.qcard').forEach(el => el.onclick = () => { if (canAsk) openAsk(el.dataset.id); });

  // 3-4人戦は手番に関係なくいつでも宣言できる
  $('btnGuess').disabled = s.players.length >= 3 ? !(s.phase === 'play' && s.status[myId] === 'active') : !(myTurn && meActive);
  $('btnPass').classList.toggle('hidden', !(myTurn && s.phase === 'play' && s.field.length === 0));
  $('btnPass').onclick = () => dispatch({ type: 'pass', by: myId });
}
scene.onCardClick = id => openAsk(id);

function renderLog() {
  const s = state;
  $('logList').innerHTML = s.log.slice().reverse().map(e => {
    if (e.t === 'q') {
      const ans = Object.entries(e.ans).map(([pid, a]) => `<span><span class="pname" style="color:${pcolor(pid)}">${esc(pname(pid))}</span>：<b>${esc(R.formatAnswer(e.card, a))}</b></span>`).join('');
      return `<div class="log-item"><div class="meta">${e.turnNo}巡目 ／ <span style="color:${pcolor(e.by)}">${esc(pname(e.by))}</span>の質問</div>
        <div class="q">${esc(R.cardText(e.card, e.opt))}</div><div class="ans">${ans}</div></div>`;
    }
    if (e.t === 'g') return `<div class="log-item g"><div class="meta">${e.turnNo}巡目${e.ms != null ? ' ／ ' + fmtTimeFine(e.ms) : ''}</div><span style="color:${pcolor(e.by)}" class="pname">${esc(pname(e.by))}</span> が宣言 → <b>${e.ok ? (e.rank ? e.rank + '位で正解！' : '正解！') : 'ハズレ'}</b></div>`;
    return `<div class="log-item"><span class="pname">${esc(pname(e.by))}</span> はパス</div>`;
  }).join('') || '<p class="note">まだ質問はありません</p>';
}
$('btnLog').onclick = () => $('logPanel').classList.toggle('hidden');
document.querySelectorAll('[data-close]').forEach(b => b.onclick = () => $(b.dataset.close).classList.add('hidden'));

// ---------------- 質問 ----------------
function openAsk(cardId) {
  const s = state;
  const cur = R.currentPlayer(s);
  if (!cur || cur.id !== myId || s.phase !== 'play') return;
  Sfx.click();
  const c = R.CARD_BY_ID[cardId];
  scene.setSelectedCard(cardId);
  let opt = c.opts ? c.opts[0] : null;
  const who = c.shared ? '共有情報カードなので全員（自分も）' : s.players.length === 2 ? '相手' : s.players.length === 3 ? 'ほかの2人' : '全員（自分も）';
  openModal(`<h2>この質問をする？</h2>
    <div class="big-card">${c.shared ? '<div class="shared">［共有情報カード］</div>' : ''}${esc(c.text)}${c.opts ? '<div class="sub">（どちらかひとつ選ぶ）</div>' : ''}</div>
    ${c.opts ? `<p class="note">どちらの数字について聞く？</p><div class="opt-row">${c.opts.map(o => `<button class="btn ${o === opt ? 'sel' : ''}" data-o="${o}">${o}</button>`).join('')}</div>` : ''}
    <p class="note">${who}が正直に答えます。</p>
    <div class="btns"><button class="btn ghost" id="mNo">やめる</button><button class="btn primary" id="mYes">質問する</button></div>`, b => {
    b.querySelectorAll('[data-o]').forEach(btn => btn.onclick = () => {
      opt = +btn.dataset.o; b.querySelectorAll('[data-o]').forEach(x => x.classList.toggle('sel', x === btn));
    });
    b.querySelector('#mNo').onclick = () => { scene.setSelectedCard(null); closeModal(); };
    b.querySelector('#mYes').onclick = () => { scene.setSelectedCard(null); closeModal(); dispatch({ type: 'ask', by: myId, card: cardId, opt }); };
  });
}

// ---------------- メモ ----------------
function tchip(id, back = false) {
  if (back) return `<span class="tchip back">?</span>`;
  return `<span class="tchip ${R.tileColor(id)}">${R.tileNum(id)}</span>`;
}
function saveMemo() { if (state) localStorage.setItem('tagiron_memo_' + state.gameId, JSON.stringify(memo)); }

function openMemo() {
  const s = state;
  const hs = s.handSize;
  const targetName = s.players.length === 2 ? `${esc(s.players.find(p => p.id !== myId).name)}のタイル` : '中央のタイル';
  const render = () => {
    let cands = null, poss = null;
    if (assistOn) { cands = R.candidates(s, myId); poss = R.possibleByPosition(cands, hs); }
    const cols = [];
    for (let n = 0; n <= 9; n++) { if (n === 5) cols.push([5, 'y']); else { cols.push([n, 'r']); cols.push([n, 'b']); } }
    let html = `<div class="memo-head"><h2>📝 推理メモ</h2>
      <label class="assist"><input type="checkbox" id="assistChk" ${assistOn ? 'checked' : ''}>推理アシスト</label></div>
      <div>あなたのタイル：${s.hands[myId].map(id => tchip(id)).join('')}</div>
      <p class="note">${targetName}（左から小さい順）。マスをタップで ✕ → ○ → 空 と切り替え。</p>
      <div class="memo-wrap"><table class="memo-grid"><tr><th></th>${cols.map(([n, c]) => `<th>${c === 'b' ? '' : n}</th>`).join('')}</tr>`;
    for (let p = 0; p < hs; p++) {
      html += `<tr><th>${p + 1}</th>` + cols.map(([n, c]) => {
        const k = `${p}-${n}${c}`;
        const st = memo[k] || '';
        const imp = poss && !poss[p].has(n + c) ? 'imp' : '';
        return `<td><div class="mc ${c} ${st} ${imp} ${c === 'b' ? '' : 'split'}" data-k="${k}">${n}</div></td>`;
      }).join('') + '</tr>';
    }
    html += `</table></div>`;
    if (assistOn) {
      html += `<p class="note">ありうる並び：<b style="color:var(--accent)">${cands.length}</b> 通り${cands.length <= 12 ? '（タップで宣言に入力）' : ''}</p>`;
      if (cands.length <= 12) html += `<div class="cand-list">${cands.map((h, i) => `<div class="cand" data-i="${i}">${h.map(id => tchip(id)).join('')}</div>`).join('')}</div>`;
    }
    html += `<div class="btns"><button class="btn ghost" id="mClear">メモを消す</button><button class="btn primary" id="mClose">閉じる</button></div>`;
    $('modalBox').innerHTML = html;
    const b = $('modalBox');
    b.querySelectorAll('.mc').forEach(el => el.onclick = () => {
      const k = el.dataset.k; const v = memo[k];
      memo[k] = !v ? 'x' : v === 'x' ? 'o' : ''; if (!memo[k]) delete memo[k];
      el.classList.remove('x', 'o'); if (memo[k]) el.classList.add(memo[k]);
      saveMemo(); Sfx.click();
    });
    b.querySelector('#assistChk').onchange = e => { assistOn = e.target.checked; render(); };
    b.querySelector('#mClear').onclick = () => { memo = {}; saveMemo(); render(); };
    b.querySelector('#mClose').onclick = closeModal;
    b.querySelectorAll('.cand').forEach(el => el.onclick = () => {
      const h = cands[+el.dataset.i];
      if (R.currentPlayer(s).id === myId || (s.players.length >= 3 && s.status[myId] === 'active' && s.phase === 'play')) openGuess(h.map(id => ({ n: R.tileNum(id), c: R.tileColor(id) })));
      else toast('自分の番に宣言できます');
    });
  };
  $('modal').classList.remove('hidden');
  render();
}
$('btnMemo').onclick = () => { Sfx.click(); openMemo(); };

// ---------------- 宣言 ----------------
function openGuess(prefill) {
  const s = state;
  const hs = s.handSize;
  const sel = prefill ? prefill.map(t => ({ ...t })) : Array.from({ length: hs }, () => ({ n: null, c: 'r' }));
  const targetName = s.players.length === 2 ? `${esc(s.players.find(p => p.id !== myId).name)}のタイル` : '中央のタイル';
  const myTiles = s.hands[myId].map(id => R.tileNum(id) + R.tileColor(id));
  const render = () => {
    let html = `<h2>🎯 宣言：${targetName}</h2><p class="note">左から順に、数字と色を指定。▲▼で数字、下のボタンで色を切り替え。</p><div class="guess-row">`;
    sel.forEach((t, i) => {
      const col = t.n === 5 ? 'y' : t.c;
      html += `<div class="gcol"><span class="pos">${i + 1}枚目</span>
        <button class="gbtn" data-up="${i}">▲</button>
        <div class="gtile ${t.n == null ? 'empty' : col}">${t.n == null ? '?' : t.n}</div>
        <button class="gbtn" data-dn="${i}">▼</button>
        <button class="gbtn col-${col}" data-col="${i}" ${t.n === 5 ? 'disabled' : ''}>${{ r: '赤', b: '青', y: '黄' }[col]}</button></div>`;
    });
    html += `</div><div class="warn-text" id="gWarn"></div>
      <p class="note" style="text-align:center">${s.players.length === 2 ? (s.rule2pWrong === 'lose' ? '外れたら負けです！' : '外れても続行できます（手番は終了）') : '宣言は1回だけ・いつでもOK。正解した順に順位がつきます。外れたら脱落！'}</p>
      <div class="btns"><button class="btn ghost" id="mNo">やめる</button><button class="btn warn" id="mYes">これで宣言！</button></div>`;
    $('modalBox').innerHTML = html;
    const b = $('modalBox');
    const step = (i, d) => { const t = sel[i]; t.n = t.n == null ? (d > 0 ? 0 : 9) : (t.n + d + 10) % 10; if (t.n === 5) t.c = 'y'; else if (t.c === 'y') t.c = 'r'; render(); Sfx.click(); };
    b.querySelectorAll('[data-up]').forEach(x => x.onclick = () => step(+x.dataset.up, 1));
    b.querySelectorAll('[data-dn]').forEach(x => x.onclick = () => step(+x.dataset.dn, -1));
    b.querySelectorAll('[data-col]').forEach(x => x.onclick = () => { const t = sel[+x.dataset.col]; t.c = t.c === 'r' ? 'b' : 'r'; render(); Sfx.click(); });
    // 検証
    const warn = (() => {
      if (sel.some(t => t.n == null)) return 'すべての数字を指定してください';
      const sigs = sel.map(t => t.n + (t.n === 5 ? 'y' : t.c));
      for (let i = 1; i < sel.length; i++) {
        const a = sel[i - 1], c = sel[i];
        if (a.n > c.n) return '左から小さい順に並べてください';
        if (a.n === c.n && a.n !== 5 && !(a.c === 'r' && c.c === 'b')) return '同じ数字は「赤が左・青が右」です';
      }
      const cnt = {};
      for (const g of sigs) cnt[g] = (cnt[g] || 0) + 1;
      for (const [g, k] of Object.entries(cnt)) { if (k > (g === '5y' ? 2 : 1)) return `${g.replace(/[rby]/, m => ({ r: '赤', b: '青', y: '黄' }[m]))} はそんなに枚数がありません`; }
      for (const g of sigs) {
        const mine = myTiles.filter(x => x === g).length;
        if (cnt[g] + mine > (g === '5y' ? 2 : 1)) return `あなたが持っているタイル（${g[0]}）が含まれています`;
      }
      return '';
    })();
    b.querySelector('#gWarn').textContent = warn;
    b.querySelector('#mYes').disabled = !!warn;
    b.querySelector('#mNo').onclick = closeModal;
    b.querySelector('#mYes').onclick = () => {
      closeModal();
      dispatch({ type: 'guess', by: myId, tiles: sel.map(t => ({ n: t.n, c: t.n === 5 ? 'y' : t.c })) });
    };
  };
  $('modal').classList.remove('hidden');
  render();
}
$('btnGuess').onclick = () => { Sfx.click(); openGuess(); };

// ---------------- リザルト ----------------
function showResult() {
  const s = state;
  const r = s.result || { type: 'none', winners: [] };
  const iWon = r.winners.includes(myId);
  let title, cls;
  const myRank = (s.ranks || []).findIndex(x => x.id === myId) + 1;
  if (r.type === 'rank') { title = myRank ? `${myRank}位！` : '脱落…'; cls = myRank === 1 ? 'win' : myRank ? '' : 'lose'; if (myRank === 1) Sfx.win(); }
  else if (r.type === 'draw') { title = '引き分け'; cls = ''; }
  else if (r.type === 'none') { title = '勝者なし'; cls = 'lose'; }
  else if (iWon) { title = 'YOU WIN!'; cls = 'win'; Sfx.win(); }
  else { title = 'YOU LOSE'; cls = 'lose'; }
  let winnersTxt = r.winners.length ? '勝者：' + r.winners.map(id => esc(pname(id))).join('、') : '';
  if (r.type === 'rank') {
    const out = s.players.filter(p => !s.ranks.some(x => x.id === p.id));
    winnersTxt = '<div class="rank-list">' + s.ranks.map((x, i) => `<div><b>${i + 1}位</b> <span style="color:${pcolor(x.id)}">${esc(pname(x.id))}</span> <span class="tm">${fmtTimeFine(x.ms)}</span></div>`).join('')
      + out.map(p => `<div class="out"><b>−</b> ${esc(pname(p.id))} <span class="tm">${s.status[p.id] === 'lost' ? '脱落' : '未宣言'}</span></div>`).join('') + '</div>';
  }
  const rows = s.players.map(p => `<div class="reveal-row"><span class="nm" style="color:${pcolor(p.id)}">${esc(pname(p.id))}</span>${s.hands[p.id].map(id => tchip(id)).join('')}</div>`).join('')
    + (s.center.length ? `<div class="reveal-row"><span class="nm">中央</span>${s.center.map(id => tchip(id)).join('')}</div>` : '');
  const isHost = mode === 'online' && room && online.hostOf(room) === myId;
  openModal(`<div class="result-title ${cls}">${title}</div>
    <p style="text-align:center;margin:0">${winnersTxt}</p><p class="note" style="text-align:center">${esc(r.reason || '')}</p>
    <div style="margin-top:12px">${rows}</div>
    <div class="btns">
      <button class="btn ghost" id="mView">盤面を見る</button>
      ${mode === 'cpu' ? '<button class="btn primary" id="mAgain">もう一度</button>' : isHost ? '<button class="btn primary" id="mAgain">ロビーへ戻る</button>' : ''}
      <button class="btn" id="mTitle">タイトルへ</button>
    </div>`, b => {
    b.querySelector('#mView').onclick = closeModal;
    const again = b.querySelector('#mAgain');
    if (again) again.onclick = () => {
      closeModal();
      if (mode === 'cpu') startCpu(s.players.find(p => p.cpu)?.level || 'normal');
      else online.backToLobby();
    };
    b.querySelector('#mTitle').onclick = async () => { if (mode === 'online') await online.leave(); backToTitle(); };
  });
}

// ---------------- ルール説明 ----------------
function showRules() {
  openModal(`<div class="rules"><h2>TAGIRON の遊び方</h2>
    <h3>目的</h3><p>2人戦：相手のタイル5枚の<b>数字・色・並び</b>をすべて当てたら勝ち。<br>3〜4人戦：場の中央に伏せられた<b>中央タイル</b>を当てたら勝ち。</p>
    <h3>タイル</h3><ul><li>0〜9 が赤・青1枚ずつ（5だけ2枚とも黄）の計20枚</li><li>手元のタイルは左から小さい順。同じ数字なら赤が左</li>
    <li>2人：各5枚 ／ 3人：各5枚＋中央5枚 ／ 4人：各4枚＋中央4枚</li></ul>
    <h3>手番でできること（どちらか1つ）</h3><ul>
    <li><b>質問</b>：場の6枚の質問カードから1枚選ぶ。2人戦は相手、3人戦はほかの2人、4人戦は全員（自分も）が正直に答える。使ったカードは捨てて山札から補充</li>
    <li><b>宣言</b>：答えがわかったら並びを宣言</li></ul>
    <h3>宣言の結果</h3><ul>
    <li>2人戦：先手が正解したら、後手にも最後の宣言チャンス（当てたら引き分け）。外れた場合はルール設定に従う</li>
    <li>3〜4人戦：宣言は手番に関係なく<b>いつでも</b>送れる。ゲーム開始からの時間を計測し、正解した順に順位がつく。宣言は1回だけで、外れたら脱落（回答は続ける）。全員の宣言が終わったら終了</li></ul>
    <h3>この画面の操作</h3><ul><li>テーブルのカード、または下のカードをタップで質問</li><li>ドラッグで視点を回転（ダブルクリックで戻る）</li>
    <li>📝メモで推理メモ。「推理アシスト」をONにすると残りの候補数が見えます（ガチ勝負ならOFFで）</li><li>📜で質問の履歴</li></ul>
    <p class="note">※ 4人戦（手札4枚）では「中央の3枚の合計」「中央のタイルは5以上？」のカードを除いています。</p>
    </div><div class="btns"><button class="btn primary" id="mClose">閉じる</button></div>`, b => b.querySelector('#mClose').onclick = closeModal);
}

// ---------------- 起動 ----------------
(async () => {
  try { await Promise.race([Promise.all([document.fonts.load('900 40px "M PLUS Rounded 1c"'), document.fonts.load('800 40px "M PLUS Rounded 1c"')]), new Promise(r => setTimeout(r, 2500))]); } catch (e) {}
  scene.showIdle();
  show('title');
  // 前回のルームに戻る
  const lastRoom = localStorage.getItem('tagiron_room');
  if (onlineAvailable && lastRoom && !qsRoom) {
    $('codeInput').value = lastRoom;
    $('onlineNote').textContent = `前回のルーム ${lastRoom} に「参加」で戻れます`;
  }
  window.__tagiron = { get state() { return state; }, dispatch, R, scene,
    // デバッグ用：コンソールから __tagiron.debugStart(3) で3人戦の画面確認（全員を自分で操作）
    debugStart(n = 3) { mode = 'cpu'; myId = 'p0'; const s = R.createGame([...Array(n)].map((_, i) => ({ id: 'p' + i, name: 'P' + (i + 1) })), { keepOrder: true }); s.gameId = 'dbg' + Date.now(); beginGame(s); },
    setMe(id) { myId = id; } };
})();
