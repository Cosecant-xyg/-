'use strict';

// 复现平衡性最终 3000 局结果；只读取主项目 AI，不改主项目文件。
const fs = require('fs');
const path = require('path');
const { loadPolicy, playConfiguredGame, summaryFromStates } = require('./sim-config.js');

const OUT = __dirname;
const policy = loadPolicy();

const configs = [
  {
    id: 'current',
    config: {
      farmerHand: 25,
      landlordWinNeed: 1,
      farmerWinMode: 'dynamic',
      showLandlordCards: true,
    },
  },
  {
    id: 'proposal-A',
    config: {
      farmerHand: 26,
      landlordWinNeed: 2,
      farmerWinMode: 'split',
      farmerWinNormal: 3,
      farmerWinDragon: 4,
      showLandlordCards: true,
    },
  },
  {
    id: 'proposal-B',
    config: {
      farmerHand: 26,
      landlordWinNeed: 2,
      farmerWinMode: 'split',
      farmerWinNormal: 3,
      farmerWinDragon: 4,
      showLandlordCards: false,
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

const output = [];
for (const item of configs) {
  const states = [];
  for (let index = 0; index < 3000; index += 1) {
    states.push(playConfiguredGame(item.config, 98000000 + index, policy));
  }
  const summary = summaryFromStates(states);
  output.push({
    id: item.id,
    config: item.config,
    ...summary,
    landlordCI: wilson(summary.landlord, summary.games),
    farmerCI: wilson(summary.farmer, summary.games),
  });
  console.log(item.id, JSON.stringify(output[output.length - 1]));
}

fs.writeFileSync(path.join(OUT, 'final-results-3000.json'), JSON.stringify(output, null, 2), 'utf8');
console.log('written', path.join(OUT, 'final-results-3000.json'));
