'use strict';

const assert = require('assert');
const { playGame, observe } = require('../ai/simulator.js');
const { makePolicy } = require('../ai/policy.js');

const policy = makePolicy({}, null, { pimc: false });

for (let seed = 1; seed <= 20; seed += 1) {
  const result = playGame({ seed, policyFor: () => policy });
  assert.ok(result.winnerCamp, `seed ${seed} 未分出胜负`);
  const state = result.state;
  assert.ok(state.settlement, `seed ${seed} 缺少结算`);
  const deltas = state.deltas;
  assert.strictEqual(deltas.length, 6, `seed ${seed} 结算人数错误`);
  assert.strictEqual(deltas.reduce((sum, value) => sum + value, 0), 0, `seed ${seed} 结算非零和`);

  const winners = [];
  const losers = [];
  state.roles.forEach((role, seat) => {
    if (role === state.winnerCamp) winners.push(seat);
    else losers.push(seat);
  });
  winners.forEach((seat) => assert.ok(deltas[seat] >= 0, `seed ${seed} 胜方 ${seat} 得分为负`));
  losers.forEach((seat) => assert.ok(deltas[seat] <= 0, `seed ${seed} 败方 ${seat} 得分为正`));

  assert.strictEqual(state.settlement.poolScore, Math.round(state.roundTotal), `seed ${seed} 结算总分不一致`);
  assert.ok(state.roundTotal >= 10, `seed ${seed} 总分低于底分`);

  const played = state.cardsPlayed.reduce((sum, value) => sum + value, 0);
  const remaining = state.hands.reduce((sum, hand) => sum + hand.length, 0);
  assert.strictEqual(played + remaining, 162, `seed ${seed} 牌数不守恒`);

  const observation = observe(state, 0);
  assert.strictEqual(observation.roundTotal, state.roundTotal);
  assert.strictEqual(observation.cardsPlayed.length, 6);
}

console.log('ALL SCORE SIMULATOR TESTS PASSED');
