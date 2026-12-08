'use strict';

const { playGame } = require('./simulator.js');
const { makePolicy } = require('./policy.js');
const {
  FEATURE_NAMES, extractFeatures,
} = require('./universal-features.js');
const {
  createModel, predict, trainEpoch, saveModel,
} = require('./universal-model.js');
const weightData = require('./weights.json');

function parseArgs(argv) {
  const args = {};
  for (const item of argv.slice(2)) {
    const match = item.match(/^--([^=]+)(?:=(.*))?$/);
    if (!match) continue;
    args[match[1]] = match[2] === undefined ? true : match[2];
  }
  return args;
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function farmerWeights() {
  const weights = clone(weightData.weights);
  for (const role of ['landlord', 'farmer']) {
    weights[role].valueWeight = 0;
    weights[role].pimcMaxCards = 0;
  }
  weights.farmer.teammatePassMode = 1;
  return weights;
}

function sameMove(left, right) {
  if (!left || !right) return false;
  if (left.cards.length !== right.cards.length) return false;
  return left.cards.every((card, index) => card.id === right.cards[index].id);
}

function collect({ games, seed }) {
  const weights = farmerWeights();
  const policy = makePolicy(weights);
  const samples = [];
  const stats = { games: 0, decisions: 0, samples: 0, farmerWins: 0, landlordWins: 0 };
  for (let index = 0; index < games; index += 1) {
    const decisions = [];
    const game = playGame({
      seed: seed + index * 19,
      modeId: 'twelve6',
      maxTurns: 5000,
      policyFor: () => policy,
      onDecision: ({ state, seat, observation, action }) => {
        if (!action || state.roles[seat] !== 'farmer') return;
        try {
          const positives = [extractFeatures(observation, action)];
          if (action.action === 'play') {
            const ranked = policy.scoreMoves(observation, observation.legalMoves)
              .sort((left, right) => left.score - right.score)
              .slice(0, 3);
            for (const item of ranked) {
              if (sameMove(item.move, action.move)) continue;
              positives.push(extractFeatures(observation, { action: 'play', move: item.move }));
            }
          }
          const alternatives = [];
          const pool = observation.legalMoves.filter((move) => !sameMove(move, action.move));
          for (let pick = 0; pick < 2 && pool.length; pick += 1) {
            const at = Math.floor(Math.random() * pool.length);
            const move = pool.splice(at, 1)[0];
            alternatives.push(extractFeatures(observation, { action: 'play', move }));
          }
          if (observation.currentCombo && action.action !== 'pass') {
            alternatives.push(extractFeatures(observation, { action: 'pass' }));
          }
          decisions.push({ positives, alternatives });
        } catch (error) {
          // 特征异常不阻断收集。
        }
      },
    });
    stats.games += 1;
    if (game.winnerCamp === 'farmer') stats.farmerWins += 1;
    else if (game.winnerCamp === 'landlord') stats.landlordWins += 1;
    if (!game.winnerCamp) continue;
    const won = game.winnerCamp === 'farmer';
    for (const decision of decisions) {
      for (const features of decision.positives) {
        samples.push({ features, win: 1, score: won ? 1 : -1, role: 'farmer' });
      }
      for (const features of decision.alternatives) {
        samples.push({ features, win: 0, score: 0, role: 'farmer' });
      }
    }
    stats.decisions += decisions.length;
    stats.samples += decisions.reduce(
      (sum, decision) => sum + decision.positives.length + decision.alternatives.length, 0,
    );
  }
  return { samples, stats };
}

function evaluateModel(model, samples) {
  if (!samples.length) return { accuracy: 0, mse: 0 };
  let correct = 0;
  let mse = 0;
  for (const sample of samples) {
    const out = predict(model, sample.features, 'farmer');
    if ((out.win >= 0.5 ? 1 : 0) === sample.win) correct += 1;
    mse += (out.win - sample.win) ** 2;
  }
  return { accuracy: correct / samples.length, mse: mse / samples.length };
}

function shuffle(items, seed) {
  let state = seed >>> 0;
  const random = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const copy = items.slice();
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const pick = Math.floor(random() * (index + 1));
    [copy[index], copy[pick]] = [copy[pick], copy[index]];
  }
  return copy;
}

function main() {
  const args = parseArgs(process.argv);
  const games = Math.max(20, Number(args.games || 150));
  const epochs = Math.max(1, Number(args.epochs || 5));
  const seed = Number(args.seed || 20261209);
  const out = args.out || 'ai/weights-farmer.json';
  console.log(`收集 12 人农民数据：${games} 局`);
  const collected = collect({ games, seed });
  const data = shuffle(collected.samples, seed + 1);
  const split = Math.max(1, Math.floor(data.length * 0.85));
  const train = data.slice(0, split);
  const validation = data.slice(split);
  console.log('数据：', JSON.stringify(collected.stats));
  console.log(`样本：train=${train.length} val=${validation.length} features=${FEATURE_NAMES.length}`);
  if (!train.length) throw new Error('没有可用农民样本');

  const model = createModel({ inputSize: FEATURE_NAMES.length, seed });
  let lastLoss = 0;
  for (let epoch = 0; epoch < epochs; epoch += 1) {
    lastLoss = trainEpoch(model, train, { lr: 0.003 * Math.pow(0.82, epoch), l2: 0.00001 });
    const val = evaluateModel(model, validation);
    console.log(`epoch ${epoch + 1}/${epochs} loss=${lastLoss.toFixed(4)} valAcc=${(val.accuracy * 100).toFixed(2)}% valMse=${val.mse.toFixed(4)}`);
  }
  model.trainedAt = new Date().toISOString();
  model.modes = ['twelve6'];
  model.role = 'farmer';
  model.samples = train.length;
  model.trainLoss = lastLoss;
  model.validation = evaluateModel(model, validation);
  saveModel(model, out);
  console.log('模型已写入', out);
}

if (require.main === module) main();

module.exports = { collect };
