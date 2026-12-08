'use strict';

const { playGame } = require('./simulator.js');
const { makePolicy } = require('./policy.js');

const weightData = require('./weights.json');
const modeId = process.argv[3] || 'six3balance';
const base = JSON.parse(JSON.stringify(weightData.weights));
const overrides = weightData.modeWeights && weightData.modeWeights[modeId];
if (overrides) {
  for (const role of ['landlord', 'farmer']) Object.assign(base[role], overrides[role] || {});
}
const models = require('./value-model.json').models;

function makeWeights(scoreWeight, scoreObjective, extra = null) {
  const weights = JSON.parse(JSON.stringify(base));
  for (const role of ['landlord', 'farmer']) {
    weights[role].scoreWeight = scoreWeight;
    weights[role].scoreObjective = scoreObjective;
    if (extra) Object.assign(weights[role], extra);
  }
  return weights;
}

const games = Number(process.argv[2]) || 150;
const roleFilter = process.argv[4] || 'both';
const seedA = 70000000;
const seedB = 71000000;

function median(values) {
  if (!values.length) return 0;
  const sorted = values.slice().sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function run(label, landlordConfig, farmerConfig, seedBase) {
  const landlordPolicy = makePolicy(makeWeights(...landlordConfig), models, { pimc: true });
  const farmerPolicy = makePolicy(makeWeights(...farmerConfig), models, { pimc: true });
  const landlordScores = [];
  const farmerScores = [];
  let landlordWins = 0;
  let turns = 0;
  for (let index = 0; index < games; index += 1) {
    const result = playGame({
      seed: seedBase + index,
      modeId,
      policyFor: (state, seat) => (state.roles[seat] === 'landlord' ? landlordPolicy : farmerPolicy),
    });
    const deltas = result.state.deltas || [];
    result.state.roles.forEach((role, seat) => {
      if (role === 'landlord') landlordScores.push(deltas[seat] || 0);
      else farmerScores.push(deltas[seat] || 0);
    });
    if (result.winnerCamp === 'landlord') landlordWins += 1;
    turns += result.turns;
  }
  const average = (values) => values.reduce((sum, value) => sum + value, 0) / Math.max(1, values.length);
  console.log(`[${modeId}] ${label}: 地主均分 ${average(landlordScores).toFixed(1)} 中位 ${median(landlordScores).toFixed(1)}；农民均分 ${average(farmerScores).toFixed(1)} 中位 ${median(farmerScores).toFixed(1)}；地主胜率 ${(landlordWins / games * 100).toFixed(2)}% 平均回合 ${(turns / games).toFixed(1)}`);
}

const configurations = roleFilter === 'both'
  ? [
    ['旧策略', [0, 0, { cardsShed: 0.45 }]],
    ['计分导向', [1, 1, { cardsShed: 0.45 }]],
  ]
  : [
    ['旧策略', [0, 0, { cardsShed: 0.45 }]],
    ['仅 PIMC 计分', [0, 1, { cardsShed: 0.45 }]],
    ['低权重启发式', [0.25, 0, { cardsShed: 0.45 }]],
    ['低权重组合', [0.25, 1, { cardsShed: 0.45 }]],
    ['计分导向', [1, 1, { cardsShed: 0.45 }]],
    ['多出牌 1', [0, 0, { cardsShed: 1 }]],
    ['多出牌 2', [0, 0, { cardsShed: 2 }]],
    ['多出牌 4', [0, 0, { cardsShed: 4 }]],
  ];

for (const [name, config] of configurations) {
  if (roleFilter !== 'farmer') run(`${name} 地主 vs 旧农民`, config, [0, 0], seedA);
  if (roleFilter !== 'landlord') run(`旧地主 vs ${name} 农民`, [0, 0], config, seedB);
}
