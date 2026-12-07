'use strict';

const assert = require('assert');
const { createDeck } = require('../server.js');
const { generateMoves } = require('../ai/movegen.js');
const { makePolicy, DEFAULT_WEIGHTS } = require('../ai/policy.js');

const full = createDeck(3);
const wanted = [3, 4, 5, 6, 7, 8, 8, 9];
const hand = [];
for (const rank of wanted) {
  const card = full.find((item) => item.rank === rank && !hand.includes(item));
  hand.push(card);
}
const handIds = new Set(hand.map((card) => card.id));
const rest = full.filter((card) => !handIds.has(card.id));
const playedCards = rest.slice(0, 109);
const playedCounts = {};
for (const card of playedCards) playedCounts[card.rank] = (playedCounts[card.rank] || 0) + 1;

const counts = [8, 9, 9, 9, 9, 9];
const players = counts.map((count, seat) => ({
  seat,
  role: seat === 0 ? 'landlord' : 'farmer',
  count,
  finished: false,
  entitlement: seat === 0 ? 2 : 0,
  markerCount: seat === 0 ? 2 : 0,
}));

const observation = {
  seat: 0,
  role: 'landlord',
  deckCount: 3,
  hand,
  players,
  landlordSeats: [0],
  farmerSeats: [1, 2, 3, 4, 5],
  landlordWinNeed: 1,
  farmerWinNeed: 3,
  landlordFinishedMarkers: 0,
  farmerFinishedCount: 0,
  currentCombo: null,
  currentCards: [],
  lastPlaySeat: null,
  turnSeat: 0,
  passCount: 0,
  playedCards,
  playedCounts,
  finishedOrder: [],
  legalMoves: generateMoves(hand),
};

const roleWeights = {
  ...DEFAULT_WEIGHTS,
  pimcMaxCards: 8,
  pimcWorlds: 4,
  pimcCandidates: 3,
};
const policy = makePolicy({ landlord: roleWeights, farmer: roleWeights }, null);

const started = Date.now();
const first = policy.chooseAction(observation, () => 0.5);
const elapsed = Date.now() - started;
const second = policy.chooseAction(observation, () => 0.5);

assert.ok(first && (first.action === 'play' || first.action === 'pass'), 'PIMC 应返回合法动作');
if (first.action === 'play') {
  const owned = new Set(hand.map((card) => card.id));
  for (const card of first.move.cards) {
    assert.ok(owned.has(card.id), 'PIMC 出牌必须来自自己手牌');
  }
}
assert.deepStrictEqual(first, second, '同一局面 PIMC 结果应可复现');
assert.ok(elapsed < 3000, `终局 PIMC 单次决策耗时过长：${elapsed}ms`);

console.log(`OK: PIMC 终局决策合法且可复现（${elapsed}ms）`);
console.log('ALL PIMC TESTS PASSED');
