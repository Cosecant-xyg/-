'use strict';

const fs = require('fs');
const path = require('path');
const { generateMoves } = require('./movegen.js');
const { canBeatCurrent } = require('../server.js');
const { makePolicy } = require('./policy.js');
const { handFeatures } = require('./evaluate.js');
const { loadModel } = require('./universal-model.js');
const { chooseUniversalAction } = require('./universal-policy.js');

const policies = new Map();
let universalModel = null;
let universalLoaded = false;

function loadWeights(modeId = null) {
  try {
    const raw = fs.readFileSync(path.join(__dirname, 'weights.json'), 'utf8');
    const data = JSON.parse(raw);
    const base = data.weights || data;
    const overrides = modeId && data.modeWeights && data.modeWeights[modeId];
    if (!overrides) return base;
    return {
      landlord: { ...base.landlord, ...(overrides.landlord || {}) },
      farmer: { ...base.farmer, ...(overrides.farmer || {}) },
    };
  } catch (error) {
    return {};
  }
}

function loadValueModel() {
  try {
    const raw = fs.readFileSync(path.join(__dirname, 'value-model.json'), 'utf8');
    const data = JSON.parse(raw);
    return data.models || data.model || data;
  } catch (error) {
    return null;
  }
}

function loadEndgameValueModel(modeId = 'six3') {
  const file = modeId === 'six3'
    ? 'value-endgame-six.json'
    : (modeId === 'twelve6' ? 'value-endgame-twelve.json' : 'value-endgame.json');
  try {
    const raw = fs.readFileSync(path.join(__dirname, file), 'utf8');
    const data = JSON.parse(raw);
    return data.models || null;
  } catch (error) {
    return null;
  }
}

function getPolicy(modeId = 'six3') {
  if (policies.has(modeId)) return policies.get(modeId);
  const next = makePolicy(loadWeights(modeId), loadValueModel(), {
    endgameValueModel: loadEndgameValueModel(modeId),
  });
  policies.set(modeId, next);
  return next;
}

function getUniversalModel() {
  if (!universalLoaded) {
    universalLoaded = true;
    universalModel = loadModel();
  }
  return universalModel;
}

function universalEnabled() {
  return process.env.AI_POLICY === 'universal' || process.env.AI_UNIVERSAL === '1';
}

function useUniversalFor(observation) {
  if (!universalEnabled()) return false;
  if (process.env.AI_UNIVERSAL_ALL === '1') return true;
  // 首轮动作级模型只在 12 人地主侧达到 +5pp；其余模式/农民继续用启发式，
  // 避免把尚未验证的通用模型直接推到线上。
  return observation.modeId === 'twelve6' && observation.role === 'landlord';
}

function buildObservation(room, seat) {
  const hand = room.hands[seat] || [];
  const roles = room.seats.map((_, index) => (
    room.landlordSeats.includes(index) ? 'landlord' : 'farmer'
  ));
  const legalMoves = generateMoves(hand).filter((move) => canBeatCurrent(room, move.combo));
  const playedCounts = {};
  for (const card of room.playedCards) {
    playedCounts[card.rank] = (playedCounts[card.rank] || 0) + 1;
  }
  return {
    seat,
    role: roles[seat],
    modeId: room.modeId || room.mode?.id || 'six3',
    playerCount: room.seats.length,
    deckCount: room.mode?.deckCount || 3,
    farmerHandCount: room.mode?.farmerHandCount || 26,
    landlordGroupSize: room.mode?.landlordGroupSize || 3,
    landlordGroupCount: room.landlordGroups?.length || room.mode?.landlordSlots || 2,
    landlordGroupCards: room.roundMode && room.roundMode.landlordCardsVisible === false
      ? []
      : (room.landlordGroups || []).flatMap((group) => group.cards || []),
    hand: hand.map((card) => ({
      id: card.id,
      rank: card.rank,
      suit: card.suit,
      label: card.label,
      display: card.display,
    })),
    players: room.seats.map((_, index) => ({
      seat: index,
      role: roles[index],
      count: room.hands[index] ? room.hands[index].length : 0,
      finished: room.finishedSeats.includes(index),
      entitlement: room.landlordEntitlements[index] || 0,
      markerCount: room.markerCounts[index] || 0,
    })),
    landlordSeats: room.landlordSeats.slice(),
    farmerSeats: roles.map((role, index) => (role === 'farmer' ? index : -1)).filter((index) => index >= 0),
    landlordWinNeed: room.landlordWinNeed,
    farmerWinNeed: room.farmerWinNeed,
    landlordFinishedMarkers: room.landlordFinishedMarkers,
    farmerFinishedCount: room.farmerFinishedCount,
    currentCombo: room.currentCombo,
    currentCards: room.currentCards.slice(),
    lastPlaySeat: room.lastPlaySeat,
    turnSeat: room.turnSeat,
    passCount: room.passCount,
    playedCards: room.playedCards.slice(),
    playedCounts,
    finishedOrder: room.finishedOrder.slice(),
    legalMoves,
  };
}

function chooseBotAction(room, seat) {
  const observation = buildObservation(room, seat);
  if (!observation.legalMoves.length) {
    return room.currentCombo ? { action: 'pass' } : null;
  }
  const fallback = getPolicy(observation.modeId);
  if (useUniversalFor(observation)) {
    const fallbackAction = fallback.chooseAction(observation, Math.random);
    const universalAction = chooseUniversalAction(
      observation,
      observation.legalMoves,
      getUniversalModel(),
      {
        heuristicPolicy: fallback,
        heuristicAction: fallbackAction,
        heuristicWeight: 1.0,
        heuristicWeights: observation.modeId === 'twelve6'
          ? { landlord: 1.0, farmer: 5.0 }
          : { landlord: 1.0, farmer: 2.0 },
      },
    );
    if (universalAction) return universalAction;
    return fallbackAction;
  }
  const action = fallback.chooseAction(observation, Math.random);
  if (action.action === 'play' && action.move) {
    return action;
  }
  if (!room.currentCombo) {
    return { action: 'play', move: observation.legalMoves[0] };
  }
  return { action: 'pass' };
}

function chooseBotGroup(room, seat) {
  const groups = room.landlordGroups.filter((group) => group.claimedBy === null);
  if (!groups.length) return null;
  // 测试模式关闭“地主牌可见”时，AI 也不能偷看，随机选一组。
  if (room.roundMode && room.roundMode.landlordCardsVisible === false) {
    return groups[Math.floor(Math.random() * groups.length)];
  }
  let best = groups[0];
  let bestMoves = Infinity;
  for (const group of groups) {
    const candidate = room.hands[seat].concat(group.cards);
    const moves = handFeatures(candidate).moves;
    if (moves < bestMoves) {
      bestMoves = moves;
      best = group;
    }
  }
  return best;
}

module.exports = {
  buildObservation,
  chooseBotAction,
  chooseBotGroup,
  getPolicy,
  getUniversalModel,
  loadWeights,
  loadValueModel,
  loadEndgameValueModel,
};
