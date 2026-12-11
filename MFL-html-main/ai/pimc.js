'use strict';

const { createDeck } = require('../server.js');
const { observe, applyMove, applyPass, makeRng } = require('./simulator.js');
const { extractStateFeatures, predictState } = require('./state-value.js');

const MAX_ROLLOUT_TURNS = 400;

function hashObservation(observation) {
  let hash = 2166136261;
  const text = [
    observation.hand.map((card) => card.id).sort().join(','),
    observation.playedCards.map((card) => card.id).join(','),
    observation.turnSeat,
    observation.players.map((player) => player.count).join(','),
  ].join('|');
  for (let index = 0; index < text.length; index += 1) {
    hash = Math.imul(hash ^ text.charCodeAt(index), 16777619);
  }
  return hash >>> 0;
}

function unseenCards(observation) {
  const seen = new Set();
  for (const card of observation.hand) seen.add(card.id);
  for (const card of observation.playedCards) seen.add(card.id);
  const deck = createDeck(observation.deckCount || 3);
  return deck.filter((card) => !seen.has(card.id));
}

function buildWorld(observation, unseen, seed) {
  const rng = makeRng(seed);
  const others = observation.players.filter(
    (player) => player.seat !== observation.seat && !player.finished && player.count > 0,
  );
  const total = others.reduce((sum, player) => sum + player.count, 0);
  if (total !== unseen.length) return null;

  const shuffle = (items) => {
    const copy = items.slice();
    for (let index = copy.length - 1; index > 0; index -= 1) {
      const swap = Math.floor(rng() * (index + 1));
      const tmp = copy[index];
      copy[index] = copy[swap];
      copy[swap] = tmp;
    }
    return copy;
  };

  // 地主牌组是公开信息：未打出的组牌只能在地主手里，不能采样给农民。
  const visibleGroups = observation.landlordCardsVisible === false
    ? []
    : (observation.landlordGroupCards || []);
  const knownIds = new Set(visibleGroups.map((card) => card.id));
  const knownPool = shuffle(unseen.filter((card) => knownIds.has(card.id)));
  const otherPool = shuffle(unseen.filter((card) => !knownIds.has(card.id)));
  const landlordOthers = others.filter((player) => player.role === 'landlord');
  const landlordCapacity = landlordOthers.reduce((sum, player) => sum + player.count, 0);
  if (knownPool.length > landlordCapacity) return null;

  const hands = observation.players.map(() => []);
  hands[observation.seat] = observation.hand.slice();
  const remaining = new Map(others.map((player) => [player.seat, player.count]));

  // 组牌先在仍存活的地主之间随机分配（具体哪名地主拿哪组不是公开信息）。
  for (const player of shuffle(landlordOthers)) {
    if (!knownPool.length) break;
    const take = Math.min(remaining.get(player.seat), knownPool.length);
    hands[player.seat] = knownPool.splice(0, take);
    remaining.set(player.seat, remaining.get(player.seat) - take);
  }

  let offset = 0;
  for (const player of others) {
    const need = remaining.get(player.seat);
    if (need <= 0) continue;
    hands[player.seat] = hands[player.seat].concat(otherPool.slice(offset, offset + need));
    offset += need;
  }
  if (offset !== otherPool.length) return null;

  return {
    hands,
    roles: observation.players.map((player) => player.role),
    modeId: observation.modeId,
    playerCount: observation.playerCount,
    deckCount: observation.deckCount,
    farmerHandCount: observation.farmerHandCount,
    landlordGroupSize: observation.landlordGroupSize,
    landlordGroupCount: observation.landlordGroupCount,
    landlordCardsVisible: observation.landlordCardsVisible,
    landlordSeats: observation.landlordSeats.slice(),
    farmerSeats: observation.farmerSeats.slice(),
    entitlements: observation.players.map((player) => player.entitlement),
    markerCounts: observation.players.map((player) => player.markerCount),
    landlordWinNeed: observation.landlordWinNeed,
    farmerWinNeed: observation.farmerWinNeed,
    landlordFinishedMarkers: observation.landlordFinishedMarkers,
    farmerFinishedCount: observation.farmerFinishedCount,
    finished: observation.players.map((player) => player.finished),
    finishedOrder: observation.finishedOrder.slice(),
    currentCombo: observation.currentCombo,
    currentCards: observation.currentCards.slice(),
    lastPlaySeat: observation.lastPlaySeat,
    turnSeat: observation.turnSeat,
    passCount: observation.passCount,
    playedCards: observation.playedCards.slice(),
    history: [],
    turns: 0,
    winnerCamp: null,
    winnerSeat: null,
    rngSeed: seed,
    rng,
  };
}

function cloneWorld(world) {
  return {
    ...world,
    hands: world.hands.map((hand) => hand.slice()),
    finished: world.finished.slice(),
    finishedOrder: world.finishedOrder.slice(),
    currentCards: world.currentCards.slice(),
    playedCards: world.playedCards.slice(),
    history: [],
    rng: makeRng(world.rngSeed),
  };
}

function totalRemaining(world) {
  let total = 0;
  for (const hand of world.hands) total += hand.length;
  return total;
}

// 叶节点只需要公开信息 + 自己手牌，不调用 observe（省掉 legalMoves 生成）。
function leafObservation(world, seat) {
  const playedCounts = {};
  for (const card of world.playedCards) {
    playedCounts[card.rank] = (playedCounts[card.rank] || 0) + 1;
  }
  return {
    seat,
    role: world.roles[seat],
    modeId: world.modeId,
    playerCount: world.playerCount,
    deckCount: world.deckCount,
    hand: world.hands[seat].slice(),
    players: world.hands.map((hand, index) => ({
      seat: index,
      role: world.roles[index],
      count: hand.length,
      finished: world.finished[index],
      entitlement: world.entitlements[index],
      markerCount: world.markerCounts[index],
    })),
    landlordWinNeed: world.landlordWinNeed,
    farmerWinNeed: world.farmerWinNeed,
    landlordFinishedMarkers: world.landlordFinishedMarkers,
    farmerFinishedCount: world.farmerFinishedCount,
    currentCombo: world.currentCombo,
    currentCards: world.currentCards.slice(),
    lastPlaySeat: world.lastPlaySeat,
    turnSeat: world.turnSeat,
    passCount: world.passCount,
    playedCards: world.playedCards.slice(),
    playedCounts,
    finishedOrder: world.finishedOrder.slice(),
  };
}

function leafScore(world, seat, model) {
  const observation = leafObservation(world, seat);
  const probability = predictState(model, extractStateFeatures(observation));
  return probability * 2 - 1;
}

function rollout(world, policy, myRole, options = {}) {
  const startTurns = world.turns;
  const maxTurns = options.leafValue ? (options.leafMaxTurns || 20) : MAX_ROLLOUT_TURNS;
  const leafTotalCards = options.leafValue ? (options.leafTotalCards || 24) : 0;
  while (!world.winnerCamp && world.turns < MAX_ROLLOUT_TURNS) {
    if (options.leafValue && (world.turns - startTurns >= maxTurns
      || (leafTotalCards && totalRemaining(world) <= leafTotalCards))) {
      return leafScore(world, options.mySeat, options.leafValue);
    }
    const seat = world.turnSeat;
    if (seat === null || seat === undefined) break;
    const observation = observe(world, seat);
    const action = policy.chooseAction(observation, world.rng);
    if (action.action === 'pass') {
      if (!applyPass(world, seat)) {
        if (!observation.legalMoves.length) break;
        applyMove(world, seat, observation.legalMoves[0]);
      }
    } else if (action.action === 'play') {
      if (!applyMove(world, seat, action.move)) {
        if (!observation.legalMoves.length) break;
        applyMove(world, seat, observation.legalMoves[0]);
      }
    } else {
      break;
    }
  }
  if (!world.winnerCamp) {
    if (options.leafValue) return leafScore(world, options.mySeat, options.leafValue);
    return 0;
  }
  return world.winnerCamp === myRole ? 1 : -1;
}

/**
 * 评估一组候选动作的平均 rollout 收益（-1~1）。
 * 返回 null 表示信息不足/无法采样。
 */
function evaluateCandidates({
  observation,
  candidates,
  passAllowed = false,
  rolloutPolicy,
  worlds = 6,
  seed = null,
  leafValue = null,
  leafMaxTurns = 20,
  leafTotalCards = 24,
}) {
  if (!candidates.length) return null;
  const unseen = unseenCards(observation);
  const baseSeed = seed === null ? hashObservation(observation) : seed >>> 0;
  const sampled = [];
  for (let index = 0; index < worlds; index += 1) {
    const world = buildWorld(observation, unseen, (baseSeed + index * 7919) >>> 0);
    if (!world) return null;
    sampled.push(world);
  }

  const myRole = observation.role;
  const rolloutOptions = {
    leafValue,
    leafMaxTurns,
    leafTotalCards,
    mySeat: observation.seat,
  };
  const results = [];
  for (let order = 0; order < candidates.length; order += 1) {
    const move = candidates[order];
    let total = 0;
    for (const world of sampled) {
      const copy = cloneWorld(world);
      if (!applyMove(copy, observation.seat, move)) {
        total -= 2;
        continue;
      }
      total += rollout(copy, rolloutPolicy, myRole, rolloutOptions);
    }
    results.push({ move, value: total / sampled.length });
  }

  let passValue = null;
  if (passAllowed) {
    let total = 0;
    for (const world of sampled) {
      const copy = cloneWorld(world);
      if (!applyPass(copy, observation.seat)) {
        total -= 2;
        continue;
      }
      total += rollout(copy, rolloutPolicy, myRole, rolloutOptions);
    }
    passValue = total / sampled.length;
  }

  return { results, passValue };
}

/**
 * 终局 PIMC：按公开信息采样对手手牌，对候选动作做启发式 rollout，取平均收益最高者。
 * 返回 null 表示信息不足/无法采样，交由启发式策略决策。
 */
function chooseEndgameAction({
  observation,
  candidates,
  passAllowed,
  rolloutPolicy,
  worlds = 6,
  referenceMove = null,
  minGain = 0,
  leafValue = null,
  leafMaxTurns = 20,
  leafTotalCards = 24,
}) {
  const evaluated = evaluateCandidates({
    observation,
    candidates,
    passAllowed,
    rolloutPolicy,
    worlds,
    leafValue,
    leafMaxTurns,
    leafTotalCards,
  });
  if (!evaluated) return null;

  let best = null;
  let bestValue = -Infinity;
  let referenceValue = null;
  for (let order = 0; order < evaluated.results.length; order += 1) {
    const item = evaluated.results[order];
    const value = item.value + (evaluated.results.length - order) * 0.001;
    if (referenceMove && item.move === referenceMove) referenceValue = value;
    if (value > bestValue) {
      bestValue = value;
      best = { action: 'play', move: item.move };
    }
  }

  if (evaluated.passValue !== null && evaluated.passValue > bestValue) {
    bestValue = evaluated.passValue;
    best = { action: 'pass' };
  }
  if (minGain > 0 && referenceValue !== null && bestValue - referenceValue < minGain) {
    return null;
  }

  return best;
}

module.exports = {
  chooseEndgameAction,
  evaluateCandidates,
  unseenCards,
  buildWorld,
};
