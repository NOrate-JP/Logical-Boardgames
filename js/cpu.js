// =========================================================
//  CPU 思考（2人戦用）
// =========================================================
import { candidates, CARD_BY_ID, answerFor, answerKey, tileNum, tileColor } from './rules.js';

function scoreQuestion(cands, cardId, opt) {
  const g = new Map();
  for (const h of cands) {
    const k = answerKey(answerFor(cardId, opt, h));
    g.set(k, (g.get(k) || 0) + 1);
  }
  let s = 0;
  for (const v of g.values()) s += v * v;
  return s / cands.length; // 期待残り候補数（小さいほど良い）
}

const toGuess = h => h.map(id => ({ n: tileNum(id), c: tileColor(id) }));

export function cpuDecide(state, cpuId) {
  const me = state.players.find(p => p.id === cpuId);
  const level = me.level || 'normal';
  const cands = candidates(state, cpuId);
  const pick = () => cands[Math.floor(Math.random() * cands.length)];

  if (state.phase === 'final' || state.field.length === 0) {
    return { type: 'guess', by: cpuId, tiles: toGuess(pick()), info: cands.length };
  }
  const guessAt = level === 'hard' && state.rule2pWrong !== 'lose' ? 2 : 1;
  if (cands.length <= guessAt) {
    return { type: 'guess', by: cpuId, tiles: toGuess(pick()), info: cands.length };
  }

  const options = [];
  for (const cid of state.field) {
    const c = CARD_BY_ID[cid];
    for (const o of (c.opts || [null])) options.push({ card: cid, opt: o });
  }
  if (level === 'easy') {
    const o = options[Math.floor(Math.random() * options.length)];
    return { type: 'ask', by: cpuId, card: o.card, opt: o.opt, info: cands.length };
  }
  let best = null;
  for (const o of options) {
    o.score = scoreQuestion(cands, o.card, o.opt) + Math.random() * 0.01;
    if (!best || o.score < best.score) best = o;
  }
  return { type: 'ask', by: cpuId, card: best.card, opt: best.opt, info: cands.length };
}
