'use strict';

// 状态价值模型：只回答“当前局面下，我这一方最终获胜的概率”，
// 不依赖“刚刚出了什么牌”。用于 PIMC rollout 的截断叶节点估值。
//
// 与 value.js 的区别：
// - value.js 是“动作价值”，特征里包含刚出的牌型/张数，只在决策点可用；
// - 这里只用公开信息 + 自己手牌，任意时刻都能算。

const { countsFromCards, estimateMoves } = require('./evaluate.js');
const { sigmoid } = require('./value.js');

const FEATURE_NAMES = [
  'myCount',
  'myMoves',
  'myBombs',
  'myHigh',
  'isLandlord',
  'oppMin',
  'oppOne',
  'oppTwo',
  'mateMin',
  'mateOne',
  'mateTwo',
  'landlordProgress',
  'farmerProgress',
  'remainingTotal',
  'myControl',
  'unknownBombs',
  'isLead',
  'trickCards',
  'trickRank',
  'passCount',
  'activeOpp',
  'countAdvantage',
  'teammateTotal',
  'opponentTotal',
  'handRatio',
  'playerCount',
];

function countBombs(counts) {
  let total = 0;
  for (let rank = 3; rank <= 15; rank += 1) {
    if (counts[rank] >= 4) total += 1;
  }
  if (counts[16] + counts[17] >= 2) total += 1;
  return total;
}

function extractStateFeatures(observation) {
  const hand = observation.hand || [];
  const counts = countsFromCards(hand);
  const deckCount = observation.deckCount || 3;
  const playedCounts = observation.playedCounts || {};
  const opponents = observation.players.filter(
    (player) => player.role !== observation.role && !player.finished && player.count > 0,
  );
  const teammates = observation.players.filter(
    (player) => player.seat !== observation.seat && player.role === observation.role
      && !player.finished && player.count > 0,
  );
  const unknown = new Array(18).fill(0);
  let unknownTotal = 0;
  for (let rank = 3; rank <= 17; rank += 1) {
    const total = rank >= 16 ? deckCount : deckCount * 4;
    unknown[rank] = Math.max(0, total - (counts[rank] || 0) - (playedCounts[rank] || 0));
    unknownTotal += unknown[rank];
  }
  const suffix = new Array(19).fill(0);
  for (let rank = 17; rank >= 3; rank -= 1) suffix[rank] = suffix[rank + 1] + unknown[rank];
  let myControl = 0;
  for (let rank = 3; rank <= 17; rank += 1) {
    if ((counts[rank] || 0) > 0 && suffix[rank + 1] === 0) myControl += 1;
  }
  let unknownBombs = 0;
  for (let rank = 3; rank <= 15; rank += 1) {
    if (unknown[rank] >= 4) unknownBombs += 1;
  }
  if (unknown[16] + unknown[17] >= 2) unknownBombs += 1;

  const combo = observation.currentCombo;
  const activeOpp = opponents.length;
  const remainingTotal = observation.players.reduce((sum, player) => sum + player.count, 0);
  const opponentTotal = opponents.reduce((sum, player) => sum + player.count, 0);
  const teammateTotal = teammates.reduce((sum, player) => sum + player.count, 0);
  const avgOpp = activeOpp ? opponentTotal / activeOpp : 0;
  const high = counts[15] + counts[16] + counts[17];

  return [
    hand.length / 37,
    estimateMoves(counts) / 12,
    countBombs(counts) / 3,
    high / 6,
    observation.role === 'landlord' ? 1 : 0,
    (activeOpp ? Math.min(...opponents.map((player) => player.count)) : 25) / 25,
    opponents.filter((player) => player.count === 1).length / 3,
    opponents.filter((player) => player.count <= 2).length / 3,
    (teammates.length ? Math.min(...teammates.map((player) => player.count)) : 25) / 25,
    teammates.filter((player) => player.count === 1).length / 3,
    teammates.filter((player) => player.count <= 2).length / 3,
    observation.landlordFinishedMarkers / Math.max(1, observation.landlordWinNeed),
    observation.farmerFinishedCount / Math.max(1, observation.farmerWinNeed),
    remainingTotal / 150,
    myControl / 8,
    unknownBombs / 6,
    combo ? 0 : 1,
    (combo ? combo.cardCount : 0) / 10,
    (combo ? (combo.type === 'plane' ? combo.b : combo.mainRank) || 0 : 0) / 17,
    observation.passCount / 5,
    activeOpp / Math.max(1, (observation.playerCount || 6) - 1),
    (avgOpp - hand.length) / 25,
    teammateTotal / 100,
    opponentTotal / 100,
    hand.length / Math.max(1, avgOpp),
    (observation.playerCount || 6) / 12,
  ];
}

function predictState(model, features) {
  let value = model.bias || 0;
  const mean = model.mean;
  const std = model.std;
  for (let index = 0; index < features.length; index += 1) {
    let x = features[index];
    if (mean && std) x = (x - mean[index]) / (std[index] || 1);
    value += (model.weights[index] || 0) * x;
  }
  return sigmoid(value);
}

function trainStateModel(rows, options = {}) {
  const epochs = options.epochs || 24;
  const batchSize = options.batchSize || 256;
  const learningRate = options.learningRate || 0.12;
  const l2 = options.l2 || 0.001;
  const seed = options.seed || 20261210;
  let randomState = seed >>> 0;
  const rng = () => {
    randomState = (randomState + 0x6d2b79f5) | 0;
    let t = randomState;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const shuffled = rows.slice();
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(rng() * (index + 1));
    [shuffled[index], shuffled[swap]] = [shuffled[swap], shuffled[index]];
  }
  const split = Math.floor(shuffled.length * 0.85);
  const trainRows = options.trainRows || shuffled.slice(0, split);
  const testRows = options.testRows || shuffled.slice(split);

  // 标准化：原始特征量纲差异大，不标准化时逻辑回归容易发散。
  const dimension = FEATURE_NAMES.length;
  const mean = Array(dimension).fill(0);
  for (const row of trainRows) {
    for (let index = 0; index < dimension; index += 1) mean[index] += row.x[index];
  }
  for (let index = 0; index < dimension; index += 1) mean[index] /= Math.max(1, trainRows.length);
  const std = Array(dimension).fill(0);
  for (const row of trainRows) {
    for (let index = 0; index < dimension; index += 1) std[index] += (row.x[index] - mean[index]) ** 2;
  }
  for (let index = 0; index < dimension; index += 1) {
    std[index] = Math.sqrt(std[index] / Math.max(1, trainRows.length)) || 1;
  }
  const standardize = (row) => row.x.map((value, index) => (value - mean[index]) / std[index]);

  const weights = Array(dimension).fill(0);
  let bias = 0;

  for (let epoch = 0; epoch < epochs; epoch += 1) {
    for (let start = 0; start < trainRows.length; start += batchSize) {
      const end = Math.min(trainRows.length, start + batchSize);
      const gradient = Array(weights.length).fill(0);
      let biasGradient = 0;
      for (let index = start; index < end; index += 1) {
        const row = trainRows[index];
        const x = standardize(row);
        let z = bias;
        for (let feature = 0; feature < weights.length; feature += 1) {
          z += weights[feature] * x[feature];
        }
        const error = sigmoid(z) - row.y;
        for (let feature = 0; feature < weights.length; feature += 1) {
          gradient[feature] += error * x[feature];
        }
        biasGradient += error;
      }
      const scale = learningRate / Math.max(1, end - start);
      for (let feature = 0; feature < weights.length; feature += 1) {
        weights[feature] -= scale * gradient[feature] + learningRate * l2 * weights[feature];
      }
      bias -= scale * biasGradient;
    }
  }

  const model = { featureNames: FEATURE_NAMES, weights, bias, mean, std };
  let correct = 0;
  let brier = 0;
  for (const row of testRows) {
    const probability = predictState(model, row.x);
    if ((probability >= 0.5 ? 1 : 0) === row.y) correct += 1;
    brier += (probability - row.y) ** 2;
  }
  return {
    model,
    metrics: {
      rows: rows.length,
      trainRows: trainRows.length,
      testRows: testRows.length,
      accuracy: correct / Math.max(1, testRows.length),
      brier: brier / Math.max(1, testRows.length),
    },
  };
}

module.exports = {
  FEATURE_NAMES,
  extractStateFeatures,
  predictState,
  trainStateModel,
};
