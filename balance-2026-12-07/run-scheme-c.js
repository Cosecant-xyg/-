'use strict';

// 方案 C：方案 A 的牌数/可见性不变，只把胜利条件改回 1 标记 + 普通2/独龙3。
const fs = require('fs');
const path = require('path');
const { loadPolicy, playConfiguredGame, summaryFromStates } = require('./sim-config.js');

const OUT = __dirname;
const policy = loadPolicy();
const config = {
  farmerHand: 26,
  landlordWinNeed: 1,
  farmerWinMode: 'split',
  farmerWinNormal: 2,
  farmerWinDragon: 3,
  showLandlordCards: true,
};

function wilson(wins, total) {
  const p = wins / total;
  const z = 1.96;
  const denominator = 1 + (z * z) / total;
  const center = (p + (z * z) / (2 * total)) / denominator;
  const margin = (z * Math.sqrt((p * (1 - p)) / total + (z * z) / (4 * total * total))) / denominator;
  return [Math.max(0, center - margin), Math.min(1, center + margin)];
}

const states = [];
for (let index = 0; index < 3000; index += 1) {
  states.push(playConfiguredGame(config, 98000000 + index, policy));
}
const summary = summaryFromStates(states);
const result = {
  id: 'scheme-C',
  description: '方案A牌数/可见性不变；地主1标记；普通农民2/4；独龙农民3/5',
  config,
  ...summary,
  landlordCI: wilson(summary.landlord, summary.games),
  farmerCI: wilson(summary.farmer, summary.games),
  normalFarmerRate: 1 - summary.normalLandlordRate,
  dragonFarmerRate: 1 - summary.dragonLandlordRate,
};
fs.writeFileSync(path.join(OUT, 'scheme-C-result.json'), JSON.stringify(result, null, 2), 'utf8');
console.log(JSON.stringify(result, null, 2));
