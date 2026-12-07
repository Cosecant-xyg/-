'use strict';

// 50% <= 地主胜率 < 60% 目标区间方案复核。
const fs = require('fs');
const path = require('path');
const { loadPolicy, playConfiguredGame, summaryFromStates } = require('./sim-config.js');

const OUT = __dirname;
const policy = loadPolicy();
const base = {
  farmerHand: 26,
  landlordWinNeed: 2,
  farmerWinMode: 'split',
  farmerWinNormal: 3,
  farmerWinDragon: 5,
  showLandlordCards: true,
};

const configs = [
  { id: 'E1-visible', name: 'E1 目标下沿·可见', config: { ...base } },
  { id: 'E2-hidden', name: 'E2 目标下沿·不可见', config: { ...base, showLandlordCards: false } },
  {
    id: 'E3-near',
    name: 'E3 边界备选（差 0.77pp）',
    config: {
      farmerHand: 25,
      landlordWinNeed: 2,
      farmerWinMode: 'split',
      farmerWinNormal: 2,
      farmerWinDragon: 5,
      showLandlordCards: true,
    },
  },
];

function wilson(wins, total) {
  const p = wins / total;
  const z = 1.96;
  const denominator = 1 + (z * z) / total;
  const center = (p + (z * z) / (2 * total)) / denominator;
  const margin = (z * Math.sqrt((p * (1 - p)) / total + (z * z) / (4 * total * total))) / denominator;
  return [Math.max(0, center - margin), Math.min(1, center + margin)];
}

const results = [];
for (const item of configs) {
  const states = [];
  for (let index = 0; index < 3000; index += 1) {
    states.push(playConfiguredGame(item.config, 98000000 + index, policy));
  }
  const summary = summaryFromStates(states);
  const result = {
    id: item.id,
    name: item.name,
    config: item.config,
    ...summary,
    landlordCI: wilson(summary.landlord, summary.games),
    farmerCI: wilson(summary.farmer, summary.games),
    inTarget: summary.landlordRate >= 0.5 && summary.landlordRate < 0.6,
  };
  results.push(result);
  console.log(item.id, JSON.stringify(result));
}
fs.writeFileSync(path.join(OUT, 'target-range-results.json'), JSON.stringify(results, null, 2), 'utf8');
console.log('written', path.join(OUT, 'target-range-results.json'));
