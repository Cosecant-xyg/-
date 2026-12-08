'use strict';

const assert = require('assert');
const { dealMode, observe } = require('../ai/simulator.js');
const { makePolicy } = require('../ai/policy.js');
const { extractFeatures } = require('../ai/value.js');

function loadJson(name) {
  return require(`../ai/${name}`);
}

function checkMode(modeId, modelFile) {
  const data = loadJson(modelFile);
  assert(data.models && data.models.landlord && data.models.farmer, `${modelFile} models`);
  assert.strictEqual(data.models.landlord.weights.length, 46);
  assert.strictEqual(data.models.farmer.weights.length, 46);

  const weights = loadJson('weights.json');
  const mode = weights.modeWeights && weights.modeWeights[modeId];
  assert(mode, `modeWeights.${modeId}`);
  assert(mode.farmer.endgameValueWeight > 0 || mode.farmer.pimcMaxCards > 0,
    `${modeId} farmer endgame policy`);

  const state = dealMode(12345, modeId);
  const seat = 0;
  const observation = observe(state, seat);
  const move = observation.legalMoves[0];
  const features = extractFeatures(observation, observation.hand, move);
  assert.strictEqual(features.length, 46);
  assert(features.every((value) => Number.isFinite(value)), 'finite features');

  const policy = makePolicy(weights.weights, loadJson('value-model.json').models, {
    endgameValueModel: data.models,
  });
  const action = policy.chooseAction(observation, () => 0.5);
  assert(action && (action.action === 'play' || action.action === 'pass'), `${modeId} action`);
  if (action.action === 'play') {
    assert(observation.legalMoves.includes(action.move), `${modeId} legal action`);
  }
}

function main() {
  checkMode('six3', 'value-endgame-six.json');
  checkMode('twelve6', 'value-endgame-twelve.json');
  console.log('ALL ENDGAME TESTS PASSED');
}

try {
  main();
} catch (error) {
  console.error(error);
  process.exit(1);
}
