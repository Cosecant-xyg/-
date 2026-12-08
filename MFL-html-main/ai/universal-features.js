'use strict';

const { handFeatures } = require('./evaluate.js');

// 与人数无关的通用特征：模式描述 + 自己/队伍聚合 + 对手聚合 + 公开牌。
// 12 人局不把 11 个对手塞进固定槽位，避免 6 人模型只看到 6 个座位。
const STATE_NAMES = [
  'playerCount', 'deckCount', 'markerSlots', 'farmerHand', 'groupCount', 'groupSize',
  'landlordWinNeed', 'farmerWinNeed', 'markerTotal', 'landlordCardsVisible',
  'selfRole', 'selfEntitlement', 'selfHandRatio', 'selfMoves', 'selfBombs',
  'selfSingles', 'selfPairs', 'selfTriples', 'selfHighCards', 'selfJokers',
  'teamCount', 'teamMin', 'teamAvg', 'teamFinished', 'teamMarkerProgress',
  'teamCardsProgress', 'oppCount', 'oppMin', 'oppAvg', 'oppLow1', 'oppLow2',
  'oppMarkers', 'oppFinished', 'nextCount', 'prevCount', 'lastIsOpp',
  'nextIsTeammate', 'prevIsTeammate', 'lastIsTeammate', 'teamLow2', 'oppLow2',
  'passRatio', 'activeRatio', 'unknownTotal', 'unknownBombPotential', 'isControl',
  'unknownHigherRatio', 'landlordFinishedRatio', 'farmerFinishedRatio',
  'unknownJokers', 'unknownTwos',
];

const ACTION_NAMES = [
  'aSingle', 'aPair', 'aTriple', 'aStraight', 'aPlane', 'aBomb', 'aAttachment',
  'aCardCount', 'aMainRank', 'aBombStrength', 'aAttachSingle', 'aAttachPair',
  'aFinish', 'aAfterMoves', 'aBreakBomb', 'aLead', 'aPass', 'aOutcomePrior',
  'aTeammateLast', 'aTeammateLead', 'aPassToTeammate', 'aNextTeammate',
];

function ratio(value, total) {
  return total > 0 ? value / total : 0;
}

function median(values) {
  if (!values.length) return 0;
  const sorted = values.slice().sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function totalByRank(deckCount) {
  return Array.from({ length: 18 }, (_, rank) => (
    rank >= 16 ? deckCount : deckCount * 4
  ));
}

function stateContext(observation) {
  const players = observation.players || [];
  const seat = observation.seat;
  const hand = observation.hand || [];
  const modePlayerCount = Math.max(1, observation.playerCount || players.length || 6);
  const deckCount = Math.max(1, observation.deckCount || 3);
  const ent = (players[seat] && players[seat].entitlement) || 0;
  const farmerHand = observation.farmerHandCount || 26;
  const groupSize = observation.landlordGroupSize || 3;
  const maxHand = Math.max(1, farmerHand + groupSize * Math.max(1, ent));
  const features = handFeatures(hand);
  const role = observation.role || ((observation.landlordSeats || []).includes(seat) ? 'landlord' : 'farmer');
  const teammates = players.filter((player) => player.role === role && !player.finished);
  const opponents = players.filter((player) => player.role !== role && !player.finished);
  const teamCounts = teammates.map((player) => player.count);
  const oppCounts = opponents.map((player) => player.count);
  const teamTotal = teamCounts.reduce((sum, count) => sum + count, 0);
  const oppTotal = oppCounts.reduce((sum, count) => sum + count, 0);
  const playedCounts = observation.playedCounts || {};
  const totals = totalByRank(deckCount);
  const ownCounts = {};
  for (const card of hand) ownCounts[card.rank] = (ownCounts[card.rank] || 0) + 1;
  const unknown = new Array(18).fill(0);
  let unknownTotal = 0;
  for (let rank = 3; rank <= 17; rank += 1) {
    unknown[rank] = Math.max(0, totals[rank] - (ownCounts[rank] || 0) - (playedCounts[rank] || 0));
    unknownTotal += unknown[rank];
  }
  let bombPotential = 0;
  for (let rank = 3; rank <= 15; rank += 1) if (unknown[rank] >= 4) bombPotential += 1;
  if (unknown[16] + unknown[17] >= 2) bombPotential += 1;
  const active = players.filter((player) => !player.finished && player.count > 0);
  const lastPlay = observation.lastPlaySeat;
  const lastPlayer = lastPlay === null || lastPlay === undefined ? null : players[lastPlay];
  const findRelative = (step) => {
    for (let offset = 1; offset <= players.length; offset += 1) {
      const index = (seat + step * offset + players.length) % players.length;
      const player = players[index];
      if (player && !player.finished && player.count > 0) return player;
    }
    return null;
  };
  const nextPlayer = findRelative(1);
  const prevPlayer = findRelative(-1);
  return {
    observation, players, seat, hand, modePlayerCount, deckCount, ent, farmerHand, groupSize,
    maxHand, features, role, teammates, opponents, teamCounts, oppCounts, teamTotal, oppTotal,
    unknown, unknownTotal, bombPotential, active, lastPlayer, nextPlayer, prevPlayer,
  };
}

function extractStateFeatures(observation) {
  const context = stateContext(observation);
  const {
    players, seat, hand, modePlayerCount, deckCount, ent, farmerHand, groupSize,
    maxHand, features, role, teammates, opponents, teamCounts, oppCounts,
    teamTotal, oppTotal, unknown, unknownTotal, bombPotential, active, lastPlayer,
    nextPlayer, prevPlayer,
  } = context;
  const landlordSeats = observation.landlordSeats || [];
  const markerTotal = players.reduce((sum, player) => sum + (player.entitlement || 0), 0);
  const teamFinished = teammates.filter((player) => player.finished).length;
  const oppFinished = opponents.filter((player) => player.finished).length;
  const nextSeat = nextPlayer ? nextPlayer.seat : null;
  const nextCount = nextPlayer ? nextPlayer.count : 0;
  const prevCount = prevPlayer ? prevPlayer.count : 0;
  const lastIsTeammate = lastPlayer && lastPlayer.role === role ? 1 : 0;
  const nextIsTeammate = nextPlayer && nextPlayer.role === role ? 1 : 0;
  const prevIsTeammate = prevPlayer && prevPlayer.role === role ? 1 : 0;
  const teamLow2 = teammates.filter((player) => player.count <= 2).length;
  const oppLow2 = opponents.filter((player) => player.count <= 2).length;
  const unknownHigher = unknown.slice((observation.currentCombo && observation.currentCombo.mainRank || 0) + 1)
    .reduce((sum, count) => sum + count, 0);
  const teamProgress = role === 'landlord'
    ? ratio(observation.landlordFinishedMarkers || 0, observation.landlordWinNeed || 1)
    : ratio(observation.farmerFinishedCount || 0, observation.farmerWinNeed || 1);
  const values = [
    ratio(modePlayerCount, 12), ratio(deckCount, 6), ratio(landlordSeats.length, 4),
    ratio(farmerHand, 26), ratio(landlordSeats.length, 4), ratio(groupSize, 6),
    ratio(observation.landlordWinNeed || 1, 2), ratio(observation.farmerWinNeed || 1, 4),
    ratio(markerTotal, 4), observation.landlordCardsVisible === false ? 0 : 1,
    role === 'landlord' ? 1 : 0, ratio(ent, 4), ratio(hand.length, maxHand),
    ratio(features.moves, 12), ratio(features.bombs, 4), ratio(features.singles, 26),
    ratio(features.pairs, 13), ratio(features.triples, 8), ratio(features.highCards, 12),
    ratio(features.jokers, 6),
    ratio(teammates.length, modePlayerCount), ratio(teamCounts.length ? Math.min(...teamCounts) : 0, maxHand),
    ratio(teamCounts.length ? teamTotal / teamCounts.length : 0, maxHand),
    ratio(teamFinished, teammates.length + teamFinished),
    teamProgress,
    ratio(teamTotal, maxHand * Math.max(1, teammates.length)),
    ratio(opponents.length, modePlayerCount), ratio(oppCounts.length ? Math.min(...oppCounts) : 0, maxHand),
    ratio(oppCounts.length ? oppTotal / oppCounts.length : 0, maxHand),
    ratio(oppCounts.filter((count) => count === 1).length, modePlayerCount),
    ratio(oppCounts.filter((count) => count === 2).length, modePlayerCount),
    ratio(opponents.reduce((sum, player) => sum + (player.markerCount || 0), 0), 4),
    ratio(oppFinished, opponents.length + oppFinished), ratio(nextCount, maxHand),
    ratio(prevCount, maxHand), lastPlayer && lastPlayer.role !== role ? 1 : 0,
    nextIsTeammate, prevIsTeammate, lastIsTeammate,
    ratio(teamLow2, modePlayerCount), ratio(oppLow2, modePlayerCount),
    ratio(observation.passCount || 0, modePlayerCount),
    ratio(active.length, modePlayerCount), ratio(unknownTotal, 54 * deckCount),
    ratio(bombPotential, 6), unknownHigher === 0 ? 1 : 0,
    ratio(unknownHigher, Math.max(1, unknownTotal)),
    ratio(observation.landlordFinishedMarkers || 0, observation.landlordWinNeed || 1),
    ratio(observation.farmerFinishedCount || 0, observation.farmerWinNeed || 1),
    ratio(unknown[16] + unknown[17], deckCount), ratio(unknown[15], deckCount * 4),
  ];
  return { values, context };
}

function extractActionFeatures(observation, action, state) {
  const context = state.context;
  const { hand, features, unknown, unknownTotal, role } = context;
  const combo = action && action.move ? action.move.combo : null;
  const move = action && action.move ? action.move : null;
  const cards = move ? move.cards : [];
  const after = move
    ? hand.filter((card) => !cards.some((item) => item.id === card.id))
    : hand.slice();
  const afterFeatures = handFeatures(after);
  const mainRank = combo ? (combo.type === 'plane' ? (combo.b || 0) : (combo.mainRank || 0)) : 0;
  const unknownHigher = unknown.slice(mainRank + 1).reduce((sum, count) => sum + count, 0);
  const type = combo ? combo.type : 'pass';
  const bombStrength = combo && combo.type === 'bomb'
    ? (combo.bombKind === 'king' ? (combo.m || 2) * 2 : (combo.n || 4))
    : 0;
  const attachType = combo && combo.attachType
    ? combo.attachType
    : (combo && combo.type === 'attachment' ? 'single' : 'none');
  const lastIsTeammate = context.lastPlayer && context.lastPlayer.role === context.role ? 1 : 0;
  const nextIsTeammate = context.nextPlayer && context.nextPlayer.role === context.role ? 1 : 0;
  const values = [
    type === 'single' ? 1 : 0,
    type === 'pair' ? 1 : 0,
    type === 'triple' ? 1 : 0,
    type === 'straight' ? 1 : 0,
    type === 'plane' ? 1 : 0,
    type === 'bomb' ? 1 : 0,
    type === 'attachment' ? 1 : 0,
    ratio(combo ? combo.cardCount || cards.length : 0, context.maxHand),
    ratio(mainRank, 17),
    ratio(bombStrength, 8),
    attachType === 'single' ? 1 : 0,
    attachType === 'pair' ? 1 : 0,
    after.length === 0 ? 1 : 0,
    ratio(afterFeatures.moves, 12),
    ratio(Math.max(0, features.bombs - afterFeatures.bombs), 4),
    observation.currentCombo ? 0 : 1,
    type === 'pass' ? 1 : 0,
    unknownHigher === 0 ? 1 : 0,
    lastIsTeammate,
    observation.currentCombo && lastIsTeammate ? 1 : 0,
    type === 'pass' && lastIsTeammate ? 1 : 0,
    nextIsTeammate,
  ];
  return values;
}

function extractFeatures(observation, action) {
  const state = extractStateFeatures(observation);
  const actionValues = extractActionFeatures(observation, action, state);
  return state.values.concat(actionValues);
}

const FEATURE_NAMES = STATE_NAMES.concat(ACTION_NAMES);

module.exports = {
  FEATURE_NAMES,
  STATE_NAMES,
  ACTION_NAMES,
  extractStateFeatures,
  extractActionFeatures,
  extractFeatures,
};
