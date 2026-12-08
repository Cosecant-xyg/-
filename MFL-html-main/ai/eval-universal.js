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

function heuristicWeights() {
  const weights = JSON.parse(JSON.stringify(weightData.weights));
  for (const role of ['landlord', 'farmer']) {
    weights[role].valueWeight = 0;
    weights[role].pimcMaxCards = 0;
  }
  return weights;
}

function evaluate({
  modeId, games, side, seed, modelPath, heuristicWeight = 1.0,
}) {
  const mode = getModeConfig(modeId);
  const model = loadModel(modelPath || undefined);
  if (!model) throw new Error(`找不到通用模型：${modelPath || 'ai/weights-universal.json'}`);
  const weights = heuristicWeights();
  const result = {
    modeId: mode.id,
    side,
    games,
    wins: 0,
    losses: 0,
    unfinished: 0,
    turns: 0,
    ms: 0,
  };
  for (let index = 0; index < games; index += 1) {
    const startedAt = Date.now();
    const game = playGame({
      seed: seed + index,
      modeId: mode.id,
      maxTurns: 5000,
      policyFor: (state, seat) => {
        const heuristic = makePolicy(weights);
        if (state.roles[seat] !== side) return heuristic;
        return {
          chooseAction(observation) {
            const heuristicAction = heuristic.chooseAction(observation, Math.random);
            const action = chooseUniversalAction(
              observation,
              observation.legalMoves,
              model,
              {
                heuristicPolicy: heuristic,
                heuristicAction,
                heuristicWeight,
                heuristicWeights: mode.id === 'twelve6'
                  ? { landlord: heuristicWeight, farmer: Math.max(heuristicWeight, 5.0) }
                  : { landlord: heuristicWeight, farmer: Math.max(heuristicWeight, 2.0) },
                heuristicActionWeight: side === 'farmer' ? 5.0 : 0,
              },
            );
            return action || heuristicAction;
          },
        };
      },
    });
    result.ms += Date.now() - startedAt;
    result.turns += game.turns;
    if (!game.winnerCamp) {
      result.unfinished += 1;
    } else if (game.winnerCamp === side) {
      result.wins += 1;
    } else {
      result.losses += 1;
    }
  }
  const finished = result.wins + result.losses;
  result.winRate = finished ? result.wins / finished : 0;
  result.avgTurns = finished ? result.turns / finished : 0;
  result.msPerGame = games ? result.ms / games : 0;
  return result;
}

function main() {
  const args = parseArgs(process.argv);
  const modes = args.modes ? String(args.modes).split(',').filter(Boolean) : ['six3', 'twelve6'];
  const games = Math.max(1, Number(args.games || 200));
  const seed = Number(args.seed || 91000000);
  const modelPath = args.model || null;
  const heuristicWeight = args.heuristicWeight === undefined ? 1.0 : Number(args.heuristicWeight);
  const sides = args.sides ? String(args.sides).split(',') : ['landlord', 'farmer'];
  const results = [];
  for (const modeId of modes) {
    if (!GAME_MODES[modeId]) continue;
    for (const side of sides) {
      results.push(evaluate({
        modeId, games, side, seed, modelPath, heuristicWeight,
      }));
    }
  }
  console.log(['mode', 'universalSide', 'games', 'wins', 'winRate', 'avgTurns', 'ms/game'].join('\t'));
  for (const item of results) {
    console.log([
      item.modeId, item.side, item.games, item.wins,
      `${(item.winRate * 100).toFixed(2)}%`, item.avgTurns.toFixed(1), item.msPerGame.toFixed(1),
    ].join('\t'));
  }
  if (args.json) console.log(JSON.stringify(results, null, 2));
}

if (require.main === module) main();

module.exports = { evaluate };
