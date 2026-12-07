'use strict';

// 配置平衡实验：只改变配置参数，不改主程序框架。
// 使用主项目现有 AI（最终 v3）和现有牌型引擎。

const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const GAME = path.join(ROOT, 'MFL-html-main');

const { createDeck, sortCards } = require(path.join(GAME, 'server.js'));
const { generateMoves } = require(path.join(GAME, 'ai/movegen.js'));
const { handFeatures } = require(path.join(GAME, 'ai/evaluate.js'));
const { makeRng, shuffle, observe, legalMoves, applyMove, applyPass } = require(path.join(GAME, 'ai/simulator.js'));
const { makePolicy } = require(path.join(GAME, 'ai/policy.js'));

const DECK_COUNT = 3;
const PLAYER_COUNT = 6;
const LANDLORD_MARKERS = 2;

function loadJson(file) {
  return JSON.parse(require('fs').readFileSync(path.join(GAME, 'ai', file), 'utf8'));
}

function loadPolicy() {
  const weightsData = loadJson('weights.json');
  const valueData = loadJson('value-model.json');
  const weights = weightsData.weights || weightsData;
  const models = valueData.models || valueData.model || valueData;
  return makePolicy(weights, models);
}

function groupSizeFor(farmerHand) {
  // 6 名玩家各 farmerHand 张，2 组地主牌总数为 162 - 6*farmerHand。
  return 81 - 3 * farmerHand;
}

function validateConfig(config) {
  const groupSize = groupSizeFor(config.farmerHand);
  if (!Number.isInteger(groupSize) || groupSize < 1) {
    throw new Error(`farmerHand=${config.farmerHand} 非法：groupSize=${groupSize}`);
  }
  if (6 * config.farmerHand + 2 * groupSize !== 54 * DECK_COUNT) {
    throw new Error('总牌数不守恒');
  }
  if (![1, 2].includes(config.landlordWinNeed)) {
    throw new Error('landlordWinNeed 只支持 1 或 2');
  }
  if (config.farmerWinMode === 'fixed') {
    if (![1, 2, 3, 4, 5].includes(config.farmerWinNeed)) {
      throw new Error('farmerWinNeed 非法');
    }
  }
  if (config.farmerWinMode === 'split') {
    if (![1, 2, 3, 4, 5].includes(config.farmerWinNormal)
      || ![1, 2, 3, 4, 5].includes(config.farmerWinDragon)) {
      throw new Error('farmerWinNormal/farmerWinDragon 非法');
    }
  }
}

function deal(config, seed) {
  const groupSize = groupSizeFor(config.farmerHand);
  const rng = makeRng(seed);
  const deck = shuffle(createDeck(DECK_COUNT), rng);
  const landlordCards = deck.slice(0, 2 * groupSize);
  const rest = deck.slice(2 * groupSize);
  const groups = [
    sortCards(landlordCards.slice(0, groupSize)),
    sortCards(landlordCards.slice(groupSize)),
  ];

  const markerA = Math.floor(rng() * rest.length);
  let markerB = Math.floor(rng() * (rest.length - 1));
  if (markerB >= markerA) markerB += 1;
  const hands = Array.from({ length: PLAYER_COUNT }, (_, seat) => (
    sortCards(rest.slice(seat * config.farmerHand, (seat + 1) * config.farmerHand))
  ));
  const markerCounts = Array(PLAYER_COUNT).fill(0);
  markerCounts[Math.floor(markerA / config.farmerHand)] += 1;
  markerCounts[Math.floor(markerB / config.farmerHand)] += 1;
  const landlordSeats = markerCounts
    .map((count, seat) => (count > 0 ? seat : -1))
    .filter((seat) => seat >= 0);
  const entitlements = markerCounts.slice();

  // 是否允许地主在选组前看牌：关闭时随机分两组。
  if (landlordSeats.length === 1) {
    const seat = landlordSeats[0];
    hands[seat] = sortCards(hands[seat].concat(groups[0], groups[1]));
  } else if (config.showLandlordCards) {
    const remaining = [0, 1];
    for (const seat of landlordSeats) {
      let bestIndex = -1;
      let bestMoves = Infinity;
      for (const index of remaining) {
        const moves = handFeatures(hands[seat].concat(groups[index])).moves;
        if (moves < bestMoves) {
          bestMoves = moves;
          bestIndex = index;
        }
      }
      if (bestIndex === -1) bestIndex = remaining[0];
      hands[seat] = sortCards(hands[seat].concat(groups[bestIndex]));
      remaining.splice(remaining.indexOf(bestIndex), 1);
    }
  } else {
    const order = rng() < 0.5 ? [0, 1] : [1, 0];
    landlordSeats.forEach((seat, index) => {
      hands[seat] = sortCards(hands[seat].concat(groups[order[index]]));
    });
  }

  const roles = Array.from({ length: PLAYER_COUNT }, (_, seat) => (
    landlordSeats.includes(seat) ? 'landlord' : 'farmer'
  ));
  const farmerCount = PLAYER_COUNT - landlordSeats.length;
  let farmerWinNeed;
  if (config.farmerWinMode === 'dynamic') {
    farmerWinNeed = Math.ceil(farmerCount / 2);
  } else if (config.farmerWinMode === 'split') {
    farmerWinNeed = landlordSeats.length === 1
      ? config.farmerWinDragon
      : config.farmerWinNormal;
  } else {
    farmerWinNeed = config.farmerWinNeed;
  }

  const gaps = landlordSeats.map((fromSeat) => {
    let farmersPassed = 0;
    for (let offset = 1; offset <= PLAYER_COUNT; offset += 1) {
      const seat = (fromSeat + offset) % PLAYER_COUNT;
      if (roles[seat] === 'landlord') break;
      farmersPassed += 1;
    }
    return { seat: fromSeat, farmersPassed };
  });
  const maxGap = Math.max(...gaps.map((item) => item.farmersPassed));
  const candidates = gaps.filter((item) => item.farmersPassed === maxGap).map((item) => item.seat);
  const firstSeat = candidates[Math.floor(rng() * candidates.length)];

  return {
    seed,
    rng,
    deckCount: DECK_COUNT,
    hands,
    roles,
    landlordSeats,
    farmerSeats: roles.map((role, seat) => (role === 'farmer' ? seat : -1)).filter((seat) => seat >= 0),
    entitlements,
    markerCounts,
    landlordGroups: groups,
    landlordMarkerTotal: LANDLORD_MARKERS,
    landlordWinNeed: config.landlordWinNeed,
    farmerWinNeed,
    landlordFinishedMarkers: 0,
    farmerFinishedCount: 0,
    finished: Array(PLAYER_COUNT).fill(false),
    finishedOrder: [],
    currentCombo: null,
    currentCards: [],
    lastPlaySeat: null,
    turnSeat: firstSeat,
    passCount: 0,
    playedCards: [],
    history: [],
    turns: 0,
    winnerCamp: null,
    winnerSeat: null,
    config,
    dragon: landlordSeats.length === 1,
    groupSize,
  };
}

function playConfiguredGame(config, seed, policy) {
  validateConfig(config);
  const state = deal(config, seed);
  let guard = 0;
  while (!state.winnerCamp && state.turns < 3000 && guard < 5000) {
    guard += 1;
    const seat = state.turnSeat;
    if (seat === null || seat === undefined) break;
    const observation = observe(state, seat);
    const action = policy.chooseAction(observation, state.rng);
    if (!action || action.action === 'pass') {
      if (!applyPass(state, seat)) {
        const fallback = legalMoves(state, seat)[0];
        if (!fallback) break;
        applyMove(state, seat, fallback);
      }
    } else {
      applyMove(state, seat, action.move);
    }
  }
  return state;
}

function summaryFromStates(states) {
  const games = states.length;
  let landlord = 0;
  let farmer = 0;
  let draw = 0;
  let dragon = 0;
  let dragonLandlord = 0;
  let normal = 0;
  let normalLandlord = 0;
  let turns = 0;
  for (const state of states) {
    if (state.winnerCamp === 'landlord') {
      landlord += 1;
      if (state.dragon) dragonLandlord += 1;
      else normalLandlord += 1;
    } else if (state.winnerCamp === 'farmer') {
      farmer += 1;
    } else {
      draw += 1;
    }
    if (state.dragon) dragon += 1;
    else normal += 1;
    turns += state.turns;
  }
  return {
    games,
    landlord,
    farmer,
    draw,
    landlordRate: landlord / games,
    farmerRate: farmer / games,
    dragonRate: dragon / games,
    dragonLandlordRate: dragon ? dragonLandlord / dragon : 0,
    normalLandlordRate: normal ? normalLandlord / normal : 0,
    avgTurns: turns / games,
  };
}

module.exports = {
  DECK_COUNT,
  PLAYER_COUNT,
  groupSizeFor,
  validateConfig,
  deal,
  playConfiguredGame,
  summaryFromStates,
  loadPolicy,
};

if (require.main === module) {
  const config = {
    farmerHand: 25,
    landlordWinNeed: 1,
    farmerWinMode: 'dynamic',
    showLandlordCards: true,
  };
  const policy = loadPolicy();
  const games = Number(process.argv[2] || 20);
  const states = [];
  for (let index = 0; index < games; index += 1) {
    states.push(playConfiguredGame(config, 90000000 + index, policy));
  }
  console.log(summaryFromStates(states));
}
