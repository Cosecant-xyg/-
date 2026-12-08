'use strict';

const { countsFromCards, handFeatures } = require('./evaluate.js');

const FEATURE_NAMES = [
  'afterCount',
  'afterMoves',
  'afterBombs',
  'afterHigh',
  'afterSingles',
  'afterPairs',
  'afterTriples',
  'isLandlord',
  'isLead',
  'ownerTeammate',
  'currentComboCards',
  'currentComboRank',
  'cardsShed',
  'bombUsed',
  'breakBomb',
  'opponentMin',
  'teammateMin',
  'landlordProgress',
  'farmerProgress',
  'passCount',
  'beforeCount',
  'unknownHigher',
  'unknownJokers',
  'unknownTwos',
  'unknownBombPotential',
  'isControl',
  'unknownTotal',
  // v4 新增：终局、炸弹控制、结构、对手距离
  'lateGame',
  'nearFinish',
  'quickFinish',
  'keepsBomb',
  'bombStrengthUsed',
  'controlsOwn',
  'straightPotential',
  'opponentsAtOne',
  'opponentsAtTwo',
  'teammatesAtOne',
  'ownerCount',
  'nextIsOpponent',
  'shrinkRatio',
  'unknownHigherRatio',
  'moveIsStraight',
  'moveIsPlane',
  'moveIsKingBomb',
  'afterHasBomb',
  'handHighRatio',
];

function countBombs(counts) {
  let total = 0;
  for (let rank = 3; rank <= 15; rank += 1) {
    if (counts[rank] >= 4) total += 1;
  }
  if (counts[16] + counts[17] >= 2) total += 1;
  return total;
}

function minCount(players) {
  if (!players.length) return 25;
  return Math.min(...players.map((player) => player.count));
}

function extractFeaturesFast(observation, afterHand, move, afterMoves, afterCounts, beforeCounts) {
  const after = afterCounts || countsFromCards(afterHand);
  const before = beforeCounts || countsFromCards(observation.hand);
  const breakBomb = Math.max(0, countBombs(before) - countBombs(after));
  const owner = observation.lastPlaySeat !== null && observation.lastPlaySeat !== undefined
    ? observation.players[observation.lastPlaySeat]
    : null;
  const opponents = observation.players.filter(
    (player) => player.role !== observation.role && !player.finished && player.count > 0,
  );
  const teammates = observation.players.filter(
    (player) => player.seat !== observation.seat && player.role === observation.role
      && !player.finished && player.count > 0,
  );
  const combo = observation.currentCombo;
  let singles = 0;
  let pairs = 0;
  let triples = 0;
  let high = after[15] + after[16] + after[17];
  for (let rank = 3; rank <= 15; rank += 1) {
    if (after[rank] === 1) singles += 1;
    else if (after[rank] === 2) pairs += 1;
    else if (after[rank] === 3) triples += 1;
  }

  // 记牌器/未知牌：只由“自己的手牌 + 已公开打出的牌”推导，不读取其它玩家手牌。
  const deckCount = observation.deckCount || 3;
  const playedCounts = observation.playedCounts || {};
  const unknown = new Array(18).fill(0);
  let unknownTotal = 0;
  for (let rank = 3; rank <= 17; rank += 1) {
    const total = rank >= 16 ? deckCount : deckCount * 4;
    unknown[rank] = Math.max(0, total - (before[rank] || 0) - (playedCounts[rank] || 0));
    unknownTotal += unknown[rank];
  }
  const mainRank = move.combo.type === 'plane' ? move.combo.b : (move.combo.mainRank || 0);
  let unknownHigher = 0;
  for (let rank = mainRank + 1; rank <= 17; rank += 1) unknownHigher += unknown[rank];
  let unknownBombPotential = 0;
  for (let rank = 3; rank <= 15; rank += 1) {
    if (unknown[rank] >= 4) unknownBombPotential += 1;
  }
  if (unknown[16] + unknown[17] >= 2) unknownBombPotential += 1;
  const isControl = unknownHigher === 0 ? 1 : 0;

  const afterBombs = countBombs(after);
  const beforeBombs = countBombs(before);
  const suffix = new Array(19).fill(0);
  for (let rank = 17; rank >= 3; rank -= 1) suffix[rank] = suffix[rank + 1] + unknown[rank];
  let controlsOwn = 0;
  for (let rank = 3; rank <= 17; rank += 1) {
    if ((before[rank] || 0) > 0 && suffix[rank + 1] === 0) controlsOwn += 1;
  }
  let straightPotential = 0;
  let runLength = 0;
  for (let rank = 3; rank <= 14; rank += 1) {
    if ((before[rank] || 0) > 0) {
      runLength += 1;
    } else {
      if (runLength >= 5) straightPotential += 1;
      runLength = 0;
    }
  }
  if (runLength >= 5) straightPotential += 1;

  const bombUsed = move.combo.type === 'bomb';
  const bombStrengthUsed = bombUsed
    ? (move.combo.bombKind === 'king' ? 2 * (move.combo.m || 2) + 1 : (move.combo.n || 4))
    : 0;
  let nextSeat = null;
  const seatCount = observation.playerCount || 6;
  for (let offset = 1; offset <= seatCount; offset += 1) {
    const seat = (observation.seat + offset) % seatCount;
    const player = observation.players[seat];
    if (player && !player.finished && player.count > 0) {
      nextSeat = seat;
      break;
    }
  }
  const nextIsOpponent = nextSeat !== null
    && observation.players[nextSeat].role !== observation.role ? 1 : 0;
  const opponentCounts = opponents.map((player) => player.count);

  return [
    afterHand.length / 37,
    afterMoves / 12,
    countBombs(after) / 3,
    high / 6,
    singles / 6,
    pairs / 5,
    triples / 4,
    observation.role === 'landlord' ? 1 : 0,
    combo ? 0 : 1,
    owner && owner.role === observation.role ? 1 : 0,
    (combo ? combo.cardCount : 0) / 10,
    (combo ? combo.mainRank || 0 : 0) / 17,
    move.cards.length / 8,
    move.combo.type === 'bomb' ? 1 : 0,
    breakBomb / 2,
    minCount(opponents) / 25,
    minCount(teammates) / 25,
    observation.landlordFinishedMarkers / Math.max(1, observation.landlordWinNeed),
    observation.farmerFinishedCount / Math.max(1, observation.farmerWinNeed),
    observation.passCount / 5,
    observation.hand.length / 37,
    unknownHigher / 24,
    (unknown[16] + unknown[17]) / 6,
    unknown[15] / 6,
    unknownBombPotential / 6,
    isControl,
    unknownTotal / 150,
    afterHand.length <= 5 ? 1 : 0,
    afterMoves <= 1 ? 1 : 0,
    afterMoves <= 2 ? 1 : 0,
    beforeBombs > 0 && afterBombs > 0 ? 1 : 0,
    bombStrengthUsed / 6,
    controlsOwn / 8,
    straightPotential / 3,
    opponentCounts.filter((count) => count === 1).length / 3,
    opponentCounts.filter((count) => count <= 2).length / 3,
    teammates.filter((player) => player.count === 1).length / 3,
    (owner ? owner.count : 0) / 25,
    nextIsOpponent,
    afterHand.length / Math.max(1, observation.hand.length),
    unknownHigher / Math.max(1, unknownTotal),
    move.combo.type === 'straight' ? 1 : 0,
    move.combo.type === 'plane' ? 1 : 0,
    move.combo.type === 'bomb' && move.combo.bombKind === 'king' ? 1 : 0,
    afterBombs > 0 ? 1 : 0,
    high / Math.max(1, afterHand.length),
  ];
}

function extractFeatures(observation, afterHand, move) {
  const afterMoves = handFeatures(afterHand).moves;
  return extractFeaturesFast(observation, afterHand, move, afterMoves);
}

function sigmoid(value) {
  if (value >= 0) {
    const exp = Math.exp(-value);
    return 1 / (1 + exp);
  }
  const exp = Math.exp(value);
  return exp / (1 + exp);
}

function predict(model, features) {
  let value = model.bias || 0;
  for (let index = 0; index < features.length; index += 1) {
    value += (model.weights[index] || 0) * features[index];
  }
  return sigmoid(value);
}

function trainValueModel(rows, options = {}) {
  const epochs = options.epochs || 18;
  const batchSize = options.batchSize || 256;
  const learningRate = options.learningRate || 0.25;
  const l2 = options.l2 || 0.0005;
  const seed = options.seed || 20261209;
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
  const split = Math.floor(shuffled.length * 0.82);
  const trainRows = shuffled.slice(0, split);
  const testRows = shuffled.slice(split);
  const weights = Array(FEATURE_NAMES.length).fill(0);
  let bias = 0;

  for (let epoch = 0; epoch < epochs; epoch += 1) {
    for (let start = 0; start < trainRows.length; start += batchSize) {
      const end = Math.min(trainRows.length, start + batchSize);
      const gradient = Array(weights.length).fill(0);
      let biasGradient = 0;
      for (let index = start; index < end; index += 1) {
        const row = trainRows[index];
        let z = bias;
        for (let feature = 0; feature < weights.length; feature += 1) {
          z += weights[feature] * row.x[feature];
        }
        const error = sigmoid(z) - row.y;
        for (let feature = 0; feature < weights.length; feature += 1) {
          gradient[feature] += error * row.x[feature];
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

  const model = { featureNames: FEATURE_NAMES, weights, bias };
  let correct = 0;
  let logLoss = 0;
  let brier = 0;
  for (const row of testRows) {
    const probability = predict(model, row.x);
    if ((probability >= 0.5 ? 1 : 0) === row.y) correct += 1;
    const clipped = Math.min(1 - 1e-9, Math.max(1e-9, probability));
    logLoss += -(row.y * Math.log(clipped) + (1 - row.y) * Math.log(1 - clipped));
    brier += (probability - row.y) ** 2;
  }
  return {
    model,
    metrics: {
      rows: rows.length,
      trainRows: trainRows.length,
      testRows: testRows.length,
      accuracy: correct / Math.max(1, testRows.length),
      logLoss: logLoss / Math.max(1, testRows.length),
      brier: brier / Math.max(1, testRows.length),
    },
  };
}

module.exports = {
  FEATURE_NAMES,
  extractFeatures,
  extractFeaturesFast,
  predict,
  sigmoid,
  trainValueModel,
};
