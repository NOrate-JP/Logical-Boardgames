// =========================================================
//  TAGIRON ルールエンジン（UI・通信に依存しない純粋ロジック）
// =========================================================

// ---- タイル ----
// id 0〜19。数字 = floor(id/2)。偶数id=赤 / 奇数id=青。ただし5は2枚とも黄。
export const TILE_COUNT = 20;
export function tileNum(id) { return Math.floor(id / 2); }
export function tileColor(id) {
  const n = tileNum(id);
  if (n === 5) return 'y';
  return id % 2 === 0 ? 'r' : 'b';
}
export const COLOR_ORDER = { r: 0, b: 1, y: 2 };
export const COLOR_NAME = { r: '赤', b: '青', y: '黄' };

// 小さい順、同数なら赤が左
export function sortHand(ids) {
  return [...ids].sort((a, b) => {
    const d = tileNum(a) - tileNum(b);
    if (d) return d;
    return COLOR_ORDER[tileColor(a)] - COLOR_ORDER[tileColor(b)];
  });
}
// 見た目の並び（数字+色）を表す文字列。黄5の2枚は区別しない。
export function handSig(ids) {
  return sortHand(ids).map(id => tileNum(id) + tileColor(id)).join(',');
}
export function tileLabel(id) { return COLOR_NAME[tileColor(id)] + tileNum(id); }

// ---- 質問カード ----
// kind: 'num'（数で答える） / 'pos'（場所で答える） / 'group'（隣接グループ） / 'hl'（5以上/4以下）
// opts: 「AまたはB」カードで質問者が選ぶ数字
// minHand: この枚数以上の手札でのみ使用（4人戦=4枚のとき除外するカード用）
const sum = a => a.reduce((s, x) => s + x, 0);
const nums = h => h.map(tileNum);
const posOf = (h, pred) => h.map((id, i) => pred(id) ? i + 1 : 0).filter(Boolean);

function groups(h, linkFn) {
  // 隣り合う i,i+1 が linkFn を満たす連続区間を [位置...] の配列で返す
  const res = [];
  let cur = [1];
  for (let i = 1; i < h.length; i++) {
    if (linkFn(h[i - 1], h[i])) cur.push(i + 1);
    else { if (cur.length >= 2) res.push(cur); cur = [i + 1]; }
  }
  if (cur.length >= 2) res.push(cur);
  return res;
}

export const CARDS = [
  { id: 'sumRed',   text: '赤の数の合計数は？',                 kind: 'num', fn: h => sum(nums(h.filter(t => tileColor(t) === 'r'))) },
  { id: 'cntRed',   text: '赤の数字タイルは何枚ある？',         kind: 'num', fn: h => h.filter(t => tileColor(t) === 'r').length },
  { id: 'sumBlue',  text: '青の数の合計数は？',                 kind: 'num', fn: h => sum(nums(h.filter(t => tileColor(t) === 'b'))) },
  { id: 'cntBlue',  text: '青の数字タイルは何枚ある？',         kind: 'num', fn: h => h.filter(t => tileColor(t) === 'b').length },
  { id: 'sumHi3',   text: '大きいほうから3枚の合計数は？',      kind: 'num', fn: h => sum(nums(h).slice(-3)) },
  { id: 'sumLo3',   text: '小さいほうから3枚の合計数は？',      kind: 'num', fn: h => sum(nums(h).slice(0, 3)) },
  { id: 'sumMid3',  text: '中央の3枚の合計数は？',              kind: 'num', minHand: 5, fn: h => sum(nums(h).slice(1, 4)) },
  { id: 'cntOdd',   text: '奇数は何枚ある？',                   kind: 'num', fn: h => nums(h).filter(n => n % 2 === 1).length },
  { id: 'cntEven',  text: '偶数は何枚ある？（0も含む）',        kind: 'num', fn: h => nums(h).filter(n => n % 2 === 0).length },
  { id: 'pairs',    text: '同じ数字タイルのペアは何組ある？',   kind: 'num', fn: h => { const c = {}; nums(h).forEach(n => c[n] = (c[n] || 0) + 1); return Object.values(c).filter(v => v >= 2).length; } },
  { id: 'range',    text: '数字タイルの最大の数から最小の数を引いた数は？', kind: 'num', fn: h => { const n = nums(h); return n[n.length - 1] - n[0]; } },
  { id: 'sumAll',   text: 'タイルすべての合計数は？',           kind: 'num', fn: h => sum(nums(h)) },
  { id: 'where0',   text: '0はどこ？',                          kind: 'pos', fn: h => posOf(h, t => tileNum(t) === 0) },
  { id: 'where5',   text: '5はどこ？',                          kind: 'pos', fn: h => posOf(h, t => tileNum(t) === 5) },
  // ▼「AまたはB」カード：使うときにどちらか1つの数字を選んで聞く
  { id: 'where12',  text: '1または2はどこ？', kind: 'pos', opts: [1, 2], fn: (h, o) => posOf(h, t => tileNum(t) === o) },
  { id: 'where34',  text: '3または4はどこ？', kind: 'pos', opts: [3, 4], fn: (h, o) => posOf(h, t => tileNum(t) === o) },
  { id: 'where56',  text: '5または6はどこ？', kind: 'pos', opts: [5, 6], fn: (h, o) => posOf(h, t => tileNum(t) === o) },
  { id: 'where78',  text: '7または8はどこ？', kind: 'pos', opts: [7, 8], fn: (h, o) => posOf(h, t => tileNum(t) === o) },
  // ▼ 複数箇所あればすべて答える（例：23345 の連番 →「1・2枚目 と 3・4・5枚目」）
  { id: 'seq',      text: '連番になってるタイルはどこ？',                 kind: 'group', fn: h => groups(h, (a, b) => tileNum(b) - tileNum(a) === 1) },
  { id: 'sameCol',  text: '連続して同じ色が隣り合っているタイルはどこ？', kind: 'group', fn: h => groups(h, (a, b) => tileColor(a) === tileColor(b)) },
  // ▼ 共有情報カード：質問した本人も含め全員が答える
  { id: 'center',   text: '中央の数字タイルは5以上？4以下？', kind: 'hl', shared: true, minHand: 5, fn: h => (tileNum(h[2]) >= 5 ? 'hi' : 'lo') },
];
export const CARD_BY_ID = Object.fromEntries(CARDS.map(c => [c.id, c]));

export function cardText(cardId, opt) {
  const c = CARD_BY_ID[cardId];
  if (!c) return '?';
  if (c.opts && opt != null) return `${opt}はどこ？`;
  return c.text;
}

// 手札（ソート済）に対する回答
export function answerFor(cardId, opt, handSorted) {
  return CARD_BY_ID[cardId].fn(handSorted, opt);
}
export function answerKey(ans) { return JSON.stringify(ans); }
export function formatAnswer(cardId, ans) {
  const c = CARD_BY_ID[cardId];
  if (!c) return String(ans);
  switch (c.kind) {
    case 'num': return String(ans);
    case 'hl': return ans === 'hi' ? '5以上' : '4以下';
    case 'pos': return ans.length ? ans.map(p => p + '枚目').join('・') : 'なし';
    case 'group': return ans.length ? ans.map(g => g.join('・') + '枚目').join(' と ') : 'なし';
  }
  return String(ans);
}

// ---- 乱数 ----
export function shuffle(arr, rnd = Math.random) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ---- 組み合わせ列挙 ----
export function combinations(pool, k) {
  const res = [];
  const cur = [];
  (function rec(start) {
    if (cur.length === k) { res.push([...cur]); return; }
    for (let i = start; i <= pool.length - (k - cur.length); i++) {
      cur.push(pool[i]); rec(i + 1); cur.pop();
    }
  })(0);
  return res;
}
const maskOf = ids => ids.reduce((m, id) => m | (1 << id), 0);

// ---------------------------------------------------------
//  ゲーム状態（ローカル/オンライン共通。JSONで保存できる形）
// ---------------------------------------------------------
export function handSizeFor(n) { return n === 4 ? 4 : 5; }

export function createGame(players, opts = {}) {
  // players: [{id, name, cpu?, level?}]
  const n = players.length;
  const hs = handSizeFor(n);
  const order = opts.keepOrder ? [...players] : shuffle(players);
  const tiles = shuffle([...Array(TILE_COUNT).keys()]);
  const hands = {};
  order.forEach((p, i) => { hands[p.id] = sortHand(tiles.slice(i * hs, (i + 1) * hs)); });
  const center = n >= 3 ? sortHand(tiles.slice(n * hs, n * hs + hs)) : [];
  const deckAll = shuffle(CARDS.filter(c => !c.minHand || hs >= c.minHand).map(c => c.id));
  const status = {};
  order.forEach(p => status[p.id] = 'active');
  return {
    v: 1,
    players: order.map(p => ({ id: p.id, name: p.name, cpu: !!p.cpu, level: p.level || null })),
    handSize: hs,
    hands,
    center,
    field: deckAll.slice(0, 6),
    deck: deckAll.slice(6),
    discard: [],
    turn: 0,
    turnNo: 1,
    log: [],
    status,
    phase: 'play',     // play | final | ended
    finalFor: null,    // 2人戦：先手正解後に後手が最後の宣言をする
    result: null,
    rule2pWrong: opts.rule2pWrong || 'continue', // continue: 外れても続行 / lose: 外れたら負け
    startedAt: opts.now || Date.now(),
    ranks: [],
    updatedAt: Date.now(),
  };
}

// RTDB では空配列が消えるので補正
export function normalize(s) {
  if (!s) return s;
  s.field = s.field || [];
  s.deck = s.deck || [];
  s.discard = s.discard || [];
  s.log = s.log || [];
  s.center = s.center || [];
  s.status = s.status || {};
  s.hands = s.hands || {};
  s.ranks = s.ranks || [];
  return s;
}

export function currentPlayer(s) { return s.players[s.turn]; }
export function playerById(s, id) { return s.players.find(p => p.id === id); }

// 誰が回答するか
export function answerersFor(s, askerId, cardId) {
  const n = s.players.length;
  if (cardId && CARD_BY_ID[cardId]?.shared) return s.players.map(p => p.id);
  if (n === 2) return s.players.filter(p => p.id !== askerId).map(p => p.id);
  if (n === 3) return s.players.filter(p => p.id !== askerId).map(p => p.id);
  return s.players.map(p => p.id); // 4人：自分も答える
}

// 2人戦の推理対象 = 相手の手札、3-4人戦 = 中央
export function targetTiles(s, myId) {
  if (s.players.length === 2) {
    const opp = s.players.find(p => p.id !== myId);
    return s.hands[opp.id];
  }
  return s.center;
}

function nextActiveIndex(s, from) {
  const n = s.players.length;
  for (let k = 1; k <= n; k++) {
    const i = (from + k) % n;
    if (s.status[s.players[i].id] === 'active') return i;
  }
  return -1;
}

function endGame(s, type, winners, reason) {
  s.phase = 'ended';
  s.result = { type, winners, reason };
}

// 3-4人戦：順位を確定して終了
function finishRanking(s, reason) {
  const ranks = s.ranks || [];
  const winners = ranks.length ? [ranks[0].id] : [];
  endGame(s, ranks.length ? 'rank' : 'none', winners, reason);
}

// 手番を進める
function advance(s) {
  const n = s.players.length;
  if (s.phase === 'ended') return;
  const prev = s.turn;
  const ni = nextActiveIndex(s, prev);

  if (n >= 3 && ni === -1) { finishRanking(s, '全員の宣言が終わりました'); return; }
  if (ni === -1) { endGame(s, 'none', [], '続行できるプレイヤーがいません'); return; }
  if (ni <= prev) s.turnNo++;
  s.turn = ni;

  // 質問カードが尽きた
  if (s.field.length === 0 && s.deck.length === 0 && s.phase === 'play') {
    // 次の手番は宣言しかできない。全員1回ずつ宣言できない場合に備えて
    // ここでは終了させず、UI側で「宣言のみ」になる。
  }
}

export function canAsk(s) { return s.phase === 'play' && s.field.length > 0; }

// ---- アクション適用 ----
// action: {type:'ask', by, card, opt} / {type:'guess', by, tiles:[{n,c}...]} / {type:'pass', by}
export function applyAction(s0, action) {
  const s = normalize(JSON.parse(JSON.stringify(s0)));
  if (s.phase === 'ended') return { state: s, error: 'ゲームは終了しています' };
  const cur = currentPlayer(s);
  const n = s.players.length;
  // 3-4人戦の宣言だけは手番に関係なくいつでも送れる（早い者順に順位）
  const anytime = n >= 3 && action.type === 'guess';
  if (!anytime && (!cur || cur.id !== action.by)) return { state: s, error: 'あなたの手番ではありません' };

  if (action.type === 'ask') {
    if (s.phase !== 'play') return { state: s, error: '今は質問できません' };
    const idx = s.field.indexOf(action.card);
    if (idx < 0) return { state: s, error: 'そのカードは場にありません' };
    const card = CARD_BY_ID[action.card];
    let opt = action.opt;
    if (card.opts && !card.opts.includes(opt)) opt = card.opts[0];
    const ans = {};
    for (const pid of answerersFor(s, action.by, action.card)) {
      ans[pid] = answerFor(action.card, opt, s.hands[pid]);
    }
    s.log.push({ t: 'q', by: action.by, card: action.card, opt: card.opts ? opt : null, ans, turnNo: s.turnNo, at: Date.now() });
    s.field.splice(idx, 1);
    s.discard.push(action.card);
    if (s.deck.length) s.field.splice(idx, 0, s.deck.shift());
    advance(s);
    // 場も山も空 → 2人戦は引き分け、3-4人戦は勝者なし（正解者がいれば勝ち）
    if (s.phase === 'play' && s.field.length === 0 && s.deck.length === 0) {
      s.noCards = true;
    }
    s.updatedAt = Date.now();
    return { state: s, entry: s.log[s.log.length - 1] };
  }

  if (action.type === 'guess') {
    const target = targetTiles(s, action.by);
    const guessSig = action.tiles.map(t => t.n + t.c).join(',');
    const ok = guessSig === handSig(target);
    s.log.push({ t: 'g', by: action.by, ok, guess: guessSig, turnNo: s.turnNo, at: Date.now() });

    if (n === 2) {
      const opp = s.players.find(p => p.id !== action.by).id;
      if (s.phase === 'final') {
        // 後手の最終宣言
        const first = s.players.find(p => p.id !== action.by).id;
        if (ok) endGame(s, 'draw', [first, action.by], '両者正解で引き分け');
        else endGame(s, 'win', [first], '後手の最終宣言が外れ');
        return { state: s, entry: s.log[s.log.length - 1] };
      }
      if (ok) {
        if (s.turn === 0) {
          // 先手が正解 → 後手に最後のチャンス
          s.status[action.by] = 'won';
          s.phase = 'final';
          s.finalFor = opp;
          s.turn = 1;
        } else {
          endGame(s, 'win', [action.by], '宣言成功！');
        }
      } else {
        if (s.rule2pWrong === 'lose') {
          endGame(s, 'win', [opp], '宣言失敗で負け');
        } else {
          advance(s);
        }
      }
      s.updatedAt = Date.now();
      return { state: s, entry: s.log[s.log.length - 1] };
    }

    // 3-4人戦：正解した順に順位。外れたら脱落（回答は続ける）
    if (s.status[action.by] !== 'active') return { state: s0, error: 'すでに宣言済みです' };
    const at = action.at || Date.now();
    const entry = s.log[s.log.length - 1];
    entry.ms = Math.max(0, at - (s.startedAt || at));
    s.status[action.by] = ok ? 'won' : 'lost';
    if (ok) {
      s.ranks = s.ranks || [];
      s.ranks.push({ id: action.by, ms: entry.ms });
      entry.rank = s.ranks.length;
    }
    if (!s.players.some(p => s.status[p.id] === 'active')) finishRanking(s, '全員の宣言が終わりました');
    else if (cur && cur.id === action.by) advance(s);
    s.updatedAt = Date.now();
    return { state: s, entry: s.log[s.log.length - 1] };
  }

  if (action.type === 'pass') {
    // カードが尽きて宣言しないとき
    if (s.field.length > 0) return { state: s, error: 'まだ質問できます' };
    s.log.push({ t: 'p', by: action.by, turnNo: s.turnNo, at: Date.now() });
    s.passes = (s.passes || 0) + 1;
    const activeCount = s.players.filter(p => s.status[p.id] === 'active').length;
    if (s.passes >= activeCount) {
      if (n >= 3) finishRanking(s, '質問カードが尽きました');
      else endGame(s, 'draw', [], '質問カードが尽きました');
    } else advance(s);
    s.updatedAt = Date.now();
    return { state: s };
  }
  return { state: s, error: '不明なアクション' };
}

// ---------------------------------------------------------
//  推理（候補の列挙）
// ---------------------------------------------------------
// 2人戦：相手の手札候補。myHand = 自分の手札、qs = 自分が相手に聞いた質問ログ
// 3-4人戦：中央の候補（各プレイヤーの回答と矛盾しない割り振りが存在するもの）
export function candidates(s, myId) {
  const n = s.players.length;
  const myHand = s.hands[myId];
  const myMask = maskOf(myHand);
  const unknown = [...Array(TILE_COUNT).keys()].filter(id => !(myMask & (1 << id)));
  const hs = s.handSize;

  // 各プレイヤーの「その人に関する回答」を集める
  const constraintsFor = pid => {
    const list = [];
    for (const e of s.log) if (e.t === 'q' && e.ans && e.ans[pid] !== undefined) list.push({ card: e.card, opt: e.opt, key: answerKey(e.ans[pid]) });
    return list;
  };
  const fits = (hand, cons) => cons.every(c => answerKey(answerFor(c.card, c.opt, hand)) === c.key);
  // 宣言ミス（3-4人戦・2人戦）は「その並びではない」情報
  const wrongGuesses = s.log.filter(e => e.t === 'g' && !e.ok && e.by === myId).map(e => e.guess);

  if (n === 2) {
    const opp = s.players.find(p => p.id !== myId).id;
    const cons = constraintsFor(opp);
    const seen = new Map();
    for (const c of combinations(unknown, hs)) {
      const h = sortHand(c);
      if (!fits(h, cons)) continue;
      const sig = handSig(h);
      if (wrongGuesses.includes(sig)) continue;
      if (!seen.has(sig)) seen.set(sig, h);
    }
    return [...seen.values()];
  }

  // 3-4人戦
  const others = s.players.filter(p => p.id !== myId).map(p => p.id);
  const validSets = others.map(pid => {
    const cons = constraintsFor(pid);
    const set = new Set();
    for (const c of combinations(unknown, hs)) {
      const h = sortHand(c);
      if (fits(h, cons)) set.add(maskOf(c));
    }
    return set;
  });
  const lists = validSets.map(set => [...set]);
  const unknownMask = maskOf(unknown);
  const seen = new Map();
  for (const c of combinations(unknown, hs)) {
    const h = sortHand(c);
    const sig = handSig(h);
    if (seen.has(sig) || wrongGuesses.includes(sig)) continue;
    const cm = maskOf(c);
    const rest = unknownMask & ~cm;
    let ok = false;
    if (others.length === 2) {
      for (const a of lists[0]) {
        if ((a & rest) !== a) continue;
        if (validSets[1].has(rest & ~a)) { ok = true; break; }
      }
    } else {
      outer: for (const a of lists[0]) {
        if ((a & rest) !== a) continue;
        const r2 = rest & ~a;
        for (const b of lists[1]) {
          if ((b & r2) !== b) continue;
          if (validSets[2].has(r2 & ~b)) { ok = true; break outer; }
        }
      }
    }
    if (ok) seen.set(sig, h);
  }
  return [...seen.values()];
}

// 位置ごとの「ありうる数字+色」（メモ用アシスト）
export function possibleByPosition(cands, hs) {
  const res = Array.from({ length: hs }, () => new Set());
  for (const h of cands) h.forEach((id, i) => res[i].add(tileNum(id) + tileColor(id)));
  return res;
}
