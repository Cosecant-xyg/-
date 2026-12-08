'use strict';

const { createDeck } = require('../server.js');
const { observe, applyMove, applyPass, makeRng } = require('./simulator.js');
const { BASE_SCORE } = require('../game/scoring.js');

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

  const pool = unseen.slice();
  for (let index = pool.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(rng() * (index + 1));
    const tmp = pool[index];
    pool[index] = pool[swap];
    pool[swap] = tmp;
  }

  const hands = observation.players.map(() => []);
  hands[observation.seat] = observation.hand.slice();
  let offset = 0;
  for (const player of others) {
    hands[player.seat] = pool.slice(offset, offset + player.count);
    offset += player.count;
  }

  return {
    hands,
    modeId: observation.modeId || 'six3',
    roles: observation.players.map((player) => player.role),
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
    scoreState: {
      base: BASE_SCORE,
      total: observation.roundTotal || BASE_SCORE,
      multiplier: observation.multiplier || 1,
      events: [],
    },
    roundTotal: observation.roundTotal || BASE_SCORE,
    multiplier: observation.multiplier || 1,
    cardsPlayed: (observation.cardsPlayed || []).slice(),
    settlement: null,
    deltas: null,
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
    scoreState: { ...world.scoreState, events: [] },
    cardsPlayed: world.cardsPlayed.slice(),
    rng: makeRng(world.rngSeed),
  };
}

function rollout(world, policy, mySeat, objective = 'win') {
  while (!world.winnerCamp && world.turns < MAX_ROLLOUT_TURNS) {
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
  if (!world.winnerCamp) return 0;
  if (objective === 'score' && world.deltas) {
    return (world.deltas[mySeat] || 0) / 100;
  }
  return world.roles[mySeat] === world.winnerCamp ? 1 : -1;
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
  objective = 'win',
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

  const mySeat = observation.seat;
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
      total += rollout(copy, rolloutPolicy, mySeat, objective);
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
      total += rollout(copy, rolloutPolicy, mySeat, objective);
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
  objective = 'win',
}) {
  const evaluated = evaluateCandidates({
    observation,
    candidates,
    passAllowed,
    rolloutPolicy,
    worlds,
    objective,
  });
  if (!evaluated) return null;

  let best = null;
  let bestValue = -Infinity;
  for (let order = 0; order < evaluated.results.length; order += 1) {
    const item = evaluated.results[order];
    const value = item.value + (evaluated.results.length - order) * 0.001;
    if (value > bestValue) {
      bestValue = value;
      best = { action: 'play', move: item.move };
    }
  }

  if (evaluated.passValue !== null && evaluated.passValue > bestValue) {
    bestValue = evaluated.passValue;
    best = { action: 'pass' };
  }

  return best;
}

module.exports = {
  chooseEndgameAction,
  evaluateCandidates,
  unseenCards,
  buildWorld,
};
