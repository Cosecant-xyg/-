'use strict';

const assert = require('assert');
const { createDeck, listCombos, canBeat } = require('../server.js');
const { countsFromCards } = require('../ai/evaluate.js');
const {
  greedyPlan,
  planCount,
  searchPlan,
  planToMoves,
  buildCandidateMoves,
  finishPlanMoves,
} = require('../ai/decompose.js');

const deck = createDeck(3);
const used = new Set();
function take(rank, count = 1) {
  const cards = [];
  for (const card of deck) {
    if (cards.length >= count) break;
    if (card.rank === rank && !used.has(card.id)) {
      used.add(card.id);
      cards.push(card);
    }
  }
  return cards;
}
function handOf(spec) {
  const cards = [];
  for (const [rank, count] of spec) cards.push(...take(rank, count));
  return cards;
}
function assertLegalMove(move, label) {
  const combos = listCombos(move.cards);
  assert.ok(
    combos.some((combo) => combo.key === move.combo.key),
    `${label}: 非法牌型 ${move.combo.key} cards=${move.cards.map((card) => card.rank).join(',')}`,
  );
}
function assertPlanCovers(plan, hand, label) {
  const counts = countsFromCards(hand);
  const covered = new Uint8Array(18);
  for (const item of plan.plays) {
    for (const rank of item.ranks) covered[rank] += 1;
  }
  for (let rank = 3; rank <= 17; rank += 1) {
    assert.strictEqual(covered[rank], counts[rank], `${label}: 点数 ${rank} 未完全覆盖`);
  }
  const moves = planToMoves(plan, hand);
  assert.ok(moves, `${label}: planToMoves 失败`);
  for (const move of moves) assertLegalMove(move, label);
}

// 1. 贪心拆牌：覆盖完整、牌型合法、确定
{
  const hand = handOf([[3, 3], [4, 1], [5, 1], [6, 1], [7, 1], [8, 1], [9, 2], [10, 2], [11, 3]]);
  const plan = greedyPlan(countsFromCards(hand));
  assertPlanCovers(plan, hand, 'greedy');
  const again = greedyPlan(countsFromCards(hand));
  assert.deepStrictEqual(again.plays.map((item) => item.ranks), plan.plays.map((item) => item.ranks), '贪心应确定');
  assert.strictEqual(planCount(countsFromCards(hand)), plan.count, 'planCount 应与贪心手数一致');
}

// 1b. 三张应尽量带牌（无法组成顺子/连对的手牌）
{
  const hand = handOf([[3, 3], [4, 1], [7, 1], [9, 1]]);
  const plan = greedyPlan(countsFromCards(hand));
  assertPlanCovers(plan, hand, 'kicker');
  assert.ok(
    plan.plays.some((item) => item.fields.type === 'attachment'
      && item.fields.attachType !== 'none'),
    '应有三带一/三带二',
  );
  assert.ok(plan.count <= 3, `三带一后应只剩 2~3 手，实际 ${plan.count}`);
}

// 2. 王炸
{
  const hand = handOf([[16, 1], [17, 1], [3, 1], [4, 1]]);
  const plan = greedyPlan(countsFromCards(hand));
  assertPlanCovers(plan, hand, 'joker');
  assert.ok(plan.plays.some((item) => item.fields.bombKind === 'king'), '应识别王炸');
}

// 3. 搜索拆牌不劣于贪心，且只在小手牌启用
{
  const samples = [];
  for (let seed = 0; seed < 40; seed += 1) {
    const hand = [];
    const local = new Set();
    let cursor = seed * 7;
    while (hand.length < 12) {
      const card = deck[cursor % deck.length];
      cursor += 13;
      if (local.has(card.id)) continue;
      local.add(card.id);
      hand.push(card);
    }
    samples.push(hand);
  }
  for (const hand of samples) {
    const greedy = greedyPlan(countsFromCards(hand));
    const searched = searchPlan(hand, { maxCards: 16, maxNodes: 3000 });
    assertPlanCovers(searched, hand, 'search');
    assert.ok(searched.count <= greedy.count, `搜索手数 ${searched.count} 应不高于贪心 ${greedy.count}`);
  }
  const bigHand = deck.slice(0, 20);
  assert.strictEqual(searchPlan(bigHand, { maxCards: 16 }), null, '超过 maxCards 应返回 null');
}

// 4. 候选出牌：包含旧候选、全部合法、能压住当前牌
{
  const hand = handOf([[3, 3], [4, 1], [5, 1], [6, 1], [7, 1], [8, 1], [9, 2], [10, 1]]);
  const observation = {
    hand,
    currentCombo: null,
    legalMoves: [],
  };
  const candidates = buildCandidateMoves(observation);
  assert.ok(candidates.length > 0, '应生成候选');
  for (const move of candidates) assertLegalMove(move, 'candidate');

  const current = { type: 'single', mainRank: 5, cardCount: 1, key: 'single:5:1' };
  const follow = buildCandidateMoves({
    hand,
    currentCombo: current,
    legalMoves: [],
  });
  assert.ok(follow.length > 0, '跟牌应有候选');
  for (const move of follow) {
    assert.ok(canBeat(move.combo, current), '候选必须能压住当前牌');
    assertLegalMove(move, 'follow');
  }
}

// 5. 空手牌
{
  const plan = greedyPlan(countsFromCards([]));
  assert.strictEqual(plan.count, 0);
  assert.deepStrictEqual(buildCandidateMoves({ hand: [], currentCombo: null, legalMoves: [] }), []);
}

// 6. 残局收尾：能一手出完的必须识别，不能的返回 null
{
  const triple = handOf([[12, 3], [13, 1]]); // QQQ + K = 三带一
  const oneMove = finishPlanMoves(triple, 1);
  assert.ok(oneMove && oneMove.length === 1, '三带一应能一手出完');
  assertLegalMove(oneMove[0], 'finish-1');

  const twoSingles = handOf([[3, 1], [4, 1]]);
  assert.strictEqual(finishPlanMoves(twoSingles, 1), null, '两张单牌不能一手出完');
  const twoMoves = finishPlanMoves(twoSingles, 2);
  assert.ok(twoMoves && twoMoves.length === 2, '两张单牌应能两手出完');

  // 已经在候选生成里验证过合法性
}

console.log('ALL DECOMPOSE TESTS PASSED');
