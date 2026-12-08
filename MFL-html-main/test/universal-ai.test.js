'use strict';

const assert = require('node:assert/strict');
const {
  createRoom, makeRound, getModeConfig,
} = require('../server.js');
const { dealMode, playGame } = require('../ai/simulator.js');
const { makePolicy } = require('../ai/policy.js');
const {
  FEATURE_NAMES, ACTION_NAMES, extractFeatures, extractStateFeatures,
} = require('../ai/universal-features.js');
const { loadModel, predict } = require('../ai/universal-model.js');
const { chooseUniversalAction } = require('../ai/universal-policy.js');
const weightData = require('../ai/weights.json');

console.log('=== 通用 AI：多模式发牌、特征、模型与对局 ===');

for (const modeId of ['classic3', 'five2', 'six2', 'six3', 'twelve6']) {
  const mode = getModeConfig(modeId);
  const state = dealMode(20261208, modeId);
  const totalHands = state.hands.reduce((sum, hand) => sum + hand.length, 0);
  const groupCards = state.landlordGroups.reduce((sum, group) => sum + group.length, 0);
  assert.equal(state.playerCount, mode.playerCount);
  assert.equal(state.hands.length, mode.playerCount);
  assert.equal(state.landlordGroups.length, mode.landlordSlots);
  assert.equal(state.markerCounts.reduce((sum, count) => sum + count, 0), mode.landlordSlots);
  assert.equal(totalHands, mode.playerCount * mode.farmerHandCount + groupCards);
  assert.equal(groupCards, mode.landlordSlots * mode.landlordGroupSize);
  assert.ok(state.landlordSeats.length >= 1);
  const observation = require('../ai/simulator.js').observe(state, state.turnSeat);
  const features = extractFeatures(observation, { action: 'play', move: observation.legalMoves[0] });
  assert.equal(features.length, FEATURE_NAMES.length);
  assert.ok(features.every((value) => Number.isFinite(value)), `${modeId} 特征不应含 NaN`);
}

const twelve = dealMode(20261208, 'twelve6');
assert.equal(twelve.playerCount, 12);
assert.equal(twelve.deckCount, 6);
assert.equal(twelve.landlordSeats.length >= 1, true);
assert.equal(twelve.landlordGroups.length, 4);
assert.equal(twelve.bottomCards, undefined); // 模拟器不保留底牌字段，避免和牌堆重复
assert.deepEqual(twelve.landlordWinNeed, 2);
assert.equal(twelve.farmerWinNeed, 4);

const weights = JSON.parse(JSON.stringify(weightData.weights));
for (const role of ['landlord', 'farmer']) {
  weights[role].valueWeight = 0;
  weights[role].pimcMaxCards = 0;
}
const game = playGame({
  seed: 20261208,
  modeId: 'twelve6',
  maxTurns: 5000,
  policyFor: () => makePolicy(weights),
});
assert.ok(game.winnerCamp === 'landlord' || game.winnerCamp === 'farmer');
assert.ok(game.turns > 0);

const model = loadModel();
if (model) {
  const observation = require('../ai/simulator.js').observe(twelve, twelve.turnSeat);
  const stateFeatures = extractStateFeatures(observation);
  const fullFeatures = extractFeatures(observation, { action: 'play', move: observation.legalMoves[0] });
  assert.equal(stateFeatures.values.length, FEATURE_NAMES.length - ACTION_NAMES.length);
  assert.equal(fullFeatures.length, model.inputSize);
  const prediction = predict(model, fullFeatures);
  assert.ok(prediction.win >= 0 && prediction.win <= 1);
  const action = chooseUniversalAction(observation, observation.legalMoves, model);
  assert.ok(action);
  if (action.action === 'play') {
    assert.ok(observation.legalMoves.some((move) => (
      move.cards.length === action.move.cards.length
      && move.cards.every((card, index) => card.id === action.move.cards[index].id)
    )));
  }
}

// 12 人 4 地主时，服务端 AI 选组计划应覆盖所有地主组。
let planned = false;
for (let attempt = 0; attempt < 20 && !planned; attempt += 1) {
  const room = createRoom(`UA-${attempt}`, 'twelve6');
  room.hostId = 'bot-0';
  for (let seat = 0; seat < 12; seat += 1) {
    const id = `bot-${seat}`;
    room.seats[seat] = id;
    room.players.set(id, {
      id, name: `Bot ${seat}`, seat, connected: true, isBot: true, score: 100, joinedAt: Date.now(),
    });
  }
  makeRound(room);
  if (room.landlordSeats.length >= 3 && room.landlordGroupPlan) {
    assert.equal(Object.keys(room.landlordGroupPlan).length, 4);
    planned = true;
  }
}
assert.equal(planned, true, '应能构造 3~4 个 AI 地主的选组计划');

console.log('ALL UNIVERSAL AI TESTS PASSED');
