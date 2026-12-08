'use strict';

const { GAME_MODES, getModeConfig } = require('../server.js');
const { playGame } = require('./simulator.js');
const { makePolicy } = require('./policy.js');
const { loadModel } = require('./universal-model.js');
const { chooseUniversalAction } = require('./universal-policy.js');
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

function loadValueModel() {
  try {
    const data = require('./value-model.json');
    return data.models || data.model || data;
  } catch (error) {
    return null;
  }
}

function buildWeights(profile) {
  const base = JSON.parse(JSON.stringify(weightData.weights));
  if (profile === 'heuristic' || profile === 'universal') {
    for (const role of ['landlord', 'farmer']) {
      base[role].valueWeight = 0;
      base[role].pimcMaxCards = 0;
    }
  }
  return base;
}

function evaluate({
  modeId = 'six3', games = 200, profile = 'heuristic', seed = 81000000, modelPath = null,
} = {}) {
  const mode = getModeConfig(modeId);
  const weights = buildWeights(profile);
  const valueModel = profile === 'production' ? loadValueModel() : null;
  const universalModel = profile === 'universal'
    ? loadModel(modelPath || undefined) : null;
  const fallback = makePolicy(weights, valueModel);
  const policyFor = () => {
    if (profile !== 'universal' || !universalModel) return makePolicy(weights, valueModel);
    return {
      chooseAction(observation) {
        const heuristicAction = fallback.chooseAction(observation, Math.random);
        const action = chooseUniversalAction(
          observation,
          observation.legalMoves,
          universalModel,
          {
            heuristicPolicy: fallback,
            heuristicAction,
            heuristicWeight: 1.0,
            heuristicWeights: mode.id === 'twelve6'
              ? { landlord: 1.0, farmer: 5.0 }
              : { landlord: 1.0, farmer: 2.0 },
          },
        );
        return action || heuristicAction;
      },
    };
  };
  const result = {
    modeId: mode.id,
    playerCount: mode.playerCount,
    deckCount: mode.deckCount,
    landlordSlots: mode.landlordSlots,
    profile,
    games,
    seed,
    landlordWins: 0,
    farmerWins: 0,
    unfinished: 0,
    dragonGames: 0,
    normalGames: 0,
    dragonLandlordWins: 0,
    normalLandlordWins: 0,
    totalTurns: 0,
    totalMs: 0,
  };

  for (let index = 0; index < games; index += 1) {
    const startedAt = Date.now();
    const game = playGame({
      seed: seed + index,
      modeId: mode.id,
      maxTurns: 5000,
      policyFor,
    });
    result.totalMs += Date.now() - startedAt;
    result.totalTurns += game.turns;
    if (!game.winnerCamp) {
      result.unfinished += 1;
      continue;
    }
    const dragon = game.state.landlordSeats.length === 1;
    if (dragon) {
      result.dragonGames += 1;
      if (game.winnerCamp === 'landlord') result.dragonLandlordWins += 1;
    } else {
      result.normalGames += 1;
      if (game.winnerCamp === 'landlord') result.normalLandlordWins += 1;
    }
    if (game.winnerCamp === 'landlord') result.landlordWins += 1;
    else result.farmerWins += 1;
  }

  const finished = result.landlordWins + result.farmerWins;
  result.landlordWinRate = finished ? result.landlordWins / finished : 0;
  result.farmerWinRate = finished ? result.farmerWins / finished : 0;
  result.dragonRate = finished ? result.dragonGames / finished : 0;
  result.dragonLandlordWinRate = result.dragonGames
    ? result.dragonLandlordWins / result.dragonGames : 0;
  result.normalLandlordWinRate = result.normalGames
    ? result.normalLandlordWins / result.normalGames : 0;
  result.avgTurns = finished ? result.totalTurns / finished : 0;
  result.msPerGame = games ? result.totalMs / games : 0;
  return result;
}

function printTable(results) {
  const header = ['mode', 'profile', 'games', 'landlord', 'farmer', 'dragon', 'avgTurns', 'ms/game'];
  console.log(header.join('\t'));
  for (const item of results) {
    console.log([
      item.modeId,
      item.profile,
      item.games,
      `${(item.landlordWinRate * 100).toFixed(2)}%`,
      `${(item.farmerWinRate * 100).toFixed(2)}%`,
      `${(item.dragonRate * 100).toFixed(2)}%`,
      item.avgTurns.toFixed(1),
      item.msPerGame.toFixed(1),
    ].join('\t'));
  }
}

function main() {
  const args = parseArgs(process.argv);
  const modes = args.modes
    ? String(args.modes).split(',').filter((id) => GAME_MODES[id])
    : ['six3', 'twelve6'];
  const games = Math.max(1, Number(args.games || 200));
  const profile = args.profile || 'heuristic';
  const seed = Number(args.seed || 81000000);
  const modelPath = args.model || null;
  const results = modes.map((modeId) => evaluate({
    modeId, games, profile, seed, modelPath,
  }));
  if (args.json) console.log(JSON.stringify(results, null, 2));
  else printTable(results);
}

if (require.main === module) main();

module.exports = { evaluate };
