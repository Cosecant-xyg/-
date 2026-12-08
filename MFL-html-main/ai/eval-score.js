'use strict';

const { playGame } = require('./simulator.js');
const { makePolicy } = require('./policy.js');

const base = JSON.parse(JSON.stringify(require('./weights.json').weights));
const models = require('./value-model.json').models;

function makeWeights(scoreWeight, scoreObjective) {
  const weights = JSON.parse(JSON.stringify(base));
  for (const role of ['landlord', 'farmer']) {
    weights[role].scoreWeight = scoreWeight;
    weights[role].scoreObjective = scoreObjective;
  }
  return weights;
}

const games = Number(process.argv[2]) || 150;
const seedA = 70000000;
const seedB = 71000000;

function run(label, landlordConfig, farmerConfig, seedBase) {
  const landlordPolicy = makePolicy(makeWeights(...landlordConfig), models, { pimc: true });
  const farmerPolicy = makePolicy(makeWeights(...farmerConfig), models, { pimc: true });
  let landlordDelta = 0;
  let farmerDelta = 0;
  let landlordSeatGames = 0;
  let farmerSeatGames = 0;
  let landlordWins = 0;
  let turns = 0;
  for (let index = 0; index < games; index += 1) {
    const result = playGame({
      seed: seedBase + index,
      policyFor: (state, seat) => (state.roles[seat] === 'landlord' ? landlordPolicy : farmerPolicy),
    });
    const deltas = result.state.deltas || [];
    result.state.roles.forEach((role, seat) => {
      if (role === 'landlord') {
        landlordDelta += deltas[seat] || 0;
        landlordSeatGames += 1;
      } else {
        farmerDelta += deltas[seat] || 0;
        farmerSeatGames += 1;
      }
    });
    if (result.winnerCamp === 'landlord') landlordWins += 1;
    turns += result.turns;
  }
  console.log(`${label}: 地主均分 ${(landlordDelta / Math.max(1, landlordSeatGames)).toFixed(1)} 农民均分 ${(farmerDelta / Math.max(1, farmerSeatGames)).toFixed(1)} 地主胜率 ${(landlordWins / games * 100).toFixed(2)}% 平均回合 ${(turns / games).toFixed(1)}`);
}

for (const [name, config] of [
  ['旧策略', [0, 0]],
  ['计分导向', [1, 1]],
]) {
  run(`${name} 地主 vs 旧农民`, config, [0, 0], seedA);
  run(`旧地主 vs ${name} 农民`, [0, 0], config, seedB);
}
