'use strict';

const assert = require('node:assert/strict');
const {
  createRoundScore,
  comboScoreEffect,
  applyPlayScore,
  finishBonusWeights,
  computeSettlement,
} = require('../game/scoring.js');
const { listCombos } = require('../server.js');

const combo = (overrides) => ({
  type: 'single',
  label: '单张',
  key: 'single:3',
  cardCount: 1,
  ...overrides,
});

console.log('=== 边打边算计分 ===');

const star4 = combo({ type: 'bomb', bombKind: 'star', n: 4, label: '4星炸', cardCount: 4 });
const star5 = combo({ type: 'bomb', bombKind: 'star', n: 5, label: '5星炸', cardCount: 5 });
const star6 = combo({ type: 'bomb', bombKind: 'star', n: 6, label: '6星炸', cardCount: 6 });
const king2 = combo({ type: 'bomb', bombKind: 'king', m: 2, label: '2王炸', cardCount: 2 });
const king3 = combo({ type: 'bomb', bombKind: 'king', m: 3, label: '3王炸', cardCount: 3 });
assert.equal(comboScoreEffect(star4).factor, 2);
assert.equal(comboScoreEffect(star5).factor, 2.5);
assert.equal(comboScoreEffect(star6).factor, 3);
assert.equal(comboScoreEffect(king2).factor, 2);
assert.equal(comboScoreEffect(king3).factor, 3);

// 单张/对子不加结构分；三带、四带、N带M（attachment）按实际牌数加分。
assert.equal(comboScoreEffect(combo({ type: 'single', cardCount: 1 })).added, 0);
assert.equal(comboScoreEffect(combo({ type: 'pair', cardCount: 2 })).added, 0);
assert.equal(comboScoreEffect(combo({ type: 'attachment', cardCount: 4, label: '三带一' })).added, 4);
assert.equal(comboScoreEffect(combo({ type: 'attachment', cardCount: 5, label: '三带二' })).added, 5);
assert.equal(comboScoreEffect(combo({ type: 'attachment', cardCount: 8, label: '四带二对' })).added, 8);
assert.equal(comboScoreEffect(combo({ type: 'attachment', cardCount: 12, label: '6带3对' })).added, 12);

const round = createRoundScore(10);
applyPlayScore(round, star4);
assert.equal(round.total, 20, '4星炸把 10 翻倍到 20');
applyPlayScore(round, combo({ type: 'straight', cardCount: 5, label: '顺子' }));
assert.equal(round.total, 25, '顺子立刻 +5');
applyPlayScore(round, star5);
assert.equal(round.total, 62.5, '5星炸把已加入的顺子分一起 ×2.5');
applyPlayScore(round, combo({ type: 'attachment', cardCount: 6, label: '6带3对' }));
assert.equal(round.total, 68.5, 'N带M 立刻 +6');
applyPlayScore(round, king3);
assert.equal(round.total, 205.5, '3王炸 ×3');
assert.equal(round.multiplier, 2 * 2.5 * 3);

// 用真实牌型解析确认：服务端的“三带一”类型是 attachment，而不是 attach。
let cardSeq = 0;
const card = (rank) => ({ id: `score-${++cardSeq}`, rank, suit: 'S', label: String(rank), display: String(rank) });
const threeWithOne = listCombos([card(3), card(3), card(3), card(4)]).find((item) => item.type === 'attachment');
assert.equal(threeWithOne.cardCount, 4);
assert.equal(comboScoreEffect(threeWithOne).added, 4);

const near = (actual, expected, message) => {
  assert.ok(Math.abs(actual - expected) < 1e-9, `${message || ''} expected ${expected}, got ${actual}`);
};

console.log('=== 出完奖励线性递减 ===');
// 26 张手牌，3 人出完：30% / 20% / 10%
const bonus = finishBonusWeights([2, 0, 5], [0, 2, 5], [26, 26, 26, 26, 26, 26]);
near(bonus[2], 26 * 0.30);
near(bonus[0], 26 * 0.20);
near(bonus[5], 26 * 0.10);
near(bonus[1], 0);

// 仅 2 人出完：30% / 15%
const bonus2 = finishBonusWeights([0, 1], [0, 1], [26, 26, 26, 26, 26, 26]);
near(bonus2[0], 26 * 0.30);
near(bonus2[1], 26 * 0.15);

console.log('=== 胜方/败方分配与零和 ===');

const settlement = computeSettlement({
  poolScore: 100,
  seatCount: 6,
  winnerSeats: [0, 1],
  loserSeats: [2, 3, 4, 5],
  finishedOrder: [0, 2],
  cardsPlayed: [26, 25, 20, 10, 0, 5],
  remainingCards: [0, 0, 6, 16, 26, 21],
});

assert.equal(settlement.poolScore, 100);
const total = settlement.deltas.reduce((sum, value) => sum + value, 0);
assert.equal(total, 0, '所有玩家分数变化之和必须为 0');
assert.equal(settlement.deltas[0] + settlement.deltas[1], 100, '胜方合计 +100');
assert.equal(settlement.deltas[2] + settlement.deltas[3] + settlement.deltas[4] + settlement.deltas[5], -100, '败方合计 -100');
assert.ok(settlement.deltas[4] < settlement.deltas[2], '败方剩牌越多扣得越多');
assert.ok(settlement.winnerWeights[0] > settlement.winnerWeights[1], '胜方出完奖励 + 出牌数');

// 小数总分四舍五入后再分配
const fraction = computeSettlement({
  poolScore: 68.5,
  seatCount: 3,
  winnerSeats: [0],
  loserSeats: [1, 2],
  finishedOrder: [0],
  cardsPlayed: [17, 10, 2],
  remainingCards: [0, 7, 15],
});
assert.equal(fraction.poolScore, 69);
assert.equal(fraction.deltas.reduce((sum, value) => sum + value, 0), 0);

console.log('ALL SCORING TESTS PASSED');
