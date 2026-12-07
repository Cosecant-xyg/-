const assert = require('node:assert/strict');
const { createDeck, listCombos } = require('../server.js');
const { generateMoves } = require('../ai/movegen.js');
const { playGame, dealStandard } = require('../ai/simulator.js');
const { makePolicy } = require('../ai/policy.js');
const { handFeatures } = require('../ai/evaluate.js');

console.log('=== 标准局面模拟器 ===');
for (let seed = 1; seed <= 20; seed += 1) {
  const state = dealStandard(seed);
  assert.equal(state.hands.length, 6);
  const total = state.hands.reduce((sum, hand) => sum + hand.length, 0);
  assert.equal(total, 162, `seed ${seed} 手牌总数应为 162`);
  assert.equal(state.landlordSeats.length, state.entitlements.filter((count) => count > 0).length);
  assert.equal(state.landlordSeats.reduce((sum, seat) => sum + state.entitlements[seat], 0), 2);
  assert.equal(state.landlordWinNeed, Math.ceil(2 / 2));
  assert.equal(state.farmerWinNeed, Math.ceil(state.farmerSeats.length / 2));
  for (const seat of state.landlordSeats) {
    const expected = 25 + (state.entitlements[seat] > 1 ? 12 : 6);
    assert.equal(state.hands[seat].length, expected, `seed ${seed} 地主手牌数`);
  }
  for (const seat of state.farmerSeats) {
    assert.equal(state.hands[seat].length, 25, `seed ${seed} 农民手牌数`);
  }
}
console.log('OK: 20 次发牌手牌数/地主名额/胜利阈值正确');

console.log('\n=== 合法出牌生成 ===');
const deck = createDeck(3);
const pick = (rank, count) => deck.filter((card) => card.rank === rank).slice(0, count);
const sampleHand = [
  ...pick(3, 4), ...pick(4, 3), ...pick(5, 3), ...pick(6, 3),
  ...pick(7, 2), ...pick(8, 1), ...pick(15, 3),
  ...deck.filter((card) => card.rank === 16).slice(0, 2),
  ...deck.filter((card) => card.rank === 17).slice(0, 2),
];
const moves = generateMoves(sampleHand);
assert.ok(moves.length > 20);
const labels = new Set(moves.map((move) => move.combo.label));
for (const required of ['单张', '对子', '顺子', '连对', '三带一', '三带二', '飞机', '飞机带单', '飞机带对', '4星炸', '2王炸']) {
  assert.ok(labels.has(required), `缺少牌型 ${required}: ${[...labels].join(',')}`);
}
for (const move of moves) {
  const ids = new Set(move.cards.map((card) => card.id));
  assert.equal(ids.size, move.cards.length, '出牌不应重复');
  for (const card of move.cards) {
    assert.ok(sampleHand.some((item) => item.id === card.id), '出牌必须来自手牌');
  }
  const combos = listCombos(move.cards);
  assert.ok(combos.some((combo) => combo.key === move.combo.key), '生成的牌型必须合法');
}
console.log('OK: 生成', moves.length, '种合法出牌，覆盖', labels.size, '个标签');

console.log('\n=== 自博弈完整对局 ===');
const policy = makePolicy();
for (let seed = 1; seed <= 10; seed += 1) {
  const result = playGame({ seed, policyFor: () => policy });
  assert.ok(result.winnerCamp === 'landlord' || result.winnerCamp === 'farmer');
  assert.ok(result.turns > 0 && result.turns < 2000);
  assert.ok(result.state.finishedOrder.length >= 1);
  if (result.winnerCamp === 'landlord') {
    assert.ok(result.state.landlordFinishedMarkers >= result.state.landlordWinNeed);
  } else {
    assert.ok(result.state.farmerFinishedCount >= result.state.farmerWinNeed);
  }
}
console.log('OK: 10 局自博弈均正常结束');

console.log('\n=== 手牌评估 ===');
const features = handFeatures(sampleHand);
assert.ok(features.moves > 0);
assert.ok(features.bombs >= 1);
assert.ok(features.highCards >= 2);
console.log('OK: 手牌评估', features);

console.log('\nALL AI TESTS PASSED');
