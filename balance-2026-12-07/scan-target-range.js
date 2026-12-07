'use strict';

// 目标区间：50% <= 地主胜率 < 60%。只扫描胜利条件/农民手牌，不动其他。
const path = require('path');
const { loadPolicy, playConfiguredGame, summaryFromStates } = require('./sim-config.js');

const policy = loadPolicy();
const base = {
  showLandlordCards: true,
  landlordWinNeed: 2,
  farmerWinMode: 'split',
  farmerHand: 26,
};

const candidates = [
  {
    id: 'D1',
    name: 'F26 / L2 / 普通3 / 独龙5',
    config: { ...base, farmerHand: 26, farmerWinNormal: 3, farmerWinDragon: 5 },
  },
  {
    id: 'D2',
    name: 'F25 / L2 / 普通3 / 独龙3',
    config: { ...base, farmerHand: 25, farmerWinNormal: 3, farmerWinDragon: 3 },
  },
  {
    id: 'D3',
    name: 'F25 / L2 / 普通3 / 独龙4',
    config: { ...base, farmerHand: 25, farmerWinNormal: 3, farmerWinDragon: 4 },
  },
  {
    id: 'D4',
    name: 'F26 / L2 / 普通4 / 独龙4',
    config: { ...base, farmerHand: 26, farmerWinNormal: 4, farmerWinDragon: 4 },
  },
  {
    id: 'D5',
    name: 'F25 / L2 / 普通2 / 独龙3',
    config: { ...base, farmerHand: 25, farmerWinNormal: 2, farmerWinDragon: 3 },
  },
  {
    id: 'D6',
    name: 'F25 / L2 / 普通3 / 独龙5',
    config: { ...base, farmerHand: 25, farmerWinNormal: 3, farmerWinDragon: 5 },
  },
];

const games = Number(process.argv[2] || 1500);
for (const candidate of candidates) {
  const states = [];
  for (let index = 0; index < games; index += 1) {
    states.push(playConfiguredGame(candidate.config, 98000000 + index, policy));
  }
  const summary = summaryFromStates(states);
  console.log(
    candidate.id,
    candidate.name,
    'L',
    (summary.landlordRate * 100).toFixed(2),
    'F',
    (summary.farmerRate * 100).toFixed(2),
    'normalL',
    (summary.normalLandlordRate * 100).toFixed(2),
    'dragonL',
    (summary.dragonLandlordRate * 100).toFixed(2),
    'turns',
    summary.avgTurns.toFixed(1),
  );
}
