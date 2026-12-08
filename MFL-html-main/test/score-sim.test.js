'use strict';

const assert = require('assert');
const { playGame, dealStandard, observe } = require('../ai/simulator.js');
const { makePolicy } = require('../ai/policy.js');

const policy = makePolicy({}, null, { pimc: false });

for (const modeId of ['six3', 'six3balance']) {
  const farmerHand = modeId === 'six3balance' ? 26 : 25;
  const groupSize = modeId === 'six3balance' ? 3 : 6;
  const dealt = dealStandard(1, modeId);
  assert.strictEqual(dealt.modeId, modeId);
  assert.ok(dealt.landlordGroups.every((group) => group.length === groupSize));
  dealt.hands.forEach((hand, seat) => {
    const expected = farmerHand + (dealt.roles[seat] === 'landlord'
      ? dealt.entitlements[seat] * groupSize
      : 0);
    assert.strictEqual(hand.length, expected, `${modeId} 座位 ${seat} 初始手牌数错误`);
  });

  for (let seed = 1; seed <= 20; seed += 1) {
    const result = playGame({ seed, modeId, policyFor: () => policy });
    assert.ok(result.winnerCamp, `${modeId} seed ${seed} 未分出胜负`);
    const state = result.state;
    assert.ok(state.settlement, `${modeId} seed ${seed} 缺少结算`);
    const deltas = state.deltas;
    assert.strictEqual(deltas.length, 6, `${modeId} seed ${seed} 结算人数错误`);
    assert.strictEqual(deltas.reduce((sum, value) => sum + value, 0), 0, `${modeId} seed ${seed} 结算非零和`);

    const winners = [];
    const losers = [];
    state.roles.forEach((role, seat) => {
      if (role === state.winnerCamp) winners.push(seat);
      else losers.push(seat);
    });
    winners.forEach((seat) => assert.ok(deltas[seat] >= 0, `${modeId} seed ${seed} 胜方 ${seat} 得分为负`));
    losers.forEach((seat) => assert.ok(deltas[seat] <= 0, `${modeId} seed ${seed} 败方 ${seat} 得分为正`));

    assert.strictEqual(state.settlement.poolScore, Math.round(state.roundTotal), `${modeId} seed ${seed} 结算总分不一致`);
    assert.ok(state.roundTotal >= 10, `${modeId} seed ${seed} 总分低于底分`);

    const played = state.cardsPlayed.reduce((sum, value) => sum + value, 0);
    const remaining = state.hands.reduce((sum, hand) => sum + hand.length, 0);
    assert.strictEqual(played + remaining, 162, `${modeId} seed ${seed} 牌数不守恒`);

    const observation = observe(state, 0);
    assert.strictEqual(observation.modeId, modeId);
    assert.strictEqual(observation.roundTotal, state.roundTotal);
    assert.strictEqual(observation.cardsPlayed.length, 6);
  }
}

const weightData = require('../ai/weights.json');
const { getPolicy } = require('../ai/agent.js');
for (const modeId of ['six3', 'six3balance']) {
  const overrides = modeId === 'six3balance' ? weightData.modeWeights.six3balance : {};
  const selected = getPolicy(modeId);
  for (const role of ['landlord', 'farmer']) {
    const expected = { ...weightData.weights[role], ...(overrides[role] || {}) };
    assert.strictEqual(selected.weights[role].scoreWeight, expected.scoreWeight);
    assert.strictEqual(selected.weights[role].scoreObjective, expected.scoreObjective);
    assert.strictEqual(selected.weights[role].cardsShed, expected.cardsShed);
  }
}

console.log('ALL SCORE SIMULATOR TESTS PASSED');
