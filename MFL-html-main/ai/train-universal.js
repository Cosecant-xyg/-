'use strict';

const { playGame } = require('./simulator.js');
const { makePolicy } = require('./policy.js');
const { extractFeatures, FEATURE_NAMES } = require('./universal-features.js');
const {
  createModel, trainEpoch, saveModel, predict,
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

function behaviorWeights() {
  const weights = JSON.parse(JSON.stringify(weightData.weights));
  for (const role of ['landlord', 'farmer']) {
    weights[role].valueWeight = 0;
    weights[role].pimcMaxCards = 0;
  }
  return weights;
}

function shuffle(items, seed) {
  let state = (seed >>> 0) || 1;
  const rng = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const result = items.slice();
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function collect({ modes, games, seed }) {
  const weights = behaviorWeights();
  const samples = [];
  const stats = {};
  for (const modeId of modes) {
    stats[modeId] = { games: 0, decisions: 0, landlordWins: 0, farmerWins: 0 };
    for (let index = 0; index < games; index += 1) {
      const decisions = [];
      const game = playGame({
        seed: seed + index * 17 + modeId.length * 100003,
        modeId,
        maxTurns: 5000,
        policyFor: () => makePolicy(weights),
        onDecision: ({ state, seat, observation, action }) => {
          if (!action) return;
          try {
            decisions.push({
              seat,
              role: state.roles[seat],
              features: extractFeatures(observation, action),
            });
          } catch (error) {
            // 特征异常不应中断数据收集。
          }
        },
      });
      stats[modeId].games += 1;
      if (game.winnerCamp === 'landlord') stats[modeId].landlordWins += 1;
      else if (game.winnerCamp === 'farmer') stats[modeId].farmerWins += 1;
      if (!game.winnerCamp) continue;
      const winner = game.winnerCamp;
      for (const decision of decisions) {
        const win = decision.role === winner ? 1 : 0;
        samples.push({
          features: decision.features,
          win,
          score: win ? 1 : -1,
          modeId,
        });
      }
      stats[modeId].decisions += decisions.length;
    }
  }
  return { samples, stats };
}

function evaluateModel(model, samples) {
  if (!samples.length) return { accuracy: 0, winMse: 0 };
  let correct = 0;
  let mse = 0;
  for (const sample of samples) {
    const out = predict(model, sample.features);
    const predicted = out.win >= 0.5 ? 1 : 0;
    if (predicted === sample.win) correct += 1;
    mse += (out.win - sample.win) ** 2;
  }
  return { accuracy: correct / samples.length, winMse: mse / samples.length };
}

function main() {
  const args = parseArgs(process.argv);
  const modes = args.modes ? String(args.modes).split(',').filter(Boolean) : ['six3', 'twelve6'];
  const games = Math.max(1, Number(args.games || 100));
  const epochs = Math.max(1, Number(args.epochs || 8));
  const seed = Number(args.seed || 20261208);
  const out = args.out || undefined;

  console.log(`收集自博弈数据：${modes.join(' + ')}，每模式 ${games} 局`);
  const collected = collect({ modes, games, seed });
  const data = shuffle(collected.samples, seed + 1);
  const split = Math.max(1, Math.floor(data.length * 0.85));
  const train = data.slice(0, split);
  const validation = data.slice(split);
  console.log('数据：', JSON.stringify(collected.stats));
  console.log(`样本：train=${train.length} val=${validation.length} features=${FEATURE_NAMES.length}`);
  if (!train.length) {
    console.error('没有可用训练样本');
    process.exit(1);
  }

  const model = createModel({ inputSize: FEATURE_NAMES.length, seed });
  let lastLoss = 0;
  for (let epoch = 0; epoch < epochs; epoch += 1) {
    lastLoss = trainEpoch(model, train, { lr: 0.003 * Math.pow(0.82, epoch), l2: 0.00001 });
    const val = evaluateModel(model, validation);
    console.log(`epoch ${epoch + 1}/${epochs} loss=${lastLoss.toFixed(4)} valAcc=${(val.accuracy * 100).toFixed(2)}% valMse=${val.winMse.toFixed(4)}`);
  }
  model.trainedAt = new Date().toISOString();
  model.modes = modes;
  model.samples = train.length;
  model.trainLoss = lastLoss;
  model.validation = evaluateModel(model, validation);
  saveModel(model, out);
  console.log('模型已写入', out || 'ai/weights-universal.json');
}

if (require.main === module) main();

module.exports = { collect, behaviorWeights };
