'use strict';

const { createDeck, canBeat, sortCards, getModeConfig } = require('../server.js');
const { generateMoves } = require('./movegen.js');
const { handFeatures } = require('./evaluate.js');
const {
  BASE_SCORE,
  createRoundScore,
  applyPlayScore,
  computeSettlement,
} = require('../game/scoring.js');

const PLAYER_COUNT = 6;
const FARMER_HAND = 25;
const LANDLORD_GROUP_SIZE = 6;
const LANDLORD_GROUP_COUNT = 2;

function makeRng(seed) {
  let state = (seed >>> 0) || 0x9e3779b9;
  return function rng() {
    state = (state + 0x6d2b79f5) | 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle(cards, rng) {
  const arr = cards.slice();
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function nextUnfinished(state, fromSeat) {
  for (let offset = 1; offset <= PLAYER_COUNT; offset += 1) {
    const seat = (fromSeat + offset) % PLAYER_COUNT;
    if (state.hands[seat].length > 0) return seat;
  }
  return null;
}

function activeCount(state) {
  return state.hands.filter((hand) => hand.length > 0).length;
}

function isTeammate(state, firstSeat, secondSeat) {
  if (firstSeat === null || secondSeat === null) return false;
  return state.roles[firstSeat] === state.roles[secondSeat];
}

function chooseGroups(state, groups, landlordSeats, rng) {
  const claimed = new Map();
  if (landlordSeats.length === 1) {
    const seat = landlordSeats[0];
    claimed.set(seat, [...groups[0], ...groups[1]]);
    return claimed;
  }

  // 两名普通地主：按座位顺序，各自从剩余组里挑让手牌更整齐的一组。
  const remaining = [0, 1];
  for (const seat of landlordSeats) {
    let bestIndex = -1;
    let bestMoves = Infinity;
    for (const groupIndex of remaining) {
      const candidate = state.hands[seat].concat(groups[groupIndex]);
      const moves = handFeatures(candidate).moves;
      if (moves < bestMoves) {
        bestMoves = moves;
        bestIndex = groupIndex;
      }
    }
    if (bestIndex === -1) bestIndex = remaining[0];
    claimed.set(seat, groups[bestIndex]);
    remaining.splice(remaining.indexOf(bestIndex), 1);
  }
  return claimed;
}

function dealStandard(seed = Date.now(), modeId = 'six3') {
  const mode = getModeConfig(modeId);
  if (mode.playerCount !== PLAYER_COUNT || mode.landlordSlots !== LANDLORD_GROUP_COUNT) {
    throw new Error(`模拟器不支持模式 ${modeId}`);
  }
  const farmerHand = mode.farmerHandCount;
  const landlordGroupSize = mode.landlordGroupSize;
  const landlordCardCount = mode.landlordSlots * landlordGroupSize;
  const rng = makeRng(seed);
  const deck = shuffle(createDeck(mode.deckCount), rng);
  const landlordCards = deck.slice(0, landlordCardCount);
  const rest = deck.slice(landlordCardCount);
  const groups = Array.from({ length: mode.landlordSlots }, (_, index) => sortCards(
    landlordCards.slice(index * landlordGroupSize, (index + 1) * landlordGroupSize),
  ));

  const markerA = Math.floor(rng() * rest.length);
  let markerB = Math.floor(rng() * (rest.length - 1));
  if (markerB >= markerA) markerB += 1;

  const hands = Array.from({ length: PLAYER_COUNT }, (_, seat) => (
    sortCards(rest.slice(seat * farmerHand, (seat + 1) * farmerHand))
  ));
  const markerCounts = Array(PLAYER_COUNT).fill(0);
  markerCounts[Math.floor(markerA / farmerHand)] += 1;
  markerCounts[Math.floor(markerB / farmerHand)] += 1;

  const landlordSeats = markerCounts
    .map((count, seat) => (count > 0 ? seat : -1))
    .filter((seat) => seat >= 0);
  const entitlements = markerCounts.slice();
  const claimed = chooseGroups({ hands }, groups, landlordSeats, rng);
  for (const seat of landlordSeats) {
    hands[seat] = sortCards(hands[seat].concat(claimed.get(seat) || []));
  }

  const roles = Array.from({ length: PLAYER_COUNT }, (_, seat) => (
    landlordSeats.includes(seat) ? 'landlord' : 'farmer'
  ));
  const farmerCount = PLAYER_COUNT - landlordSeats.length;
  const landlordMarkerTotal = landlordSeats.reduce((sum, seat) => sum + entitlements[seat], 0);
  const landlordWinNeed = Math.ceil(landlordMarkerTotal / 2);
  const farmerWinNeed = Math.ceil(farmerCount / 2);

  // 首家：地主到下一地主之间农民数最多者；并列随机。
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

  const state = {
    seed,
    rng,
    modeId: mode.id,
    deckCount: mode.deckCount,
    hands,
    roles,
    landlordSeats,
    farmerSeats: roles.map((role, seat) => (role === 'farmer' ? seat : -1)).filter((seat) => seat >= 0),
    entitlements,
    markerCounts,
    landlordGroups: groups,
    landlordMarkerTotal,
    landlordWinNeed,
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
    scoreState: createRoundScore(BASE_SCORE),
    roundTotal: BASE_SCORE,
    multiplier: 1,
    cardsPlayed: Array(PLAYER_COUNT).fill(0),
    settlement: null,
    deltas: null,
  };
  return state;
}

function observe(state, seat) {
  const playedCounts = {};
  for (const card of state.playedCards) {
    playedCounts[card.rank] = (playedCounts[card.rank] || 0) + 1;
  }
  return {
    seat,
    role: state.roles[seat],
    modeId: state.modeId || 'six3',
    deckCount: state.deckCount || 3,
    hand: state.hands[seat].slice(),
    players: state.hands.map((hand, index) => ({
      seat: index,
      role: state.roles[index],
      count: hand.length,
      finished: state.finished[index],
      entitlement: state.entitlements[index],
      markerCount: state.markerCounts[index],
    })),
    landlordSeats: state.landlordSeats.slice(),
    farmerSeats: state.farmerSeats.slice(),
    landlordWinNeed: state.landlordWinNeed,
    farmerWinNeed: state.farmerWinNeed,
    landlordFinishedMarkers: state.landlordFinishedMarkers,
    farmerFinishedCount: state.farmerFinishedCount,
    currentCombo: state.currentCombo,
    currentCards: state.currentCards.slice(),
    lastPlaySeat: state.lastPlaySeat,
    turnSeat: state.turnSeat,
    passCount: state.passCount,
    playedCards: state.playedCards.slice(),
    playedCounts,
    finishedOrder: state.finishedOrder.slice(),
    roundTotal: state.roundTotal,
    multiplier: state.multiplier,
    cardsPlayed: state.cardsPlayed.slice(),
    settlement: state.settlement,
    deltas: state.deltas,
    legalMoves: legalMoves(state, seat),
  };
}

function legalMoves(state, seat) {
  if (state.winnerCamp || !state.hands[seat].length) return [];
  const moves = generateMoves(state.hands[seat]);
  if (!state.currentCombo) return moves;
  return moves.filter((move) => canBeat(move.combo, state.currentCombo));
}

function finishPlayer(state, seat) {
  state.finished[seat] = true;
  state.finishedOrder.push(seat);

  if (state.roles[seat] === 'landlord') {
    state.landlordFinishedMarkers += state.entitlements[seat] || 0;
  } else {
    state.farmerFinishedCount += 1;
  }

  const landlordWon = state.landlordFinishedMarkers >= state.landlordWinNeed;
  const farmerWon = state.farmerFinishedCount >= state.farmerWinNeed;
  if (landlordWon || farmerWon) {
    const winnerCamp = landlordWon ? 'landlord' : 'farmer';
    state.winnerCamp = winnerCamp;
    state.winnerSeat = seat;
    state.turnSeat = null;
    state.currentCombo = null;
    state.currentCards = [];
    state.lastPlaySeat = null;
    const winnerSeats = [];
    const loserSeats = [];
    for (let index = 0; index < PLAYER_COUNT; index += 1) {
      if (state.roles[index] === winnerCamp) winnerSeats.push(index);
      else loserSeats.push(index);
    }
    const settlement = computeSettlement({
      poolScore: state.scoreState.total,
      seatCount: PLAYER_COUNT,
      winnerSeats,
      loserSeats,
      finishedOrder: state.finishedOrder,
      cardsPlayed: state.cardsPlayed,
      remainingCards: state.hands.map((hand) => hand.length),
    });
    state.settlement = settlement;
    state.deltas = settlement.deltas;
    return;
  }

  state.currentCombo = null;
  state.currentCards = [];
  state.lastPlaySeat = null;
  state.passCount = 0;
  state.turnSeat = nextUnfinished(state, seat);
}

function applyMove(state, seat, move) {
  if (state.winnerCamp) return false;
  if (state.turnSeat !== seat) return false;
  const chosen = new Set(move.cards.map((card) => card.id));
  const before = state.hands[seat].length;
  state.hands[seat] = state.hands[seat].filter((card) => !chosen.has(card.id));
  if (state.hands[seat].length === before) return false;

  state.currentCombo = move.combo;
  state.currentCards = move.cards.slice();
  state.lastPlaySeat = seat;
  state.passCount = 0;
  state.playedCards.push(...move.cards);
  state.history.push({ seat, type: 'play', combo: move.combo, cards: move.cards });
  state.turns += 1;
  state.cardsPlayed[seat] += move.cards.length;
  applyPlayScore(state.scoreState, move.combo);
  state.roundTotal = state.scoreState.total;
  state.multiplier = state.scoreState.multiplier;

  if (state.hands[seat].length === 0) {
    finishPlayer(state, seat);
  } else {
    state.turnSeat = nextUnfinished(state, seat);
  }
  return true;
}

function applyPass(state, seat) {
  if (state.winnerCamp || state.turnSeat !== seat || !state.currentCombo) return false;
  state.passCount += 1;
  state.history.push({ seat, type: 'pass' });
  state.turns += 1;
  const required = Math.max(1, activeCount(state) - 1);
  if (state.passCount >= required) {
    const leader = state.lastPlaySeat;
    state.currentCombo = null;
    state.currentCards = [];
    state.lastPlaySeat = null;
    state.passCount = 0;
    state.turnSeat = leader;
  } else {
    state.turnSeat = nextUnfinished(state, seat);
  }
  return true;
}

function playGame({ seed = Date.now(), modeId = 'six3', policyFor = null, maxTurns = 2000, onDecision = null } = {}) {
  const state = dealStandard(seed, modeId);
  const policies = [];
  for (let seat = 0; seat < PLAYER_COUNT; seat += 1) {
    policies[seat] = policyFor ? policyFor(state, seat) : null;
  }

  while (!state.winnerCamp && state.turns < maxTurns) {
    const seat = state.turnSeat;
    if (seat === null || seat === undefined) break;
    const policy = policies[seat];
    if (!policy) throw new Error(`seat ${seat} has no policy`);
    const observation = observe(state, seat);
    const action = policy.chooseAction(observation, state.rng);
    if (onDecision) onDecision({ state, seat, observation, action });
    if (!action || action.action === 'pass') {
      if (!applyPass(state, seat)) {
        // 领出时不能 pass；保底打一张最小单牌
        const fallback = legalMoves(state, seat)[0];
        if (!fallback) break;
        applyMove(state, seat, fallback);
      }
    } else if (action.action === 'play') {
      if (!applyMove(state, seat, action.move)) {
        const fallback = legalMoves(state, seat)[0];
        if (!fallback) break;
        applyMove(state, seat, fallback);
      }
    } else {
      throw new Error(`unknown action ${action.action}`);
    }
  }

  return {
    winnerCamp: state.winnerCamp,
    winnerSeat: state.winnerSeat,
    turns: state.turns,
    state,
  };
}

module.exports = {
  PLAYER_COUNT,
  FARMER_HAND,
  LANDLORD_GROUP_SIZE,
  LANDLORD_GROUP_COUNT,
  makeRng,
  shuffle,
  dealStandard,
  observe,
  legalMoves,
  isTeammate,
  applyMove,
  applyPass,
  playGame,
};
