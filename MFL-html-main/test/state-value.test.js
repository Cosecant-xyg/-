'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { createDeck } = require('../server.js');
const { extractStateFeatures, predictState, FEATURE_NAMES } = require('../ai/state-value.js');

const deck = createDeck(3);
const hand = deck.slice(0, 9);
const observation = {
  seat: 0,
  role: 'landlord',
  playerCount: 6,
  deckCount: 3,
  hand,
  players: [
    { seat: 0, role: 'landlord', count: 9, finished: false, entitlement: 2, markerCount: 2 },
    { seat: 1, role: 'farmer', count: 8, finished: false, entitlement: 0, markerCount: 0 },
    { seat: 2, role: 'farmer', count: 12, finished: false, entitlement: 0, markerCount: 0 },
    { seat: 3, role: 'farmer', count: 5, finished: false, entitlement: 0, markerCount: 0 },
    { seat: 4, role: 'farmer', count: 0, finished: true, entitlement: 0, markerCount: 0 },
    { seat: 5, role: 'farmer', count: 10, finished: false, entitlement: 0, markerCount: 0 },
  ],
  landlordWinNeed: 1,
  farmerWinNeed: 3,
  landlordFinishedMarkers: 0,
  farmerFinishedCount: 0,
  currentCombo: null,
  currentCards: [],
  lastPlaySeat: null,
  turnSeat: 1,
  passCount: 0,
  playedCards: deck.slice(20, 30),
  playedCounts: {},
};
for (const card of observation.playedCards) {
  observation.playedCounts[card.rank] = (observation.playedCounts[card.rank] || 0) + 1;
}

const features = extractStateFeatures(observation);
assert.strictEqual(features.length, FEATURE_NAMES.length, '特征维度应与 FEATURE_NAMES 一致');
for (const value of features) assert.ok(Number.isFinite(value), '特征必须是有限数值');

// 手牌越少，模型应倾向更高胜率（同一模型、同一其它条件）——模型不保证单调，
// 这里只做“特征+概率可用”的冒烟检查。
const modelFile = path.join(__dirname, '..', 'ai', 'state-value.json');
if (fs.existsSync(modelFile)) {
  const data = JSON.parse(fs.readFileSync(modelFile, 'utf8'));
  for (const modeId of ['six3', 'twelve6']) {
    if (!data[modeId]) continue;
    for (const role of ['landlord', 'farmer']) {
      const model = data[modeId].models[role];
      if (!model) continue;
      const probability = predictState(model, features);
      assert.ok(probability >= 0 && probability <= 1, `${modeId}/${role} 概率应在 0~1`);
    }
  }
}

console.log('ALL STATE VALUE TESTS PASSED');
