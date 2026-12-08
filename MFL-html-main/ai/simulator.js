'use strict';

const { createDeck, canBeat, sortCards, getModeConfig } = require('../server.js');
const { generateMoves } = require('./movegen.js');
const { handFeatures } = require('./evaluate.js');

// 兼容旧调用方：训练/测试仍可按 6 人标准局的常量取用。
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
  for (let offset = 1; offset <= state.playerCount; offset += 1) {
    const seat = (fromSeat + offset) % state.playerCount;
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

function groupSizesFor(mode) {
  if (Array.isArray(mode.landlordGroupSizes) && mode.landlordGroupSizes.length) {
    return mode.landlordGroupSizes.slice();
  }
  return Array(mode.landlordSlots).fill(mode.landlordGroupSize);
}

// 每个地主按自己的手牌，从剩余组里挑让手牌最整齐的组合。
// 兼容 1 人独龙、2 人各 1 组、4 人各 1 组，以及未来一人多组的情况。
function chooseGroups(state, groups, landlordSeats, entitlements, visible = true) {
  const claimed = new Map();
  const remaining = groups.map((_, index) => index);
  for (const seat of landlordSeats) {
    const picks = Math.max(0, entitlements[seat] || 0);
    const chosen = [];
    for (let pick = 0; pick < picks && remaining.length; pick += 1) {
      let bestIndex = -1;
      let bestMoves = Infinity;
      // 隐藏地主牌时不能按牌面优化，模拟里按剩余顺序随机拿。
      if (visible) {
        for (const groupIndex of remaining) {
          const candidate = state.hands[seat].concat(chosen, groups[groupIndex]);
          const moves = handFeatures(candidate).moves;
          if (moves < bestMoves) {
            bestMoves = moves;
            bestIndex = groupIndex;
          }
        }
      }
      if (bestIndex === -1) bestIndex = remaining[0];
      chosen.push(...groups[bestIndex]);
      remaining.splice(remaining.indexOf(bestIndex), 1);
    }
    claimed.set(seat, chosen);
  }
  return claimed;
}

/**
 * 通用发牌：从 GAME_MODES 读取人数、副数、地主名额、农民手牌、地主组大小。
 * 保留现有 6 人标准局的动态胜利和首家规则；7~11 人的不等组可通过
 * mode.landlordGroupSizes 数组逐步接入。
 */
function dealMode(seed = Date.now(), modeId = 'six3') {
  const mode = getModeConfig(modeId);
  const playerCount = mode.playerCount;
  const farmerHandCount = mode.farmerHandCount;
  const groupSizes = groupSizesFor(mode);
  const groupCount = groupSizes.length;
  const markerCount = mode.landlordSlots;
  const rng = makeRng(seed);

  const deck = shuffle(createDeck(mode.deckCount), rng);
  const landlordCardCount = groupSizes.reduce((sum, size) => sum + size, 0);
  const landlordCards = deck.slice(0, landlordCardCount);
  const rest = deck.slice(landlordCardCount);
  const groups = [];
  let groupOffset = 0;
  for (const size of groupSizes) {
    groups.push(sortCards(landlordCards.slice(groupOffset, groupOffset + size)));
    groupOffset += size;
  }

  // 标记牌从剩余牌中随机落点；落点则决定它属于哪名玩家的手牌。
  const markerPositions = new Set();
  while (markerPositions.size < markerCount) {
    markerPositions.add(Math.floor(rng() * rest.length));
  }
  const markerCounts = Array(playerCount).fill(0);
  for (const position of markerPositions) {
    markerCounts[Math.floor(position / farmerHandCount)] += 1;
  }

  const hands = Array.from({ length: playerCount }, (_, seat) => (
    sortCards(rest.slice(seat * farmerHandCount, (seat + 1) * farmerHandCount))
  ));
  const landlordSeats = markerCounts
    .map((count, seat) => (count > 0 ? seat : -1))
    .filter((seat) => seat >= 0);
  const entitlements = markerCounts.slice();
  const claimed = chooseGroups(
    { hands }, groups, landlordSeats, entitlements, mode.landlordCardsVisible !== false,
  );
  for (const seat of landlordSeats) {
    hands[seat] = sortCards(hands[seat].concat(claimed.get(seat) || []));
  }

  const roles = Array.from({ length: playerCount }, (_, seat) => (
    landlordSeats.includes(seat) ? 'landlord' : 'farmer'
  ));
  const farmerCount = playerCount - landlordSeats.length;
  const landlordMarkerTotal = landlordSeats.reduce((sum, seat) => sum + entitlements[seat], 0);
  const landlordWinNeed = Number.isFinite(mode.landlordWinNeed)
    ? mode.landlordWinNeed
    : Math.ceil(landlordMarkerTotal / 2);
  let farmerWinNeed;
  if (Number.isFinite(mode.farmerWinNeed)) {
    farmerWinNeed = mode.farmerWinNeed;
  } else if (Number.isFinite(mode.farmerWinNormal) || Number.isFinite(mode.farmerWinDragon)) {
    const dragon = farmerCount >= mode.playerCount - 1;
    farmerWinNeed = dragon ? mode.farmerWinDragon : mode.farmerWinNormal;
  } else {
    farmerWinNeed = Math.ceil(farmerCount / 2);
  }

  // 首家：地主到下一地主之间农民数最多者；并列随机。
  const gaps = landlordSeats.map((fromSeat) => {
    let farmersPassed = 0;
    for (let offset = 1; offset <= playerCount; offset += 1) {
      const seat = (fromSeat + offset) % playerCount;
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
    modeId: mode.id,
    playerCount,
    deckCount: mode.deckCount,
    farmerHandCount,
    landlordGroupSize: groupSizes[0],
    landlordGroupSizes: groupSizes,
    landlordGroupCount: groupCount,
    landlordCardsVisible: mode.landlordCardsVisible !== false,
    hands,
    initialHandSizes: hands.map((hand) => hand.length),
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
    finished: Array(playerCount).fill(false),
    finishedOrder: [],
    currentCombo: null,
    currentCards: [],
    lastPlaySeat: null,
    turnSeat: firstSeat,
    passCount: 0,
    playedCards: [],
    cardsPlayed: Array(playerCount).fill(0),
    history: [],
    turns: 0,
    winnerCamp: null,
    winnerSeat: null,
  };
}

function dealStandard(seed = Date.now(), modeId = 'six3') {
  return dealMode(seed, modeId);
}

function observe(state, seat) {
  const playedCounts = {};
  for (const card of state.playedCards) {
    playedCounts[card.rank] = (playedCounts[card.rank] || 0) + 1;
  }
  return {
    seat,
    role: state.roles[seat],
    modeId: state.modeId,
    playerCount: state.playerCount,
    deckCount: state.deckCount || 3,
    farmerHandCount: state.farmerHandCount,
    landlordGroupSize: state.landlordGroupSize,
    landlordGroupCount: state.landlordGroupCount,
    landlordCardsVisible: state.landlordCardsVisible,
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
    state.winnerCamp = landlordWon ? 'landlord' : 'farmer';
    state.winnerSeat = seat;
    state.turnSeat = null;
    state.currentCombo = null;
    state.currentCards = [];
    state.lastPlaySeat = null;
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
  if (!state.cardsPlayed) state.cardsPlayed = Array(state.playerCount).fill(0);
  state.cardsPlayed[seat] += move.cards.length;
  state.history.push({ seat, type: 'play', combo: move.combo, cards: move.cards });
  state.turns += 1;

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

function playGame({
  seed = Date.now(), modeId = 'six3', policyFor = null, maxTurns = 4000, onDecision = null,
} = {}) {
  const state = dealMode(seed, modeId);
  const policies = [];
  for (let seat = 0; seat < state.playerCount; seat += 1) {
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
    modeId: state.modeId,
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
  dealMode,
  dealStandard,
  observe,
  legalMoves,
  isTeammate,
  applyMove,
  applyPass,
  playGame,
};
